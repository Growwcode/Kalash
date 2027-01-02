import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { enrichDocsWithTableSection, resolveTableSectionName } from '../common/tableDisplay.js';
import { ROLES } from '../security/permissions.js';
import { requireAnyTenantPermission, resolveBranchId } from '../security/tenantGuard.js';
import { nextSequence } from '../services/sequenceService.js';
import { executeIdempotent } from '../services/idempotencyService.js';
import { recordAndBroadcast } from '../services/outboxService.js';
import { recordAudit } from '../services/auditService.js';
import { buildOrderItemSnapshot, calculateTotals } from '../services/pricingEngine.js';
import { createKotTicketsForLines } from './orderRoutes.js';
export const billingRouter = Router();
function computeBogoDiscount(items) {
    const active = (items || []).filter((i) => i.kitchenStatus !== 'CANCELLED');
    const totalQty = active.reduce((s, i) => s + Number(i.quantity || 0), 0);
    if (totalQty < 2)
        return 0;
    return active.reduce((min, i) => Math.min(min, Number(i.unitPriceMinor || 0) + Number(i.modifierTotalMinor || 0)), Number.MAX_SAFE_INTEGER);
}
async function allocateInvoiceNumber(tenantId, branchId, prefix, branchCode) {
    const seq = await nextSequence(`INV:${tenantId}:${branchId}`, async () => col(COLLECTIONS.invoices).countDocuments({ tenantId, branchId }));
    return `${prefix}-${branchCode}-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
}
async function createInvoiceForOrder(order, actor, opts = {}) {
    const existing = await col(COLLECTIONS.invoices).findOne({ tenantId: order.tenantId, orderId: String(order._id) });
    if (existing)
        return existing;
    let orderPatch = {};
    let totals = order.totals || {};
    let complimentary = opts.complimentary !== undefined ? Boolean(opts.complimentary) : Boolean(order.complimentary);
    let bogoApplied = opts.bogoApplied !== undefined ? Boolean(opts.bogoApplied) : Boolean(order.bogoApplied);
    const serviceChargeApplied = opts.serviceChargeApplied !== undefined
        ? Boolean(opts.serviceChargeApplied)
        : order.serviceChargeApplied !== false;
    if (opts.complimentary !== undefined)
        orderPatch.complimentary = complimentary;
    if (opts.bogoApplied !== undefined)
        orderPatch.bogoApplied = bogoApplied;
    if (opts.loyaltyApplied !== undefined)
        orderPatch.loyaltyApplied = Boolean(opts.loyaltyApplied);
    if (opts.sendFeedbackSms !== undefined)
        orderPatch.sendFeedbackSms = Boolean(opts.sendFeedbackSms);
    if (opts.serviceChargeApplied !== undefined)
        orderPatch.serviceChargeApplied = serviceChargeApplied;
    const branch = await col(COLLECTIONS.branches).findOne({ _id: order.branchId, tenantId: order.tenantId });
    const effBranch = !serviceChargeApplied && branch ? { ...branch, serviceChargeBps: 0 } : branch;
    if (complimentary) {
        const sub = Number(totals.subtotalMinor ?? 0);
        totals = {
            subtotalMinor: sub,
            discountMinor: sub,
            serviceChargeMinor: 0,
            deliveryFeeMinor: 0,
            taxMinor: 0,
            totalMinor: 0,
            currency: 'INR',
        };
        orderPatch.totals = totals;
        orderPatch.discountReason = 'Complimentary';
    }
    else if ((opts.discountPercent !== undefined && opts.discountPercent > 0) ||
        bogoApplied ||
        opts.serviceChargeApplied !== undefined) {
        const pct = opts.discountPercent !== undefined ? Math.max(0, Math.min(100, opts.discountPercent)) : Number(order.discountPercentApplied || 0);
        const extra = bogoApplied ? computeBogoDiscount(order.items || []) : 0;
        totals = calculateTotals(order.items || [], effBranch, order.orderType, pct, extra);
        orderPatch.discountPercentApplied = pct;
        orderPatch.discountReason = opts.discountReason || (bogoApplied ? 'BOGO Offer' : order.discountReason || '');
        orderPatch.totals = totals;
    }
    const settings = await col(COLLECTIONS.hotels).findOne({ tenantId: order.tenantId });
    const prefix = settings?.invoicePrefix || 'INV';
    const branchCode = branch?.code || 'BR';
    const invNumber = await allocateInvoiceNumber(order.tenantId, order.branchId, prefix, branchCode);
    const now = nowIso();
    const invoice = {
        _id: newId(),
        tenantId: order.tenantId,
        branchId: order.branchId,
        orderId: String(order._id),
        orderNumber: order.orderNumber,
        invoiceNumber: invNumber,
        tableId: order.tableId ?? null,
        tableNumber: order.tableNumber ?? null,
        sectionName: order.sectionName ?? null,
        orderType: order.orderType,
        customerName: order.customerName ?? null,
        paxCount: order.paxCount ?? null,
        complimentary,
        immutable: true,
        subtotalMinor: Number(totals.subtotalMinor ?? 0),
        discountMinor: Number(totals.discountMinor ?? 0),
        serviceChargeMinor: Number(totals.serviceChargeMinor ?? 0),
        taxMinor: Number(totals.taxMinor ?? 0),
        totalMinor: Number(totals.totalMinor ?? 0),
        paidMinor: 0,
        balanceMinor: Number(totals.totalMinor ?? 0),
        currency: totals.currency || 'INR',
        status: complimentary ? 'PAID' : 'ISSUED',
        reprintCount: 0,
        issuedBy: actor.email,
        issuedAt: now,
        items: order.items || [],
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.invoices).insertOne(invoice);
    await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { ...orderPatch, status: complimentary ? 'PAID' : 'BILLED', updatedAt: now } });
    if (complimentary && order.tableId) {
        const remaining = await col(COLLECTIONS.orders).countDocuments({
            tenantId: order.tenantId,
            tableId: order.tableId,
            status: { $nin: ['PAID', 'CANCELLED', 'HOLD'] },
        });
        if (remaining === 0) {
            await col(COLLECTIONS.tables).updateOne({ _id: order.tableId, tenantId: order.tenantId }, { $set: { status: 'AVAILABLE', activeOrderId: null, updatedAt: now } });
        }
    }
    await recordAudit(actor, order.tenantId, order.branchId, 'INVOICE_CREATED', 'Invoice', invoice._id, `${invoice.invoiceNumber} for ${order.orderNumber} (₹${(Number(invoice.totalMinor ?? 0) / 100).toFixed(2)})`);
    await recordAndBroadcast(order.tenantId, order.branchId, 'INVOICE', invoice._id, 1, 'InvoiceIssued', 'orders', {
        invoiceNumber: invoice.invoiceNumber,
        orderNumber: order.orderNumber,
        orderId: String(order._id),
        tableId: order.tableId ?? null,
        totalMinor: invoice.totalMinor,
    });
    return invoice;
}
async function capturePaymentForInvoice(invoice, method, amountMinor, providerReference, idempotencyKey, actor, keepTablePaid = false) {
    const amt = Math.trunc(Number(amountMinor || 0));
    if (amt <= 0) {
        throw ApiException.badRequest('INVALID_AMOUNT', 'Payment amount must be positive.');
    }
    const remaining = Math.max(0, Number(invoice.totalMinor ?? 0) - Number(invoice.paidMinor ?? 0));
    if (invoice.status === 'PAID' || remaining === 0) {
        throw ApiException.conflict('INVOICE_ALREADY_PAID', 'Invoice is already fully paid.');
    }
    if (amt > remaining) {
        throw ApiException.conflict('OVERPAYMENT', `Payment exceeds remaining balance (${remaining}).`);
    }
    const now = nowIso();
    const payment = {
        _id: newId(),
        tenantId: invoice.tenantId,
        branchId: invoice.branchId,
        invoiceId: String(invoice._id),
        orderId: invoice.orderId,
        method: method || 'CASH',
        amountMinor: amt,
        currency: invoice.currency || 'INR',
        status: 'CAPTURED',
        providerReference: providerReference ?? '',
        idempotencyKey: idempotencyKey ?? null,
        capturedBy: actor.email,
        capturedAt: now,
        createdAt: now,
    };
    await col(COLLECTIONS.payments).insertOne(payment);
    const allPayments = await col(COLLECTIONS.payments)
        .find({ tenantId: invoice.tenantId, invoiceId: String(invoice._id), status: 'CAPTURED' })
        .toArray();
    const paidMinor = allPayments.reduce((s, p) => s + Number(p.amountMinor ?? 0), 0);
    const balanceMinor = Math.max(0, Number(invoice.totalMinor ?? 0) - paidMinor);
    const status = balanceMinor === 0 ? 'PAID' : 'PARTIALLY_PAID';
    await col(COLLECTIONS.invoices).updateOne({ _id: invoice._id }, { $set: { paidMinor, balanceMinor, status, updatedAt: now } });
    if (status === 'PAID' && invoice.orderId) {
        const order = await col(COLLECTIONS.orders).findOne({ _id: invoice.orderId, tenantId: invoice.tenantId });
        await col(COLLECTIONS.orders).updateOne({ _id: invoice.orderId }, { $set: { status: 'PAID', updatedAt: now }, $inc: { version: 1 } });
        if (order?.tableId) {
            const remainingOnTable = await col(COLLECTIONS.orders).countDocuments({
                tenantId: invoice.tenantId,
                tableId: order.tableId,
                status: { $nin: ['PAID', 'CANCELLED', 'HOLD'] },
            });
            if (remainingOnTable === 0) {
                await col(COLLECTIONS.tables).updateOne({ _id: order.tableId, tenantId: invoice.tenantId }, { $set: { status: keepTablePaid ? 'PAID' : 'AVAILABLE', activeOrderId: null, updatedAt: now } });
            }
        }
        await recordAndBroadcast(invoice.tenantId, invoice.branchId, 'ORDER', invoice.orderId, 1, 'OrderPaid', 'orders', {
            invoiceId: String(invoice._id),
            orderId: String(invoice.orderId),
            tableId: order?.tableId ?? null,
            status: 'PAID',
        });
    }
    if (method === 'CASH') {
        const openShift = await col(COLLECTIONS.cashShifts).findOne({
            tenantId: invoice.tenantId,
            branchId: invoice.branchId,
            status: 'OPEN',
        });
        if (openShift) {
            await col(COLLECTIONS.cashShifts).updateOne({ _id: openShift._id }, {
                $inc: { cashSalesMinor: amt, expectedCashMinor: amt },
                $push: {
                    movements: {
                        id: newId(),
                        type: 'PAYMENT',
                        amountMinor: amt,
                        reason: `Invoice ${invoice.invoiceNumber}`,
                        recordedBy: actor.fullName,
                        recordedAt: now,
                    },
                },
            });
        }
    }
    await recordAudit(actor, invoice.tenantId, invoice.branchId, 'PAYMENT_COLLECTED', 'Payment', payment._id, `${payment.method} ₹${(amt / 100).toFixed(2)} for ${invoice.invoiceNumber}`);
    return payment;
}
billingRouter.get('/bills', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.read', 'billing.create');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.invoices).find(filter).sort({ issuedAt: -1, createdAt: -1 }).limit(500).toArray();
    const enriched = await enrichDocsWithTableSection(actor.tenantId, list);
    sendOk(res, toDtoList(enriched), req);
}));
billingRouter.post('/bills', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.create', 'billing.read');
    const orderId = String(req.body?.orderId ?? '');
    const order = await col(COLLECTIONS.orders).findOne({ _id: orderId, tenantId: actor.tenantId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    resolveBranchId(actor, order.branchId);
    const invoice = await createInvoiceForOrder(order, actor, {
        discountPercent: req.body?.discountPercent,
        discountReason: req.body?.discountReason,
        complimentary: req.body?.complimentary,
        bogoApplied: req.body?.bogoApplied,
        loyaltyApplied: req.body?.loyaltyApplied,
        sendFeedbackSms: req.body?.sendFeedbackSms,
    });
    sendOk(res, toDto(invoice), req);
}));
billingRouter.post('/bills/:invoiceId/reprint', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.reprint', 'billing.print', 'billing.read');
    const inv = await col(COLLECTIONS.invoices).findOne({ _id: String(req.params.invoiceId), tenantId: actor.tenantId });
    if (!inv)
        throw ApiException.notFound('INVOICE_NOT_FOUND', 'Invoice not found.');
    resolveBranchId(actor, inv.branchId);
    await col(COLLECTIONS.invoices).updateOne({ _id: inv._id }, { $inc: { reprintCount: 1 }, $set: { updatedAt: nowIso() } });
    await recordAudit(actor, actor.tenantId, inv.branchId, 'INVOICE_REPRINTED', 'Invoice', String(inv._id), `Duplicate reprint #${Number(inv.reprintCount ?? 0) + 1}`);
    sendOk(res, toDto(await col(COLLECTIONS.invoices).findOne({ _id: inv._id })), req);
}));
billingRouter.get('/payments', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.read', 'payments.collect', 'finance.read');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.payments).find(filter).sort({ capturedAt: -1, createdAt: -1 }).limit(500).toArray();
    sendOk(res, toDtoList(list), req);
}));
billingRouter.post('/payments', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'payments.collect', 'billing.create');
    const idemKey = req.header('Idempotency-Key') || req.body?.idempotencyKey || null;
    const result = await executeIdempotent(actor.tenantId, 'RECORD_PAYMENT', idemKey, async () => {
        const invoiceId = String(req.body?.invoiceId ?? '');
        const inv = await col(COLLECTIONS.invoices).findOne({ _id: invoiceId, tenantId: actor.tenantId });
        if (!inv)
            throw ApiException.notFound('INVOICE_NOT_FOUND', 'Invoice not found.');
        resolveBranchId(actor, inv.branchId);
        const amountMinor = req.body?.amountMinor !== undefined ? Number(req.body.amountMinor) : Number(inv.totalMinor ?? 0) - Number(inv.paidMinor ?? 0);
        const pay = await capturePaymentForInvoice(inv, String(req.body?.method ?? 'CASH'), amountMinor, req.body?.providerReference ?? req.body?.reference ?? null, idemKey, actor, Boolean(req.body?.keepTablePaid));
        return toDto(pay);
    });
    sendOk(res, result, req);
}));
billingRouter.post('/payments/batch', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'payments.collect', 'billing.create');
    const invoiceId = String(req.body?.invoiceId ?? '');
    const inv = await col(COLLECTIONS.invoices).findOne({ _id: invoiceId, tenantId: actor.tenantId });
    if (!inv)
        throw ApiException.notFound('INVOICE_NOT_FOUND', 'Invoice not found.');
    resolveBranchId(actor, inv.branchId);
    const tenders = Array.isArray(req.body?.tenders)
        ? req.body.tenders
        : Array.isArray(req.body?.payments)
            ? req.body.payments
            : [];
    const created = [];
    for (const t of tenders) {
        const method = String(t.method ?? 'CASH').toUpperCase();
        // DUE lines represent unpaid credit balance — never capture them as collected payments
        if (method === 'DUE' || Number(t.amountMinor ?? 0) <= 0)
            continue;
        const freshInv = await col(COLLECTIONS.invoices).findOne({ _id: inv._id });
        created.push(toDto(await capturePaymentForInvoice(freshInv, method, Number(t.amountMinor), t.providerReference ?? t.reference ?? null, null, actor, Boolean(req.body?.keepTablePaid))));
    }
    sendOk(res, created, req);
}));
// Cashier confirms a Take Away counter order, collects full payment upfront, fires KOT to kitchen, and issues invoice
billingRouter.post('/orders/:orderId/confirm-takeaway-and-pay', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'payments.collect', 'billing.create', 'orders.update_status');
    const idemKey = req.header('Idempotency-Key') || req.body?.idempotencyKey || null;
    const result = await executeIdempotent(actor.tenantId, 'CONFIRM_TAKEAWAY_PAY', idemKey, async () => {
        const orderId = String(req.params.orderId ?? '');
        const order = await col(COLLECTIONS.orders).findOne({ _id: orderId, tenantId: actor.tenantId });
        if (!order)
            throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
        resolveBranchId(actor, order.branchId);
        if (!['TAKEAWAY', 'ONLINE_PICKUP'].includes(String(order.orderType ?? ''))) {
            throw ApiException.badRequest('TAKEAWAY_ONLY', 'Upfront counter payment confirmation is only for Take Away orders.');
        }
        if (order.status === 'CANCELLED') {
            throw ApiException.conflict('ORDER_CLOSED', 'Cancelled orders cannot be confirmed.');
        }
        const existingInv = await col(COLLECTIONS.invoices).findOne({ tenantId: actor.tenantId, orderId: String(order._id) });
        if (!['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status) && existingInv?.status === 'PAID') {
            const existingPay = await col(COLLECTIONS.payments).findOne({
                tenantId: actor.tenantId,
                invoiceId: String(existingInv._id),
                status: 'CAPTURED',
            });
            return {
                order: toDto(order),
                invoice: toDto(existingInv),
                payment: existingPay ? toDto(existingPay) : null,
            };
        }
        const now = nowIso();
        if (['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(order.status)) {
            await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { status: 'IN_KITCHEN', updatedAt: now }, $inc: { version: 1 } });
            const kots = await createKotTicketsForLines(order, order.items || [], actor);
            if (kots.length > 0) {
                await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $inc: { kotCount: kots.length } });
            }
        }
        const freshOrder = await col(COLLECTIONS.orders).findOne({ _id: order._id });
        const invoice = await createInvoiceForOrder(freshOrder, actor, {
            discountPercent: req.body?.discountPercent,
            discountReason: req.body?.discountReason,
            complimentary: req.body?.complimentary,
        });
        const method = String(req.body?.method ?? 'CASH').toUpperCase();
        const providerReference = req.body?.providerReference ?? req.body?.reference ?? null;
        const remaining = Math.max(0, Number(invoice.totalMinor ?? 0) - Number(invoice.paidMinor ?? 0));
        let payment = null;
        if (remaining > 0) {
            payment = await capturePaymentForInvoice(invoice, method, remaining, providerReference, idemKey, actor, false);
        }
        const updatedOrder = await col(COLLECTIONS.orders).findOne({ _id: order._id });
        const updatedInvoice = await col(COLLECTIONS.invoices).findOne({ _id: invoice._id });
        await recordAudit(actor, actor.tenantId, order.branchId, 'TAKEAWAY_CONFIRMED_AND_PAID', 'Order', String(order._id), `Take Away ${order.orderNumber} confirmed to kitchen & paid (${method}) -> ${updatedInvoice?.invoiceNumber ?? ''}`);
        return {
            order: toDto(updatedOrder),
            invoice: toDto(updatedInvoice),
            payment: payment ? toDto(payment) : null,
        };
    });
    sendOk(res, result, req);
}));
billingRouter.get('/refunds', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.read', 'refunds.approve', 'refunds.request');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.refunds).find(filter).sort({ createdAt: -1 }).limit(500).toArray();
    sendOk(res, toDtoList(list), req);
}));
billingRouter.post('/payments/:paymentId/refund-requests', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'refunds.request', 'refunds.approve', 'refunds.approve_limited');
    const payment = await col(COLLECTIONS.payments).findOne({ _id: String(req.params.paymentId), tenantId: actor.tenantId });
    if (!payment)
        throw ApiException.notFound('PAYMENT_NOT_FOUND', 'Payment not found.');
    resolveBranchId(actor, payment.branchId);
    const amountMinor = Math.min(Number(payment.amountMinor), Number(req.body?.amountMinor ?? payment.amountMinor));
    if (amountMinor <= 0)
        throw ApiException.badRequest('INVALID_AMOUNT', 'Refund amount must be positive.');
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId: payment.branchId,
        paymentId: String(payment._id),
        invoiceId: payment.invoiceId,
        amountMinor,
        currency: payment.currency || 'INR',
        reason: String(req.body?.reason ?? 'Refund requested'),
        status: 'PENDING',
        requestedBy: actor.fullName,
        approvedBy: null,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.refunds).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
