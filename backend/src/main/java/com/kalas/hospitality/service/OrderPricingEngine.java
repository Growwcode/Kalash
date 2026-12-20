package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.common.MoneyMath;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.MenuItem;
import com.kalas.hospitality.domain.Order;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class OrderPricingEngine {
    public record OrderLineInput(
            String menuItemId,
            String variantId,
            List<String> modifierIds,
            int quantity,
            String notes,
            Boolean addonOnly) {
        public OrderLineInput(String menuItemId, String variantId, List<String> modifierIds, int quantity, String notes) {
            this(menuItemId, variantId, modifierIds, quantity, notes, false);
        }
    }

    public Order.OrderItemSnapshot buildSnapshot(MenuItem item, OrderLineInput input, String orderType) {
        if (!item.isAvailable()) {
            throw ApiException.badRequest("ITEM_UNAVAILABLE", "Menu item '" + item.getName() + "' is currently unavailable.");
        }
        if (input.quantity() <= 0 || input.quantity() > 100) {
            throw ApiException.badRequest("INVALID_QUANTITY", "Quantity must be between 1 and 100.");
        }

        boolean isAddonOnly = Boolean.TRUE.equals(input.addonOnly());
        long basePrice = 0L;
        if (!isAddonOnly) {
            basePrice = switch (orderType) {
                case "TAKEAWAY", "ONLINE_PICKUP" ->
                        item.getTakeawayPriceMinor() != null ? item.getTakeawayPriceMinor() : item.getBasePriceMinor();
                case "DELIVERY" ->
                        item.getDeliveryPriceMinor() != null ? item.getDeliveryPriceMinor() : item.getBasePriceMinor();
                default -> item.getBasePriceMinor();
            };
        }

        String variantId = isAddonOnly ? null : input.variantId();
        String variantName = null;
        if (variantId != null && !variantId.isBlank()) {
            MenuItem.MenuVariant variant = item.getVariants().stream()
                    .filter(v -> v.getId().equals(variantId))
                    .findFirst()
                    .orElseThrow(() -> ApiException.badRequest("VARIANT_NOT_FOUND", "Invalid variant for " + item.getName()));
            variantName = variant.getName();
            basePrice = Math.max(0L, basePrice + variant.getPriceDeltaMinor());
        }

        List<Order.ModifierSnapshot> modSnapshots = new ArrayList<>();
        long modifierTotal = 0L;
        List<String> requestedIds = input.modifierIds() != null ? input.modifierIds() : List.of();
        Map<String, Integer> groupCounts = new java.util.HashMap<>();
        Map<String, MenuItem.AddonOption> addonLookup = new java.util.LinkedHashMap<>();
        Map<String, String> addonToGroup = new java.util.HashMap<>();
        for (MenuItem.AddonGroup group : item.getAddonGroups()) {
            for (MenuItem.AddonOption opt : group.getOptions()) {
                addonLookup.put(opt.getId(), opt);
                addonToGroup.put(opt.getId(), group.getId());
            }
        }

        for (String modId : requestedIds) {
            MenuItem.MenuModifier mod = item.getModifiers().stream()
                    .filter(m -> m.getId().equals(modId))
                    .findFirst()
                    .orElse(null);
            if (mod != null) {
                if (!mod.isAvailable()) {
                    throw ApiException.badRequest("MODIFIER_UNAVAILABLE", "Modifier '" + mod.getName() + "' is unavailable.");
                }
                modSnapshots.add(new Order.ModifierSnapshot(mod.getId(), mod.getName(), mod.getPriceMinor()));
                modifierTotal += mod.getPriceMinor();
                continue;
            }
            MenuItem.AddonOption addon = addonLookup.get(modId);
            if (addon != null) {
                if (!addon.isAvailable()) {
                    throw ApiException.badRequest("MODIFIER_UNAVAILABLE", "Addon '" + addon.getName() + "' is unavailable.");
                }
                long addonPrice = (variantId != null && addon.getVariantPricesMinor() != null && addon.getVariantPricesMinor().containsKey(variantId))
                        ? addon.getVariantPricesMinor().get(variantId)
                        : addon.getPriceMinor();
                modSnapshots.add(new Order.ModifierSnapshot(addon.getId(), addon.getName(), addonPrice));
                modifierTotal += addonPrice;
                String gId = addonToGroup.get(modId);
                if (gId != null) {
                    groupCounts.put(gId, groupCounts.getOrDefault(gId, 0) + 1);
                }
                continue;
            }
            throw ApiException.badRequest("MODIFIER_NOT_FOUND", "Invalid modifier " + modId);
        }

        if (!isAddonOnly) {
            for (MenuItem.AddonGroup group : item.getAddonGroups()) {
                int count = groupCounts.getOrDefault(group.getId(), 0);
                if (group.getMaxSelect() > 0 && count > group.getMaxSelect()) {
                    throw ApiException.badRequest("ADDON_LIMIT_EXCEEDED",
                            "You can select max " + group.getMaxSelect() + " addon(s) for " + group.getName() + ".");
                }
                if (group.getMinSelect() > 0 && count < group.getMinSelect()) {
                    throw ApiException.badRequest("ADDON_MIN_REQUIRED",
                            "Please select at least " + group.getMinSelect() + " option(s) for " + group.getName() + ".");
                }
            }
        }
        if (isAddonOnly && modSnapshots.isEmpty()) {
            throw ApiException.badRequest("ADDON_REQUIRED", "Select at least one addon or modifier.");
        }

        Order.OrderItemSnapshot snap = new Order.OrderItemSnapshot();
        snap.setLineId(UUID.randomUUID().toString());
        snap.setMenuItemId(item.getId());
        if (isAddonOnly) {
            snap.setNameSnapshot(String.join(", ", modSnapshots.stream().map(Order.ModifierSnapshot::getName).toList()));
            snap.setVariantName("Extra · " + item.getName());
        } else {
            snap.setNameSnapshot(item.getName());
            snap.setVariantName(variantName);
        }
        snap.setQuantity(input.quantity());
        snap.setUnitPriceMinor(basePrice);
        snap.setModifierTotalMinor(modifierTotal);
        snap.setModifiers(modSnapshots);
        snap.setStation(item.getStation());
        snap.setNotes(input.notes());
        snap.setKitchenStatus("PENDING");
        snap.setTaxRateBps(item.getTaxRateBps());
        return snap;
    }

    public Order.OrderTotals calculateTotals(
            List<Order.OrderItemSnapshot> items,
            Branch branch,
            String orderType,
            int discountPercent,
            long extraDiscountMinor) {
        long subtotal = 0L;
        long itemWeightedTax = 0L;
        int defaultTaxBps = branch != null ? branch.getTaxRateBps() : 500;

        for (Order.OrderItemSnapshot item : items) {
            long lineSubtotal = (item.getUnitPriceMinor() + item.getModifierTotalMinor()) * item.getQuantity();
            subtotal += lineSubtotal;
        }

        long discount = MoneyMath.applyPercent(subtotal, Math.max(0, Math.min(discountPercent, 100)));
        discount = Math.min(subtotal, discount + Math.max(0L, extraDiscountMinor));

        long discountedSubtotal = Math.max(0L, subtotal - discount);

        // Proportional tax across items after discount
        if (subtotal > 0) {
            for (Order.OrderItemSnapshot item : items) {
                long lineGross = (item.getUnitPriceMinor() + item.getModifierTotalMinor()) * item.getQuantity();
                long lineNet = Math.round((double) lineGross * discountedSubtotal / subtotal);
                int taxBps = item.getTaxRateBps() > 0 ? item.getTaxRateBps() : defaultTaxBps;
                itemWeightedTax += MoneyMath.applyBasisPoints(lineNet, taxBps);
            }
        }

        long serviceCharge = 0L;
        if ("DINE_IN".equals(orderType) && branch != null && branch.getServiceChargeBps() > 0) {
            serviceCharge = MoneyMath.applyBasisPoints(discountedSubtotal, branch.getServiceChargeBps());
        }

        long deliveryFee = "DELIVERY".equals(orderType) ? 4000L : 0L; // INR 40.00 flat delivery fee

        long total = discountedSubtotal + serviceCharge + deliveryFee + itemWeightedTax;

        Order.OrderTotals totals = new Order.OrderTotals();
        totals.setSubtotalMinor(subtotal);
        totals.setDiscountMinor(discount);
        totals.setServiceChargeMinor(serviceCharge);
        totals.setDeliveryFeeMinor(deliveryFee);
        totals.setTaxMinor(itemWeightedTax);
        totals.setTotalMinor(total);
        totals.setCurrency("INR");
        return totals;
    }

    public long calculateCouponDiscount(long subtotalMinor, String couponCode) {
        if (couponCode == null || couponCode.isBlank()) {
            return 0L;
        }
        return switch (couponCode.trim().toUpperCase()) {
            case "WELCOME10" -> MoneyMath.applyPercent(subtotalMinor, 10);
            case "FEAST100" -> subtotalMinor >= 50000 ? 10000L : 0L;
            default -> throw ApiException.badRequest("INVALID_COUPON", "Coupon code is invalid or expired.");
        };
    }

    public Map<String, Object> quoteBreakdown(Order.OrderTotals totals, String couponCode) {
        return Map.of(
                "subtotalMinor", totals.getSubtotalMinor(),
                "discountMinor", totals.getDiscountMinor(),
                "serviceChargeMinor", totals.getServiceChargeMinor(),
                "deliveryFeeMinor", totals.getDeliveryFeeMinor(),
                "taxMinor", totals.getTaxMinor(),
                "totalMinor", totals.getTotalMinor(),
                "currency", totals.getCurrency(),
                "appliedCoupon", couponCode != null ? couponCode.trim().toUpperCase() : ""
        );
    }
}
