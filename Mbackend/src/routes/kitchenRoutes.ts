import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { nowIso } from '../common/moneyMath.js';
import { enrichDocsWithTableSection } from '../common/tableDisplay.js';
import { ROLES } from '../security/permissions.js';
import { requireAnyTenantPermission, resolveBranchId } from '../security/tenantGuard.js';
import { recordAndBroadcast } from '../services/outboxService.js';

export const kitchenRouter = Router();

kitchenRouter.get(
  '/tickets',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.tickets.read_station',
      'kitchen.read',
      'orders.read_kitchen_status'
    );
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const station = req.query.station ? String(req.query.station).trim() : null;

    const filter: Record<string, any> = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
      filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    if (station && station.toUpperCase() !== 'ALL') {
      filter.station = station;
    }
    const list = await col(COLLECTIONS.kitchenTickets)
      .find(filter)
      .sort({ createdAt: 1 })
      .limit(500)
      .toArray();
    const enriched = await enrichDocsWithTableSection(actor.tenantId!, list);
    sendOk(res, toDtoList(enriched), req);
  })
);

kitchenRouter.get(
  '/stations',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.tickets.read_station',
      'kitchen.read',
      'orders.read_kitchen_status'
    );
    const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
    const list = await col(COLLECTIONS.kitchenStations)
      .find({ tenantId: actor.tenantId, branchId })
      .toArray();
    sendOk(res, toDtoList(list), req);
  })
);

kitchenRouter.patch(
  '/stations/:stationId',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.station.manage_limited',
      'kitchen.read',
      'branches.manage'
    );
    const station = await col(COLLECTIONS.kitchenStations).findOne({
      _id: String(req.params.stationId),
      tenantId: actor.tenantId,
    });
    if (!station) throw ApiException.notFound('STATION_NOT_FOUND', 'Kitchen station not found.');
    resolveBranchId(actor, station.branchId);
    const targetPrepMinutes = Math.max(1, Math.min(240, Number(req.body?.targetPrepMinutes ?? station.targetPrepMinutes ?? 15)));
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : Boolean(station.active);
    await col(COLLECTIONS.kitchenStations).updateOne(
      { _id: station._id },
      { $set: { targetPrepMinutes, active, updatedAt: nowIso() } }
    );
    const updated = await col(COLLECTIONS.kitchenStations).findOne({ _id: station._id });
    sendOk(res, toDto(updated), req);
  })
);

async function syncOrderStatusFromTickets(tenantId: string, orderId?: string | null) {
  if (!orderId) return;
  const order = await col(COLLECTIONS.orders).findOne({ _id: orderId, tenantId });
  if (!order || ['PAID', 'BILLED', 'CANCELLED', 'BILL_REQUESTED'].includes(order.status)) return;
  const tickets = await col(COLLECTIONS.kitchenTickets).find({ tenantId, orderId }).toArray();
  const active = tickets.filter((t) => t.status !== 'CANCELLED');
  if (active.length === 0) return;

  let nextStatus = order.status;
  if (active.every((t) => t.status === 'COMPLETED' || t.status === 'SERVED')) {
    nextStatus = 'SERVED';
  } else if (active.every((t) => ['READY', 'COMPLETED', 'SERVED'].includes(t.status))) {
    nextStatus = 'READY';
  } else if (active.some((t) => ['IN_PROGRESS', 'READY', 'COMPLETED', 'SERVED'].includes(t.status))) {
    nextStatus = 'IN_KITCHEN';
  }

  // Keep order line kitchenStatus in sync with ticket/item updates so other panels never show stale PENDING items
  const lineStatusMap = new Map<string, 'PENDING' | 'IN_PROGRESS' | 'READY'>();
  for (const t of active) {
    const tStatus = String(t.status ?? '');
    const tItems = Array.isArray(t.items) ? t.items : [];
    for (const ti of tItems) {
      if (!ti?.lineId) continue;
      if (['READY', 'COMPLETED', 'SERVED'].includes(tStatus) || ti.status === 'READY') {
        lineStatusMap.set(String(ti.lineId), 'READY');
      } else if (tStatus === 'IN_PROGRESS' || ti.status === 'IN_PROGRESS') {
        lineStatusMap.set(String(ti.lineId), 'IN_PROGRESS');
      } else {
        lineStatusMap.set(String(ti.lineId), 'PENDING');
      }
    }
  }
  const existingItems = Array.isArray(order.items) ? order.items : [];
  let itemsChanged = false;
  const syncedItems = existingItems.map((it: any) => {
    const nextItemStatus = lineStatusMap.get(String(it.lineId));
    if (nextItemStatus && it.kitchenStatus !== nextItemStatus) {
      itemsChanged = true;
      return { ...it, kitchenStatus: nextItemStatus };
    }
    return it;
  });

  if (nextStatus !== order.status || itemsChanged) {
    await col(COLLECTIONS.orders).updateOne(
      { _id: order._id },
      { $set: { status: nextStatus, items: syncedItems, updatedAt: nowIso() }, $inc: { version: 1 } }
    );
    const updatedOrder = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    if (updatedOrder) {
      await recordAndBroadcast(
        tenantId,
        updatedOrder.branchId,
        'Order',
        String(updatedOrder._id),
        Number(updatedOrder.version ?? 1),
        'OrderStatusUpdated',
        'orders',
        toDto(updatedOrder)!
      );
    }
  }
}

