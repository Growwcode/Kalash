import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { ROLES, type TenantPrincipal } from '../security/permissions.js';
import { requireAnyTenantPermission, resolveBranchId } from '../security/tenantGuard.js';
import { buildOrderItemSnapshot, calculateTotals } from '../services/pricingEngine.js';
import { nextSequence } from '../services/sequenceService.js';
import { executeIdempotent } from '../services/idempotencyService.js';
import { recordAndBroadcast } from '../services/outboxService.js';
import { recordAudit } from '../services/auditService.js';

export const orderRouter = Router();

async function createKotTicketsForLines(order: any, lines: any[], actor: TenantPrincipal) {
  if (!lines || lines.length === 0) return [];
  const byStation = new Map<string, any[]>();
  for (const line of lines) {
    if (line.kitchenStatus === 'CANCELLED') continue;
    const st = line.station || 'HOT_KITCHEN';
    const arr = byStation.get(st) ?? [];
    arr.push(line);
    byStation.set(st, arr);
  }
  const created: any[] = [];
  const now = nowIso();
  for (const [station, stLines] of byStation.entries()) {
    const seq = await nextSequence(`KOT:${order.tenantId}:${order.branchId}`, async () =>
      col(COLLECTIONS.kitchenTickets).countDocuments({ tenantId: order.tenantId, branchId: order.branchId })
    );
    const ticket = {
      _id: newId(),
      tenantId: order.tenantId,
      branchId: order.branchId,
      orderId: String(order._id),
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      tableId: order.tableId ?? null,
      tableNumber: order.tableNumber ?? null,
      customerName: order.customerName ?? null,
      station,
      ticketNumber: `KOT-${String(seq).padStart(4, '0')}`,
      revision: Number(order.revision ?? 1),
      priority: 'NORMAL',
      targetPrepMinutes: 15,
      status: 'PENDING',
      items: stLines.map((l) => ({
        lineId: l.lineId,
        menuItemId: l.menuItemId,
        name: l.nameSnapshot,
        variantName: l.variantName ?? null,
        modifiers: (l.modifiers || []).map((m: any) => m.name),
        quantity: l.quantity,
        notes: l.notes ?? null,
        status: 'PENDING',
      })),
      createdBy: actor.fullName,
      createdAt: now,
      updatedAt: now,
    };
    await col(COLLECTIONS.kitchenTickets).insertOne(ticket);
    created.push(ticket);
    await recordAndBroadcast(
      order.tenantId,
      order.branchId,
      'KitchenTicket',
      ticket._id,
      1,
      'KitchenTicketCreated',
      'kitchen',
      toDto(ticket)!
    );
  }
  return created;
}

async function freeTableIfNoActiveOrders(tenantId: string, tableId?: string | null, excludeOrderId?: string) {
  if (!tableId) return;
  const remaining = await col(COLLECTIONS.orders).countDocuments({
    tenantId,
    tableId,
    status: { $nin: ['PAID', 'CANCELLED', 'HOLD', 'DRAFT'] },
    ...(excludeOrderId ? { _id: { $ne: excludeOrderId } } : {}),
  });
  if (remaining === 0) {
    await col(COLLECTIONS.tables).updateOne(
      { _id: tableId, tenantId },
      { $set: { status: 'AVAILABLE', activeOrderId: null, updatedAt: nowIso() } }
    );
  }
}

async function buildSnapshots(tenantId: string, rawItems: any[], orderType: string) {
  const snapshots: any[] = [];
  for (const line of rawItems || []) {
    const item = await col(COLLECTIONS.menuItems).findOne({ _id: line.menuItemId, tenantId });
    if (!item) throw ApiException.badRequest('ITEM_NOT_FOUND', `Menu item ${line.menuItemId} not found.`);
    snapshots.push(buildOrderItemSnapshot(item, line, orderType));
  }
  return snapshots;
}

