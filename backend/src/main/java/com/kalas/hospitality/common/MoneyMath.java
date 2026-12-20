package com.kalas.hospitality.common;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Exact integer minor-unit financial math with explicit HALF_UP rounding.
 * Never uses binary floating-point for currency calculations.
 */
public final class MoneyMath {
    private static final BigDecimal BPS_DIVISOR = BigDecimal.valueOf(10_000L);
    private static final BigDecimal PCT_DIVISOR = BigDecimal.valueOf(100L);

    private MoneyMath() {}

    public static long applyBasisPoints(long baseMinor, int basisPoints) {
        if (baseMinor <= 0 || basisPoints <= 0) {
            return 0L;
        }
        return BigDecimal.valueOf(baseMinor)
                .multiply(BigDecimal.valueOf(basisPoints))
                .divide(BPS_DIVISOR, 0, RoundingMode.HALF_UP)
                .longValueExact();
    }

    public static long applyPercent(long baseMinor, int percent) {
        if (baseMinor <= 0 || percent <= 0) {
            return 0L;
        }
        return BigDecimal.valueOf(baseMinor)
                .multiply(BigDecimal.valueOf(percent))
                .divide(PCT_DIVISOR, 0, RoundingMode.HALF_UP)
                .longValueExact();
    }
}