function getTicketItems(ticket: any): any[] {
  return Array.isArray(ticket.items) ? ticket.items : Array.isArray(ticket.lines) ? ticket.lines : [];
}

kitchenRouter.post(
  '/tickets/:ticketId/start',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.ticket.start',
      'kitchen.read',
      'orders.update_status'
    );
    const ticket = await col(COLLECTIONS.kitchenTickets).findOne({
      _id: String(req.params.ticketId),
      tenantId: actor.tenantId,
    });
    if (!ticket) throw ApiException.notFound('TICKET_NOT_FOUND', 'Kitchen ticket not found.');
    resolveBranchId(actor, ticket.branchId);
    const now = nowIso();
    const items = getTicketItems(ticket).map((l: any) =>
      l.status === 'PENDING' ? { ...l, status: 'IN_PROGRESS' } : l
    );
    await col(COLLECTIONS.kitchenTickets).updateOne(
      { _id: ticket._id },
      { $set: { status: 'IN_PROGRESS', startedAt: ticket.startedAt || now, items, updatedAt: now } }
    );
    await syncOrderStatusFromTickets(actor.tenantId!, ticket.orderId);
    const updated = await col(COLLECTIONS.kitchenTickets).findOne({ _id: ticket._id });
    await recordAndBroadcast(actor.tenantId, ticket.branchId, 'KITCHEN_TICKET', String(ticket._id), 1, 'KitchenTicketStarted', 'kitchen', {
      ticketNumber: ticket.ticketNumber,
      orderId: ticket.orderId ?? null,
      tableId: ticket.tableId ?? null,
      status: 'IN_PROGRESS',
    });
    sendOk(res, toDto(updated), req);
  })
);

