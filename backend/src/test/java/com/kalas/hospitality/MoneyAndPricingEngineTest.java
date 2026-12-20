package com.kalas.hospitality;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.common.MoneyMath;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.MenuItem;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.service.OrderPricingEngine;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class MoneyAndPricingEngineTest {
    private final OrderPricingEngine engine = new OrderPricingEngine();

    @Test
    void integerMinorUnitRoundingUsesHalfUp() {
        assertEquals(125L, MoneyMath.applyBasisPoints(2500L, 500)); // 5% of 2500
        assertEquals(3L, MoneyMath.applyBasisPoints(50L, 500));     // 2.5 -> 3 HALF_UP
        assertEquals(3300L, MoneyMath.applyPercent(33000L, 10));
    }

    @Test
    void calculatesDineInTotalsWithVariantsModifiersAndTaxes() {
        Branch branch = new Branch();
        branch.setTaxRateBps(500);
        branch.setServiceChargeBps(500);

        MenuItem item = new MenuItem();
        item.setId("item-1");
        item.setName("Paneer Tikka");
        item.setBasePriceMinor(30000L);
        item.setTaxRateBps(500);
        item.setStation("TANDOOR");
        item.setAvailable(true);
        item.setVariants(List.of(new MenuItem.MenuVariant("v-large", "Platter", 10000L)));
        item.setModifiers(List.of(new MenuItem.MenuModifier("m-cheese", "Cheese", 5000L, true)));

        var snap = engine.buildSnapshot(
                item,
                new OrderPricingEngine.OrderLineInput("item-1", "v-large", List.of("m-cheese"), 2, "Extra crisp"),
                "DINE_IN"
        );

        assertEquals(40000L, snap.getUnitPriceMinor());
        assertEquals(5000L, snap.getModifierTotalMinor());

        Order.OrderTotals totals = engine.calculateTotals(List.of(snap), branch, "DINE_IN", 10, 0L);
        // Gross = (40000 + 5000) * 2 = 90000; Discount 10% = 9000; Net = 81000
        // Service charge 5% = 4050; Tax 5% = 4050; Total = 89100
        assertEquals(90000L, totals.getSubtotalMinor());
        assertEquals(9000L, totals.getDiscountMinor());
        assertEquals(4050L, totals.getServiceChargeMinor());
        assertEquals(4050L, totals.getTaxMinor());
        assertEquals(89100L, totals.getTotalMinor());
    }

    @Test
    void rejectsUnavailableItemsAndInvalidCoupons() {
        MenuItem unavailable = new MenuItem();
        unavailable.setId("item-x");
        unavailable.setName("Seasonal Tart");
        unavailable.setAvailable(false);

        assertThrows(ApiException.class, () ->
                engine.buildSnapshot(unavailable, new OrderPricingEngine.OrderLineInput("item-x", null, List.of(), 1, null), "DINE_IN")
        );
        assertThrows(ApiException.class, () -> engine.calculateCouponDiscount(50000L, "FAKE_COUPON"));
        assertEquals(5000L, engine.calculateCouponDiscount(50000L, "WELCOME10"));
    }

    @Test
    void enforcesVariationSpecificAddonPricingAndMaxAddonSelectionLimit() {
        MenuItem pizza = new MenuItem();
        pizza.setId("pizza-1");
        pizza.setName("Mexican Farm House");
        pizza.setBasePriceMinor(22000L);
        pizza.setAvailable(true);
        pizza.setVariants(List.of(
                new MenuItem.MenuVariant("v-sm", "Small", 0L),
                new MenuItem.MenuVariant("v-md", "Medium", 19000L)
        ));
        pizza.setAddonGroups(List.of(
                new MenuItem.AddonGroup("grp-add", "Pizza Addons", 0, 4, List.of(
                        new MenuItem.AddonOption("opt-cb", "Cheese Burst", 6000L, Map.of("v-md", 12000L), true),
                        new MenuItem.AddonOption("opt-1", "Onion", 0L, Map.of(), true),
                        new MenuItem.AddonOption("opt-2", "Tomato", 0L, Map.of(), true),
                        new MenuItem.AddonOption("opt-3", "Capsicum", 0L, Map.of(), true),
                        new MenuItem.AddonOption("opt-4", "Mushroom", 0L, Map.of(), true)
                ))
        ));

        var medSnap = engine.buildSnapshot(
                pizza,
                new OrderPricingEngine.OrderLineInput("pizza-1", "v-md", List.of("opt-cb", "opt-1"), 1, null),
                "DINE_IN"
        );
        assertEquals(41000L, medSnap.getUnitPriceMinor());
        assertEquals(12000L, medSnap.getModifierTotalMinor());

        ApiException limitEx = assertThrows(ApiException.class, () -> engine.buildSnapshot(
                pizza,
                new OrderPricingEngine.OrderLineInput("pizza-1", "v-md", List.of("opt-cb", "opt-1", "opt-2", "opt-3", "opt-4"), 1, null),
                "DINE_IN"
        ));
        assertEquals("ADDON_LIMIT_EXCEEDED", limitEx.getCode());
    }

    @Test
    void buildsStandaloneAddonLinesWithSeparateNamesAndZeroBasePrice() {
        MenuItem tikka = new MenuItem();
        tikka.setId("tikka-1");
        tikka.setName("Smoked Paneer Tikka");
        tikka.setBasePriceMinor(34000L);
        tikka.setAvailable(true);
        tikka.setModifiers(List.of(
                new MenuItem.MenuModifier("m-chutney", "Extra Mint Chutney", 2500L, true),
                new MenuItem.MenuModifier("m-malai", "Malai Glaze", 4500L, true)
        ));

        var chutneySnap = engine.buildSnapshot(
                tikka,
                new OrderPricingEngine.OrderLineInput("tikka-1", null, List.of("m-chutney"), 1, null, true),
                "DINE_IN"
        );
        var malaiSnap = engine.buildSnapshot(
                tikka,
                new OrderPricingEngine.OrderLineInput("tikka-1", null, List.of("m-malai"), 2, null, true),
                "DINE_IN"
        );

        assertEquals(0L, chutneySnap.getUnitPriceMinor());
        assertEquals(2500L, chutneySnap.getModifierTotalMinor());
        assertEquals("Extra Mint Chutney", chutneySnap.getNameSnapshot());
        assertEquals("Extra · Smoked Paneer Tikka", chutneySnap.getVariantName());

        assertEquals(0L, malaiSnap.getUnitPriceMinor());
        assertEquals(4500L, malaiSnap.getModifierTotalMinor());
        assertEquals("Malai Glaze", malaiSnap.getNameSnapshot());
        assertEquals("Extra · Smoked Paneer Tikka", malaiSnap.getVariantName());
    }
}
