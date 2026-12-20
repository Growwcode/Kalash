package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "approval_requests")
public class ApprovalRequest extends BaseTenantDocument {
    private String type; // DISCOUNT, VOID_ORDER, REFUND, STOCK_ADJUSTMENT, PURCHASE_ORDER
    private String targetId;
    private String targetLabel;
    private long amountMinor;
    private int requestedPercent;
    private String reason;
    private String status = "PENDING"; // PENDING, APPROVED, REJECTED
    private String requestedBy;
    private String requestedByName;
    private String decidedBy;
    private String decisionNote;
    private Instant decidedAt;

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }
    public String getTargetId() { return targetId; }
    public void setTargetId(String targetId) { this.targetId = targetId; }
    public String getTargetLabel() { return targetLabel; }
    public void setTargetLabel(String targetLabel) { this.targetLabel = targetLabel; }
    public long getAmountMinor() { return amountMinor; }
    public void setAmountMinor(long amountMinor) { this.amountMinor = amountMinor; }
    public int getRequestedPercent() { return requestedPercent; }
    public void setRequestedPercent(int requestedPercent) { this.requestedPercent = requestedPercent; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getRequestedBy() { return requestedBy; }
    public void setRequestedBy(String requestedBy) { this.requestedBy = requestedBy; }
    public String getRequestedByName() { return requestedByName; }
    public void setRequestedByName(String requestedByName) { this.requestedByName = requestedByName; }
    public String getDecidedBy() { return decidedBy; }
    public void setDecidedBy(String decidedBy) { this.decidedBy = decidedBy; }
    public String getDecisionNote() { return decisionNote; }
    public void setDecisionNote(String decisionNote) { this.decisionNote = decisionNote; }
    public Instant getDecidedAt() { return decidedAt; }
    public void setDecidedAt(Instant decidedAt) { this.decidedAt = decidedAt; }
}
