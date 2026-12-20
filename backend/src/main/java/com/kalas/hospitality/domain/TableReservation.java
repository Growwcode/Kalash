package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "table_reservations")
@CompoundIndex(name = "idx_res_tenant_branch_table_start", def = "{'tenantId': 1, 'branchId': 1, 'tableId': 1, 'startAt': 1}")
public class TableReservation extends BaseTenantDocument {
    private String tableId;
    private String tableNumber;
    private String sectionName;
    private String customerName;
    private String customerPhone;
    private String reservedByCustomerId;
    private String createdBy;
    private String source = "POS"; // POS, MANAGER, CUSTOMER
    private Integer guestCount;
    private String startDate; // YYYY-MM-DD
    private String endDate;   // YYYY-MM-DD
    private String startTime; // HH:mm
    private String endTime;   // HH:mm
    private Instant startAt;
    private Instant endAt;
    private String status = "CONFIRMED"; // CONFIRMED, SEATED, CANCELLED, COMPLETED
    private String notes;

    public String getTableId() { return tableId; }
    public void setTableId(String tableId) { this.tableId = tableId; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public String getSectionName() { return sectionName; }
    public void setSectionName(String sectionName) { this.sectionName = sectionName; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public String getCustomerPhone() { return customerPhone; }
    public void setCustomerPhone(String customerPhone) { this.customerPhone = customerPhone; }
    public String getReservedByCustomerId() { return reservedByCustomerId; }
    public void setReservedByCustomerId(String reservedByCustomerId) { this.reservedByCustomerId = reservedByCustomerId; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public Integer getGuestCount() { return guestCount; }
    public void setGuestCount(Integer guestCount) { this.guestCount = guestCount; }
    public String getStartDate() { return startDate; }
    public void setStartDate(String startDate) { this.startDate = startDate; }
    public String getEndDate() { return endDate; }
    public void setEndDate(String endDate) { this.endDate = endDate; }
    public String getStartTime() { return startTime; }
    public void setStartTime(String startTime) { this.startTime = startTime; }
    public String getEndTime() { return endTime; }
    public void setEndTime(String endTime) { this.endTime = endTime; }
    public Instant getStartAt() { return startAt; }
    public void setStartAt(Instant startAt) { this.startAt = startAt; }
    public Instant getEndAt() { return endAt; }
    public void setEndAt(Instant endAt) { this.endAt = endAt; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
}
