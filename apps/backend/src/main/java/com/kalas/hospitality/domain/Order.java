package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.util.ArrayList;
import java.util.List;

@Document(collection = "orders")
@CompoundIndexes({
    @CompoundIndex(name = "idx_orders_tenant_branch_num", def = "{'tenantId': 1, 'branchId': 1, 'orderNumber': 1}", unique = true),
    @CompoundIndex(name = "idx_orders_tenant_branch_created", def = "{'tenantId': 1, 'branchId': 1, 'createdAt': -1}"),
    @CompoundIndex(name = "idx_orders_tenant_branch_status_created", def = "{'tenantId': 1, 'branchId': 1, 'status': 1, 'createdAt': -1}"),
    @CompoundIndex(name = "idx_orders_tenant_branch_table_status", def = "{'tenantId': 1, 'branchId': 1, 'tableId': 1, 'status': 1}")
})
public class Order extends BaseTenantDocument {
    private String orderNumber;
    private String orderType; // DINE_IN, TAKEAWAY, DELIVERY, ONLINE_PICKUP
    private String tableId;
    private String tableNumber;
    private List<Integer> chairNumbers = new ArrayList<>();
    private String customerId;
    private String customerName;
    private String status; // DRAFT, HOLD, PENDING_WAITER, CONFIRMED, IN_KITCHEN, READY, SERVED, BILL_REQUESTED, BILLED, PAID, CANCELLED
    private List<OrderItemSnapshot> items = new ArrayList<>();
    private OrderTotals totals = new OrderTotals();
    private int discountPercentApplied;
    private String discountReason;
    private String appliedCoupon;
    private String createdBy;
    private String createdByName;
    private String sourceDeviceId;
    private int revision = 1;
    private Integer paxCount;
    private String orderNote;
    private String customerPhone;
    private String deliveryAddress;
    private String assignedWaiterId;
    private String assignedWaiterName;
    private boolean complimentary;
    private boolean loyaltyApplied = true;
    private boolean sendFeedbackSms = true;
    private boolean bogoApplied;
    private int kotCount;

    public static class ModifierSnapshot {
        private String id;
        private String name;
        private long priceMinor;

        public ModifierSnapshot() {}
        public ModifierSnapshot(String id, String name, long priceMinor) {
            this.id = id;
            this.name = name;
            this.priceMinor = priceMinor;
        }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public long getPriceMinor() { return priceMinor; }
        public void setPriceMinor(long priceMinor) { this.priceMinor = priceMinor; }
    }

    public static class OrderItemSnapshot {
        private String lineId;
        private String menuItemId;
        private String nameSnapshot;
        private String variantName;
        private int quantity;
        private long unitPriceMinor;
        private long modifierTotalMinor;
        private List<ModifierSnapshot> modifiers = List.of();
        private String station;
        private String notes;
        private String kitchenStatus = "PENDING"; // PENDING, IN_PROGRESS, READY
        private int taxRateBps;

        public String getLineId() { return lineId; }
        public void setLineId(String lineId) { this.lineId = lineId; }
        public String getMenuItemId() { return menuItemId; }
        public void setMenuItemId(String menuItemId) { this.menuItemId = menuItemId; }
        public String getNameSnapshot() { return nameSnapshot; }
        public void setNameSnapshot(String nameSnapshot) { this.nameSnapshot = nameSnapshot; }
        public String getVariantName() { return variantName; }
        public void setVariantName(String variantName) { this.variantName = variantName; }
        public int getQuantity() { return quantity; }
        public void setQuantity(int quantity) { this.quantity = quantity; }
        public long getUnitPriceMinor() { return unitPriceMinor; }
        public void setUnitPriceMinor(long unitPriceMinor) { this.unitPriceMinor = unitPriceMinor; }
        public long getModifierTotalMinor() { return modifierTotalMinor; }
        public void setModifierTotalMinor(long modifierTotalMinor) { this.modifierTotalMinor = modifierTotalMinor; }
        public List<ModifierSnapshot> getModifiers() { return modifiers; }
        public void setModifiers(List<ModifierSnapshot> modifiers) { this.modifiers = modifiers; }
        public String getStation() { return station; }
        public void setStation(String station) { this.station = station; }
        public String getNotes() { return notes; }
        public void setNotes(String notes) { this.notes = notes; }
        public String getKitchenStatus() { return kitchenStatus; }
        public void setKitchenStatus(String kitchenStatus) { this.kitchenStatus = kitchenStatus; }
        public int getTaxRateBps() { return taxRateBps; }
        public void setTaxRateBps(int taxRateBps) { this.taxRateBps = taxRateBps; }
    }

    public static class OrderTotals {
        private long subtotalMinor;
        private long discountMinor;
        private long serviceChargeMinor;
        private long deliveryFeeMinor;
        private long taxMinor;
        private long totalMinor;
        private String currency = "INR";

