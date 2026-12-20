package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Document(collection = "invoices")
@CompoundIndexes({
    @CompoundIndex(name = "idx_invoices_tenant_branch_num", def = "{'tenantId': 1, 'branchId': 1, 'invoiceNumber': 1}", unique = true),
    @CompoundIndex(name = "idx_invoices_tenant_order", def = "{'tenantId': 1, 'orderId': 1}"),
    @CompoundIndex(name = "idx_invoices_tenant_branch_issued", def = "{'tenantId': 1, 'branchId': 1, 'issuedAt': -1}")
})
public class Invoice extends BaseTenantDocument {
    private String orderId;
    private String orderNumber;
    private String invoiceNumber;
    private String tableNumber;
    private String orderType;
    private String customerName;
    private Integer paxCount;
    private boolean complimentary;
    private boolean immutable = true;
    private long subtotalMinor;
    private long discountMinor;
    private long serviceChargeMinor;
    private long taxMinor;
    private long totalMinor;
    private long paidMinor;
    private String currency = "INR";
    private String status = "ISSUED"; // ISSUED, PARTIALLY_PAID, PAID, REFUNDED, CREDITED
    private int reprintCount = 0;
    private String issuedBy;
    private Instant issuedAt = Instant.now();
    private List<Order.OrderItemSnapshot> items = List.of();

    public String getOrderId() { return orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }
    public String getOrderNumber() { return orderNumber; }
    public void setOrderNumber(String orderNumber) { this.orderNumber = orderNumber; }
    public String getInvoiceNumber() { return invoiceNumber; }
    public void setInvoiceNumber(String invoiceNumber) { this.invoiceNumber = invoiceNumber; }
    public boolean isImmutable() { return immutable; }
    public void setImmutable(boolean immutable) { this.immutable = immutable; }
    public long getSubtotalMinor() { return subtotalMinor; }
    public void setSubtotalMinor(long subtotalMinor) { this.subtotalMinor = subtotalMinor; }
    public long getDiscountMinor() { return discountMinor; }
    public void setDiscountMinor(long discountMinor) { this.discountMinor = discountMinor; }
    public long getServiceChargeMinor() { return serviceChargeMinor; }
    public void setServiceChargeMinor(long serviceChargeMinor) { this.serviceChargeMinor = serviceChargeMinor; }
    public long getTaxMinor() { return taxMinor; }
    public void setTaxMinor(long taxMinor) { this.taxMinor = taxMinor; }
    public long getTotalMinor() { return totalMinor; }
    public void setTotalMinor(long totalMinor) { this.totalMinor = totalMinor; }
    public long getPaidMinor() { return paidMinor; }
    public void setPaidMinor(long paidMinor) { this.paidMinor = paidMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getReprintCount() { return reprintCount; }
    public void setReprintCount(int reprintCount) { this.reprintCount = reprintCount; }
    public String getIssuedBy() { return issuedBy; }
    public void setIssuedBy(String issuedBy) { this.issuedBy = issuedBy; }
    public Instant getIssuedAt() { return issuedAt; }
    public void setIssuedAt(Instant issuedAt) { this.issuedAt = issuedAt; }
    public List<Order.OrderItemSnapshot> getItems() { return items; }
    public void setItems(List<Order.OrderItemSnapshot> items) { this.items = items; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public String getOrderType() { return orderType; }
    public void setOrderType(String orderType) { this.orderType = orderType; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public Integer getPaxCount() { return paxCount; }
    public void setPaxCount(Integer paxCount) { this.paxCount = paxCount; }
    public boolean isComplimentary() { return complimentary; }
    public void setComplimentary(boolean complimentary) { this.complimentary = complimentary; }
}
