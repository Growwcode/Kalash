package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "cash_shifts")
@CompoundIndex(name = "idx_shifts_tenant_branch_status", def = "{'tenantId': 1, 'branchId': 1, 'status': 1}")
public class CashShift extends BaseTenantDocument {
    private String cashierId;
    private String cashierName;
    private String status = "OPEN"; // OPEN, CLOSED
    private long openingFloatMinor;
    private long cashSalesMinor;
    private long expectedCashMinor;
    private Long countedCashMinor;
    private Long varianceMinor;
    private String currency = "INR";
    private List<CashMovement> movements = new ArrayList<>();
    private Instant openedAt = Instant.now();
    private Instant closedAt;
    private String closeNotes;

    public static class CashMovement {
        private String id;
        private String type; // OPENING_FLOAT, CASH_IN, CASH_OUT, SAFE_DROP, PAYMENT
        private long amountMinor;
        private String reason;
        private String recordedBy;
        private Instant recordedAt = Instant.now();

        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getType() { return type; }
        public void setType(String type) { this.type = type; }
        public long getAmountMinor() { return amountMinor; }
        public void setAmountMinor(long amountMinor) { this.amountMinor = amountMinor; }
        public String getReason() { return reason; }
        public void setReason(String reason) { this.reason = reason; }
        public String getRecordedBy() { return recordedBy; }
        public void setRecordedBy(String recordedBy) { this.recordedBy = recordedBy; }
        public Instant getRecordedAt() { return recordedAt; }
        public void setRecordedAt(Instant recordedAt) { this.recordedAt = recordedAt; }
    }

    public String getCashierId() { return cashierId; }
    public void setCashierId(String cashierId) { this.cashierId = cashierId; }
    public String getCashierName() { return cashierName; }
    public void setCashierName(String cashierName) { this.cashierName = cashierName; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getOpeningFloatMinor() { return openingFloatMinor; }
    public void setOpeningFloatMinor(long openingFloatMinor) { this.openingFloatMinor = openingFloatMinor; }
    public long getCashSalesMinor() { return cashSalesMinor; }
    public void setCashSalesMinor(long cashSalesMinor) { this.cashSalesMinor = cashSalesMinor; }
    public long getExpectedCashMinor() { return expectedCashMinor; }
    public void setExpectedCashMinor(long expectedCashMinor) { this.expectedCashMinor = expectedCashMinor; }
    public Long getCountedCashMinor() { return countedCashMinor; }
    public void setCountedCashMinor(Long countedCashMinor) { this.countedCashMinor = countedCashMinor; }
    public Long getVarianceMinor() { return varianceMinor; }
    public void setVarianceMinor(Long varianceMinor) { this.varianceMinor = varianceMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public List<CashMovement> getMovements() { return movements; }
    public void setMovements(List<CashMovement> movements) { this.movements = movements; }
    public Instant getOpenedAt() { return openedAt; }
    public void setOpenedAt(Instant openedAt) { this.openedAt = openedAt; }
    public Instant getClosedAt() { return closedAt; }
    public void setClosedAt(Instant closedAt) { this.closedAt = closedAt; }
    public String getCloseNotes() { return closeNotes; }
    public void setCloseNotes(String closeNotes) { this.closeNotes = closeNotes; }
}