        public long getSubtotalMinor() { return subtotalMinor; }
        public void setSubtotalMinor(long subtotalMinor) { this.subtotalMinor = subtotalMinor; }
        public long getDiscountMinor() { return discountMinor; }
        public void setDiscountMinor(long discountMinor) { this.discountMinor = discountMinor; }
        public long getServiceChargeMinor() { return serviceChargeMinor; }
        public void setServiceChargeMinor(long serviceChargeMinor) { this.serviceChargeMinor = serviceChargeMinor; }
        public long getDeliveryFeeMinor() { return deliveryFeeMinor; }
        public void setDeliveryFeeMinor(long deliveryFeeMinor) { this.deliveryFeeMinor = deliveryFeeMinor; }
        public long getTaxMinor() { return taxMinor; }
        public void setTaxMinor(long taxMinor) { this.taxMinor = taxMinor; }
        public long getTotalMinor() { return totalMinor; }
        public void setTotalMinor(long totalMinor) { this.totalMinor = totalMinor; }
        public String getCurrency() { return currency; }
        public void setCurrency(String currency) { this.currency = currency; }
    }

    public String getOrderNumber() { return orderNumber; }
    public void setOrderNumber(String orderNumber) { this.orderNumber = orderNumber; }
    public String getOrderType() { return orderType; }
    public void setOrderType(String orderType) { this.orderType = orderType; }
    public String getTableId() { return tableId; }
    public void setTableId(String tableId) { this.tableId = tableId; }
    public String getTableNumber() { return tableNumber; }
    public void setTableNumber(String tableNumber) { this.tableNumber = tableNumber; }
    public List<Integer> getChairNumbers() { return chairNumbers; }
    public void setChairNumbers(List<Integer> chairNumbers) { this.chairNumbers = chairNumbers; }
    public String getCustomerId() { return customerId; }
    public void setCustomerId(String customerId) { this.customerId = customerId; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public List<OrderItemSnapshot> getItems() { return items; }
    public void setItems(List<OrderItemSnapshot> items) { this.items = items; }
    public OrderTotals getTotals() { return totals; }
    public void setTotals(OrderTotals totals) { this.totals = totals; }
    public int getDiscountPercentApplied() { return discountPercentApplied; }
    public void setDiscountPercentApplied(int discountPercentApplied) { this.discountPercentApplied = discountPercentApplied; }
    public String getDiscountReason() { return discountReason; }
    public void setDiscountReason(String discountReason) { this.discountReason = discountReason; }
    public String getAppliedCoupon() { return appliedCoupon; }
    public void setAppliedCoupon(String appliedCoupon) { this.appliedCoupon = appliedCoupon; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public String getCreatedByName() { return createdByName; }
    public void setCreatedByName(String createdByName) { this.createdByName = createdByName; }
    public String getSourceDeviceId() { return sourceDeviceId; }
    public void setSourceDeviceId(String sourceDeviceId) { this.sourceDeviceId = sourceDeviceId; }
    public int getRevision() { return revision; }
    public void setRevision(int revision) { this.revision = revision; }
    public Integer getPaxCount() { return paxCount; }
    public void setPaxCount(Integer paxCount) { this.paxCount = paxCount; }
    public String getOrderNote() { return orderNote; }
    public void setOrderNote(String orderNote) { this.orderNote = orderNote; }
    public String getCustomerPhone() { return customerPhone; }
    public void setCustomerPhone(String customerPhone) { this.customerPhone = customerPhone; }
    public String getDeliveryAddress() { return deliveryAddress; }
    public void setDeliveryAddress(String deliveryAddress) { this.deliveryAddress = deliveryAddress; }
    public String getAssignedWaiterId() { return assignedWaiterId; }
    public void setAssignedWaiterId(String assignedWaiterId) { this.assignedWaiterId = assignedWaiterId; }
    public String getAssignedWaiterName() { return assignedWaiterName; }
    public void setAssignedWaiterName(String assignedWaiterName) { this.assignedWaiterName = assignedWaiterName; }
    public boolean isComplimentary() { return complimentary; }
    public void setComplimentary(boolean complimentary) { this.complimentary = complimentary; }
    public boolean isLoyaltyApplied() { return loyaltyApplied; }
    public void setLoyaltyApplied(boolean loyaltyApplied) { this.loyaltyApplied = loyaltyApplied; }
    public boolean isSendFeedbackSms() { return sendFeedbackSms; }
    public void setSendFeedbackSms(boolean sendFeedbackSms) { this.sendFeedbackSms = sendFeedbackSms; }
    public boolean isBogoApplied() { return bogoApplied; }
    public void setBogoApplied(boolean bogoApplied) { this.bogoApplied = bogoApplied; }
    public int getKotCount() { return kotCount; }
    public void setKotCount(int kotCount) { this.kotCount = kotCount; }
}