// Cash Shifts
billingRouter.get('/cash-shifts', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'billing.read', 'cash_shift.open', 'finance.read', 'reports.shift.read');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.cashShifts).find(filter).sort({ openedAt: -1 }).limit(200).toArray();
    sendOk(res, toDtoList(list), req);
}));
billingRouter.post('/cash-shifts/open', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'cash_shift.open', 'billing.create');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const openingFloatMinor = Math.max(0, Number(req.body?.openingFloatMinor ?? 0));
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        cashierId: actor.userId,
        cashierName: actor.fullName,
        status: 'OPEN',
        openingFloatMinor,
        cashSalesMinor: 0,
        expectedCashMinor: openingFloatMinor,
        countedCashMinor: null,
        varianceMinor: null,
        currency: 'INR',
        movements: [
            {
                id: newId(),
                type: 'OPENING_FLOAT',
                amountMinor: openingFloatMinor,
                reason: 'Shift opened',
                recordedBy: actor.fullName,
                recordedAt: now,
            },
        ],
        openedAt: now,
        closedAt: null,
        closeNotes: null,
    };
    await col(COLLECTIONS.cashShifts).insertOne(doc);
    await recordAudit(actor, actor.tenantId, branchId, 'SHIFT_OPENED', 'CashShift', doc._id, `Opening cash ₹${(openingFloatMinor / 100).toFixed(2)}`);
    const dto = toDto(doc);
    await recordAndBroadcast(actor.tenantId, branchId, 'CashShift', doc._id, 1, 'CashShiftUpdated', 'orders', dto);
    sendOk(res, dto, req);
}));
billingRouter.post('/cash-shifts/:shiftId/movements', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'cash_shift.open', 'cash_shift.close', 'billing.create');
    const shift = await col(COLLECTIONS.cashShifts).findOne({ _id: String(req.params.shiftId), tenantId: actor.tenantId });
    if (!shift)
        throw ApiException.notFound('SHIFT_NOT_FOUND', 'Cash shift not found.');
    resolveBranchId(actor, shift.branchId);
    const type = String(req.body?.type ?? 'CASH_IN').toUpperCase();
    const amountMinor = Math.max(0, Number(req.body?.amountMinor ?? 0));
    if (amountMinor <= 0)
        throw ApiException.badRequest('INVALID_AMOUNT', 'Movement amount must be positive.');
    const movement = {
        id: newId(),
        type,
        amountMinor,
        reason: String(req.body?.reason ?? ''),
        recordedBy: actor.fullName,
        recordedAt: nowIso(),
    };
    const delta = type === 'CASH_OUT' || type === 'SAFE_DROP' ? -amountMinor : amountMinor;
    await col(COLLECTIONS.cashShifts).updateOne({ _id: shift._id }, {
        $push: { movements: movement },
        $inc: { expectedCashMinor: delta },
    });
    await recordAudit(actor, actor.tenantId, shift.branchId, `SHIFT_${type}`, 'CashShift', String(shift._id), `₹${(amountMinor / 100).toFixed(2)}${movement.reason ? ` · ${movement.reason}` : ''}`);
    const updated = toDto(await col(COLLECTIONS.cashShifts).findOne({ _id: shift._id }));
    await recordAndBroadcast(actor.tenantId, shift.branchId, 'CashShift', String(shift._id), 2, 'CashShiftUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
billingRouter.post('/cash-shifts/:shiftId/close', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'cash_shift.close', 'cash_shift.open', 'billing.create');
    const shift = await col(COLLECTIONS.cashShifts).findOne({ _id: String(req.params.shiftId), tenantId: actor.tenantId });
    if (!shift)
        throw ApiException.notFound('SHIFT_NOT_FOUND', 'Cash shift not found.');
    resolveBranchId(actor, shift.branchId);
    const countedCashMinor = Number(req.body?.countedCashMinor ?? shift.expectedCashMinor ?? 0);
    const varianceMinor = countedCashMinor - Number(shift.expectedCashMinor ?? 0);
    await col(COLLECTIONS.cashShifts).updateOne({ _id: shift._id }, {
        $set: {
            countedCashMinor,
            varianceMinor,
            status: 'CLOSED',
            closedAt: nowIso(),
            closeNotes: req.body?.notes ?? req.body?.closeNotes ?? '',
        },
    });
    await recordAudit(actor, actor.tenantId, shift.branchId, 'SHIFT_CLOSED', 'CashShift', String(shift._id), `Counted ₹${(countedCashMinor / 100).toFixed(2)} (diff ₹${(varianceMinor / 100).toFixed(2)})`);
    const updated = toDto(await col(COLLECTIONS.cashShifts).findOne({ _id: shift._id }));
    await recordAndBroadcast(actor.tenantId, shift.branchId, 'CashShift', String(shift._id), 3, 'CashShiftUpdated', 'orders', updated);
    sendOk(res, updated, req);
}));
/**
 * Combined POS Checkout — supports BOTH Spring Boot nested payload
 * ({ orderId, orderStatus, order, newItems, payMode, itsPaid, ... })
 * AND flat legacy payloads.
 */