// Create Order
orderRouter.post('/orders', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.read_all');
  const idemKey = req.header('Idempotency-Key');
  const result = await executeIdempotent(actor.tenantId, 'CREATE_ORDER', idemKey, async () => {
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const branch = await col(COLLECTIONS.branches).findOne({ _id: branchId, tenantId: actor.tenantId });
    const orderType = String(req.body?.orderType ?? 'DINE_IN');
    const items = await buildSnapshots(actor.tenantId!, req.body?.items || [], orderType);
    const discountPercent = Number(req.body?.discountPercent ?? 0);
    const extraDiscountMinor = Number(req.body?.extraDiscountMinor ?? 0);
    const complimentary = Boolean(req.body?.complimentary);
    const totals = complimentary
      ? { ...calculateTotals(items, branch, orderType, 100, 0), discountMinor: calculateTotals(items, branch, orderType, 0, 0).subtotalMinor }
      : calculateTotals(items, branch, orderType, discountPercent, extraDiscountMinor);

    const status = req.body?.status
      ? String(req.body.status)
      : req.body?.hold
        ? 'HOLD'
        : req.body?.sendToKitchen === false
          ? 'DRAFT'
          : 'IN_KITCHEN';

    const seq = await nextSequence(`ORD:${actor.tenantId}:${branchId}`, async () =>
      col(COLLECTIONS.orders).countDocuments({ tenantId: actor.tenantId, branchId })
    );
    const table = req.body?.tableId
      ? await col(COLLECTIONS.tables).findOne({ _id: req.body.tableId, tenantId: actor.tenantId })
      : null;
    const chairNumbers: number[] = Array.isArray(req.body?.chairNumbers)
      ? [...new Set(req.body.chairNumbers.map(Number).filter((n: number) => Number.isInteger(n) && n > 0))].sort((a: any, b: any) => a - b) as number[]
      : [];

    // Guard against double-booking occupied tables or chairs on live orders
    if (table && !['HOLD', 'DRAFT', 'CANCELLED'].includes(status)) {
      const cap = Math.max(1, Number(table.capacity ?? 4));
      for (const c of chairNumbers) {
        if (c > cap) {
          throw ApiException.badRequest('INVALID_CHAIR_SELECTION', `Chair numbers for Table ${table.tableNumber} must be between 1 and ${cap}.`);
        }
      }
      const activeOnTable = await col(COLLECTIONS.orders).find({
        tenantId: actor.tenantId,
        branchId,
        tableId: String(table._id),
        status: { $nin: ['PAID', 'CANCELLED', 'HOLD', 'DRAFT'] },
      }).toArray();
      if (activeOnTable.length > 0) {
        const hasFullOrder = activeOnTable.some((o) => !Array.isArray(o.chairNumbers) || o.chairNumbers.length === 0);
        if (hasFullOrder) {
          throw ApiException.conflict('TABLE_OCCUPIED', `Table ${table.tableNumber} is already occupied as a full table.`);
        }
        if (chairNumbers.length === 0) {
          throw ApiException.conflict('TABLE_PARTIALLY_OCCUPIED', `Some chairs on Table ${table.tableNumber} already have active orders.`);
        }
        const occupied = new Set<number>();
        for (const o of activeOnTable) {
          for (const c of o.chairNumbers || []) occupied.add(Number(c));
        }
        const conflicts = chairNumbers.filter((c) => occupied.has(c));
        if (conflicts.length > 0) {
          throw ApiException.conflict('CHAIRS_ALREADY_OCCUPIED', `Chair(s) ${conflicts.map((c) => `C${c}`).join(', ')} already have an active order.`);
        }
      }
    }
    const now = nowIso();
    const order = {
      _id: newId(),
      tenantId: actor.tenantId,
      branchId,
      orderNumber: `ORD-${String(seq).padStart(4, '0')}`,
      orderType,
      tableId: table ? String(table._id) : null,
      tableNumber: table?.tableNumber ?? req.body?.tableNumber ?? null,
      chairNumbers,
      customerId: req.body?.customerId ?? null,
      customerName: req.body?.customerName ?? null,
      customerPhone: req.body?.customerPhone ?? null,
      deliveryAddress: req.body?.deliveryAddress ?? null,
      assignedWaiterId: req.body?.assignedWaiterId ?? null,
      assignedWaiterName: req.body?.assignedWaiterName ?? null,
      paxCount: Number(req.body?.paxCount ?? 2),
      orderNote: req.body?.orderNote ?? req.body?.notes ?? '',
      complimentary,
      discountReason: req.body?.discountReason ?? '',
      appliedCoupon: req.body?.appliedCoupon ?? null,
      loyaltyApplied: Boolean(req.body?.loyaltyApplied),
      sendFeedbackSms: Boolean(req.body?.sendFeedbackSms),
      status,
      items,
      totals,
      kotCount: 0,
      createdBy: actor.userId,
      createdByName: actor.fullName,
      sourceDeviceId: req.header('X-Device-Id') || 'web',
      revision: 1,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    await col(COLLECTIONS.orders).insertOne(order);
    if (table && !['HOLD', 'DRAFT', 'CANCELLED'].includes(status)) {
      await col(COLLECTIONS.tables).updateOne(
        { _id: table._id },
        { $set: { status: 'OCCUPIED', activeOrderId: order._id, updatedAt: now } }
      );
    }
    if (status === 'IN_KITCHEN' || req.body?.sendToKitchen === true) {
      const kots = await createKotTicketsForLines(order, items, actor);
      if (kots.length > 0) {
        await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
        order.kotCount = kots.length;
      }
    }
    await recordAndBroadcast(actor.tenantId, branchId, 'Order', order._id, 1, 'OrderCreated', 'orders', toDto(order)!);
    return toDto(order);
  });
  sendOk(res, result, req);
}));

