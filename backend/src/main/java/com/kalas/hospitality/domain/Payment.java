package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "payments")
@CompoundIndexes({
    @CompoundIndex(name = "idx_payments_tenant_branch_captured", def = "{'tenantId': 1, 'branchId': 1, 'capturedAt': -1}"),
    @CompoundIndex(name = "idx_payments_tenant_invoice", def = "{'tenantId': 1, 'invoiceId': 1}")
})
public class Payment extends BaseTenantDocument {
    private String invoiceId;
    private String orderId;
    private String method; // CASH, UPI, CARD, GATEWAY, LOYALTY
    private long amountMinor;
    private String currency = "INR";
    private String status; // PENDING, CAPTURED, FAILED, REVERSED, REFUNDED, PARTIALLY_REFUNDED
    private String providerReference;
    private String idempotencyKey;
    private String capturedBy;
    private Instant capturedAt = Instant.now();

    public String getInvoiceId() { return invoiceId; }
    public void setInvoiceId(String invoiceId) { this.invoiceId = invoiceId; }
    public String getOrderId() { return orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }
    public String getMethod() { return method; }
    public void setMethod(String method) { this.method = method; }
    public long getAmountMinor() { return amountMinor; }
    public void setAmountMinor(long amountMinor) { this.amountMinor = amountMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getProviderReference() { return providerReference; }
    public void setProviderReference(String providerReference) { this.providerReference = providerReference; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
    public String getCapturedBy() { return capturedBy; }
    public void setCapturedBy(String capturedBy) { this.capturedBy = capturedBy; }
    public Instant getCapturedAt() { return capturedAt; }
    public void setCapturedAt(Instant capturedAt) { this.capturedAt = capturedAt; }
}
