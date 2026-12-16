package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Transient;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;

@Document(collection = "tables")
@CompoundIndex(name = "idx_tables_tenant_branch_num", def = "{'tenantId': 1, 'branchId': 1, 'tableNumber': 1}")
public class DiningTable extends BaseTenantDocument {
    private String sectionId;
    private String sectionName;
    private String tableNumber;
    private int capacity;
    private String status = "AVAILABLE"; // AVAILABLE, OCCUPIED, RESERVED, CLEANING, BILL_REQUESTED
    private String assignedWaiterId;
    private String assignedWaiterName;
    private String activeOrderId;
    private Integer guestCount;
    private Instant occupiedSince;
    private String reservationName;
    private String reservationPhone;
    private String reservationTime;
    private String reservationStartDate;
    private String reservationEndDate;
    private String reservationStartTime;
    private String reservationEndTime;
    private Instant reservationStartAt;
    private Instant reservationEndAt;
    private String reservedByCustomerId;

    @Transient
    private List<ReservationSummary> upcomingReservations = List.of();

    public static class ReservationSummary {
        private String id;
        private String customerName;
        private String customerPhone;
        private Integer guestCount;
        private String startDate;
        private String endDate;
        private String startTime;
        private String endTime;
        private Instant startAt;
        private Instant endAt;
        private String source;
        private String slotLabel;

        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getCustomerName() { return customerName; }
        public void setCustomerName(String customerName) { this.customerName = customerName; }
        public String getCustomerPhone() { return customerPhone; }
        public void setCustomerPhone(String customerPhone) { this.customerPhone = customerPhone; }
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
        public String getSource() { return source; }
        public void setSource(String source) { this.source = source; }
        public String getSlotLabel() { return slotLabel; }
        public void setSlotLabel(String slotLabel) { this.slotLabel = slotLabel; }
    }

    public String getSectionId() { return sectionId; }
    public void setSectionId(String sectionId) { this.sectionId = sectionId; }
    public String getSectionName() { return sectionName; }
    public void setSectionName(String sectionName) { this.sectionName = sectionName; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public int getCapacity() { return capacity; }
    public void setCapacity(int capacity) { this.capacity = capacity; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAssignedWaiterId() { return assignedWaiterId; }
    public void setAssignedWaiterId(String assignedWaiterId) { this.assignedWaiterId = assignedWaiterId; }
    public String getAssignedWaiterName() { return assignedWaiterName; }
    public void setAssignedWaiterName(String assignedWaiterName) { this.assignedWaiterName = assignedWaiterName; }
    public String getActiveOrderId() { return activeOrderId; }
    public void setActiveOrderId(String activeOrderId) { this.activeOrderId = activeOrderId; }
    public Integer getGuestCount() { return guestCount; }
    public void setGuestCount(Integer guestCount) { this.guestCount = guestCount; }
    public Instant getOccupiedSince() { return occupiedSince; }
    public void setOccupiedSince(Instant occupiedSince) { this.occupiedSince = occupiedSince; }
    public String getReservationName() { return reservationName; }
    public void setReservationName(String reservationName) { this.reservationName = reservationName; }
    public String getReservationPhone() { return reservationPhone; }
    public void setReservationPhone(String reservationPhone) { this.reservationPhone = reservationPhone; }
    public String getReservationTime() { return reservationTime; }
    public void setReservationTime(String reservationTime) { this.reservationTime = reservationTime; }
    public String getReservationStartDate() { return reservationStartDate; }
    public void setReservationStartDate(String reservationStartDate) { this.reservationStartDate = reservationStartDate; }
    public String getReservationEndDate() { return reservationEndDate; }
    public void setReservationEndDate(String reservationEndDate) { this.reservationEndDate = reservationEndDate; }
    public String getReservationStartTime() { return reservationStartTime; }
    public void setReservationStartTime(String reservationStartTime) { this.reservationStartTime = reservationStartTime; }
    public String getReservationEndTime() { return reservationEndTime; }
    public void setReservationEndTime(String reservationEndTime) { this.reservationEndTime = reservationEndTime; }
    public Instant getReservationStartAt() { return reservationStartAt; }
    public void setReservationStartAt(Instant reservationStartAt) { this.reservationStartAt = reservationStartAt; }
    public Instant getReservationEndAt() { return reservationEndAt; }
    public void setReservationEndAt(Instant reservationEndAt) { this.reservationEndAt = reservationEndAt; }
    public String getReservedByCustomerId() { return reservedByCustomerId; }
    public void setReservedByCustomerId(String reservedByCustomerId) { this.reservedByCustomerId = reservedByCustomerId; }
    public List<ReservationSummary> getUpcomingReservations() { return upcomingReservations; }
    public void setUpcomingReservations(List<ReservationSummary> upcomingReservations) { this.upcomingReservations = upcomingReservations; }
}
