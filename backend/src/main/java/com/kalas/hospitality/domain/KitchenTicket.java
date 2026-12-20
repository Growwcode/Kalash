package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Document(collection = "kitchen_tickets")
@CompoundIndexes({
    @CompoundIndex(name = "idx_kt_tenant_branch_order", def = "{'tenantId': 1, 'branchId': 1, 'orderId': 1}"),
    @CompoundIndex(name = "idx_kt_tenant_branch_status_created", def = "{'tenantId': 1, 'branchId': 1, 'status': 1, 'createdAt': -1}")
})
public class KitchenTicket extends BaseTenantDocument {
    private String orderId;
    private String orderNumber;
    private String ticketNumber;
    private int revision;
    private String tableNumber;
    private String orderType;
    private String station;
    private String status = "PENDING"; // PENDING, IN_PROGRESS, READY, COMPLETED, RECALLED
    private String priority = "NORMAL"; // NORMAL, HIGH, RUSH
    private int targetPrepMinutes = 15;
    private List<TicketItem> items = new ArrayList<>();
    private Instant startedAt;
    private Instant completedAt;

    public static class TicketItem {
        private String lineId;
        private String menuItemId;
        private String name;
        private String variantName;
        private int quantity;
        private List<String> modifiers = List.of();
        private String notes;
        private String status = "PENDING";

        public String getLineId() { return lineId; }
        public void setLineId(String lineId) { this.lineId = lineId; }
        public String getMenuItemId() { return menuItemId; }
        public void setMenuItemId(String menuItemId) { this.menuItemId = menuItemId; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getVariantName() { return variantName; }
        public void setVariantName(String variantName) { this.variantName = variantName; }
        public int getQuantity() { return quantity; }
        public void setQuantity(int quantity) { this.quantity = quantity; }
        public List<String> getModifiers() { return modifiers; }
        public void setModifiers(List<String> modifiers) { this.modifiers = modifiers; }
        public String getNotes() { return notes; }
        public void setNotes(String notes) { this.notes = notes; }
        public String getStatus() { return status; }
        public void setStatus(String status) { this.status = status; }
    }

    public String getOrderId() { return orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }
    public String getOrderNumber() { return orderNumber; }
    public void setOrderNumber(String orderNumber) { this.orderNumber = orderNumber; }
    public String getTicketNumber() { return ticketNumber; }
    public void setTicketNumber(String ticketNumber) { this.ticketNumber = ticketNumber; }
    public int getRevision() { return revision; }
    public void setRevision(int revision) { this.revision = revision; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public String getOrderType() { return orderType; }
    public void setOrderType(String orderType) { this.orderType = orderType; }
    public String getStation() { return station; }
    public void setStation(String station) { this.station = station; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }
    public int getTargetPrepMinutes() { return targetPrepMinutes; }
    public void setTargetPrepMinutes(int targetPrepMinutes) { this.targetPrepMinutes = targetPrepMinutes; }
    public List<TicketItem> getItems() { return items; }
    public void setItems(List<TicketItem> items) { this.items = items; }
    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }
    public Instant getCompletedAt() { return completedAt; }
    public void setCompletedAt(Instant completedAt) { this.completedAt = completedAt; }
}