billingRouter.post('/pos/checkout', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'payments.collect', 'billing.create', 'orders.create');
    const idemKey = req.header('Idempotency-Key') || null;
    const result = await executeIdempotent(actor.tenantId, 'POS_CHECKOUT', idemKey, async () => {
        const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : req.query.branchId ? String(req.query.branchId) : null);
        const branch = await col(COLLECTIONS.branches).findOne({ _id: branchId, tenantId: actor.tenantId });
        const nestedOrder = req.body?.order && typeof req.body.order === 'object' ? req.body.order : null;
        const newItems = Array.isArray(req.body?.newItems) ? req.body.newItems : [];
        let order = req.body?.orderId
            ? await col(COLLECTIONS.orders).findOne({ _id: String(req.body.orderId), tenantId: actor.tenantId })
            : null;
        const buildLines = async (raw, ot) => {
            const snaps = [];
            for (const line of raw) {
                const mi = await col(COLLECTIONS.menuItems).findOne({ _id: line.menuItemId, tenantId: actor.tenantId });
                if (!mi)
                    throw ApiException.badRequest('ITEM_NOT_FOUND', `Menu item ${line.menuItemId} not found.`);
                snaps.push(buildOrderItemSnapshot(mi, line, ot));
            }
            return snaps;
        };
        if (order) {
            if (newItems.length > 0 && !['BILLED', 'PAID', 'CANCELLED'].includes(order.status)) {
                const added = await buildLines(newItems, order.orderType);
                const merged = ['HOLD', 'DRAFT'].includes(req.body?.orderStatus) && Array.isArray(nestedOrder?.items)
                    ? await buildLines(nestedOrder.items, nestedOrder.orderType || order.orderType)
                    : [...(order.items || []), ...added];
                const scApplied = req.body?.serviceChargeApplied !== undefined
                    ? Boolean(req.body.serviceChargeApplied)
                    : order.serviceChargeApplied !== false;
                const effBranch = !scApplied && branch ? { ...branch, serviceChargeBps: 0 } : branch;
                const totals = calculateTotals(merged, effBranch, order.orderType, Number(req.body?.discountPercent ?? 0), 0);
                await col(COLLECTIONS.orders).updateOne({ _id: order._id }, { $set: { items: merged, totals, serviceChargeApplied: scApplied, updatedAt: nowIso() }, $inc: { revision: 1, version: 1 } });
                order = await col(COLLECTIONS.orders).findOne({ _id: order._id });
            }
        }
        else {
            const src = nestedOrder || req.body || {};
            const orderType = String(src.orderType ?? 'DINE_IN');
            const items = await buildLines(Array.isArray(src.items) ? src.items : [], orderType);
            if (items.length === 0)
                throw ApiException.badRequest('EMPTY_ORDER', 'Order items are required.');
            const scApplied = req.body?.serviceChargeApplied !== undefined
                ? Boolean(req.body.serviceChargeApplied)
                : src.serviceChargeApplied !== false;
            const effBranch = !scApplied && branch ? { ...branch, serviceChargeBps: 0 } : branch;
            const totals = src.complimentary
                ? { ...calculateTotals(items, effBranch, orderType, 100, 0) }
                : calculateTotals(items, effBranch, orderType, Number(src.discountPercent ?? req.body?.discountPercent ?? 0), 0);
            const seq = await nextSequence(`ORD:${actor.tenantId}:${branchId}`, async () => col(COLLECTIONS.orders).countDocuments({ tenantId: actor.tenantId, branchId }));
            const table = src.tableId ? await col(COLLECTIONS.tables).findOne({ _id: src.tableId, tenantId: actor.tenantId }) : null;
            const sectionName = await resolveTableSectionName(actor.tenantId, table);
            const now = nowIso();
            order = {
                _id: newId(),
                tenantId: actor.tenantId,
                branchId,
                orderNumber: `ORD-${String(seq).padStart(4, '0')}`,
                orderType,
                tableId: table ? String(table._id) : null,
                tableNumber: table?.tableNumber ?? null,
                sectionName,
                chairNumbers: Array.isArray(src.chairNumbers) ? src.chairNumbers : [],
                customerName: src.customerName ?? null,
                customerPhone: src.customerPhone ?? null,
                deliveryAddress: src.deliveryAddress ?? null,
                paxCount: Number(src.paxCount ?? 2),
                orderNote: src.orderNote ?? '',
                complimentary: Boolean(src.complimentary ?? req.body?.complimentary),
                serviceChargeApplied: scApplied,
                bogoApplied: Boolean(src.bogoApplied ?? req.body?.bogoApplied),
                loyaltyApplied: Boolean(src.loyaltyApplied ?? req.body?.loyaltyApplied),
                sendFeedbackSms: Boolean(src.sendFeedbackSms ?? req.body?.sendFeedbackSms),
                status: 'BILLED',
                items,
                totals,
                createdBy: actor.userId,
                createdByName: actor.fullName,
                revision: 1,
                version: 1,
                createdAt: now,
                updatedAt: now,
            };
            await col(COLLECTIONS.orders).insertOne(order);
        }
        const invoice = await createInvoiceForOrder(order, actor, {
            discountPercent: req.body?.discountPercent,
            discountReason: req.body?.discountReason,
            complimentary: req.body?.complimentary,
            bogoApplied: req.body?.bogoApplied,
            loyaltyApplied: req.body?.loyaltyApplied,
            sendFeedbackSms: req.body?.sendFeedbackSms,
            serviceChargeApplied: req.body?.serviceChargeApplied,
        });
        let payment = null;
        const payMode = String(req.body?.payMode ?? req.body?.paymentMethod ?? req.body?.method ?? 'CASH').toUpperCase();
        const shouldCollect = req.body?.itsPaid !== undefined ? Boolean(req.body.itsPaid) : req.body?.collectPayment !== false;
        if (shouldCollect && payMode !== 'DUE' && payMode !== 'PART' && invoice.status !== 'PAID') {
            const remaining = Math.max(0, Number(invoice.totalMinor ?? 0) - Number(invoice.paidMinor ?? 0));
            if (remaining > 0) {
                const method = ['UPI', 'CARD', 'OTHER', 'CASH'].includes(payMode) ? payMode : 'CASH';
                payment = await capturePaymentForInvoice(invoice, method, Number(req.body?.amountMinor ?? remaining), req.body?.providerReference ?? req.body?.reference ?? null, idemKey, actor, false);
            }
        }
        const freshOrder = await col(COLLECTIONS.orders).findOne({ _id: order._id });
        const freshInvoice = await col(COLLECTIONS.invoices).findOne({ _id: invoice._id });
        return { order: toDto(freshOrder), invoice: toDto(freshInvoice), payment: toDto(payment) };
    });
    sendOk(res, result, req);
}));
billingRouter.get('/pos/sync-status', asyncHandler(async (req, res) => {
    const pendingEventsCount = await col(COLLECTIONS.outboxEvents).countDocuments({ syncStatus: 'PENDING' });
    const failedEventsCount = await col(COLLECTIONS.outboxEvents).countDocuments({ syncStatus: 'FAILED' });
    sendOk(res, {
        nodeMode: env.nodeMode,
        edgeConnectedToCloud: true,
        pendingEventsCount,
        failedEventsCount,
        oldestPendingAgeSeconds: 0,
        lastSuccessfulSyncAt: nowIso(),
        cursorPosition: 0,
    }, req);
}));
//# sourceMappingURL=billingRoutes.js.map