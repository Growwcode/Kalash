package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "day_close_records")
public class DayCloseRecord extends BaseTenantDocument {
    private String businessDate;
    private long grossSalesMinor;
    private long discountsMinor;
    private long netSalesMinor;
    private long taxMinor;
    private long serviceChargeMinor;
    private long cashCollectedMinor;
    private long upiCollectedMinor;
    private long cardCollectedMinor;
    private long otherCollectedMinor;
    private long totalCollectedMinor;
    private long refundsMinor;
    private long expensesMinor;
    private long varianceMinor;
    private int ordersCount;
    private int cancelledCount;
    private int invoicesCount;
    private String closedByEmail;
    private Instant closedAt = Instant.now();
    private String notes;

    public String getBusinessDate() { return businessDate; }
    public void setBusinessDate(String businessDate) { this.businessDate = businessDate; }
    public long getGrossSalesMinor() { return grossSalesMinor; }
    public void setGrossSalesMinor(long grossSalesMinor) { this.grossSalesMinor = grossSalesMinor; }
    public long getDiscountsMinor() { return discountsMinor; }
    public void setDiscountsMinor(long discountsMinor) { this.discountsMinor = discountsMinor; }
    public long getNetSalesMinor() { return netSalesMinor; }
    public void setNetSalesMinor(long netSalesMinor) { this.netSalesMinor = netSalesMinor; }
    public long getTaxMinor() { return taxMinor; }
    public void setTaxMinor(long taxMinor) { this.taxMinor = taxMinor; }
    public long getServiceChargeMinor() { return serviceChargeMinor; }
    public void setServiceChargeMinor(long serviceChargeMinor) { this.serviceChargeMinor = serviceChargeMinor; }
    public long getCashCollectedMinor() { return cashCollectedMinor; }
    public void setCashCollectedMinor(long cashCollectedMinor) { this.cashCollectedMinor = cashCollectedMinor; }
    public long getUpiCollectedMinor() { return upiCollectedMinor; }
    public void setUpiCollectedMinor(long upiCollectedMinor) { this.upiCollectedMinor = upiCollectedMinor; }
    public long getCardCollectedMinor() { return cardCollectedMinor; }
    public void setCardCollectedMinor(long cardCollectedMinor) { this.cardCollectedMinor = cardCollectedMinor; }
    public long getOtherCollectedMinor() { return otherCollectedMinor; }
    public void setOtherCollectedMinor(long otherCollectedMinor) { this.otherCollectedMinor = otherCollectedMinor; }
    public long getTotalCollectedMinor() { return totalCollectedMinor; }
    public void setTotalCollectedMinor(long totalCollectedMinor) { this.totalCollectedMinor = totalCollectedMinor; }
    public long getRefundsMinor() { return refundsMinor; }
    public void setRefundsMinor(long refundsMinor) { this.refundsMinor = refundsMinor; }
    public long getExpensesMinor() { return expensesMinor; }
    public void setExpensesMinor(long expensesMinor) { this.expensesMinor = expensesMinor; }
    public long getVarianceMinor() { return varianceMinor; }
    public void setVarianceMinor(long varianceMinor) { this.varianceMinor = varianceMinor; }
    public int getOrdersCount() { return ordersCount; }
    public void setOrdersCount(int ordersCount) { this.ordersCount = ordersCount; }
    public int getCancelledCount() { return cancelledCount; }
    public void setCancelledCount(int cancelledCount) { this.cancelledCount = cancelledCount; }
    public int getInvoicesCount() { return invoicesCount; }
    public void setInvoicesCount(int invoicesCount) { this.invoicesCount = invoicesCount; }
    public String getClosedByEmail() { return closedByEmail; }
    public void setClosedByEmail(String closedByEmail) { this.closedByEmail = closedByEmail; }
    public Instant getClosedAt() { return closedAt; }
    public void setClosedAt(Instant closedAt) { this.closedAt = closedAt; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
}
