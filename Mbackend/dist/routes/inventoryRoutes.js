import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { ROLES } from '../security/permissions.js';
import { requireAnyTenantPermission, requireTenantPermission, resolveBranchId, } from '../security/tenantGuard.js';
import { recordAudit } from '../services/auditService.js';
export const inventoryRouter = Router();
function enrichIngredient(doc) {
    const dto = toDto(doc);
    dto.lowStock = Number(dto.currentStock ?? 0) <= Number(dto.reorderLevel ?? 0);
    return dto;
}
inventoryRouter.get('/inventory/summary', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.ingredients).find(filter).sort({ name: 1 }).toArray();
    sendOk(res, list.map(enrichIngredient), req);
}));
inventoryRouter.post('/inventory/ingredients', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        sku: req.body?.sku || `ING-${Date.now().toString().slice(-5)}`,
        name: String(req.body?.name ?? '').trim(),
        category: String(req.body?.category ?? 'DRY'),
        unit: String(req.body?.unit ?? 'kg'),
        currentStock: Number(req.body?.currentStock ?? 0),
        reorderLevel: Number(req.body?.reorderLevel ?? 0),
        unitCostMinor: Number(req.body?.unitCostMinor ?? 0),
        batchCode: req.body?.batchCode ?? null,
        expiryDate: req.body?.expiryDate ?? null,
        createdAt: now,
        updatedAt: now,
    };
    if (!doc.name)
        throw ApiException.badRequest('NAME_REQUIRED', 'Ingredient name is required.');
    await col(COLLECTIONS.ingredients).insertOne(doc);
    if (doc.currentStock > 0) {
        await col(COLLECTIONS.stockMovements).insertOne({
            _id: newId(),
            tenantId: actor.tenantId,
            branchId,
            ingredientId: doc._id,
            ingredientName: doc.name,
            movementType: 'OPENING_STOCK',
            deltaQuantity: doc.currentStock,
            unit: doc.unit,
            reason: 'Opening stock',
            recordedBy: actor.fullName,
            createdAt: now,
        });
    }
    sendOk(res, enrichIngredient(doc), req);
}));
inventoryRouter.patch('/inventory/ingredients/:ingredientId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const existing = await col(COLLECTIONS.ingredients).findOne({
        _id: req.params.ingredientId,
        tenantId: actor.tenantId,
    });
    if (!existing)
        throw ApiException.notFound('INGREDIENT_NOT_FOUND', 'Ingredient not found.');
    const patch = { updatedAt: nowIso() };
    for (const k of ['name', 'sku', 'category', 'unit', 'currentStock', 'reorderLevel', 'unitCostMinor', 'batchCode', 'expiryDate']) {
        if (req.body?.[k] !== undefined)
            patch[k] = req.body[k];
    }
    await col(COLLECTIONS.ingredients).updateOne({ _id: existing._id }, { $set: patch });
    const updated = await col(COLLECTIONS.ingredients).findOne({ _id: existing._id });
    sendOk(res, enrichIngredient(updated), req);
}));
inventoryRouter.post('/inventory/adjustments', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.adjust_limited', 'inventory.manage');
    const ingredientId = String(req.body?.ingredientId ?? '');
    const delta = Number(req.body?.deltaQuantity ?? 0);
    const reason = String(req.body?.reason ?? 'Manual adjustment');
    const movementType = String(req.body?.movementType ?? (delta < 0 ? 'WASTAGE' : 'ADJUSTMENT'));
    const ing = await col(COLLECTIONS.ingredients).findOne({ _id: ingredientId, tenantId: actor.tenantId });
    if (!ing)
        throw ApiException.notFound('INGREDIENT_NOT_FOUND', 'Ingredient not found.');
    const nextStock = Math.max(0, Number(ing.currentStock ?? 0) + delta);
    const now = nowIso();
    await col(COLLECTIONS.ingredients).updateOne({ _id: ing._id }, { $set: { currentStock: nextStock, updatedAt: now } });
    await col(COLLECTIONS.stockMovements).insertOne({
        _id: newId(),
        tenantId: actor.tenantId,
        branchId: ing.branchId,
        ingredientId: ing._id,
        ingredientName: ing.name,
        movementType,
        deltaQuantity: delta,
        unit: ing.unit,
        reason,
        recordedBy: actor.fullName,
        createdAt: now,
    });
    const updated = await col(COLLECTIONS.ingredients).findOne({ _id: ing._id });
    sendOk(res, enrichIngredient(updated), req);
}));
inventoryRouter.post('/inventory/transfers', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const sourceId = String(req.body?.sourceIngredientId ?? '');
    const targetBranchId = String(req.body?.targetBranchId ?? '');
    const qty = Number(req.body?.quantity ?? 0);
    if (qty <= 0)
        throw ApiException.badRequest('INVALID_QTY', 'Transfer quantity must be positive.');
    const src = await col(COLLECTIONS.ingredients).findOne({ _id: sourceId, tenantId: actor.tenantId });
    if (!src)
        throw ApiException.notFound('INGREDIENT_NOT_FOUND', 'Source ingredient not found.');
    const targetBranch = await col(COLLECTIONS.branches).findOne({ _id: targetBranchId, tenantId: actor.tenantId });
    if (!targetBranch)
        throw ApiException.forbidden('BRANCH_MISMATCH', 'Target branch does not belong to this hotel.');
    const now = nowIso();
    const newSrcStock = Math.max(0, Number(src.currentStock ?? 0) - qty);
    await col(COLLECTIONS.ingredients).updateOne({ _id: src._id }, { $set: { currentStock: newSrcStock, updatedAt: now } });
    await col(COLLECTIONS.stockMovements).insertOne({
        _id: newId(),
        tenantId: actor.tenantId,
        branchId: src.branchId,
        ingredientId: src._id,
        ingredientName: src.name,
        movementType: 'TRANSFER',
        deltaQuantity: -qty,
        unit: src.unit,
        reason: `Transferred to ${targetBranch.name}`,
        recordedBy: actor.fullName,
        createdAt: now,
    });
    let dst = await col(COLLECTIONS.ingredients).findOne({
        tenantId: actor.tenantId,
        branchId: targetBranchId,
        name: src.name,
    });
    if (dst) {
        await col(COLLECTIONS.ingredients).updateOne({ _id: dst._id }, { $set: { currentStock: Number(dst.currentStock ?? 0) + qty, updatedAt: now } });
    }
    else {
        dst = {
            _id: newId(),
            tenantId: actor.tenantId,
            branchId: targetBranchId,
            sku: src.sku,
            name: src.name,
            category: src.category,
            unit: src.unit,
            currentStock: qty,
            reorderLevel: src.reorderLevel,
            unitCostMinor: src.unitCostMinor,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.ingredients).insertOne(dst);
    }
    await col(COLLECTIONS.stockMovements).insertOne({
        _id: newId(),
        tenantId: actor.tenantId,
        branchId: targetBranchId,
        ingredientId: dst._id,
        ingredientName: dst.name,
        movementType: 'TRANSFER',
        deltaQuantity: qty,
        unit: dst.unit,
        reason: `Received from branch ${src.branchId}`,
        recordedBy: actor.fullName,
        createdAt: now,
    });
    sendOk(res, { transferred: true, quantity: qty, targetBranchId }, req);
}));
inventoryRouter.get('/inventory/movements', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.stockMovements).find(filter).sort({ createdAt: -1 }).limit(200).toArray();
    sendOk(res, toDtoList(list), req);
}));
inventoryRouter.get('/inventory/recipes', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage');
    const list = await col(COLLECTIONS.recipes).find({ tenantId: actor.tenantId }).toArray();
    sendOk(res, toDtoList(list), req);
}));
inventoryRouter.post('/inventory/recipes', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const menuItemId = String(req.body?.menuItemId ?? '');
    if (!menuItemId)
        throw ApiException.badRequest('MENU_ITEM_REQUIRED', 'menuItemId is required.');
    const existing = await col(COLLECTIONS.recipes).findOne({ tenantId: actor.tenantId, menuItemId });
    const now = nowIso();
    const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    const menuItem = await col(COLLECTIONS.menuItems).findOne({ _id: menuItemId, tenantId: actor.tenantId });
    if (existing) {
        await col(COLLECTIONS.recipes).updateOne({ _id: existing._id }, { $set: { lines, menuItemName: req.body?.menuItemName ?? menuItem?.name ?? existing.menuItemName, updatedAt: now } });
        sendOk(res, toDto(await col(COLLECTIONS.recipes).findOne({ _id: existing._id })), req);
    }
    else {
        const doc = {
            _id: newId(),
            tenantId: actor.tenantId,
            menuItemId,
            menuItemName: req.body?.menuItemName ?? menuItem?.name ?? menuItemId,
            lines,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.recipes).insertOne(doc);
        sendOk(res, toDto(doc), req);
    }
}));
inventoryRouter.delete('/inventory/recipes/:recipeId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const existing = await col(COLLECTIONS.recipes).findOne({
        _id: req.params.recipeId,
        tenantId: actor.tenantId,
    });
    if (!existing)
        throw ApiException.notFound('RECIPE_NOT_FOUND', 'Recipe not found.');
    await col(COLLECTIONS.recipes).deleteOne({ _id: existing._id });
    sendOk(res, { deleted: true, id: req.params.recipeId }, req);
}));
inventoryRouter.get('/suppliers', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage', 'purchases.request');
    const list = await col(COLLECTIONS.suppliers).find({ tenantId: actor.tenantId }).sort({ name: 1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
inventoryRouter.post('/suppliers', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const name = String(req.body?.name ?? '').trim();
    if (!name)
        throw ApiException.badRequest('SUPPLIER_NAME_REQUIRED', 'Supplier name is required.');
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        name,
        contactName: String(req.body?.contactName ?? ''),
        phone: String(req.body?.phone ?? ''),
        email: String(req.body?.email ?? ''),
        gstin: req.body?.gstin ?? '',
        address: req.body?.address ?? '',
        active: req.body?.active !== false,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.suppliers).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
inventoryRouter.patch('/suppliers/:supplierId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const existing = await col(COLLECTIONS.suppliers).findOne({
        _id: req.params.supplierId,
        tenantId: actor.tenantId,
    });
    if (!existing)
        throw ApiException.notFound('SUPPLIER_NOT_FOUND', 'Supplier not found.');
    const patch = { updatedAt: nowIso() };
    for (const k of ['name', 'contactName', 'phone', 'email', 'gstin', 'address', 'active']) {
        if (req.body?.[k] !== undefined)
            patch[k] = req.body[k];
    }
    await col(COLLECTIONS.suppliers).updateOne({ _id: existing._id }, { $set: patch });
    sendOk(res, toDto(await col(COLLECTIONS.suppliers).findOne({ _id: existing._id })), req);
}));
inventoryRouter.get('/purchases', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage', 'purchases.request');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.purchaseOrders).find(filter).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
inventoryRouter.get('/inventory/purchase-summary', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.read', 'inventory.manage', 'purchases.request');
    const branchId = resolveBranchId(actor, req.query.branchId ? String(req.query.branchId) : null);
    const period = String(req.query.period ?? 'MONTH').toUpperCase();
    const fromParam = req.query.from ? String(req.query.from).trim() : '';
    const toParam = req.query.to ? String(req.query.to).trim() : '';
    const now = new Date();
    let sinceMs = null;
    let untilMs = null;
    if (period === 'WEEK') {
        sinceMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    }
    else if (period === 'MONTH') {
        sinceMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    }
    else if (period === 'YEAR') {
        sinceMs = new Date(now.getFullYear(), 0, 1).getTime();
    }
    else if (period === 'CUSTOM') {
        if (fromParam) {
            const parsed = new Date(`${fromParam}T00:00:00`).getTime();
            if (Number.isFinite(parsed))
                sinceMs = parsed;
        }
        if (toParam) {
            const parsed = new Date(`${toParam}T23:59:59.999`).getTime();
            if (Number.isFinite(parsed))
                untilMs = parsed;
        }
    }
    const filter = {
        tenantId: actor.tenantId,
        branchId,
        movementType: { $in: ['RECEIPT', 'PURCHASE', 'OPENING_STOCK'] },
    };
    const docs = await col(COLLECTIONS.stockMovements).find(filter).sort({ purchasedAt: -1, createdAt: -1 }).toArray();
    const scoped = sinceMs !== null || untilMs !== null
        ? docs.filter((d) => {
            const t = new Date(String(d.purchasedAt || d.createdAt || '')).getTime();
            if (!Number.isFinite(t))
                return false;
            if (sinceMs !== null && t < sinceMs)
                return false;
            if (untilMs !== null && t > untilMs)
                return false;
            return true;
        })
        : docs;
    const itemMap = new Map();
    let totalSpendMinor = 0;
    const entries = scoped.map((d) => {
        const qty = Math.max(0, Number(d.deltaQuantity ?? d.quantity ?? 0));
        const totalCostMinor = Math.max(0, Number(d.totalCostMinor ?? 0));
        const unitCostMinor = Number(d.unitCostMinor ?? (qty > 0 ? Math.round(totalCostMinor / qty) : 0));
        const dateStr = String(d.purchasedAt || d.createdAt);
        const name = String(d.ingredientName || 'Item');
        const unit = String(d.unit || 'kg');
        const key = `${name.trim().toLowerCase()}__${unit.trim().toLowerCase()}`;
        totalSpendMinor += totalCostMinor;
        const cur = itemMap.get(key) ?? {
            ingredientId: String(d.ingredientId || ''),
            name,
            unit,
            totalQuantity: 0,
            totalCostMinor: 0,
            entryCount: 0,
            lastPurchasedAt: dateStr,
            lastSupplierName: '',
        };
        cur.totalQuantity += qty;
        cur.totalCostMinor += totalCostMinor;
        cur.entryCount += 1;
        if (dateStr >= cur.lastPurchasedAt) {
            cur.lastPurchasedAt = dateStr;
            if (d.supplierName)
                cur.lastSupplierName = String(d.supplierName);
        }
        itemMap.set(key, cur);
        return {
            id: String(d._id),
            ingredientId: String(d.ingredientId || ''),
            itemName: name,
            quantity: qty,
            unit,
            unitCostMinor,
            totalCostMinor,
            supplierName: String(d.supplierName || ''),
            notes: String(d.reason || d.notes || ''),
            purchasedAt: dateStr,
            recordedBy: String(d.recordedBy || ''),
        };
    });
    const items = Array.from(itemMap.values()).sort((a, b) => b.totalCostMinor - a.totalCostMinor || b.totalQuantity - a.totalQuantity);
    sendOk(res, { period, totalSpendMinor, entryCount: entries.length, totalItems: items.length, items, entries }, req);
}));
inventoryRouter.post('/inventory/stock-entries', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.manage', 'purchases.request', 'inventory.adjust_limited');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : (req.query.branchId ? String(req.query.branchId) : null));
    const itemName = String(req.body?.itemName ?? '').trim();
    const quantity = Number(req.body?.quantity ?? 0);
    const unit = String(req.body?.unit ?? 'kg').trim() || 'kg';
    const totalCostMinor = Math.max(0, Math.round(Number(req.body?.totalCostMinor ?? 0)));
    const supplierName = String(req.body?.supplierName ?? '').trim();
    const notes = String(req.body?.notes ?? '').trim();
    const purchasedAt = req.body?.purchasedAt ? new Date(String(req.body.purchasedAt)).toISOString() : nowIso();
    const addToExpense = req.body?.addToExpense !== false;
    if (!itemName)
        throw ApiException.badRequest('NAME_REQUIRED', 'Item name is required.');
    if (!Number.isFinite(quantity) || quantity <= 0) {
        throw ApiException.badRequest('INVALID_QTY', 'Quantity must be greater than 0.');
    }
    const unitCostMinor = req.body?.unitCostMinor !== undefined
        ? Math.max(0, Math.round(Number(req.body.unitCostMinor)))
        : Math.round(totalCostMinor / quantity);
    const now = nowIso();
    let ing = req.body?.ingredientId
        ? await col(COLLECTIONS.ingredients).findOne({ _id: String(req.body.ingredientId), tenantId: actor.tenantId })
        : null;
    if (!ing) {
        const allIngs = await col(COLLECTIONS.ingredients).find({ tenantId: actor.tenantId, branchId }).toArray();
        ing = allIngs.find((x) => String(x.name || '').trim().toLowerCase() === itemName.toLowerCase()) ?? null;
    }
    if (ing) {
        await col(COLLECTIONS.ingredients).updateOne({ _id: ing._id }, {
            $set: {
                unit,
                unitCostMinor: unitCostMinor > 0 ? unitCostMinor : Number(ing.unitCostMinor ?? 0),
                currentStock: Number(ing.currentStock ?? 0) + quantity,
                updatedAt: now,
            },
        });
    }
    else {
        ing = {
            _id: newId(),
            tenantId: actor.tenantId,
            branchId,
            sku: `STK-${Date.now().toString().slice(-5)}`,
            name: itemName,
            category: 'STOCK',
            unit,
            currentStock: quantity,
            reorderLevel: 0,
            unitCostMinor,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.ingredients).insertOne(ing);
    }
    const entryId = newId();
    let expenseId = null;
    if (addToExpense && totalCostMinor > 0) {
        expenseId = newId();
        await col(COLLECTIONS.expenses).insertOne({
            _id: expenseId,
            tenantId: actor.tenantId,
            branchId,
            category: 'SUPPLIES',
            description: `Stock Purchase: ${quantity} ${unit} ${ing.name}${supplierName ? ` (${supplierName})` : ''}`,
            amountMinor: totalCostMinor,
            currency: 'INR',
            referenceId: entryId,
            incurredAt: purchasedAt,
            recordedBy: actor.fullName,
            createdAt: now,
        });
    }
    const movement = {
        _id: entryId,
        tenantId: actor.tenantId,
        branchId,
        ingredientId: String(ing._id),
        ingredientName: ing.name,
        movementType: 'PURCHASE',
        deltaQuantity: quantity,
        quantity,
        unit,
        unitCostMinor,
        totalCostMinor,
        supplierName,
        expenseId,
        reason: notes || `Stock purchased${supplierName ? ` from ${supplierName}` : ''}`,
        notes,
        purchasedAt,
        recordedBy: actor.fullName,
        createdAt: now,
    };
    await col(COLLECTIONS.stockMovements).insertOne(movement);
    await recordAudit(actor, actor.tenantId, branchId, 'STOCK_ENTRY_ADDED', 'StockMovement', entryId, `${quantity} ${unit} ${ing.name} · ₹${(totalCostMinor / 100).toFixed(2)}`);
    sendOk(res, toDto(movement), req);
}));
inventoryRouter.delete('/inventory/stock-entries/:entryId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'inventory.manage');
    const entry = await col(COLLECTIONS.stockMovements).findOne({
        _id: req.params.entryId,
        tenantId: actor.tenantId,
    });
    if (!entry)
        throw ApiException.notFound('ENTRY_NOT_FOUND', 'Stock entry not found.');
    if (entry.expenseId) {
        await col(COLLECTIONS.expenses).deleteOne({ _id: entry.expenseId, tenantId: actor.tenantId });
    }
    const ing = await col(COLLECTIONS.ingredients).findOne({ _id: entry.ingredientId, tenantId: actor.tenantId });
    if (ing) {
        const nextStock = Math.max(0, Number(ing.currentStock ?? 0) - Number(entry.deltaQuantity ?? 0));
        await col(COLLECTIONS.ingredients).updateOne({ _id: ing._id }, { $set: { currentStock: nextStock, updatedAt: nowIso() } });
    }
    await col(COLLECTIONS.stockMovements).deleteOne({ _id: entry._id });
    await recordAudit(actor, actor.tenantId, entry.branchId, 'STOCK_ENTRY_DELETED', 'StockMovement', String(entry._id), entry.ingredientName);
    sendOk(res, { deleted: true, id: req.params.entryId }, req);
}));
inventoryRouter.post('/purchases/requests', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'purchases.request', 'inventory.manage');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
    const totalMinor = lines.reduce((sum, l) => sum + Number(l.quantity || 0) * Number(l.unitCostMinor || 0), 0);
    const now = nowIso();
    const count = await col(COLLECTIONS.purchaseOrders).countDocuments({ tenantId: actor.tenantId });
    const supplier = req.body?.supplierId
        ? await col(COLLECTIONS.suppliers).findOne({ _id: req.body.supplierId, tenantId: actor.tenantId })
        : null;
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        poNumber: `PO-${1001 + count}`,
        supplierId: req.body?.supplierId ?? '',
        supplierName: req.body?.supplierName ?? supplier?.name ?? '',
        status: 'REQUESTED',
        lines,
        totalMinor,
        currency: 'INR',
        notes: req.body?.notes ?? '',
        requestedBy: actor.fullName,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.purchaseOrders).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
