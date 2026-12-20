package com.kalas.hospitality.domain;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.common.MoneyMath;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDate;
import java.time.LocalTime;

@Document(collection = "promo_coupons")
@CompoundIndex(name = "idx_coupon_tenant_code", def = "{'tenantId': 1, 'code': 1}", unique = true)
public class PromoCoupon extends BaseTenantDocument {
    private String code;
    private String title;
    private String description;
    private String discountType = "PERCENT"; // PERCENT or FLAT
    private int percentOff = 10;
    private long flatOffMinor = 0L;
    private long minOrderMinor = 0L;
    private long maxDiscountMinor = 0L;
    private String validFrom;
    private String validUntil;
    private boolean happyHourOnly = false;
    private String happyHourStart = "15:00";
    private String happyHourEnd = "18:00";
    private boolean active = true;
    private int usageCount = 0;

    public long evaluateDiscount(long subtotalMinor, LocalDate today, LocalTime nowTime) {
        if (!active) {
            throw ApiException.badRequest("COUPON_INACTIVE", "Promo coupon '" + code + "' is currently paused.");
        }
        if (validFrom != null && !validFrom.isBlank() && today.isBefore(LocalDate.parse(validFrom))) {
            throw ApiException.badRequest("COUPON_NOT_STARTED", "Promo coupon '" + code + "' is not active yet.");
        }
        if (validUntil != null && !validUntil.isBlank() && today.isAfter(LocalDate.parse(validUntil))) {
            throw ApiException.badRequest("COUPON_EXPIRED", "Promo coupon '" + code + "' has expired.");
        }
        if (subtotalMinor < minOrderMinor) {
            throw ApiException.badRequest(
                    "MIN_ORDER_NOT_MET",
                    String.format("Minimum order of %.2f required for coupon %s.", minOrderMinor / 100.0, code)
            );
        }
        if (happyHourOnly && happyHourStart != null && happyHourEnd != null
                && !happyHourStart.isBlank() && !happyHourEnd.isBlank()) {
            LocalTime start = LocalTime.parse(happyHourStart);
            LocalTime end = LocalTime.parse(happyHourEnd);
            if (nowTime.isBefore(start) || nowTime.isAfter(end)) {
                throw ApiException.badRequest(
                        "OUTSIDE_HAPPY_HOUR",
                        String.format("Coupon %s is valid only between %s and %s.", code, happyHourStart, happyHourEnd)
                );
            }
        }
        long computed = "FLAT".equalsIgnoreCase(discountType)
                ? Math.min(subtotalMinor, Math.max(0L, flatOffMinor))
                : MoneyMath.applyPercent(subtotalMinor, Math.max(0, Math.min(100, percentOff)));
        if (maxDiscountMinor > 0 && computed > maxDiscountMinor) {
            computed = maxDiscountMinor;
        }
        return Math.max(0L, computed);
    }

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code != null ? code.trim().toUpperCase() : null; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getDiscountType() { return discountType; }
    public void setDiscountType(String discountType) { this.discountType = discountType; }
    public int getPercentOff() { return percentOff; }
    public void setPercentOff(int percentOff) { this.percentOff = percentOff; }
    public long getFlatOffMinor() { return flatOffMinor; }
    public void setFlatOffMinor(long flatOffMinor) { this.flatOffMinor = flatOffMinor; }
    public long getMinOrderMinor() { return minOrderMinor; }
    public void setMinOrderMinor(long minOrderMinor) { this.minOrderMinor = minOrderMinor; }
    public long getMaxDiscountMinor() { return maxDiscountMinor; }
    public void setMaxDiscountMinor(long maxDiscountMinor) { this.maxDiscountMinor = maxDiscountMinor; }
    public String getValidFrom() { return validFrom; }
    public void setValidFrom(String validFrom) { this.validFrom = validFrom; }
    public String getValidUntil() { return validUntil; }
    public void setValidUntil(String validUntil) { this.validUntil = validUntil; }
    public boolean isHappyHourOnly() { return happyHourOnly; }
    public void setHappyHourOnly(boolean happyHourOnly) { this.happyHourOnly = happyHourOnly; }
    public String getHappyHourStart() { return happyHourStart; }
    public void setHappyHourStart(String happyHourStart) { this.happyHourStart = happyHourStart; }
    public String getHappyHourEnd() { return happyHourEnd; }
    public void setHappyHourEnd(String happyHourEnd) { this.happyHourEnd = happyHourEnd; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public int getUsageCount() { return usageCount; }
    public void setUsageCount(int usageCount) { this.usageCount = usageCount; }
}
