import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { applyBasisPoints, istDateString, newId, nowIso } from '../common/moneyMath.js';
import { defaultPermissionsForRole, ROLES, STAFF_ROLES } from '../security/permissions.js';
import { requireAnyTenantPermission, requireBranchPermission, requireTenantPermission, resolveBranchId, } from '../security/tenantGuard.js';
import { recordAudit } from '../services/auditService.js';
import { publicCache } from '../services/cacheService.js';
import { recordAndBroadcast } from '../services/outboxService.js';
import { broadcastTopic } from '../ws/stompServer.js';
import { assertNoReservationOverlap, buildReservationDoc, isReservationImminent, isReservationUpcoming, toReservationSummaryDto, } from '../common/reservations.js';
export const businessRouter = Router();
async function buildDashboard(tenantId, branchId) {
    const filter = { tenantId };
    if (branchId)
        filter.branchId = branchId;
    const [orders, payments, expenses, tables, branches, staff, approvals, ingredients, tickets] = await Promise.all([
        col(COLLECTIONS.orders).find(filter).toArray(),
        col(COLLECTIONS.payments).find(filter).toArray(),
        col(COLLECTIONS.expenses).find(filter).toArray(),
        col(COLLECTIONS.tables).find(filter).toArray(),
        col(COLLECTIONS.branches).find({ tenantId }).toArray(),
        col(COLLECTIONS.memberships).find({ tenantId }).toArray(),
        col(COLLECTIONS.approvalRequests).find({ ...filter, status: 'PENDING' }).toArray(),
        col(COLLECTIONS.ingredients).find(filter).toArray(),
        col(COLLECTIONS.kitchenTickets).find(filter).toArray(),
    ]);
    const paidOrders = orders.filter((o) => o.status === 'PAID');
    const validOrders = orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'DRAFT');
    const activeOrders = orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status));
    const grossSalesMinor = validOrders.reduce((s, o) => s + Number(o.totals?.subtotalMinor ?? 0), 0);
    const discountsMinor = validOrders.reduce((s, o) => s + Number(o.totals?.discountMinor ?? 0), 0);
    const netSalesMinor = Math.max(0, grossSalesMinor - discountsMinor);
    const taxCollectedMinor = validOrders.reduce((s, o) => s + Number(o.totals?.taxMinor ?? 0), 0);
    const totalSalesMinor = paidOrders.reduce((s, o) => s + Number(o.totals?.totalMinor ?? 0), 0);
    const totalCollectedMinor = payments
        .filter((p) => p.status === 'CAPTURED')
        .reduce((s, p) => s + Number(p.amountMinor ?? 0), 0);
    const totalExpensesMinor = expenses.reduce((s, e) => s + Number(e.amountMinor ?? 0), 0);
    const lowStockCount = ingredients.filter((i) => Number(i.currentStock ?? i.currentQuantity ?? 0) <= Number(i.reorderLevel ?? i.reorderThreshold ?? 0)).length;
    const occupiedTablesCount = tables.filter((t) => t.status !== 'AVAILABLE').length;
    const openKitchenTicketsCount = tickets.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status)).length;
    return {
        // Keys expected by Hotel Admin DashboardPage
        grossSalesMinor,
        discountsMinor,
        netSalesMinor,
        taxCollectedMinor,
        activeOrders: activeOrders.length,
        occupiedTables: occupiedTablesCount,
        totalTables: tables.length,
        kitchenBacklog: openKitchenTicketsCount,
        // Existing keys preserved for compatibility
        totalSalesMinor,
        totalCollectedMinor,
        totalExpensesMinor,
        netProfitMinor: totalSalesMinor - totalExpensesMinor,
        totalOrdersCount: orders.length,
        paidOrdersCount: paidOrders.length,
        activeOrdersCount: activeOrders.length,
        cancelledOrdersCount: orders.filter((o) => o.status === 'CANCELLED').length,
        branchCount: branches.length,
        staffCount: staff.filter((s) => s.role !== ROLES.CUSTOMER).length,
        pendingApprovalsCount: approvals.length,
        lowStockCount,
        occupiedTablesCount,
        totalTablesCount: tables.length,
        openKitchenTicketsCount,
        currency: 'INR',
    };
}
businessRouter.get('/business/dashboard', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'orders.read_all');
    const bId = req.query.branchId ? resolveBranchId(actor, String(req.query.branchId)) : null;
    sendOk(res, await buildDashboard(actor.tenantId, bId), req);
}));
businessRouter.get('/business/settings', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.create', 'billing.read');
    let settings = await col(COLLECTIONS.hotels).findOne({ tenantId: actor.tenantId });
    if (!settings) {
        const tenant = await col(COLLECTIONS.tenants).findOne({ _id: actor.tenantId });
        settings = {
            _id: newId(),
            tenantId: actor.tenantId,
            businessName: tenant?.name || 'Kalas Restaurant',
            legalName: tenant?.name || 'Kalas Restaurant',
            receiptHeader: tenant?.name || 'Kalas Restaurant',
            receiptFooter: 'Thank you for dining with us!',
            currency: 'INR',
            createdAt: nowIso(),
            updatedAt: nowIso(),
        };
        await col(COLLECTIONS.hotels).insertOne(settings);
    }
    sendOk(res, { ...toDto(settings), customerPortalUrl: env.customerPortalUrl || undefined }, req);
}));
businessRouter.patch('/business/settings', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'business.settings.manage');
    let settings = await col(COLLECTIONS.hotels).findOne({ tenantId: actor.tenantId });
    const prevDefaultTaxBps = Number(settings?.defaultTaxRateBps ?? 500);
    const now = nowIso();
    const patch = { ...req.body, updatedAt: now };
    delete patch._id;
    delete patch.id;
    delete patch.tenantId;
    if (settings) {
        await col(COLLECTIONS.hotels).updateOne({ _id: settings._id }, { $set: patch });
        settings = await col(COLLECTIONS.hotels).findOne({ _id: settings._id });
    }
    else {
        settings = { _id: newId(), tenantId: actor.tenantId, ...patch, createdAt: now };
        await col(COLLECTIONS.hotels).insertOne(settings);
    }
    // Keep branch tax & service charge synced so pricingEngine always applies Hotel Admin settings by default
    const branchSync = {};
    if (patch.defaultTaxRateBps !== undefined && Number.isFinite(Number(patch.defaultTaxRateBps))) {
        branchSync.taxRateBps = Math.max(0, Math.round(Number(patch.defaultTaxRateBps)));
    }
    if (patch.serviceChargeBps !== undefined && Number.isFinite(Number(patch.serviceChargeBps))) {
        branchSync.serviceChargeBps = Math.max(0, Math.round(Number(patch.serviceChargeBps)));
    }
    if (Object.keys(branchSync).length > 0) {
        branchSync.updatedAt = now;
        await col(COLLECTIONS.branches).updateMany({ tenantId: actor.tenantId }, { $set: branchSync });
    }
    if (branchSync.taxRateBps !== undefined && branchSync.taxRateBps !== prevDefaultTaxBps) {
        await col(COLLECTIONS.menuItems).updateMany({
            tenantId: actor.tenantId,
            $or: [
                { taxRateBps: prevDefaultTaxBps },
                { taxRateBps: { $exists: false } },
                { taxRateBps: null },
            ],
        }, { $set: { taxRateBps: branchSync.taxRateBps, updatedAt: now } });
        publicCache.invalidatePrefix('public:');
    }
    await recordAudit(actor, actor.tenantId, actor.branchId, 'SETTINGS_UPDATED', 'HotelSettings', String(settings._id));
    publicCache.invalidatePrefix('public:');
    broadcastTopic(`/topic/public/website/${actor.tenantId}`, {
        eventType: 'WEBSITE_UPDATED',
        tenantId: actor.tenantId,
        occurredAt: now,
    });
    sendOk(res, { ...toDto(settings), customerPortalUrl: env.customerPortalUrl || undefined }, req);
}));
// Branches
businessRouter.get('/branches', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.create', 'tables.read_assigned', 'kitchen.tickets.read_station');
    const all = await col(COLLECTIONS.branches).find({ tenantId: actor.tenantId }).toArray();
    const scoped = all.filter((b) => actor.role === ROLES.HOTEL_ADMIN && (!actor.allowedBranchIds || actor.allowedBranchIds.length === 0)
        ? true
        : actor.allowedBranchIds.includes(String(b._id)));
    sendOk(res, toDtoList(scoped), req);
}));
businessRouter.post('/branches', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'branches.manage');
    const existingCount = await col(COLLECTIONS.branches).countDocuments({ tenantId: actor.tenantId });
    if (existingCount >= 1) {
        throw ApiException.forbidden('SINGLE_BRANCH_PLAN', 'Each subscription supports one hotel/outlet. Purchase a separate subscription for another branch.');
    }
    const now = nowIso();
    const id = newId();
    const kitchenStations = Array.isArray(req.body?.kitchenStations) && req.body.kitchenStations.length > 0
        ? req.body.kitchenStations
        : ['HOT_KITCHEN', 'COLD_BAR', 'BAKERY'];
    const branch = {
        _id: id,
        tenantId: actor.tenantId,
        code: req.body?.code || `BR-${Date.now().toString().slice(-4)}`,
        name: String(req.body?.name ?? '').trim(),
        address: String(req.body?.address ?? ''),
        phone: String(req.body?.phone ?? ''),
        businessHours: String(req.body?.businessHours ?? '09:00 - 23:00'),
        status: req.body?.status || 'OPEN',
        taxRateBps: Number(req.body?.taxRateBps ?? 500),
        serviceChargeBps: Number(req.body?.serviceChargeBps ?? 0),
        onlineOrderingEnabled: req.body?.onlineOrderingEnabled !== false,
        deliveryEnabled: req.body?.deliveryEnabled !== false,
        pickupEnabled: req.body?.pickupEnabled !== false,
        latitude: req.body?.latitude !== undefined && req.body?.latitude !== null ? Number(req.body.latitude) : null,
        longitude: req.body?.longitude !== undefined && req.body?.longitude !== null ? Number(req.body.longitude) : null,
        qrRadiusMeters: Math.min(5000, Math.max(10, Math.round(Number(req.body?.qrRadiusMeters ?? 50)))),
        qrGeofenceEnabled: Boolean(req.body?.qrGeofenceEnabled),
        kitchenStations,
        createdAt: now,
        updatedAt: now,
    };
    if (!branch.name)
        throw ApiException.badRequest('NAME_REQUIRED', 'Branch name is required.');
    await col(COLLECTIONS.branches).insertOne(branch);
    for (const st of kitchenStations) {
        await col(COLLECTIONS.kitchenStations).insertOne({
            _id: newId(),
            tenantId: actor.tenantId,
            branchId: id,
            code: st,
            name: st.replace(/_/g, ' '),
            targetPrepMinutes: 15,
            active: true,
            createdAt: now,
        });
    }
    await col(COLLECTIONS.tenants).updateOne({ _id: actor.tenantId }, { $set: { branchCount: await col(COLLECTIONS.branches).countDocuments({ tenantId: actor.tenantId }) } });
    // Ensure creating HOTEL_ADMIN has access if their membership lists explicit branches
    await col(COLLECTIONS.memberships).updateOne({ _id: actor.membershipId }, { $addToSet: { branchIds: id } });
    await recordAudit(actor, actor.tenantId, id, 'BRANCH_CREATED', 'Branch', id, branch.name);
    publicCache.invalidatePrefix('public:');
    sendOk(res, toDto(branch), req);
}));
businessRouter.patch('/branches/:branchId', asyncHandler(async (req, res) => {
    const actor = await requireBranchPermission(req, 'branches.manage', String(req.params.branchId));
    const existing = await col(COLLECTIONS.branches).findOne({ _id: req.params.branchId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('BRANCH_NOT_FOUND', 'Branch not found.');
    const patch = { updatedAt: nowIso() };
    for (const k of ['name', 'address', 'phone', 'businessHours', 'status', 'taxRateBps', 'serviceChargeBps', 'onlineOrderingEnabled', 'deliveryEnabled', 'pickupEnabled', 'kitchenStations']) {
        if (req.body?.[k] !== undefined)
            patch[k] = req.body[k];
    }
    if (req.body?.latitude !== undefined) {
        if (req.body.latitude === null || req.body.latitude === '') {
            patch.latitude = null;
        }
        else {
            const lat = Number(req.body.latitude);
            if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
                throw ApiException.badRequest('INVALID_LATITUDE', 'Latitude must be between -90 and 90.');
            }
            patch.latitude = lat;
        }
    }
    if (req.body?.longitude !== undefined) {
        if (req.body.longitude === null || req.body.longitude === '') {
            patch.longitude = null;
        }
        else {
            const lng = Number(req.body.longitude);
            if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
                throw ApiException.badRequest('INVALID_LONGITUDE', 'Longitude must be between -180 and 180.');
            }
            patch.longitude = lng;
        }
    }
    if (req.body?.qrRadiusMeters !== undefined) {
        const r = Number(req.body.qrRadiusMeters);
        if (!Number.isFinite(r) || r < 10 || r > 5000) {
            throw ApiException.badRequest('INVALID_RADIUS', 'QR radius must be between 10 and 5000 meters.');
        }
        patch.qrRadiusMeters = Math.round(r);
    }
    if (req.body?.qrGeofenceEnabled !== undefined) {
        patch.qrGeofenceEnabled = Boolean(req.body.qrGeofenceEnabled);
    }
    const finalEnabled = patch.qrGeofenceEnabled ?? Boolean(existing.qrGeofenceEnabled);
    const finalLat = patch.latitude !== undefined ? patch.latitude : existing.latitude;
    const finalLng = patch.longitude !== undefined ? patch.longitude : existing.longitude;
    if (finalEnabled && (typeof finalLat !== 'number' || typeof finalLng !== 'number')) {
        throw ApiException.badRequest('COORDINATES_REQUIRED', 'Set branch latitude and longitude before enabling QR radius check.');
    }
    await col(COLLECTIONS.branches).updateOne({ _id: existing._id }, { $set: patch });
    publicCache.invalidatePrefix('public:');
    await recordAudit(actor, actor.tenantId, String(existing._id), 'BRANCH_UPDATED', 'Branch', String(existing._id));
    sendOk(res, toDto(await col(COLLECTIONS.branches).findOne({ _id: existing._id })), req);
}));
// Staff
businessRouter.get('/staff', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'staff.manage', 'staff.read_branch', 'tables.assign');
    const branchFilter = req.query.branchId ? String(req.query.branchId).trim() : null;
    const memberships = await col(COLLECTIONS.memberships).find({ tenantId: actor.tenantId }).toArray();
    const result = [];
    for (const m of memberships) {
        if (m.role === ROLES.CUSTOMER)
            continue;
        if (branchFilter && Array.isArray(m.branchIds) && m.branchIds.length > 0 && !m.branchIds.includes(branchFilter)) {
            continue;
        }
        const u = await col(COLLECTIONS.users).findOne({ _id: m.userId });
        if (!u)
            continue;
        result.push({
            id: String(m._id),
            userId: String(u._id),
            email: u.emailNormalized,
            fullName: u.fullName,
            phone: u.phone || '',
            role: m.role,
            branchIds: m.branchIds || [],
            defaultBranchId: m.defaultBranchId || '',
            permissions: m.permissions || defaultPermissionsForRole(m.role),
            maxDiscountPercent: Number(m.maxDiscountPercent ?? 0),
            maxRefundMinor: Number(m.maxRefundMinor ?? 0),
            status: m.status,
            onDuty: Boolean(m.onDuty),
        });
    }
    sendOk(res, result, req);
}));
businessRouter.post('/staff/invitations', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'staff.manage');
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phone = req.body?.phone ? String(req.body.phone).trim() : null;
    const role = String(req.body?.role ?? '').trim().toUpperCase();
    const rawPassword = String(req.body?.password ?? '').trim();
    const branchIds = Array.isArray(req.body?.branchIds) ? req.body.branchIds.filter(Boolean) : [];
    if (!fullName)
        throw ApiException.badRequest('NAME_REQUIRED', 'Full name is required.');
    if (!email)
        throw ApiException.badRequest('EMAIL_REQUIRED', 'Login email is required.');
    if (!STAFF_ROLES.includes(role))
        throw ApiException.badRequest('INVALID_ROLE', `Unsupported staff role: ${role}`);
    if (rawPassword.length < 6)
        throw ApiException.badRequest('WEAK_PASSWORD', 'Password is required and must be at least 6 characters.');
    if (branchIds.length === 0)
        throw ApiException.badRequest('BRANCH_REQUIRED', 'Assign at least one branch for this account.');
    for (const bid of branchIds) {
        const b = await col(COLLECTIONS.branches).findOne({ _id: bid, tenantId: actor.tenantId });
        if (!b)
            throw ApiException.forbidden('BRANCH_MISMATCH', 'Branch does not belong to this hotel.');
    }
    const existingUser = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (existingUser) {
        const sameTenant = await col(COLLECTIONS.memberships).findOne({ userId: existingUser._id, tenantId: actor.tenantId });
        if (sameTenant)
            throw ApiException.conflict('STAFF_EXISTS', 'A login with this email already exists in this hotel.');
        throw ApiException.conflict('EMAIL_IN_USE', 'This email is already registered to another account. Use a unique email for this login.');
    }
    const now = nowIso();
    const userId = newId();
    await col(COLLECTIONS.users).insertOne({
        _id: userId,
        emailNormalized: email,
        fullName,
        phone,
        passwordHash: await bcrypt.hash(rawPassword, 10),
        status: 'ACTIVE',
        platformUser: false,
        mfaEnabled: false,
        createdAt: now,
        updatedAt: now,
    });
    const membershipId = newId();
    await col(COLLECTIONS.memberships).insertOne({
        _id: membershipId,
        userId,
        tenantId: actor.tenantId,
        branchIds,
        defaultBranchId: branchIds[0],
        role,
        permissions: defaultPermissionsForRole(role),
        maxDiscountPercent: Math.max(0, Number(req.body?.maxDiscountPercent ?? 0)),
        maxRefundMinor: Math.max(0, Number(req.body?.maxRefundMinor ?? 0)),
        status: 'ACTIVE',
        onDuty: false,
        createdAt: now,
        updatedAt: now,
    });
    await recordAudit(actor, actor.tenantId, branchIds[0], 'STAFF_INVITED', 'Membership', membershipId, `Role ${role}`, null, email);
    sendOk(res, { id: membershipId, userId, email, fullName, role, status: 'ACTIVE', branchIds }, req);
}));
businessRouter.patch('/staff/:membershipId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'staff.manage');
    const m = await col(COLLECTIONS.memberships).findOne({ _id: req.params.membershipId, tenantId: actor.tenantId });
    if (!m)
        throw ApiException.notFound('STAFF_NOT_FOUND', 'Staff membership not found.');
    const patch = { updatedAt: nowIso() };
    if (req.body?.status !== undefined) {
        const nextStatus = String(req.body.status).trim().toUpperCase();
        if (m.role === ROLES.HOTEL_ADMIN && nextStatus === 'DEACTIVATED') {
            throw ApiException.forbidden('OWNER_PROTECTED', 'Hotel Admin account cannot be deactivated.');
        }
        patch.status = nextStatus;
        if (patch.status === 'DEACTIVATED') {
            await col(COLLECTIONS.sessions).updateMany({ userId: m.userId }, { $set: { revoked: true } });
        }
    }
    if (req.body?.onDuty !== undefined)
        patch.onDuty = Boolean(req.body.onDuty);
    if (req.body?.maxDiscountPercent !== undefined)
        patch.maxDiscountPercent = Math.max(0, Number(req.body.maxDiscountPercent));
    if (req.body?.maxRefundMinor !== undefined && Number(req.body.maxRefundMinor) >= 0) {
        patch.maxRefundMinor = Number(req.body.maxRefundMinor);
    }
    if (req.body?.role && String(req.body.role).trim()) {
        const role = String(req.body.role).trim().toUpperCase();
        if (m.role === ROLES.HOTEL_ADMIN && role !== ROLES.HOTEL_ADMIN) {
            throw ApiException.forbidden('OWNER_PROTECTED', 'Hotel Admin role cannot be changed.');
        }
        if (!STAFF_ROLES.includes(role))
            throw ApiException.badRequest('INVALID_ROLE', `Unsupported staff role: ${role}`);
        patch.role = role;
        patch.permissions = defaultPermissionsForRole(role);
    }
    if (Array.isArray(req.body?.branchIds)) {
        for (const bid of req.body.branchIds) {
            const b = await col(COLLECTIONS.branches).findOne({ _id: bid, tenantId: actor.tenantId });
            if (!b)
                throw ApiException.forbidden('BRANCH_ACCESS_DENIED', 'Branch does not belong to this hotel.');
        }
        patch.branchIds = req.body.branchIds;
        if (req.body.branchIds.length > 0 && (!m.defaultBranchId || !req.body.branchIds.includes(m.defaultBranchId))) {
            patch.defaultBranchId = req.body.branchIds[0];
        }
    }
    await col(COLLECTIONS.memberships).updateOne({ _id: m._id }, { $set: patch });
    await recordAudit(actor, actor.tenantId, m.defaultBranchId, 'STAFF_UPDATED', 'Membership', String(m._id), 'Staff updated', null, patch);
    sendOk(res, { updated: true }, req);
}));
businessRouter.post('/staff/:membershipId/reset-password', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'staff.manage');
    const newPassword = String(req.body?.newPassword ?? '').trim();
    if (newPassword.length < 6)
        throw ApiException.badRequest('INVALID_PASSWORD', 'New password must be at least 6 characters.');
    const m = await col(COLLECTIONS.memberships).findOne({ _id: req.params.membershipId, tenantId: actor.tenantId });
    if (!m)
        throw ApiException.notFound('STAFF_NOT_FOUND', 'Staff membership not found.');
    const u = await col(COLLECTIONS.users).findOne({ _id: m.userId });
    if (!u)
        throw ApiException.notFound('USER_NOT_FOUND', 'Staff user account not found.');
    await col(COLLECTIONS.users).updateOne({ _id: u._id }, { $set: { passwordHash: await bcrypt.hash(newPassword, 10), updatedAt: nowIso() } });
    await col(COLLECTIONS.sessions).updateMany({ userId: u._id }, { $set: { revoked: true } });
    await recordAudit(actor, actor.tenantId, m.defaultBranchId, 'STAFF_PASSWORD_RESET', 'UserAccount', String(u._id), 'Admin reset password', null, u.emailNormalized);
    sendOk(res, { reset: true, email: u.emailNormalized }, req);
}));
businessRouter.patch('/staff/:membershipId/duty', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'shifts.manage', 'staff.manage', 'staff.read_branch');
    const m = await col(COLLECTIONS.memberships).findOne({ _id: req.params.membershipId, tenantId: actor.tenantId });
    if (!m)
        throw ApiException.notFound('STAFF_NOT_FOUND', 'Staff membership not found.');
    if (actor.role !== ROLES.HOTEL_ADMIN && m.role === ROLES.HOTEL_ADMIN) {
        throw ApiException.forbidden('FORBIDDEN', 'Only Hotel Admin can update owner duty status.');
    }
    const onDuty = Boolean(req.body?.onDuty);
    await col(COLLECTIONS.memberships).updateOne({ _id: m._id }, { $set: { onDuty, updatedAt: nowIso() } });
    sendOk(res, { id: String(m._id), onDuty }, req);
}));
businessRouter.get('/staff/shifts', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'staff.manage', 'shifts.manage', 'staff.read_branch');
    const filter = { tenantId: actor.tenantId };
    if (req.query.branchId)
        filter.branchId = resolveBranchId(actor, String(req.query.branchId));
    const list = await col(COLLECTIONS.staffShiftLogs).find(filter).sort({ clockInAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/staff/:membershipId/clock', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'shifts.manage', 'staff.manage', 'staff.read_branch');
    const m = await col(COLLECTIONS.memberships).findOne({ _id: req.params.membershipId, tenantId: actor.tenantId });
    if (!m)
        throw ApiException.notFound('STAFF_NOT_FOUND', 'Staff membership not found.');
    const u = await col(COLLECTIONS.users).findOne({ _id: m.userId });
    if (!u)
        throw ApiException.notFound('USER_NOT_FOUND', 'User not found.');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : m.defaultBranchId);
    const action = String(req.body?.action ?? 'CLOCK_IN').toUpperCase();
    const now = nowIso();
    if (action === 'CLOCK_OUT') {
        const open = await col(COLLECTIONS.staffShiftLogs).findOne({ tenantId: actor.tenantId, membershipId: String(m._id), status: 'CLOCKED_IN' }, { sort: { clockInAt: -1 } });
        await col(COLLECTIONS.memberships).updateOne({ _id: m._id }, { $set: { onDuty: false, updatedAt: now } });
        if (open) {
            const mins = Math.max(0, Math.round((new Date(now).getTime() - new Date(open.clockInAt).getTime()) / 60000));
            await col(COLLECTIONS.staffShiftLogs).updateOne({ _id: open._id }, { $set: { clockOutAt: now, durationMinutes: mins, status: 'COMPLETED' } });
            sendOk(res, toDto(await col(COLLECTIONS.staffShiftLogs).findOne({ _id: open._id })), req);
            return;
        }
    }
    await col(COLLECTIONS.memberships).updateOne({ _id: m._id }, { $set: { onDuty: true, updatedAt: now } });
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        membershipId: String(m._id),
        staffName: u.fullName,
        staffRole: m.role,
        shiftLabel: req.body?.shiftLabel || 'FULL_DAY',
        scheduledStart: req.body?.scheduledStart || '09:00',
        scheduledEnd: req.body?.scheduledEnd || '21:00',
        clockInAt: now,
        clockOutAt: null,
        durationMinutes: 0,
        status: 'CLOCKED_IN',
        notes: req.body?.notes || '',
    };
    await col(COLLECTIONS.staffShiftLogs).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