// Update Order
orderRouter.put('/orders/:orderId', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.add_items', 'orders.update_status');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
  const orderType = String(req.body?.orderType ?? order.orderType);
  const items = Array.isArray(req.body?.items)
    ? await buildSnapshots(actor.tenantId!, req.body.items, orderType)
    : order.items || [];
  const totals = calculateTotals(items, branch, orderType, Number(req.body?.discountPercent ?? 0), Number(req.body?.extraDiscountMinor ?? 0));
  const now = nowIso();
  const patch: Record<string, any> = {
    orderType,
    items,
    totals,
    updatedAt: now,
  };
  for (const k of ['tableId', 'tableNumber', 'chairNumbers', 'customerName', 'customerPhone', 'deliveryAddress', 'paxCount', 'orderNote', 'assignedWaiterId', 'assignedWaiterName', 'discountReason', 'complimentary', 'status']) {
    if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  }
  await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: patch, $inc: { revision: 1, version: 1 } });
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderUpdated', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Delete Hold Order
orderRouter.delete('/orders/:orderId/hold', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.create');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  await col(COLLECTIONS.orders).deleteOne({ _id: order._id });
  sendOk(res, { deleted: true, id: req.params.orderId }, req);
}));

// Discard Order
orderRouter.post('/orders/:orderId/discard', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.update_status', 'orders.create');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const now = nowIso();
  const reason = String(req.body?.reason ?? 'Discarded');
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { status: 'CANCELLED', cancelReason: reason, updatedAt: now }, $inc: { version: 1 } }
  );
  await col(COLLECTIONS.kitchenTickets).updateMany(
    { tenantId: actor.tenantId, orderId: String(order._id) },
    { $set: { status: 'CANCELLED', updatedAt: now } }
  );
  await freeTableIfNoActiveOrders(actor.tenantId!, order.tableId, String(order._id));
  await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_DISCARDED', 'Order', String(order._id), reason);
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderCancelled', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Cancel single line item
orderRouter.post('/orders/:orderId/items/:lineId/cancel', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.update_status', 'orders.request_cancel');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const cancelQty = req.body?.quantity ? Number(req.body.quantity) : null;
  const items: any[] = [];
  for (const line of order.items || []) {
    if (line.lineId !== req.params.lineId) {
      items.push(line);
      continue;
    }
    if (cancelQty && cancelQty > 0 && cancelQty < Number(line.quantity)) {
      items.push({ ...line, quantity: Number(line.quantity) - cancelQty });
    } else {
      items.push({ ...line, kitchenStatus: 'CANCELLED' });
    }
  }
  const activeLines = items.filter((l) => l.kitchenStatus !== 'CANCELLED');
  const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
  const totals = calculateTotals(items, branch, order.orderType, 0, 0);
  const nextStatus = activeLines.length === 0 ? 'CANCELLED' : order.status;
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { items, totals, status: nextStatus, updatedAt: now }, $inc: { revision: 1, version: 1 } }
  );
  if (nextStatus === 'CANCELLED') {
    await col(COLLECTIONS.kitchenTickets).updateMany(
      { tenantId: actor.tenantId, orderId: String(order._id) },
      { $set: { status: 'CANCELLED', updatedAt: now } }
    );
    await freeTableIfNoActiveOrders(actor.tenantId!, order.tableId, String(order._id));
  }
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderUpdated', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Confirm / Accept to kitchen
orderRouter.post(['/orders/:orderId/confirm', '/orders/:orderId/accept-to-kitchen'], asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.update_status', 'tables.assign');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { status: 'IN_KITCHEN', updatedAt: now }, $inc: { version: 1 } }
  );
  const kots = await createKotTicketsForLines(order, order.items || [], actor);
  if (kots.length > 0) {
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
  }
  if (order.tableId) {
    await col(COLLECTIONS.tables).updateOne(
      { _id: order.tableId, tenantId: actor.tenantId },
      { $set: { status: 'OCCUPIED', activeOrderId: String(order._id), updatedAt: now } }
    );
  }
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderConfirmed', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Add items to existing order
orderRouter.post('/orders/:orderId/items', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.add_items', 'orders.create');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const newLines = await buildSnapshots(actor.tenantId!, req.body?.items || [req.body], order.orderType);
  const items = [...(order.items || []), ...newLines];
  const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
  const totals = calculateTotals(items, branch, order.orderType, Number(req.body?.discountPercent ?? 0), 0);
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { items, totals, status: 'IN_KITCHEN', updatedAt: now }, $inc: { revision: 1, version: 1 } }
  );
  if (req.body?.sendToKitchen !== false) {
    const kots = await createKotTicketsForLines(order, newLines, actor);
    if (kots.length > 0) await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
  }
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderItemsAdded', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Trigger KOT
orderRouter.post('/orders/:orderId/kot', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.add_items', 'orders.update_status');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const kots = await createKotTicketsForLines(order, order.items || [], actor);
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { status: 'IN_KITCHEN', updatedAt: nowIso() }, $inc: { kotCount: kots.length, version: 1 } }
  );
  sendOk(res, { order: toDto(await col(COLLECTIONS.orders).findOne({ _id: order._id })), tickets: toDtoList(kots) }, req);
}));