kitchenRouter.post(
  '/items/:ticketId/:lineId/ready',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.item.ready',
      'kitchen.read',
      'orders.update_status'
    );
    const ticket = await col(COLLECTIONS.kitchenTickets).findOne({
      _id: String(req.params.ticketId),
      tenantId: actor.tenantId,
    });
    if (!ticket) throw ApiException.notFound('TICKET_NOT_FOUND', 'Kitchen ticket not found.');
    resolveBranchId(actor, ticket.branchId);
    let found = false;
    const items = getTicketItems(ticket).map((l: any) => {
      if (l.lineId === req.params.lineId) {
        found = true;
        return { ...l, status: 'READY' };
      }
      return l;
    });
    if (!found) throw ApiException.notFound('TICKET_ITEM_NOT_FOUND', 'Kitchen item line not found.');
    const allReady = items.filter((l: any) => l.status !== 'CANCELLED').every((l: any) => l.status === 'READY');
    const now = nowIso();
    const nextStatus = allReady ? 'READY' : 'IN_PROGRESS';
    await col(COLLECTIONS.kitchenTickets).updateOne(
      { _id: ticket._id },
      { $set: { status: nextStatus, items, updatedAt: now } }
    );
    await syncOrderStatusFromTickets(actor.tenantId!, ticket.orderId);
    const updated = await col(COLLECTIONS.kitchenTickets).findOne({ _id: ticket._id });
    await recordAndBroadcast(actor.tenantId, ticket.branchId, 'KITCHEN_TICKET', String(ticket._id), 1, 'KitchenItemReady', 'orders', {
      ticketNumber: ticket.ticketNumber,
      orderId: ticket.orderId ?? null,
      tableId: ticket.tableId ?? null,
      lineId: req.params.lineId,
      allReady,
    });
    sendOk(res, toDto(updated), req);
  })
);

kitchenRouter.post(
  '/tickets/:ticketId/complete',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.ticket.complete',
      'kitchen.read',
      'orders.update_status'
    );
    const ticket = await col(COLLECTIONS.kitchenTickets).findOne({
      _id: String(req.params.ticketId),
      tenantId: actor.tenantId,
    });
    if (!ticket) throw ApiException.notFound('TICKET_NOT_FOUND', 'Kitchen ticket not found.');
    resolveBranchId(actor, ticket.branchId);
    const now = nowIso();
    const items = getTicketItems(ticket).map((l: any) =>
      l.status === 'CANCELLED' ? l : { ...l, status: 'READY' }
    );
    await col(COLLECTIONS.kitchenTickets).updateOne(
      { _id: ticket._id },
      { $set: { status: 'COMPLETED', completedAt: now, items, updatedAt: now } }
    );
    await syncOrderStatusFromTickets(actor.tenantId!, ticket.orderId);
    const updated = await col(COLLECTIONS.kitchenTickets).findOne({ _id: ticket._id });
    await recordAndBroadcast(actor.tenantId, ticket.branchId, 'KITCHEN_TICKET', String(ticket._id), 1, 'KitchenTicketCompleted', 'orders', {
      ticketNumber: ticket.ticketNumber,
      orderNumber: ticket.orderNumber,
      orderId: ticket.orderId ?? null,
      tableId: ticket.tableId ?? null,
    });
    sendOk(res, toDto(updated), req);
  })
);

kitchenRouter.post(
  '/tickets/:ticketId/recall',
  asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(
      req,
      'kitchen.ticket.recall',
      'kitchen.read',
      'orders.update_status'
    );
    const ticket = await col(COLLECTIONS.kitchenTickets).findOne({
      _id: String(req.params.ticketId),
      tenantId: actor.tenantId,
    });
    if (!ticket) throw ApiException.notFound('TICKET_NOT_FOUND', 'Kitchen ticket not found.');
    resolveBranchId(actor, ticket.branchId);
    const now = nowIso();
    const items = getTicketItems(ticket).map((l: any) =>
      l.status === 'CANCELLED' ? l : { ...l, status: 'IN_PROGRESS' }
    );
    await col(COLLECTIONS.kitchenTickets).updateOne(
      { _id: ticket._id },
      { $set: { status: 'IN_PROGRESS', completedAt: null, items, updatedAt: now } }
    );
    await syncOrderStatusFromTickets(actor.tenantId!, ticket.orderId);
    const updated = await col(COLLECTIONS.kitchenTickets).findOne({ _id: ticket._id });
    await recordAndBroadcast(actor.tenantId, ticket.branchId, 'KITCHEN_TICKET', String(ticket._id), 1, 'KitchenTicketRecalled', 'kitchen', {
      ticketNumber: ticket.ticketNumber,
      orderId: ticket.orderId ?? null,
      tableId: ticket.tableId ?? null,
      status: 'IN_PROGRESS',
    });
    sendOk(res, toDto(updated), req);
  })
);
