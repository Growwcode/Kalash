package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "expenses")
public class Expense extends BaseTenantDocument {
    private String category;
    private String description;
    private long amountMinor;
    private String currency = "INR";
    private String recordedBy;
    private String referenceId;
    private Instant incurredAt = Instant.now();

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public long getAmountMinor() { return amountMinor; }
    public void setAmountMinor(long amountMinor) { this.amountMinor = amountMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public String getRecordedBy() { return recordedBy; }
    public void setRecordedBy(String recordedBy) { this.recordedBy = recordedBy; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public Instant getIncurredAt() { return incurredAt; }
    public void setIncurredAt(Instant incurredAt) { this.incurredAt = incurredAt; }
}