inventoryRouter.post('/purchases/:poId/approve', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'purchases.approve');
    const po = await col(COLLECTIONS.purchaseOrders).findOne({ _id: req.params.poId, tenantId: actor.tenantId });
    if (!po)
        throw ApiException.notFound('PO_NOT_FOUND', 'Purchase order not found.');
    const now = nowIso();
    await col(COLLECTIONS.purchaseOrders).updateOne({ _id: po._id }, { $set: { status: 'APPROVED', approvedBy: actor.fullName, approvedAt: now, updatedAt: now } });
    sendOk(res, toDto(await col(COLLECTIONS.purchaseOrders).findOne({ _id: po._id })), req);
}));
inventoryRouter.post('/purchases/:poId/receive', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'inventory.manage', 'purchases.request');
    const po = await col(COLLECTIONS.purchaseOrders).findOne({ _id: req.params.poId, tenantId: actor.tenantId });
    if (!po)
        throw ApiException.notFound('PO_NOT_FOUND', 'Purchase order not found.');
    const now = nowIso();
    for (const line of po.lines || []) {
        const ing = await col(COLLECTIONS.ingredients).findOne({ _id: line.ingredientId, tenantId: actor.tenantId });
        if (!ing)
            continue;
        const qty = Number(line.quantity || 0);
        await col(COLLECTIONS.ingredients).updateOne({ _id: ing._id }, { $set: { currentStock: Number(ing.currentStock ?? 0) + qty, updatedAt: now } });
        await col(COLLECTIONS.stockMovements).insertOne({
            _id: newId(),
            tenantId: actor.tenantId,
            branchId: po.branchId,
            ingredientId: ing._id,
            ingredientName: ing.name,
            movementType: 'RECEIPT',
            deltaQuantity: qty,
            unit: ing.unit,
            referenceId: po.poNumber,
            reason: `Received against ${po.poNumber}`,
            recordedBy: actor.fullName,
            createdAt: now,
        });
    }
    await col(COLLECTIONS.purchaseOrders).updateOne({ _id: po._id }, { $set: { status: 'RECEIVED', receivedBy: actor.fullName, receivedAt: now, updatedAt: now } });
    await recordAudit(actor, actor.tenantId, po.branchId, 'PO_RECEIVED', 'PurchaseOrder', String(po._id), po.poNumber);
    sendOk(res, toDto(await col(COLLECTIONS.purchaseOrders).findOne({ _id: po._id })), req);
}));
inventoryRouter.post('/purchases/:poId/cancel', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'purchases.approve', 'inventory.manage');
    const po = await col(COLLECTIONS.purchaseOrders).findOne({ _id: req.params.poId, tenantId: actor.tenantId });
    if (!po)
        throw ApiException.notFound('PO_NOT_FOUND', 'Purchase order not found.');
    await col(COLLECTIONS.purchaseOrders).updateOne({ _id: po._id }, { $set: { status: 'CANCELLED', updatedAt: nowIso() } });
    sendOk(res, toDto(await col(COLLECTIONS.purchaseOrders).findOne({ _id: po._id })), req);
}));
inventoryRouter.get('/expenses', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'finance.read', 'reports.shift.read');
    const branchIdParam = req.query.branchId ? String(req.query.branchId) : null;
    const allBranches = req.query.allBranches === 'true';
    const filter = { tenantId: actor.tenantId };
    if (!(allBranches && actor.role === ROLES.HOTEL_ADMIN && !branchIdParam)) {
        filter.branchId = resolveBranchId(actor, branchIdParam);
    }
    const list = await col(COLLECTIONS.expenses).find(filter).sort({ incurredAt: -1, createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
inventoryRouter.post('/expenses', asyncHandler(async (req, res) => {
    const actor = await requireAnyTenantPermission(req, 'finance.read', 'reports.shift.read');
    const branchId = resolveBranchId(actor, req.body?.branchId ? String(req.body.branchId) : null);
    const now = nowIso();
    const doc = {
        _id: newId(),
        tenantId: actor.tenantId,
        branchId,
        category: String(req.body?.category ?? 'GENERAL'),
        description: String(req.body?.description ?? ''),
        amountMinor: Math.max(0, Number(req.body?.amountMinor ?? 0)),
        currency: 'INR',
        incurredAt: req.body?.incurredAt ?? now,
        recordedBy: actor.fullName,
        createdAt: now,
    };
    await col(COLLECTIONS.expenses).insertOne(doc);
    await recordAudit(actor, actor.tenantId, branchId, 'EXPENSE_ADDED', 'Expense', doc._id, `${doc.category}: ${doc.description} (₹${(doc.amountMinor / 100).toFixed(2)})`);
    sendOk(res, toDto(doc), req);
}));
//# sourceMappingURL=inventoryRoutes.js.map