// Move items between orders
orderRouter.post('/orders/:orderId/move-items', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.transfer_limited', 'orders.update_status');
  const src = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  const dst = await col(COLLECTIONS.orders).findOne({ _id: String(req.body?.targetOrderId ?? ''), tenantId: actor.tenantId });
  if (!src || !dst) throw ApiException.notFound('ORDER_NOT_FOUND', 'Source or target order not found.');
  const lineIds = new Set<string>(req.body?.lineIds || []);
  const moved = (src.items || []).filter((l: any) => lineIds.has(l.lineId));
  const kept = (src.items || []).filter((l: any) => !lineIds.has(l.lineId));
  const branch = await col(COLLECTIONS.branches).findOne({ _id: src.branchId, tenantId: actor.tenantId });
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: src._id },
    { $set: { items: kept, totals: calculateTotals(kept, branch, src.orderType), updatedAt: now }, $inc: { version: 1 } }
  );
  const dstItems = [...(dst.items || []), ...moved];
  await col(COLLECTIONS.orders).updateOne(
    { _id: dst._id },
    { $set: { items: dstItems, totals: calculateTotals(dstItems, branch, dst.orderType), updatedAt: now }, $inc: { version: 1 } }
  );
  sendOk(res, { movedCount: moved.length }, req);
}));

// Live / active orders
orderRouter.get(['/orders/live', '/orders/active'], asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
  const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
  const allBranches = req.query.allBranches === 'true';
  const filter: Record<string, any> = {
    tenantId: actor.tenantId,
    status: { $nin: ['PAID', 'CANCELLED'] },
  };
  if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
    filter.branchId = resolveBranchId(actor, branchIdParam);
  }
  const list = await col(COLLECTIONS.orders).find(filter).sort({ createdAt: -1 }).toArray();
  sendOk(res, toDtoList(list), req);
}));

// All orders
orderRouter.get('/orders', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
  const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
  const allBranches = req.query.allBranches === 'true';
  const filter: Record<string, any> = { tenantId: actor.tenantId };
  if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
    filter.branchId = resolveBranchId(actor, branchIdParam);
  }
  const list = await col(COLLECTIONS.orders).find(filter).sort({ createdAt: -1 }).limit(500).toArray();
  sendOk(res, toDtoList(list), req);
}));

// Assigned orders (waiter)
orderRouter.get('/orders/assigned', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.read_assigned', 'orders.read_branch');
  const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
  const list = await col(COLLECTIONS.orders)
    .find({
      tenantId: actor.tenantId,
      branchId,
      status: { $nin: ['PAID', 'CANCELLED'] },
    })
    .sort({ createdAt: -1 })
    .toArray();
  sendOk(res, toDtoList(list), req);
}));

