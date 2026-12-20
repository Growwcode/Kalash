package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "waiter_calls")
public class WaiterCall extends BaseTenantDocument {
    private String tableId;
    private String tableNumber;
    private String seatLabel;
    private String customerName;
    private String customerPhone;
    private String customerId;
    private String reason; // e.g. WATER, BILL, ASSISTANCE, CUTLERY, CLEANUP, ORDER_HELP, OTHER
    private String note;
    private String status = "OPEN"; // OPEN, ACKNOWLEDGED, CLOSED
    private String acknowledgedBy;
    private String acknowledgedByName;
    private Instant acknowledgedAt;

    public String getTableId() { return tableId; }
    public void setTableId(String tableId) { this.tableId = tableId; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public String getSeatLabel() { return seatLabel; }
    public void setSeatLabel(String seatLabel) { this.seatLabel = seatLabel; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public String getCustomerPhone() { return customerPhone; }
    public void setCustomerPhone(String customerPhone) { this.customerPhone = customerPhone; }
    public String getCustomerId() { return customerId; }
    public void setCustomerId(String customerId) { this.customerId = customerId; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAcknowledgedBy() { return acknowledgedBy; }
    public void setAcknowledgedBy(String acknowledgedBy) { this.acknowledgedBy = acknowledgedBy; }
    public String getAcknowledgedByName() { return acknowledgedByName; }
    public void setAcknowledgedByName(String acknowledgedByName) { this.acknowledgedByName = acknowledgedByName; }
    public Instant getAcknowledgedAt() { return acknowledgedAt; }
    public void setAcknowledgedAt(Instant acknowledgedAt) { this.acknowledgedAt = acknowledgedAt; }
}
