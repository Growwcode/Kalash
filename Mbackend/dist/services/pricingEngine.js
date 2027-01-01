import { ApiException } from '../common/errors.js';
import { applyBasisPoints, applyPercent, newId } from '../common/moneyMath.js';
export function buildOrderItemSnapshot(item, input, orderType) {
    if (item.available === false) {
        throw ApiException.badRequest('ITEM_UNAVAILABLE', `Menu item '${item.name}' is currently unavailable.`);
    }
    const qty = Number(input.quantity || 0);
    if (qty <= 0 || qty > 100) {
        throw ApiException.badRequest('INVALID_QUANTITY', 'Quantity must be between 1 and 100.');
    }
    const isAddonOnly = input.addonOnly === true;
    let basePrice = 0;
    if (!isAddonOnly) {
        if (orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP') {
            basePrice = item.takeawayPriceMinor ?? item.basePriceMinor ?? 0;
        }
        else if (orderType === 'DELIVERY') {
            basePrice = item.deliveryPriceMinor ?? item.basePriceMinor ?? 0;
        }
        else {
            basePrice = item.basePriceMinor ?? 0;
        }
    }
    const variantId = isAddonOnly ? null : input.variantId || null;
    let variantName = null;
    const variants = Array.isArray(item.variants) ? item.variants : [];
    if (variantId) {
        const v = variants.find((x) => x.id === variantId);
        if (!v)
            throw ApiException.badRequest('VARIANT_NOT_FOUND', `Invalid variant for ${item.name}`);
        variantName = v.name;
        basePrice = Math.max(0, basePrice + Number(v.priceDeltaMinor || 0));
    }
    const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];
    const addonGroups = Array.isArray(item.addonGroups) ? item.addonGroups : [];
    const addonLookup = new Map();
    const addonToGroup = new Map();
    for (const g of addonGroups) {
        for (const opt of g.options || []) {
            addonLookup.set(opt.id, opt);
            addonToGroup.set(opt.id, g.id);
        }
    }
    const modSnapshots = [];
    let modifierTotal = 0;
    const groupCounts = new Map();
    for (const modId of input.modifierIds || []) {
        const mod = modifiers.find((m) => m.id === modId);
        if (mod) {
            if (mod.available === false) {
                throw ApiException.badRequest('MODIFIER_UNAVAILABLE', `Modifier '${mod.name}' is unavailable.`);
            }
            const pm = Number(mod.priceMinor || 0);
            modSnapshots.push({ id: mod.id, name: mod.name, priceMinor: pm });
            modifierTotal += pm;
            continue;
        }
        const addon = addonLookup.get(modId);
        if (addon) {
            if (addon.available === false) {
                throw ApiException.badRequest('MODIFIER_UNAVAILABLE', `Addon '${addon.name}' is unavailable.`);
            }
            const variantPrices = addon.variantPricesMinor || {};
            const addonPrice = variantId && variantPrices[variantId] !== undefined
                ? Number(variantPrices[variantId])
                : Number(addon.priceMinor || 0);
            modSnapshots.push({ id: addon.id, name: addon.name, priceMinor: addonPrice });
            modifierTotal += addonPrice;
            const gId = addonToGroup.get(modId);
            if (gId)
                groupCounts.set(gId, (groupCounts.get(gId) ?? 0) + 1);
            continue;
        }
        throw ApiException.badRequest('MODIFIER_NOT_FOUND', `Invalid modifier ${modId}`);
    }
    if (!isAddonOnly) {
        for (const g of addonGroups) {
            const count = groupCounts.get(g.id) ?? 0;
            if (g.maxSelect > 0 && count > g.maxSelect) {
                throw ApiException.badRequest('ADDON_LIMIT_EXCEEDED', `You can select max ${g.maxSelect} addon(s) for ${g.name}.`);
            }
            if (g.minSelect > 0 && count < g.minSelect) {
                throw ApiException.badRequest('ADDON_MIN_REQUIRED', `Please select at least ${g.minSelect} option(s) for ${g.name}.`);
            }
        }
    }
    if (isAddonOnly && modSnapshots.length === 0) {
        throw ApiException.badRequest('ADDON_REQUIRED', 'Select at least one addon or modifier.');
    }
    return {
        lineId: newId(),
        menuItemId: item._id ?? item.id,
        nameSnapshot: isAddonOnly ? modSnapshots.map((m) => m.name).join(', ') : item.name,
        variantName: isAddonOnly ? `Extra · ${item.name}` : variantName,
        quantity: qty,
        unitPriceMinor: basePrice,
        modifierTotalMinor: modifierTotal,
        modifiers: modSnapshots,
        station: item.station || 'HOT_KITCHEN',
        notes: input.notes || null,
        kitchenStatus: 'PENDING',
        taxRateBps: Number(item.taxRateBps ?? 500),
    };
}
export function calculateTotals(items, branch, orderType, discountPercent = 0, extraDiscountMinor = 0) {
    let subtotal = 0;
    let itemWeightedTax = 0;
    const defaultTaxBps = Number(branch?.taxRateBps ?? 500);
    for (const item of items) {
        if (item.kitchenStatus === 'CANCELLED')
            continue;
        const lineSubtotal = (Number(item.unitPriceMinor || 0) + Number(item.modifierTotalMinor || 0)) * Number(item.quantity || 0);
        subtotal += lineSubtotal;
    }
    const clampedPct = Math.max(0, Math.min(Math.trunc(discountPercent || 0), 100));
    let discount = applyPercent(subtotal, clampedPct);
    discount = Math.min(subtotal, discount + Math.max(0, Math.trunc(extraDiscountMinor || 0)));
    const discountedSubtotal = Math.max(0, subtotal - discount);
    if (subtotal > 0) {
        for (const item of items) {
            if (item.kitchenStatus === 'CANCELLED')
                continue;
            const lineGross = (Number(item.unitPriceMinor || 0) + Number(item.modifierTotalMinor || 0)) * Number(item.quantity || 0);
            const lineNet = Math.round((lineGross * discountedSubtotal) / subtotal);
            const taxBps = Number(item.taxRateBps || 0) > 0 ? Number(item.taxRateBps) : defaultTaxBps;
            itemWeightedTax += applyBasisPoints(lineNet, taxBps);
        }
    }
    const serviceCharge = orderType === 'DINE_IN' && Number(branch?.serviceChargeBps || 0) > 0
        ? applyBasisPoints(discountedSubtotal, Number(branch.serviceChargeBps))
        : 0;
    const deliveryFee = orderType === 'DELIVERY' ? 4000 : 0;
    const total = discountedSubtotal + serviceCharge + deliveryFee + itemWeightedTax;
    return {
        subtotalMinor: subtotal,
        discountMinor: discount,
        serviceChargeMinor: serviceCharge,
        deliveryFeeMinor: deliveryFee,
        taxMinor: itemWeightedTax,
        totalMinor: total,
        currency: 'INR',
    };
}
export function calculateCouponDiscount(subtotalMinor, couponCode) {
    if (!couponCode || !couponCode.trim())
        return 0;
    const code = couponCode.trim().toUpperCase();
    if (code === 'WELCOME10')
        return applyPercent(subtotalMinor, 10);
    if (code === 'FEAST100')
        return subtotalMinor >= 50000 ? 10000 : 0;
    throw ApiException.badRequest('INVALID_COUPON', 'Coupon code is invalid or expired.');
}
//# sourceMappingURL=pricingEngine.js.map