// Order detail
orderRouter.get('/orders/:orderId', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  sendOk(res, toDto(order), req);
}));

// Update status
orderRouter.patch('/orders/:orderId/status', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.update_status', 'orders.create', 'orders.request_bill');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const status = String(req.body?.status ?? order.status);
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { status, updatedAt: now }, $inc: { version: 1 } }
  );
  if (status === 'PAID' || status === 'CANCELLED') {
    await freeTableIfNoActiveOrders(actor.tenantId!, order.tableId, String(order._id));
  }
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderStatusUpdated', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Bill request
orderRouter.post('/orders/:orderId/bill-requests', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.request_bill', 'orders.update_status', 'billing.create');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { status: 'BILL_REQUESTED', updatedAt: now }, $inc: { version: 1 } }
  );
  if (order.tableId) {
    await col(COLLECTIONS.tables).updateOne(
      { _id: order.tableId, tenantId: actor.tenantId },
      { $set: { status: 'BILL_REQUESTED', updatedAt: now } }
    );
  }
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'BillRequested', 'orders', toDto(updated)!);
  sendOk(res, toDto(updated), req);
}));

// Cancel request -> Approval queue
orderRouter.post('/orders/:orderId/cancel-requests', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.request_cancel', 'orders.discard');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const doc = {
    _id: newId(),
    tenantId: actor.tenantId,
    branchId: order.branchId,
    requestType: 'ORDER_CANCEL',
    referenceId: String(order._id),
    referenceLabel: order.orderNumber,
    amountMinor: Number(order.totals?.totalMinor ?? 0),
    reason: String(req.body?.reason ?? 'Cancellation requested'),
    requestedBy: actor.fullName,
    status: 'PENDING',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await col(COLLECTIONS.approvalRequests).insertOne(doc);
  sendOk(res, toDto(doc), req);
}));

// Transfer table
orderRouter.post('/orders/:orderId/transfer-table', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'orders.transfer_limited', 'tables.manage', 'orders.update_status');
  const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
  if (!order) throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
  const newTable = await col(COLLECTIONS.tables).findOne({
    _id: String(req.body?.targetTableId ?? req.body?.newTableId ?? ''),
    tenantId: actor.tenantId,
  });
  if (!newTable) throw ApiException.notFound('TABLE_NOT_FOUND', 'Target table not found.');
  const oldTableId = order.tableId;
  const now = nowIso();
  await col(COLLECTIONS.orders).updateOne(
    { _id: order._id },
    { $set: { tableId: String(newTable._id), tableNumber: newTable.tableNumber, updatedAt: now }, $inc: { version: 1 } }
  );
  await col(COLLECTIONS.tables).updateOne(
    { _id: newTable._id },
    { $set: { status: 'OCCUPIED', activeOrderId: String(order._id), updatedAt: now } }
  );
  if (oldTableId) await freeTableIfNoActiveOrders(actor.tenantId!, oldTableId, String(order._id));
  const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
  sendOk(res, toDto(updated), req);
}));

// Waiter endpoints
orderRouter.get('/waiter/tables', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'tables.manage', 'tables.assign');
  const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
  const tables = await col(COLLECTIONS.tables).find({ tenantId: actor.tenantId, branchId }).sort({ tableNumber: 1 }).toArray();
  sendOk(res, toDtoList(tables), req);
}));

orderRouter.get('/waiter/calls', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'orders.read_branch', 'orders.read_all');
  const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
  const list = await col(COLLECTIONS.waiterCalls).find({ tenantId: actor.tenantId, branchId }).sort({ createdAt: -1 }).toArray();
  sendOk(res, toDtoList(list), req);
}));

orderRouter.post('/waiter/calls/:callId/ack', asyncHandler(async (req, res) => {
  const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'orders.read_branch', 'orders.update_status');
  const call = await col(COLLECTIONS.waiterCalls).findOne({ _id: req.params.callId, tenantId: actor.tenantId });
  if (!call) throw ApiException.notFound('CALL_NOT_FOUND', 'Waiter call not found.');
  const now = nowIso();
  await col(COLLECTIONS.waiterCalls).updateOne(
    { _id: call._id },
    { $set: { status: 'ACKNOWLEDGED', acknowledgedBy: actor.fullName, acknowledgedAt: now } }
  );
  sendOk(res, toDto(await col(COLLECTIONS.waiterCalls).findOne({ _id: call._id })), req);
}));