// Menu
businessRouter.get('/menu/categories', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.read_branch', 'menu.manage');
    const list = await col(COLLECTIONS.menuCategories).find({ tenantId: actor.tenantId }).sort({ sortOrder: 1, name: 1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/menu/categories', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'menu.manage');
    const now = nowIso();
    const id = req.body?.id || newId();
    const doc = {
        _id: id,
        tenantId: actor.tenantId,
        name: String(req.body?.name ?? '').trim(),
        description: req.body?.description ?? '',
        sortOrder: Number(req.body?.sortOrder ?? 0),
        active: req.body?.active !== false,
        updatedAt: now,
    };
    if (!doc.name)
        throw ApiException.badRequest('NAME_REQUIRED', 'Category name is required.');
    await col(COLLECTIONS.menuCategories).updateOne({ _id: id }, { $set: doc, $setOnInsert: { createdAt: now } }, { upsert: true });
    publicCache.invalidatePrefix('public:');
    broadcastTopic(`/topic/public/website/${actor.tenantId}`, { eventType: 'MENU_UPDATED', tenantId: actor.tenantId, occurredAt: now });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'CATEGORY_CREATED', 'MenuCategory', String(id), doc.name);
    sendOk(res, toDto(await col(COLLECTIONS.menuCategories).findOne({ _id: id })), req);
}));
businessRouter.get('/menu/items', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.read_branch', 'menu.manage');
    const list = await col(COLLECTIONS.menuItems).find({ tenantId: actor.tenantId }).sort({ name: 1 }).toArray();
    const cats = await col(COLLECTIONS.menuCategories).find({ tenantId: actor.tenantId }).toArray();
    const catMap = new Map(cats.map((c) => [String(c._id), c.name]));
    const dtos = list.map((item) => ({
        ...toDto(item),
        categoryName: item.categoryName || catMap.get(item.categoryId) || '',
    }));
    sendOk(res, dtos, req);
}));
businessRouter.post('/menu/items', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'menu.manage');
    const settings = await col(COLLECTIONS.hotels).findOne({ tenantId: actor.tenantId });
    const defaultTaxBps = Number(settings?.defaultTaxRateBps ?? 500);
    const now = nowIso();
    const doc = {
        ...req.body,
        _id: newId(),
        tenantId: actor.tenantId,
        available: req.body?.available !== false,
        vegetarian: req.body?.vegetarian !== false,
        currency: req.body?.currency || 'INR',
        taxRateBps: req.body?.taxRateBps !== undefined ? Number(req.body.taxRateBps) : defaultTaxBps,
        station: req.body?.station || 'HOT_KITCHEN',
        prepTimeMinutes: Number(req.body?.prepTimeMinutes ?? 15),
        variants: Array.isArray(req.body?.variants) ? req.body.variants : [],
        modifiers: Array.isArray(req.body?.modifiers) ? req.body.modifiers : [],
        addonGroups: Array.isArray(req.body?.addonGroups) ? req.body.addonGroups : [],
        createdAt: now,
        updatedAt: now,
    };
    delete doc.id;
    await col(COLLECTIONS.menuItems).insertOne(doc);
    publicCache.invalidatePrefix('public:');
    broadcastTopic(`/topic/public/website/${actor.tenantId}`, { eventType: 'MENU_UPDATED', tenantId: actor.tenantId, occurredAt: now });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'MENU_ITEM_CREATED', 'MenuItem', doc._id, String(doc.name ?? 'Menu item'));
    sendOk(res, toDto(doc), req);
}));
businessRouter.patch('/menu/items/:itemId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'menu.manage');
    const existing = await col(COLLECTIONS.menuItems).findOne({ _id: req.params.itemId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('ITEM_NOT_FOUND', 'Menu item not found.');
    const patch = { ...req.body, updatedAt: nowIso() };
    delete patch._id;
    delete patch.id;
    delete patch.tenantId;
    await col(COLLECTIONS.menuItems).updateOne({ _id: existing._id }, { $set: patch });
    publicCache.invalidatePrefix('public:');
    broadcastTopic(`/topic/public/website/${actor.tenantId}`, { eventType: 'MENU_UPDATED', tenantId: actor.tenantId, occurredAt: nowIso() });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'MENU_ITEM_UPDATED', 'MenuItem', String(existing._id), String(patch.name ?? existing.name ?? 'Menu item'));
    sendOk(res, toDto(await col(COLLECTIONS.menuItems).findOne({ _id: existing._id })), req);
}));
businessRouter.patch('/menu/items/:itemId/availability', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'menu.manage');
    const existing = await col(COLLECTIONS.menuItems).findOne({ _id: req.params.itemId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('ITEM_NOT_FOUND', 'Menu item not found.');
    await col(COLLECTIONS.menuItems).updateOne({ _id: existing._id }, { $set: { available: Boolean(req.body?.available), updatedAt: nowIso() } });
    publicCache.invalidatePrefix('public:');
    broadcastTopic(`/topic/public/website/${actor.tenantId}`, { eventType: 'MENU_UPDATED', tenantId: actor.tenantId, occurredAt: nowIso() });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'MENU_AVAILABILITY_CHANGED', 'MenuItem', String(existing._id), `${existing.name ?? 'Item'} -> ${Boolean(req.body?.available) ? 'IN STOCK' : 'SOLD OUT'}`);
    sendOk(res, toDto(await col(COLLECTIONS.menuItems).findOne({ _id: existing._id })), req);
}));
// Floor sections & tables
businessRouter.get('/tables/sections', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'tables.manage', 'tables.assign');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.floorSections).find(filter).sort({ sortOrder: 1, name: 1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/tables/sections', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'tables.manage');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : req.query.branchId ? String(req.query.branchId) : null);
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        name: String(req.body?.name ?? '').trim(),
        code: String(req.body?.code ?? req.body?.name ?? 'SEC').toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 12),
        sortOrder: Number(req.body?.sortOrder ?? 0),
        active: true,
        createdAt: now,
        updatedAt: now,
    };
    if (!doc.name)
        throw ApiException.badRequest('NAME_REQUIRED', 'Section name is required.');
    await col(COLLECTIONS.floorSections).insertOne(doc);
    await recordAudit(actor, actor.tenantId, branchId, 'SECTION_CREATED', 'FloorSection', doc._id, doc.name);
    sendOk(res, toDto(doc), req);
}));
businessRouter.patch('/tables/sections/:sectionId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'tables.manage');
    const existing = await col(COLLECTIONS.floorSections).findOne({ _id: req.params.sectionId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('SECTION_NOT_FOUND', 'Section not found.');
    const patch = { updatedAt: nowIso() };
    for (const k of ['name', 'code', 'sortOrder', 'active']) {
        if (req.body?.[k] !== undefined)
            patch[k] = k === 'name' ? String(req.body[k]).trim() : req.body[k];
    }
    await col(COLLECTIONS.floorSections).updateOne({ _id: existing._id }, { $set: patch });
    if (patch.name && patch.name !== existing.name) {
        await col(COLLECTIONS.tables).updateMany({ tenantId: actor.tenantId, sectionId: String(existing._id) }, { $set: { sectionName: patch.name, updatedAt: patch.updatedAt } });
    }
    await recordAudit(actor, actor.tenantId, existing.branchId, 'SECTION_UPDATED', 'FloorSection', String(existing._id), String(patch.name ?? existing.name ?? 'Section'));
    sendOk(res, toDto(await col(COLLECTIONS.floorSections).findOne({ _id: existing._id })), req);
}));
businessRouter.delete('/tables/sections/:sectionId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'tables.manage');
    const existing = await col(COLLECTIONS.floorSections).findOne({ _id: req.params.sectionId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('SECTION_NOT_FOUND', 'Section not found.');
    await col(COLLECTIONS.floorSections).deleteOne({ _id: existing._id });
    await recordAudit(actor, actor.tenantId, existing.branchId, 'SECTION_DELETED', 'FloorSection', String(existing._id), String(existing.name ?? 'Section'));
    sendOk(res, { deleted: true, id: req.params.sectionId }, req);
}));
businessRouter.get('/tables', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'tables.manage', 'tables.assign');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const [sections, tables, reservations] = await Promise.all([
        col(COLLECTIONS.floorSections).find(filter).toArray(),
        col(COLLECTIONS.tables).find(filter).sort({ tableNumber: 1 }).toArray(),
        col(COLLECTIONS.tableReservations)
            .find({ ...filter, status: { $in: ['CONFIRMED', 'RESERVED', 'PENDING'] } })
            .toArray(),
    ]);
    const sectionNameById = new Map();
    for (const s of sections) {
        sectionNameById.set(String(s._id), String(s.name ?? '').trim());
    }
    const resByTable = new Map();
    const nowMs = Date.now();
    for (const r of reservations) {
        if (!isReservationUpcoming(r, nowMs))
            continue;
        const arr = resByTable.get(String(r.tableId)) ?? [];
        arr.push(toReservationSummaryDto(r));
        resByTable.set(String(r.tableId), arr);
    }
    for (const list of resByTable.values()) {
        list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
    }
    sendOk(res, tables.map((t) => {
        const upcoming = resByTable.get(String(t._id)) ?? [];
        return {
            ...toDto(t),
            sectionName: (t.sectionId ? sectionNameById.get(String(t.sectionId)) : null) || t.sectionName || null,
            reservations: upcoming,
            upcomingReservations: upcoming,
        };
    }), req);
}));
businessRouter.post('/tables', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'tables.manage');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : req.query.branchId ? String(req.query.branchId) : null);
    const now = nowIso();
    const sectionId = req.body?.sectionId ? String(req.body.sectionId) : null;
    let sectionName = req.body?.sectionName ? String(req.body.sectionName).trim() : null;
    if (sectionId && !sectionName) {
        const sec = await col(COLLECTIONS.floorSections).findOne({ _id: sectionId, tenantId: actor.tenantId });
        sectionName = sec?.name ? String(sec.name).trim() : null;
    }
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        sectionId,
        sectionName,
        tableNumber: String(req.body?.tableNumber ?? '').trim(),
        capacity: Math.max(1, Number(req.body?.capacity ?? 4)),
        status: req.body?.status || 'AVAILABLE',
        assignedWaiterId: req.body?.assignedWaiterId ?? null,
        assignedWaiterName: req.body?.assignedWaiterName ?? null,
        activeOrderId: null,
        createdAt: now,
        updatedAt: now,
    };
    if (!doc.tableNumber)
        throw ApiException.badRequest('TABLE_NUMBER_REQUIRED', 'Table number is required.');
    await col(COLLECTIONS.tables).insertOne(doc);
    const dto = toDto(doc);
    await recordAudit(actor, actor.tenantId, branchId, 'TABLE_CREATED', 'Table', doc._id, `${doc.tableNumber}${sectionName ? ` (${sectionName})` : ''}`);
    await recordAndBroadcast(actor.tenantId, branchId, 'Table', doc._id, 1, 'TableCreated', 'orders', dto);
    sendOk(res, dto, req);
}));
businessRouter.patch('/tables/:tableId', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.manage', 'tables.assign');
    const existing = await col(COLLECTIONS.tables).findOne({ _id: req.params.tableId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table not found.');
    const patch = { updatedAt: nowIso() };
    for (const k of ['tableNumber', 'capacity', 'sectionId', 'sectionName', 'status', 'assignedWaiterId', 'assignedWaiterName', 'activeOrderId', 'reservationName', 'reservationPhone', 'reservationTime']) {
        if (req.body?.[k] !== undefined)
            patch[k] = req.body[k];
    }
    if (req.body?.sectionId !== undefined && req.body?.sectionName === undefined) {
        if (req.body.sectionId) {
            const sec = await col(COLLECTIONS.floorSections).findOne({ _id: String(req.body.sectionId), tenantId: actor.tenantId });
            patch.sectionName = sec?.name ? String(sec.name).trim() : null;
        }
        else {
            patch.sectionName = null;
        }
    }
    await col(COLLECTIONS.tables).updateOne({ _id: existing._id }, { $set: patch });
    const updated = toDto(await col(COLLECTIONS.tables).findOne({ _id: existing._id }));
    await recordAudit(actor, actor.tenantId, existing.branchId, 'TABLE_UPDATED', 'Table', String(existing._id), String(patch.tableNumber ?? existing.tableNumber ?? 'Table'));
    await recordAndBroadcast(actor.tenantId, existing.branchId, 'Table', String(existing._id), 1, 'TableUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
businessRouter.delete('/tables/:tableId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'tables.manage');
    const existing = await col(COLLECTIONS.tables).findOne({ _id: req.params.tableId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table not found.');
    await col(COLLECTIONS.tables).deleteOne({ _id: existing._id });
    await recordAudit(actor, actor.tenantId, existing.branchId, 'TABLE_DELETED', 'Table', String(existing._id), String(existing.tableNumber ?? 'Table'));
    await recordAndBroadcast(actor.tenantId, existing.branchId, 'Table', String(existing._id), 1, 'TableDeleted', 'orders', { id: req.params.tableId });
    sendOk(res, { deleted: true, id: req.params.tableId }, req);
}));
businessRouter.post('/tables/:tableId/assign', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.assign', 'tables.manage');
    const existing = await col(COLLECTIONS.tables).findOne({ _id: req.params.tableId, tenantId: actor.tenantId });
    if (!existing)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table not found.');
    const now = nowIso();
    const requestedStatus = req.body?.status ? String(req.body.status).toUpperCase() : null;
    if (requestedStatus === 'RESERVED') {
        const secName = existing.sectionId
            ? String((await col(COLLECTIONS.floorSections).findOne({ _id: String(existing.sectionId), tenantId: actor.tenantId }))?.name ?? '').trim() || existing.sectionName || null
            : existing.sectionName || null;
        const resDoc = buildReservationDoc({
            table: existing,
            body: req.body ?? {},
            source: 'STAFF',
            createdBy: actor.userId,
            createdByName: actor.fullName,
            sectionName: secName,
        });
        await assertNoReservationOverlap(actor.tenantId, String(existing._id), resDoc.startAt, resDoc.endAt);
        await col(COLLECTIONS.tableReservations).insertOne(resDoc);
        const tablePatch = {
            reservationName: resDoc.customerName,
            reservationPhone: resDoc.customerPhone,
            reservationTime: resDoc.slotLabel,
            reservationStartDate: resDoc.startDate,
            reservationEndDate: resDoc.endDate,
            reservationStartTime: resDoc.startTime,
            reservationEndTime: resDoc.endTime,
            updatedAt: now,
        };
        if (existing.status === 'AVAILABLE' && isReservationImminent(resDoc.startAt, resDoc.endAt)) {
            tablePatch.status = 'RESERVED';
        }
        await col(COLLECTIONS.tables).updateOne({ _id: existing._id }, { $set: tablePatch });
        const resDto = toReservationSummaryDto(resDoc);
        const updatedTable = toDto(await col(COLLECTIONS.tables).findOne({ _id: existing._id }));
        await recordAudit(actor, actor.tenantId, existing.branchId, 'RESERVATION_CREATED', 'Reservation', resDoc._id, `${existing.tableNumber} · ${resDoc.customerName} (${resDoc.slotLabel})`);
        await recordAndBroadcast(actor.tenantId, existing.branchId, 'Reservation', resDoc._id, 1, 'ReservationCreated', 'orders', resDto);
        await recordAndBroadcast(actor.tenantId, existing.branchId, 'Table', String(existing._id), 1, 'TableUpdated', 'orders', updatedTable);
        sendOk(res, { ...updatedTable, reservation: resDto }, req);
        return;
    }
    if (requestedStatus && ['AVAILABLE', 'CLEANING', 'OCCUPIED', 'BILL_REQUESTED'].includes(requestedStatus)) {
        const tablePatch = { status: requestedStatus, updatedAt: now };
        if (requestedStatus === 'AVAILABLE') {
            tablePatch.reservationName = null;
            tablePatch.reservationPhone = null;
            tablePatch.reservationTime = null;
            tablePatch.reservationStartDate = null;
            tablePatch.reservationEndDate = null;
            tablePatch.reservationStartTime = null;
            tablePatch.reservationEndTime = null;
        }
        if (req.body?.waiterId)
            tablePatch.assignedWaiterId = String(req.body.waiterId);
        if (req.body?.waiterName)
            tablePatch.assignedWaiterName = String(req.body.waiterName);
        await col(COLLECTIONS.tables).updateOne({ _id: existing._id }, { $set: tablePatch });
        const updated = toDto(await col(COLLECTIONS.tables).findOne({ _id: existing._id }));
        await recordAudit(actor, actor.tenantId, existing.branchId, 'TABLE_STATUS_UPDATED', 'Table', String(existing._id), `${existing.tableNumber} -> ${requestedStatus}`);
        await recordAndBroadcast(actor.tenantId, existing.branchId, 'Table', String(existing._id), 1, 'TableUpdated', 'orders', updated);
        sendOk(res, updated, req);
        return;
    }
    const waiterId = req.body?.waiterId ? String(req.body.waiterId) : actor.userId;
    const waiterName = req.body?.waiterName ? String(req.body.waiterName) : actor.fullName;
    await col(COLLECTIONS.tables).updateOne({ _id: existing._id }, { $set: { assignedWaiterId: waiterId, assignedWaiterName: waiterName, updatedAt: now } });
    const updated = toDto(await col(COLLECTIONS.tables).findOne({ _id: existing._id }));
    await recordAudit(actor, actor.tenantId, existing.branchId, 'TABLE_ASSIGNED', 'Table', String(existing._id), `${existing.tableNumber} -> ${waiterName}`);
    await recordAndBroadcast(actor.tenantId, existing.branchId, 'Table', String(existing._id), 1, 'TableUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
businessRouter.post('/tables/reservations/:reservationId/cancel', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.manage', 'tables.assign');
    const r = await col(COLLECTIONS.tableReservations).findOne({ _id: req.params.reservationId, tenantId: actor.tenantId });
    if (!r)
        throw ApiException.notFound('RESERVATION_NOT_FOUND', 'Reservation not found.');
    const now = nowIso();
    await col(COLLECTIONS.tableReservations).updateOne({ _id: r._id }, { $set: { status: 'CANCELLED', updatedAt: now } });
    if (r.tableId) {
        const tbl = await col(COLLECTIONS.tables).findOne({ _id: r.tableId, tenantId: actor.tenantId });
        if (tbl && tbl.status === 'RESERVED') {
            const remaining = await col(COLLECTIONS.tableReservations)
                .find({ tenantId: actor.tenantId, tableId: String(tbl._id), status: { $in: ['CONFIRMED', 'RESERVED'] } })
                .toArray();
            const hasOtherImminent = remaining.some((x) => {
                if (!isReservationUpcoming(x))
                    return false;
                const sAt = x.startAt || x.reservedFor;
                const eAt = x.endAt || (sAt ? new Date(new Date(sAt).getTime() + 90 * 60 * 1000).toISOString() : '');
                return Boolean(sAt && eAt && isReservationImminent(sAt, eAt));
            });
            if (!hasOtherImminent) {
                await col(COLLECTIONS.tables).updateOne({ _id: tbl._id }, {
                    $set: {
                        status: 'AVAILABLE',
                        reservationName: null,
                        reservationPhone: null,
                        reservationTime: null,
                        reservationStartDate: null,
                        reservationEndDate: null,
                        reservationStartTime: null,
                        reservationEndTime: null,
                        updatedAt: now,
                    },
                });
            }
        }
        const updatedTable = toDto(await col(COLLECTIONS.tables).findOne({ _id: r.tableId, tenantId: actor.tenantId }));
        if (updatedTable) {
            await recordAndBroadcast(actor.tenantId, r.branchId, 'Table', String(r.tableId), 1, 'TableUpdated', 'orders', updatedTable);
        }
    }
    await recordAudit(actor, actor.tenantId, r.branchId, 'RESERVATION_CANCELLED', 'Reservation', String(r._id), String(r.tableNumber ?? 'Reservation'));
    await recordAndBroadcast(actor.tenantId, r.branchId, 'Reservation', String(r._id), 1, 'ReservationUpdated', 'orders', { id: String(r._id), status: 'CANCELLED', tableId: r.tableId ?? null });
    sendOk(res, { cancelled: true }, req);
}));
businessRouter.post('/tables/reservations/:reservationId/seat', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.manage', 'tables.assign');
    const r = await col(COLLECTIONS.tableReservations).findOne({ _id: req.params.reservationId, tenantId: actor.tenantId });
    if (!r)
        throw ApiException.notFound('RESERVATION_NOT_FOUND', 'Reservation not found.');
    const now = nowIso();
    await col(COLLECTIONS.tableReservations).updateOne({ _id: r._id }, { $set: { status: 'SEATED', updatedAt: now } });
    if (r.tableId) {
        await col(COLLECTIONS.tables).updateOne({ _id: r.tableId, tenantId: actor.tenantId }, { $set: { status: 'OCCUPIED', updatedAt: now } });
        const updatedTable = toDto(await col(COLLECTIONS.tables).findOne({ _id: r.tableId, tenantId: actor.tenantId }));
        if (updatedTable) {
            await recordAndBroadcast(actor.tenantId, r.branchId, 'Table', String(r.tableId), 1, 'TableUpdated', 'orders', updatedTable);
        }
    }
    await recordAndBroadcast(actor.tenantId, r.branchId, 'Reservation', String(r._id), 1, 'ReservationUpdated', 'orders', { id: String(r._id), status: 'SEATED', tableId: r.tableId ?? null });
    await recordAudit(actor, actor.tenantId, r.branchId, 'RESERVATION_SEATED', 'Reservation', String(r._id), String(r.tableNumber ?? 'Reservation'));
    sendOk(res, { seated: true }, req);
}));
// Finance & Reports
async function financeSummary(tenantId, branchId) {
    const filter = { tenantId };
    if (branchId)
        filter.branchId = branchId;
    const [orders, invoices, payments, expenses, cashShifts, pos] = await Promise.all([
        col(COLLECTIONS.orders).find(filter).toArray(),
        col(COLLECTIONS.invoices).find(filter).toArray(),
        col(COLLECTIONS.payments).find(filter).toArray(),
        col(COLLECTIONS.expenses).find(filter).toArray(),
        col(COLLECTIONS.cashShifts).find(filter).toArray(),
        col(COLLECTIONS.purchaseOrders).find(filter).toArray(),
    ]);
    const validOrders = orders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'DRAFT');
    const paid = orders.filter((o) => o.status === 'PAID');
    const grossSalesMinor = validOrders.reduce((s, o) => s + Number(o.totals?.subtotalMinor ?? 0), 0);
    const discountMinor = validOrders.reduce((s, o) => s + Number(o.totals?.discountMinor ?? 0), 0);
    const netSalesMinor = Math.max(0, grossSalesMinor - discountMinor);
    const taxMinor = validOrders.reduce((s, o) => s + Number(o.totals?.taxMinor ?? 0), 0);
    const serviceChargeMinor = validOrders.reduce((s, o) => s + Number(o.totals?.serviceChargeMinor ?? 0), 0);
    const totalExpensesMinor = expenses.reduce((s, e) => s + Number(e.amountMinor ?? 0), 0);
    const billedTotalMinor = invoices.reduce((s, i) => s + Number(i.totalMinor ?? 0), 0);
    const pendingInvoiceBalanceMinor = invoices
        .filter((i) => i.status === 'ISSUED' || i.status === 'PARTIALLY_PAID')
        .reduce((s, i) => s + Math.max(0, Number(i.balanceMinor ?? (Number(i.totalMinor ?? 0) - Number(i.paidMinor ?? 0)))), 0);
    const billedOrderIds = new Set(invoices.map((i) => String(i.orderId)));
    const unbilledOrdersMinor = validOrders
        .filter((o) => !billedOrderIds.has(String(o._id)))
        .reduce((s, o) => s + Number(o.totals?.totalMinor ?? 0), 0);
    const receivedPoSpendMinor = pos
        .filter((p) => p.status === 'RECEIVED')
        .reduce((s, p) => s + Number(p.totalMinor ?? p.totalAmountMinor ?? 0), 0);
    const byMethod = {};
    let collectedPaymentsMinor = 0;
    for (const p of payments) {
        if (p.status !== 'CAPTURED')
            continue;
        const amt = Number(p.amountMinor ?? 0);
        collectedPaymentsMinor += amt;
        byMethod[p.method] = (byMethod[p.method] ?? 0) + amt;
    }
    const expenseCategoryBreakdown = {};
    for (const ex of expenses) {
        const k = String(ex.category || 'OTHER').toUpperCase();
        expenseCategoryBreakdown[k] = (expenseCategoryBreakdown[k] ?? 0) + Number(ex.amountMinor ?? 0);
    }
    const cashShiftSummary = {
        totalShifts: cashShifts.length,
        openShifts: cashShifts.filter((s) => s.status === 'OPEN').length,
        closedShifts: cashShifts.filter((s) => s.status === 'CLOSED').length,
        openingFloatMinor: cashShifts.reduce((s, x) => s + Number(x.openingFloatMinor ?? 0), 0),
        cashSalesMinor: cashShifts.reduce((s, x) => s + Number(x.cashSalesMinor ?? 0), 0),
        cashOutMinor: cashShifts.reduce((s, x) => s +
            (x.movements ?? [])
                .filter((m) => m.type === 'CASH_OUT' || m.type === 'SAFE_DROP')
                .reduce((a, m) => a + Number(m.amountMinor ?? 0), 0), 0),
        expectedCashMinor: cashShifts.reduce((s, x) => s + Number(x.expectedCashMinor ?? 0), 0),
        countedCashMinor: cashShifts.reduce((s, x) => s + Number(x.countedCashMinor ?? 0), 0),
        varianceMinor: cashShifts.reduce((s, x) => s + Number(x.varianceMinor ?? 0), 0),
    };
    return {
        grossSalesMinor,
        // Keys expected by Hotel Admin FinancePage
        discountsMinor: discountMinor,
        netSalesMinor,
        taxCollectedMinor: taxMinor,
        serviceChargeMinor,
        billedTotalMinor,
        pendingInvoiceBalanceMinor,
        unbilledOrdersMinor,
        grossCollectedPaymentsMinor: collectedPaymentsMinor,
        collectedPaymentsMinor,
        refundsMinor: 0,
        recordedExpensesMinor: totalExpensesMinor,
        receivedPoSpendMinor,
        operatingSurplusMinor: netSalesMinor - totalExpensesMinor,
        paymentMethodBreakdown: byMethod,
        expenseCategoryBreakdown,
        cashShiftSummary,
        // Existing keys preserved for compatibility
        taxMinor,
        discountMinor,
        totalRefundsMinor: 0,
        totalExpensesMinor,
        netRevenueMinor: netSalesMinor - totalExpensesMinor,
        paidOrdersCount: paid.length,
        paymentsByMethod: byMethod,
        currency: 'INR',
    };
}
businessRouter.get(['/reports/sales', '/finance/summary'], asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'finance.read');
    const bId = req.query.branchId ? resolveBranchId(actor, String(req.query.branchId)) : null;
    sendOk(res, await financeSummary(actor.tenantId, bId), req);
}));
businessRouter.get('/business/audit-logs', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'orders.read_all');
    if (actor.role !== ROLES.HOTEL_ADMIN) {
        throw ApiException.forbidden('ADMIN_ONLY', 'Audit logs are restricted to Hotel Admin only.');
    }
    const filter = { tenantId: actor.tenantId };
    if (req.query.branchId)
        filter.branchId = resolveBranchId(actor, String(req.query.branchId));
    const list = await col(COLLECTIONS.auditLogs).find(filter).sort({ createdAt: -1 }).limit(500).toArray();
    const normalized = list.map((d) => ({
        ...toDto(d),
        resourceType: d.resourceType || d.entityType || 'SYSTEM',
        resourceId: d.resourceId || d.entityId || '',
        actorEmail: d.actorEmail || 'system',
        actorRole: d.actorRole || 'SYSTEM',
    }));
    sendOk(res, normalized, req);
}));
// Coupons & Campaigns
businessRouter.get('/business/coupons', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage', 'orders.read_all');
    const list = await col(COLLECTIONS.promoCoupons).find({ tenantId: actor.tenantId }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/business/coupons', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage');
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        code: String(req.body?.code ?? '').trim().toUpperCase(),
        discountType: req.body?.discountType || 'PERCENT',
        value: Number(req.body?.value ?? 0),
        minOrderMinor: Number(req.body?.minOrderMinor ?? 0),
        active: req.body?.active !== false,
        usageCount: 0,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.promoCoupons).insertOne(doc);
    await recordAudit(actor, actor.tenantId, actor.branchId, 'COUPON_CREATED', 'Coupon', doc._id, doc.code);
    sendOk(res, toDto(doc), req);
}));
businessRouter.patch('/business/coupons/:couponId', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage');
    const c = await col(COLLECTIONS.promoCoupons).findOne({ _id: req.params.couponId, tenantId: actor.tenantId });
    if (!c)
        throw ApiException.notFound('COUPON_NOT_FOUND', 'Coupon not found.');
    const patch = { ...req.body, updatedAt: nowIso() };
    delete patch._id;
    delete patch.id;
    delete patch.tenantId;
    await col(COLLECTIONS.promoCoupons).updateOne({ _id: c._id }, { $set: patch });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'COUPON_UPDATED', 'Coupon', String(c._id), String(c.code ?? 'Coupon'));
    sendOk(res, toDto(await col(COLLECTIONS.promoCoupons).findOne({ _id: c._id })), req);
}));
businessRouter.delete('/business/coupons/:couponId', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage');
    await col(COLLECTIONS.promoCoupons).deleteOne({ _id: req.params.couponId, tenantId: actor.tenantId });
    await recordAudit(actor, actor.tenantId, actor.branchId, 'COUPON_DELETED', 'Coupon', String(req.params.couponId), 'Coupon deleted');
    sendOk(res, { deleted: true }, req);
}));
businessRouter.get('/business/campaigns', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage', 'orders.read_all');
    const list = await col(COLLECTIONS.campaigns).find({ tenantId: actor.tenantId }).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/business/campaigns', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'crm.manage', 'business.settings.manage');
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        name: String(req.body?.name ?? '').trim(),
        channel: req.body?.channel || 'WHATSAPP',
        message: String(req.body?.message ?? ''),
        audienceCount: Number(req.body?.audienceCount ?? 0),
        status: 'SENT',
        createdAt: nowIso(),
    };
    await col(COLLECTIONS.campaigns).insertOne(doc);
    await recordAudit(actor, actor.tenantId, actor.branchId, 'CAMPAIGN_SENT', 'Campaign', doc._id, doc.name || doc.channel);
    sendOk(res, toDto(doc), req);
}));
// Z-Report, Day Closes, GSTR-1
async function computeZReport(tenantId, branchId) {
    const filter = { tenantId };
    if (branchId)
        filter.branchId = branchId;
    const [orders, invoices, payments, refunds, expenses] = await Promise.all([
        col(COLLECTIONS.orders).find(filter).toArray(),
        col(COLLECTIONS.invoices).find(filter).toArray(),
        col(COLLECTIONS.payments).find(filter).toArray(),
        col(COLLECTIONS.refunds).find(filter).toArray(),
        col(COLLECTIONS.expenses).find(filter).toArray(),
    ]);
    const paid = orders.filter((o) => o.status === 'PAID');
    const grossSalesMinor = paid.reduce((s, o) => s + Number(o.totals?.totalMinor ?? 0), 0);
    const taxMinor = paid.reduce((s, o) => s + Number(o.totals?.taxMinor ?? 0), 0);
    const serviceChargeMinor = paid.reduce((s, o) => s + Number(o.totals?.serviceChargeMinor ?? 0), 0);
    const discountMinor = paid.reduce((s, o) => s + Number(o.totals?.discountMinor ?? 0), 0);
    const cgstMinor = Math.floor(taxMinor / 2);
    const sgstMinor = taxMinor - cgstMinor;
    let cashCollectedMinor = 0, upiCollectedMinor = 0, cardCollectedMinor = 0, otherCollectedMinor = 0;
    for (const p of payments) {
        if (p.status !== 'CAPTURED')
            continue;
        const amt = Number(p.amountMinor ?? 0);
        if (p.method === 'CASH')
            cashCollectedMinor += amt;
        else if (p.method === 'UPI')
            upiCollectedMinor += amt;
        else if (p.method === 'CARD')
            cardCollectedMinor += amt;
        else
            otherCollectedMinor += amt;
    }
    return {
        businessDate: istDateString(),
        branchId: branchId ?? 'ALL',
        grossSalesMinor,
        discountMinor,
        netSalesMinor: Math.max(0, grossSalesMinor - taxMinor),
        taxMinor,
        cgstMinor,
        sgstMinor,
        serviceChargeMinor,
        cashCollectedMinor,
        upiCollectedMinor,
        cardCollectedMinor,
        otherCollectedMinor,
        totalCollectedMinor: cashCollectedMinor + upiCollectedMinor + cardCollectedMinor + otherCollectedMinor,
        refundsMinor: refunds.reduce((s, r) => s + Number(r.amountMinor ?? 0), 0),
        expensesMinor: expenses.reduce((s, e) => s + Number(e.amountMinor ?? 0), 0),
        varianceMinor: 0,
        ordersCount: paid.length,
        cancelledCount: orders.filter((o) => o.status === 'CANCELLED').length,
        invoicesCount: invoices.length,
        currency: 'INR',
    };
}
businessRouter.get('/reports/z-report', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'reports.read', 'finance.read', 'reports.shift.read');
    const bId = req.query.branchId ? resolveBranchId(actor, String(req.query.branchId)) : null;
    sendOk(res, await computeZReport(actor.tenantId, bId), req);
}));
businessRouter.get('/reports/day-closes', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'reports.read', 'finance.read', 'reports.shift.read');
    const filter = { tenantId: actor.tenantId };
    if (req.query.branchId)
        filter.branchId = resolveBranchId(actor, String(req.query.branchId));
    const list = await col(COLLECTIONS.dayCloseRecords).find(filter).sort({ closedAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
businessRouter.post('/reports/z-report/close', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'reports.read', 'finance.read');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const report = await computeZReport(actor.tenantId, branchId);
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        ...report,
        branchId,
        closedBy: actor.fullName,
        closedAt: nowIso(),
    };
    await col(COLLECTIONS.dayCloseRecords).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
businessRouter.get('/reports/gstr1', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'reports.read', 'finance.read');
    const bId = req.query.branchId ? resolveBranchId(actor, String(req.query.branchId)) : null;
    const filter = { tenantId: actor.tenantId, status: 'PAID' };
    if (bId)
        filter.branchId = bId;
    const [settings, orders] = await Promise.all([
        col(COLLECTIONS.hotels).findOne({ tenantId: actor.tenantId }),
        col(COLLECTIONS.orders).find(filter).toArray(),
    ]);
    const slabMap = new Map();
    for (const o of orders) {
        for (const item of o.items || []) {
            const rateBps = Number(item.taxRateBps ?? 500);
            const gross = (Number(item.unitPriceMinor ?? 0) + Number(item.modifierTotalMinor ?? 0)) * Number(item.quantity ?? 0);
            const tax = applyBasisPoints(gross, rateBps);
            const cur = slabMap.get(rateBps) ?? { orderCount: 0, taxableMinor: 0, taxMinor: 0 };
            cur.orderCount += 1;
            cur.taxableMinor += gross;
            cur.taxMinor += tax;
            slabMap.set(rateBps, cur);
        }
    }
    const slabs = Array.from(slabMap.entries()).map(([rateBps, s]) => {
        const cgst = Math.floor(s.taxMinor / 2);
        const sgst = s.taxMinor - cgst;
        return {
            rateBps,
            ratePercent: rateBps / 100,
            orderCount: s.orderCount,
            taxableMinor: s.taxableMinor,
            cgstMinor: cgst,
            sgstMinor: sgst,
            totalTaxMinor: s.taxMinor,
            grossInclusiveMinor: s.taxableMinor + s.taxMinor,
        };
    });
    const totalTaxableMinor = slabs.reduce((a, b) => a + b.taxableMinor, 0);
    const totalTaxMinor = slabs.reduce((a, b) => a + b.totalTaxMinor, 0);
    const totalCgstMinor = Math.floor(totalTaxMinor / 2);
    sendOk(res, {
        gstin: settings?.gstin || '',
        legalName: settings?.legalName || settings?.businessName || '',
        orderCount: orders.length,
        totalTaxableMinor,
        totalCgstMinor,
        totalSgstMinor: totalTaxMinor - totalCgstMinor,
        totalTaxMinor,
        slabs,
        currency: 'INR',
    }, req);
}));
//# sourceMappingURL=businessRoutes.js.map