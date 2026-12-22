import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { nowIso } from '../common/moneyMath.js';
import { ROLES } from '../security/permissions.js';
import { requireTenantPermission, resolveBranchId } from '../security/tenantGuard.js';
import { recordAudit } from '../services/auditService.js';

export const managerRouter = Router();

managerRouter.get(
  '/manager/dashboard',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'branch.dashboard.read');
    const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);

    const [orders, tickets, staff, tables, approvals, ingredients, feedbacks] = await Promise.all([
      col(COLLECTIONS.orders).find({ tenantId: actor.tenantId, branchId }).toArray(),
      col(COLLECTIONS.kitchenTickets).find({ tenantId: actor.tenantId, branchId }).toArray(),
      col(COLLECTIONS.memberships).find({ tenantId: actor.tenantId, status: 'ACTIVE' }).toArray(),
      col(COLLECTIONS.tables).find({ tenantId: actor.tenantId, branchId }).toArray(),
      col(COLLECTIONS.approvalRequests).find({ tenantId: actor.tenantId, branchId, status: 'PENDING' }).toArray(),
      col(COLLECTIONS.ingredients).find({ tenantId: actor.tenantId, branchId }).toArray(),
      col(COLLECTIONS.feedback).find({ tenantId: actor.tenantId, branchId, status: 'OPEN' }).toArray(),
    ]);

    const liveOrders = orders.filter((o) => !['PAID', 'CANCELLED'].includes(o.status)).length;
    const revenueMinor = orders
      .filter((o) => o.status === 'PAID')
      .reduce((sum, o) => sum + Number(o.totals?.totalMinor ?? 0), 0);
    const activeKitchenTickets = tickets.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length;
    const branchStaff = staff.filter(
      (s) => s.role !== ROLES.CUSTOMER && (!s.branchIds?.length || s.branchIds.includes(branchId))
    );
    const lowStockCount = ingredients.filter((i) => Number(i.currentStock ?? 0) <= Number(i.reorderLevel ?? 0)).length;

    sendOk(
      res,
      {
        branchId,
        liveOrdersCount: liveOrders,
        todaySalesMinor: revenueMinor,
        activeKitchenTickets,
        staffOnDutyCount: branchStaff.filter((s) => s.onDuty).length,
        totalStaffCount: branchStaff.length,
        occupiedTables: tables.filter((t) => t.status === 'OCCUPIED').length,
        totalTables: tables.length,
        pendingApprovals: approvals.length,
        lowStockCount,
        openIssuesCount: feedbacks.length,
      },
      req
    );
  })
);

managerRouter.get(
  '/approvals',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'branch.dashboard.read');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter: Record<string, any> = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
      filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.approvalRequests).find(filter).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
  })
);

managerRouter.post(
  '/approvals/:approvalId/decision',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'discounts.approve_limited');
    const approve = Boolean(req.body?.approve);
    const note = req.body?.note ? String(req.body.note) : '';
    const approval = await col(COLLECTIONS.approvalRequests).findOne({
      _id: req.params.approvalId,
      tenantId: actor.tenantId,
    });
    if (!approval) throw ApiException.notFound('APPROVAL_NOT_FOUND', 'Approval request not found.');
    const nextStatus = approve ? 'APPROVED' : 'REJECTED';
    const now = nowIso();
    await col(COLLECTIONS.approvalRequests).updateOne(
      { _id: approval._id },
      {
        $set: {
          status: nextStatus,
          decisionNote: note,
          decidedBy: actor.fullName,
          decidedAt: now,
          updatedAt: now,
        },
      }
    );
    await recordAudit(actor, actor.tenantId, approval.branchId, `APPROVAL_${nextStatus}`, 'ApprovalRequest', String(approval._id), note);
    const updated = await col(COLLECTIONS.approvalRequests).findOne({ _id: approval._id });
    sendOk(res, toDto(updated), req);
  })
);

managerRouter.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'crm.manage');
    const list = await col(COLLECTIONS.customers).find({ tenantId: actor.tenantId }).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
  })
);

managerRouter.get(
  '/feedback',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'branch.dashboard.read');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter: Record<string, any> = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
      filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.feedback).find(filter).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
  })
);

managerRouter.post(
  '/feedback/:feedbackId/resolve',
  asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'branch.dashboard.read');
    const rec = await col(COLLECTIONS.feedback).findOne({
      _id: req.params.feedbackId,
      tenantId: actor.tenantId,
    });
    if (!rec) throw ApiException.notFound('FEEDBACK_NOT_FOUND', 'Feedback record not found.');
    const now = nowIso();
    await col(COLLECTIONS.feedback).updateOne(
      { _id: rec._id },
      {
        $set: {
          status: 'RESOLVED',
          resolutionNote: String(req.body?.resolutionNote ?? ''),
          resolvedAt: now,
          resolvedBy: actor.fullName,
        },
      }
    );
    const updated = await col(COLLECTIONS.feedback).findOne({ _id: rec._id });
    sendOk(res, toDto(updated), req);
  })
);
