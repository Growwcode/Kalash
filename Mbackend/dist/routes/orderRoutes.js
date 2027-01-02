import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { enrichDocsWithTableSection, resolveTableSectionName } from '../common/tableDisplay.js';
import { isReservationUpcoming, toReservationSummaryDto } from '../common/reservations.js';
import { ROLES } from '../security/permissions.js';
import { requireAnyTenantPermission, resolveBranchId } from '../security/tenantGuard.js';
import { buildOrderItemSnapshot, calculateTotals } from '../services/pricingEngine.js';
import { nextSequence } from '../services/sequenceService.js';
import { executeIdempotent } from '../services/idempotencyService.js';
import { recordAndBroadcast } from '../services/outboxService.js';
import { recordAudit } from '../services/auditService.js';
export const orderRouter = Router();
export async function createKotTicketsForLines(order, lines, actor) {
    if (!lines || lines.length === 0)
        return [];
    const byStation = new Map();
    for (const line of lines) {
        if (line.kitchenStatus === 'CANCELLED')
            continue;
        const st = line.station || 'HOT_KITCHEN';
        const arr = byStation.get(st) ?? [];
        arr.push(line);
        byStation.set(st, arr);
    }
    const created = [];
    const now = nowIso();
    for (const [station, stLines] of byStation.entries()) {
        const seq = await nextSequence(`KOT:${order.tenantId}:${order.branchId}`, async () => col(COLLECTIONS.kitchenTickets).countDocuments({ tenantId: order.tenantId, branchId: order.branchId }));
        const ticket = {
            _id: newId(),
            tenantId: order.tenantId,
            branchId: order.branchId,
            orderId: String(order._id),
            orderNumber: order.orderNumber,
            orderType: order.orderType,
            tableId: order.tableId ?? null,
            tableNumber: order.tableNumber ?? null,
            sectionName: order.sectionName ?? null,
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
                modifiers: (l.modifiers || []).map((m) => m.name),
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
        await recordAndBroadcast(order.tenantId, order.branchId, 'KitchenTicket', ticket._id, 1, 'KitchenTicketCreated', 'kitchen', toDto(ticket));
    }
    if (created.length > 0) {
        const sentIds = Array.from(byStation.values()).flat().map((l) => l.lineId).filter(Boolean);
        if (sentIds.length > 0) {
            await col(COLLECTIONS.orders).updateOne({ _id: order._id, tenantId: order.tenantId }, { $set: { 'items.$[el].kotSentAt': now } }, { arrayFilters: [{ 'el.lineId': { $in: sentIds } }] });
        }
    }
    return created;
}
function normalizeChairNumbers(raw) {
    if (!Array.isArray(raw))
        return [];
    return Array.from(new Set(raw.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
}
function chairSetsEqual(a, b) {
    const ca = normalizeChairNumbers(a);
    const cb = normalizeChairNumbers(b);
    if (ca.length !== cb.length)
        return false;
    return ca.every((val, idx) => val === cb[idx]);
}
async function syncOpenInvoiceForOrder(order, totals, items, actor, reason) {
    const invoice = await col(COLLECTIONS.invoices).findOne({
        tenantId: order.tenantId,
        orderId: String(order._id),
        status: { $in: ['ISSUED', 'PARTIALLY_PAID'] },
    });
    if (!invoice)
        return null;
    const paidMinor = Number(invoice.paidMinor ?? 0);
    const totalMinor = Number(totals.totalMinor ?? 0);
    const balanceMinor = Math.max(0, totalMinor - paidMinor);
    const nextStatus = balanceMinor === 0 && paidMinor > 0 ? 'PAID' : paidMinor > 0 ? 'PARTIALLY_PAID' : 'ISSUED';
    const now = nowIso();
    await col(COLLECTIONS.invoices).updateOne({ _id: invoice._id }, {
        $set: {
            items,
            subtotalMinor: Number(totals.subtotalMinor ?? 0),
            discountMinor: Number(totals.discountMinor ?? 0),
            serviceChargeMinor: Number(totals.serviceChargeMinor ?? 0),
            taxMinor: Number(totals.taxMinor ?? 0),
            totalMinor,
            balanceMinor,
            status: nextStatus,
            revisedAt: now,
            revisedBy: actor.fullName,
            updatedAt: now,
        },
        $inc: { revision: 1 },
    });
    const updatedInv = await col(COLLECTIONS.invoices).findOne({ _id: invoice._id });
    await recordAudit(actor, actor.tenantId, order.branchId, 'INVOICE_REVISED', 'Invoice', String(invoice._id), reason);
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Invoice', String(invoice._id), Number(updatedInv?.revision ?? 1), 'InvoiceUpdated', 'orders', toDto(updatedInv));
    return updatedInv;
}
async function freeTableIfNoActiveOrders(tenantId, tableId, excludeOrderId) {
    if (!tableId)
        return;
    const remaining = await col(COLLECTIONS.orders).countDocuments({
        tenantId,
        tableId,
        status: { $nin: ['PAID', 'CANCELLED', 'HOLD', 'DRAFT'] },
        ...(excludeOrderId ? { _id: { $ne: excludeOrderId } } : {}),
    });
    if (remaining === 0) {
        await col(COLLECTIONS.tables).updateOne({ _id: tableId, tenantId }, { $set: { status: 'AVAILABLE', activeOrderId: null, updatedAt: nowIso() } });
    }
}
async function buildSnapshots(tenantId, rawItems, orderType) {
    const snapshots = [];
    for (const line of rawItems || []) {
        const item = await col(COLLECTIONS.menuItems).findOne({ _id: line.menuItemId, tenantId });
        if (!item)
            throw ApiException.badRequest('ITEM_NOT_FOUND', `Menu item ${line.menuItemId} not found.`);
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
        const items = await buildSnapshots(actor.tenantId, req.body?.items || [], orderType);
        const discountPercent = Number(req.body?.discountPercent ?? 0);
        const extraDiscountMinor = Number(req.body?.extraDiscountMinor ?? 0);
        const complimentary = Boolean(req.body?.complimentary);
        const serviceChargeApplied = req.body?.serviceChargeApplied !== false;
        const effBranch = !serviceChargeApplied && branch ? { ...branch, serviceChargeBps: 0 } : branch;
        const totals = complimentary
            ? { ...calculateTotals(items, effBranch, orderType, 100, 0), discountMinor: calculateTotals(items, effBranch, orderType, 0, 0).subtotalMinor }
            : calculateTotals(items, effBranch, orderType, discountPercent, extraDiscountMinor);
        const status = req.body?.status
            ? String(req.body.status)
            : req.body?.hold
                ? 'HOLD'
                : req.body?.sendToKitchen === false
                    ? 'DRAFT'
                    : 'IN_KITCHEN';
        const seq = await nextSequence(`ORD:${actor.tenantId}:${branchId}`, async () => col(COLLECTIONS.orders).countDocuments({ tenantId: actor.tenantId, branchId }));
        const table = req.body?.tableId
            ? await col(COLLECTIONS.tables).findOne({ _id: req.body.tableId, tenantId: actor.tenantId })
            : null;
        const chairNumbers = Array.isArray(req.body?.chairNumbers)
            ? [...new Set(req.body.chairNumbers.map(Number).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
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
                const occupied = new Set();
                for (const o of activeOnTable) {
                    for (const c of o.chairNumbers || [])
                        occupied.add(Number(c));
                }
                const conflicts = chairNumbers.filter((c) => occupied.has(c));
                if (conflicts.length > 0) {
                    throw ApiException.conflict('CHAIRS_ALREADY_OCCUPIED', `Chair(s) ${conflicts.map((c) => `C${c}`).join(', ')} already have an active order.`);
                }
            }
        }
        const now = nowIso();
        const sectionName = await resolveTableSectionName(actor.tenantId, table);
        const order = {
            _id: newId(),
            tenantId: actor.tenantId,
            branchId,
            orderNumber: `ORD-${String(seq).padStart(4, '0')}`,
            orderType,
            tableId: table ? String(table._id) : null,
            tableNumber: table?.tableNumber ?? req.body?.tableNumber ?? null,
            sectionName,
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
            serviceChargeApplied,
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
        await recordAudit(actor, actor.tenantId, branchId, 'ORDER_CREATED', 'Order', order._id, `${order.orderNumber} (${orderType}${order.tableNumber ? ` · ${order.tableNumber}` : ''}, ${items.length} item${items.length === 1 ? '' : 's'})`);
        if (table && !['HOLD', 'DRAFT', 'CANCELLED'].includes(status)) {
            await col(COLLECTIONS.tables).updateOne({ _id: table._id }, { $set: { status: 'OCCUPIED', activeOrderId: order._id, updatedAt: now } });
        }
        if (status === 'IN_KITCHEN' || req.body?.sendToKitchen === true) {
            const kots = await createKotTicketsForLines(order, items, actor);
            if (kots.length > 0) {
                await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
                order.kotCount = kots.length;
            }
        }
        await recordAndBroadcast(actor.tenantId, branchId, 'Order', order._id, 1, 'OrderCreated', 'orders', toDto(order));
        return toDto(order);
    });
    sendOk(res, result, req);
}));
// Update Order
orderRouter.put('/orders/:orderId', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.add_items', 'orders.update_status');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot be edited.');
    }
    if (req.body?.status && ['PAID', 'CANCELLED'].includes(String(req.body.status))) {
        throw ApiException.forbidden('STATUS_TRANSITION_BLOCKED', 'Orders cannot be marked PAID or CANCELLED directly via edit. Use payment settlement or cancellation approval.');
    }
    const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
    const orderType = String(req.body?.orderType ?? order.orderType);
    const items = Array.isArray(req.body?.items)
        ? await buildSnapshots(actor.tenantId, req.body.items, orderType)
        : order.items || [];
    const discountPct = req.body?.discountPercent !== undefined ? Number(req.body.discountPercent) : Number(order.discountPercentApplied ?? 0);
    const totals = calculateTotals(items, branch, orderType, discountPct, Number(req.body?.extraDiscountMinor ?? 0));
    const now = nowIso();
    const patch = {
        orderType,
        items,
        totals,
        discountPercentApplied: discountPct,
        updatedAt: now,
    };
    for (const k of ['tableId', 'tableNumber', 'chairNumbers', 'customerName', 'customerPhone', 'deliveryAddress', 'paxCount', 'orderNote', 'assignedWaiterId', 'assignedWaiterName', 'discountReason', 'complimentary', 'status']) {
        if (req.body?.[k] !== undefined)
            patch[k] = req.body[k];
    }
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: patch, $inc: { revision: 1, version: 1 } });
    await syncOpenInvoiceForOrder(order, totals, items, actor, `Order ${order.orderNumber} updated`);
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_UPDATED', 'Order', String(order._id), `Updated ${order.orderNumber}`);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderUpdated', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Delete Hold Order
orderRouter.delete('/orders/:orderId/hold', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.create');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (!['HOLD', 'DRAFT'].includes(order.status)) {
        throw ApiException.conflict('NOT_A_HOLD_ORDER', 'Only HOLD or DRAFT orders can be deleted directly.');
    }
    await col(COLLECTIONS.orders).deleteOne({ _id: order._id });
    await recordAudit(actor, actor.tenantId, order.branchId, 'HOLD_ORDER_DELETED', 'Order', String(order._id), `Deleted ${order.orderNumber}`);
    sendOk(res, { deleted: true, id: req.params.orderId }, req);
}));
// Discard Order
orderRouter.post('/orders/:orderId/discard', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.update_status', 'orders.create');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot be discarded.');
    }
    if (actor.role === ROLES.WAITER && !['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status)) {
        throw ApiException.forbidden('CANCEL_APPROVAL_REQUIRED', 'Order is already sent to kitchen. Submit a cancellation request for Manager/Owner approval.');
    }
    if (actor.role === ROLES.CASHIER && order.status === 'BILLED') {
        throw ApiException.forbidden('CANCEL_APPROVAL_REQUIRED', 'Billed orders require Manager/Owner approval to cancel.');
    }
    const now = nowIso();
    const reason = String(req.body?.reason ?? 'Discarded');
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status: 'CANCELLED', cancelReason: reason, updatedAt: now }, $inc: { version: 1 } });
    await col(COLLECTIONS.kitchenTickets).updateMany({ tenantId: actor.tenantId, orderId: String(order._id) }, { $set: { status: 'CANCELLED', updatedAt: now } });
    await freeTableIfNoActiveOrders(actor.tenantId, order.tableId, String(order._id));
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_DISCARDED', 'Order', String(order._id), reason);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderCancelled', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Cancel single line item
orderRouter.post('/orders/:orderId/items/:lineId/cancel', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.discard', 'orders.update_status', 'orders.request_cancel');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot be modified.');
    }
    if (actor.role === ROLES.WAITER && !['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status)) {
        throw ApiException.forbidden('CANCEL_APPROVAL_REQUIRED', 'Items cannot be silently removed after sending to kitchen. Request Manager/Owner approval.');
    }
    if (actor.role === ROLES.CASHIER && order.status === 'BILLED') {
        throw ApiException.forbidden('CANCEL_APPROVAL_REQUIRED', 'Items on a billed order require Manager/Owner approval to cancel.');
    }
    const cancelQty = req.body?.quantity ? Number(req.body.quantity) : null;
    const items = [];
    for (const line of order.items || []) {
        if (line.lineId !== req.params.lineId) {
            items.push(line);
            continue;
        }
        if (cancelQty && cancelQty > 0 && cancelQty < Number(line.quantity)) {
            items.push({ ...line, quantity: Number(line.quantity) - cancelQty });
        }
        else {
            items.push({ ...line, kitchenStatus: 'CANCELLED' });
        }
    }
    const activeLines = items.filter((l) => l.kitchenStatus !== 'CANCELLED');
    const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
    const discountPct = Number(order.discountPercentApplied ?? 0);
    const totals = calculateTotals(items, branch, order.orderType, discountPct, 0);
    const nextStatus = activeLines.length === 0 ? 'CANCELLED' : order.status;
    const now = nowIso();
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { items, totals, status: nextStatus, updatedAt: now }, $inc: { revision: 1, version: 1 } });
    if (nextStatus === 'CANCELLED') {
        await col(COLLECTIONS.kitchenTickets).updateMany({ tenantId: actor.tenantId, orderId: String(order._id) }, { $set: { status: 'CANCELLED', updatedAt: now } });
        await freeTableIfNoActiveOrders(actor.tenantId, order.tableId, String(order._id));
    }
    else {
        await syncOpenInvoiceForOrder(order, totals, items, actor, `Item cancelled on ${order.orderNumber}`);
    }
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_ITEM_CANCELLED', 'Order', String(order._id), `Line ${req.params.lineId} cancelled${req.body?.reason ? `: ${String(req.body.reason)}` : ''}`);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderUpdated', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Confirm / Accept to kitchen (auto-merges repeat dine-in rounds into the same active table/chair order)
orderRouter.post(['/orders/:orderId/confirm', '/orders/:orderId/accept-to-kitchen'], asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.update_status', 'tables.assign');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot be confirmed.');
    }
    // Idempotent guard: do not re-create KOTs if already confirmed
    if (!['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status)) {
        sendOk(res, toDto(order), req);
        return;
    }
    const now = nowIso();
    const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
    // Zero-fraud auto-merge: if customer placed another round on the same table & matching chairs while an active unpaid order exists
    if (order.status === 'PENDING_WAITER' && order.orderType === 'DINE_IN' && order.tableId) {
        const candidates = await col(COLLECTIONS.orders).find({
            tenantId: actor.tenantId,
            branchId: order.branchId,
            tableId: order.tableId,
            orderType: 'DINE_IN',
            _id: { $ne: order._id },
            status: { $in: ['CONFIRMED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_REQUESTED', 'BILLED'] },
        }).sort({ createdAt: 1 }).toArray();
        const target = candidates.find((c) => chairSetsEqual(c.chairNumbers, order.chairNumbers));
        if (target) {
            const newLines = (order.items || []).map((l) => ({ ...l, kitchenStatus: 'PENDING' }));
            const mergedItems = [...(target.items || []), ...newLines];
            const discountPct = Number(target.discountPercentApplied ?? 0);
            const totals = target.complimentary
                ? {
                    subtotalMinor: calculateTotals(mergedItems, branch, target.orderType, 0, 0).subtotalMinor,
                    discountMinor: calculateTotals(mergedItems, branch, target.orderType, 0, 0).subtotalMinor,
                    serviceChargeMinor: 0,
                    deliveryFeeMinor: 0,
                    taxMinor: 0,
                    totalMinor: 0,
                    currency: 'INR',
                }
                : calculateTotals(mergedItems, branch, target.orderType, discountPct, 0);
            const nextRevision = Number(target.revision ?? 1) + 1;
            const mergedOrderNote = [target.orderNote, order.orderNote].filter(Boolean).join(' | ');
            await col(COLLECTIONS.orders).updateOne({ _id: target._id }, {
                $set: {
                    items: mergedItems,
                    totals,
                    status: 'IN_KITCHEN',
                    orderNote: mergedOrderNote,
                    revision: nextRevision,
                    updatedAt: now,
                },
                $inc: { version: 1 },
            });
            // Re-sync any open unpaid invoice so cashier cannot charge a stale printed bill
            await syncOpenInvoiceForOrder(target, totals, mergedItems, actor, `Auto-merged ${order.orderNumber} (${newLines.length} item(s)) into ${target.orderNumber}`);
            // Send ONLY the newly added items to kitchen under target order number
            const kots = await createKotTicketsForLines({ ...target, revision: nextRevision }, newLines, actor);
            if (kots.length > 0) {
                await col(COLLECTIONS.orders).updateOne({ _id: target._id }, { $inc: { kotCount: kots.length } });
            }
            await col(COLLECTIONS.tables).updateOne({ _id: order.tableId, tenantId: actor.tenantId }, { $set: { status: 'OCCUPIED', activeOrderId: String(target._id), updatedAt: now } });
            // Remove the temporary pending shell so dashboards/bills stay clean with 1 running order
            await col(COLLECTIONS.orders).deleteOne({ _id: order._id });
            await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_MERGED', 'Order', String(target._id), `Confirmed & merged ${order.orderNumber} (${newLines.length} new item(s)) into ${target.orderNumber}`);
            const updatedTarget = await col(COLLECTIONS.orders).findOne({ _id: target._id });
            await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(target._id), Number(updatedTarget?.version ?? 1), 'OrderItemsAdded', 'orders', toDto(updatedTarget));
            sendOk(res, toDto(updatedTarget), req);
            return;
        }
    }
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status: 'IN_KITCHEN', updatedAt: now }, $inc: { version: 1 } });
    const kots = await createKotTicketsForLines(order, order.items || [], actor);
    if (kots.length > 0) {
        await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
    }
    if (order.tableId) {
        await col(COLLECTIONS.tables).updateOne({ _id: order.tableId, tenantId: actor.tenantId }, { $set: { status: 'OCCUPIED', activeOrderId: String(order._id), updatedAt: now } });
    }
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_CONFIRMED', 'Order', String(order._id), `Order ${order.orderNumber} confirmed to kitchen (${(order.items || []).length} item(s))`);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderConfirmed', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Add items to existing order
orderRouter.post('/orders/:orderId/items', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.add_items', 'orders.create');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'This order is already paid or closed. Start a new order.');
    }
    const newLines = await buildSnapshots(actor.tenantId, req.body?.items || [req.body], order.orderType);
    const items = [...(order.items || []), ...newLines];
    const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: actor.tenantId });
    const discountPct = req.body?.discountPercent !== undefined ? Number(req.body.discountPercent) : Number(order.discountPercentApplied ?? 0);
    const totals = calculateTotals(items, branch, order.orderType, discountPct, 0);
    const nextRevision = Number(order.revision ?? 1) + 1;
    const now = nowIso();
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { items, totals, status: 'IN_KITCHEN', revision: nextRevision, updatedAt: now }, $inc: { version: 1 } });
    await syncOpenInvoiceForOrder(order, totals, items, actor, `Added ${newLines.length} item(s) to ${order.orderNumber}`);
    if (req.body?.sendToKitchen !== false) {
        const kots = await createKotTicketsForLines({ ...order, revision: nextRevision }, newLines, actor);
        if (kots.length > 0)
            await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
    }
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_ITEMS_ADDED', 'Order', String(order._id), `Added ${newLines.length} item(s) to ${order.orderNumber}`);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderItemsAdded', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Trigger KOT (only unsent lines unless force=true to prevent duplicate kitchen tickets)
orderRouter.post('/orders/:orderId/kot', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.create', 'orders.add_items', 'orders.update_status');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot send kitchen tickets.');
    }
    const force = req.body?.force === true;
    const allItems = order.items || [];
    const pendingLines = force ? allItems : allItems.filter((l) => !l.kotSentAt && l.kitchenStatus !== 'CANCELLED');
    if (pendingLines.length === 0) {
        sendOk(res, { order: toDto(order), tickets: [] }, req);
        return;
    }
    const kots = await createKotTicketsForLines(order, pendingLines, actor);
    const now = nowIso();
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status: 'IN_KITCHEN', updatedAt: now }, $inc: { kotCount: kots.length, version: 1 } });
    sendOk(res, { order: toDto(await col(COLLECTIONS.orders).findOne({ _id: order._id })), tickets: toDtoList(kots) }, req);
}));
// Move items between orders
orderRouter.post('/orders/:orderId/move-items', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.transfer_limited', 'orders.update_status');
    const src = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    const dst = await col(COLLECTIONS.orders).findOne({ _id: String(req.body?.targetOrderId ?? ''), tenantId: actor.tenantId });
    if (!src || !dst)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Source or target order not found.');
    if (['PAID', 'CANCELLED'].includes(src.status) || ['PAID', 'CANCELLED'].includes(dst.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Items cannot be moved to or from a paid/cancelled order.');
    }
    const lineIds = new Set(req.body?.lineIds || []);
    const moved = (src.items || []).filter((l) => lineIds.has(l.lineId));
    if (moved.length === 0) {
        throw ApiException.badRequest('NO_ITEMS_SELECTED', 'Select at least one valid item to move.');
    }
    const kept = (src.items || []).filter((l) => !lineIds.has(l.lineId));
    const branch = await col(COLLECTIONS.branches).findOne({ _id: src.branchId, tenantId: actor.tenantId });
    const now = nowIso();
    const srcTotals = calculateTotals(kept, branch, src.orderType, Number(src.discountPercentApplied ?? 0), 0);
    const dstItems = [...(dst.items || []), ...moved];
    const dstTotals = calculateTotals(dstItems, branch, dst.orderType, Number(dst.discountPercentApplied ?? 0), 0);
    const srcNextStatus = kept.filter((l) => l.kitchenStatus !== 'CANCELLED').length === 0 ? 'CANCELLED' : src.status;
    await col(COLLECTIONS.orders).updateOne({ _id: src._id }, { $set: { items: kept, totals: srcTotals, status: srcNextStatus, updatedAt: now }, $inc: { revision: 1, version: 1 } });
    await col(COLLECTIONS.orders).updateOne({ _id: dst._id }, { $set: { items: dstItems, totals: dstTotals, updatedAt: now }, $inc: { revision: 1, version: 1 } });
    if (srcNextStatus === 'CANCELLED') {
        await freeTableIfNoActiveOrders(actor.tenantId, src.tableId, String(src._id));
    }
    else {
        await syncOpenInvoiceForOrder(src, srcTotals, kept, actor, `Moved ${moved.length} item(s) out of ${src.orderNumber}`);
    }
    await syncOpenInvoiceForOrder(dst, dstTotals, dstItems, actor, `Moved ${moved.length} item(s) into ${dst.orderNumber}`);
    await recordAudit(actor, actor.tenantId, src.branchId, 'ORDER_ITEMS_MOVED', 'Order', String(src._id), `Moved ${moved.length} item(s) from ${src.orderNumber} to ${dst.orderNumber}`);
    sendOk(res, { movedCount: moved.length }, req);
}));
// Live / active orders
orderRouter.get(['/orders/live', '/orders/active'], asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = {
        tenantId: actor.tenantId,
        status: { $nin: ['PAID', 'CANCELLED'] },
    };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.orders).find(filter).sort({ createdAt: -1 }).toArray();
    const enriched = await enrichDocsWithTableSection(actor.tenantId, list);
    sendOk(res, toDtoList(enriched), req);
}));
async function enrichOrdersWithTableNumbers(tenantId, orders) {
    return enrichDocsWithTableSection(tenantId, orders);
}
// All orders
orderRouter.get('/orders', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.orders).find(filter).sort({ createdAt: -1 }).limit(500).toArray();
    const enriched = await enrichOrdersWithTableNumbers(actor.tenantId, list);
    sendOk(res, toDtoList(enriched), req);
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
    const enriched = await enrichOrdersWithTableNumbers(actor.tenantId, list);
    sendOk(res, toDtoList(enriched), req);
}));
// Order detail
orderRouter.get('/orders/:orderId', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.read_branch', 'orders.read_all', 'orders.read_assigned');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    sendOk(res, toDto(order), req);
}));
// Update status
orderRouter.patch('/orders/:orderId/status', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.update_status', 'orders.create', 'orders.request_bill');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.conflict('ORDER_CLOSED', 'Paid or cancelled orders cannot change status.');
    }
    const status = String(req.body?.status ?? order.status);
    if (status === 'PAID') {
        const paidInv = await col(COLLECTIONS.invoices).findOne({
            tenantId: actor.tenantId,
            orderId: String(order._id),
            status: 'PAID',
        });
        if (!paidInv) {
            throw ApiException.forbidden('PAYMENT_REQUIRED', 'Orders can only be marked PAID after payment settlement.');
        }
    }
    if (status === 'CANCELLED' && actor.role === ROLES.WAITER && !['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status)) {
        throw ApiException.forbidden('CANCEL_APPROVAL_REQUIRED', 'Waiters cannot directly cancel kitchen orders. Submit a cancellation request for Manager/Owner approval.');
    }
    const now = nowIso();
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status, updatedAt: now }, $inc: { version: 1 } });
    if (status === 'PAID' || status === 'CANCELLED') {
        await freeTableIfNoActiveOrders(actor.tenantId, order.tableId, String(order._id));
    }
    await recordAudit(actor, actor.tenantId, order.branchId, 'ORDER_STATUS_UPDATED', 'Order', String(order._id), `${order.status} -> ${status}`);
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'OrderStatusUpdated', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Bill request (customers raise via /customer/waiter-calls with reason: 'BILL_REQUEST'; waiters cannot initiate)
orderRouter.post('/orders/:orderId/bill-requests', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.request_bill', 'orders.update_status', 'billing.create');
    if (actor.role === ROLES.WAITER) {
        throw ApiException.forbidden('WAITER_CANNOT_REQUEST_BILL', 'Only customers can raise a bill request.');
    }
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    const now = nowIso();
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status: 'BILL_REQUESTED', updatedAt: now }, $inc: { version: 1 } });
    if (order.tableId) {
        await col(COLLECTIONS.tables).updateOne({ _id: order.tableId, tenantId: actor.tenantId }, { $set: { status: 'BILL_REQUESTED', updatedAt: now } });
    }
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    await recordAndBroadcast(actor.tenantId, order.branchId, 'Order', String(order._id), Number(updated?.version ?? 1), 'BillRequested', 'orders', toDto(updated));
    sendOk(res, toDto(updated), req);
}));
// Cancel request -> Approval queue
orderRouter.post('/orders/:orderId/cancel-requests', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.request_cancel', 'orders.discard');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (['PAID', 'CANCELLED'].includes(order.status)) {
        throw ApiException.badRequest('ORDER_CLOSED', 'Paid or cancelled orders cannot be cancelled.');
    }
    const existing = await col(COLLECTIONS.approvalRequests).findOne({
        tenantId: actor.tenantId,
        targetId: String(order._id),
        type: { $in: ['VOID_ORDER', 'ORDER_CANCEL'] },
        status: 'PENDING',
    });
    if (existing) {
        sendOk(res, toDto(existing), req);
        return;
    }
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId: order.branchId,
        type: 'VOID_ORDER',
        targetId: String(order._id),
        targetLabel: order.orderNumber,
        amountMinor: Number(order.totals?.totalMinor ?? 0),
        reason: String(req.body?.reason ?? 'Cancellation requested'),
        requestedBy: actor.userId,
        requestedByName: actor.fullName,
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.approvalRequests).insertOne(doc);
    const dto = toDto(doc);
    await recordAndBroadcast(actor.tenantId, order.branchId, 'ApprovalRequest', doc._id, 1, 'ApprovalRequested', 'orders', dto);
    sendOk(res, dto, req);
}));
// Transfer table (managers/cashiers/admins only; waiters cannot transfer tables)
orderRouter.post('/orders/:orderId/transfer-table', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'orders.transfer_limited', 'tables.manage', 'orders.update_status');
    if (actor.role === ROLES.WAITER) {
        throw ApiException.forbidden('WAITER_CANNOT_TRANSFER_TABLE', 'Waiters are not allowed to transfer tables.');
    }
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    const newTable = await col(COLLECTIONS.tables).findOne({
        _id: String(req.body?.targetTableId ?? req.body?.newTableId ?? ''),
        tenantId: actor.tenantId,
    });
    if (!newTable)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Target table not found.');
    const oldTableId = order.tableId;
    const now = nowIso();
    const newSectionName = await resolveTableSectionName(actor.tenantId, newTable);
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { tableId: String(newTable._id), tableNumber: newTable.tableNumber, sectionName: newSectionName, updatedAt: now }, $inc: { version: 1 } });
    await col(COLLECTIONS.kitchenTickets).updateMany({ tenantId: actor.tenantId, orderId: String(order._id) }, { $set: { tableId: String(newTable._id), tableNumber: newTable.tableNumber, sectionName: newSectionName, updatedAt: now } });
    await col(COLLECTIONS.tables).updateOne({ _id: newTable._id }, { $set: { status: 'OCCUPIED', activeOrderId: String(order._id), updatedAt: now } });
    if (oldTableId)
        await freeTableIfNoActiveOrders(actor.tenantId, oldTableId, String(order._id));
    const updated = await col(COLLECTIONS.orders).findOne({ _id: order._id });
    sendOk(res, toDto(updated), req);
}));
// Waiter endpoints
orderRouter.get('/waiter/tables', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'tables.manage', 'tables.assign');
    const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
    const [sections, tables, reservations] = await Promise.all([
        col(COLLECTIONS.floorSections)
            .find({ tenantId: actor.tenantId, branchId })
            .sort({ sortOrder: 1, name: 1 })
            .toArray(),
        col(COLLECTIONS.tables)
            .find({ tenantId: actor.tenantId, branchId })
            .sort({ tableNumber: 1 })
            .toArray(),
        col(COLLECTIONS.tableReservations)
            .find({ tenantId: actor.tenantId, branchId, status: { $in: ['CONFIRMED', 'RESERVED', 'PENDING'] } })
            .toArray(),
    ]);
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
    const sectionMap = new Map();
    for (const s of sections) {
        sectionMap.set(String(s._id), { name: String(s.name ?? '').trim(), sortOrder: Number(s.sortOrder ?? 0) });
    }
    const enriched = tables
        .map((t) => {
        const sec = t.sectionId ? sectionMap.get(String(t.sectionId)) : undefined;
        const upcoming = resByTable.get(String(t._id)) ?? [];
        return {
            ...toDto(t),
            sectionName: sec?.name || (t.sectionName ? String(t.sectionName).trim() : null),
            upcomingReservations: upcoming,
            reservations: upcoming,
            _sortOrder: sec?.sortOrder ?? Number.MAX_SAFE_INTEGER,
        };
    })
        .sort((a, b) => {
        if (a._sortOrder !== b._sortOrder)
            return a._sortOrder - b._sortOrder;
        const sa = String(a.sectionName ?? '');
        const sb = String(b.sectionName ?? '');
        if (sa !== sb)
            return sa.localeCompare(sb, undefined, { numeric: true });
        return String(a.tableNumber ?? '').localeCompare(String(b.tableNumber ?? ''), undefined, { numeric: true });
    })
        .map(({ _sortOrder, ...rest }) => rest);
    sendOk(res, enriched, req);
}));
orderRouter.get('/waiter/calls', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'orders.read_branch', 'orders.read_all');
    const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
    const list = await col(COLLECTIONS.waiterCalls).find({ tenantId: actor.tenantId, branchId }).sort({ createdAt: -1 }).toArray();
    const enriched = await enrichDocsWithTableSection(actor.tenantId, list);
    sendOk(res, toDtoList(enriched), req);
}));
orderRouter.post('/waiter/calls/:callId/ack', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'orders.read_branch', 'orders.update_status', 'billing.create');
    const call = await col(COLLECTIONS.waiterCalls).findOne({ _id: req.params.callId, tenantId: actor.tenantId });
    if (!call)
        throw ApiException.notFound('CALL_NOT_FOUND', 'Waiter call not found.');
    const now = nowIso();
    await col(COLLECTIONS.waiterCalls).updateOne({ _id: call._id }, {
        $set: {
            status: 'ACKNOWLEDGED',
            acknowledgedBy: actor.fullName,
            acknowledgedByName: actor.fullName,
            acknowledgedByRole: actor.role,
            acknowledgedAt: now,
        },
    });
    const updated = toDto(await col(COLLECTIONS.waiterCalls).findOne({ _id: call._id }));
    await recordAndBroadcast(actor.tenantId, call.branchId, 'WaiterCall', String(call._id), 2, 'WaiterCallUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
orderRouter.post('/waiter/calls/:callId/complete', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'tables.read_assigned', 'orders.read_branch', 'orders.update_status', 'billing.create');
    const call = await col(COLLECTIONS.waiterCalls).findOne({ _id: req.params.callId, tenantId: actor.tenantId });
    if (!call)
        throw ApiException.notFound('CALL_NOT_FOUND', 'Waiter call not found.');
    const now = nowIso();
    const patch = {
        status: 'COMPLETED',
        completedBy: actor.fullName,
        completedByName: actor.fullName,
        completedByRole: actor.role,
        completedAt: now,
    };
    if (!call.acknowledgedBy) {
        patch.acknowledgedBy = actor.fullName;
        patch.acknowledgedByName = actor.fullName;
        patch.acknowledgedByRole = actor.role;
        patch.acknowledgedAt = now;
    }
    await col(COLLECTIONS.waiterCalls).updateOne({ _id: call._id }, { $set: patch });
    const updated = toDto(await col(COLLECTIONS.waiterCalls).findOne({ _id: call._id }));
    await recordAndBroadcast(actor.tenantId, call.branchId, 'WaiterCall', String(call._id), 3, 'WaiterCallUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
//# sourceMappingURL=orderRoutes.js.map