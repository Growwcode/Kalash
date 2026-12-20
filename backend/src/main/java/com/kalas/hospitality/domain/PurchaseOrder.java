package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.util.List;

@Document(collection = "purchase_orders")
public class PurchaseOrder extends BaseTenantDocument {
    private String poNumber;
    private String supplierId;
    private String supplierName;
    private String status = "REQUESTED"; // REQUESTED, APPROVED, RECEIVED, CANCELLED
    private long totalCostMinor;
    private String currency = "INR";
    private List<PurchaseItem> items = List.of();
    private String requestedBy;
    private String approvedBy;

    public static class PurchaseItem {
        private String ingredientId;
        private String ingredientName;
        private double quantity;
        private String unit;
        private long unitCostMinor;

        public String getIngredientId() { return ingredientId; }
        public void setIngredientId(String ingredientId) { this.ingredientId = ingredientId; }
        public String getIngredientName() { return ingredientName; }
        public void setIngredientName(String ingredientName) { this.ingredientName = ingredientName; }
        public double getQuantity() { return quantity; }
        public void setQuantity(double quantity) { this.quantity = quantity; }
        public String getUnit() { return unit; }
        public void setUnit(String unit) { this.unit = unit; }
        public long getUnitCostMinor() { return unitCostMinor; }
        public void setUnitCostMinor(long unitCostMinor) { this.unitCostMinor = unitCostMinor; }
    }

    public String getPoNumber() { return poNumber; }
    public void setPoNumber(String poNumber) { this.poNumber = poNumber; }
    public String getSupplierId() { return supplierId; }
    public void setSupplierId(String supplierId) { this.supplierId = supplierId; }
    public String getSupplierName() { return supplierName; }
    public void setSupplierName(String supplierName) { this.supplierName = supplierName; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getTotalCostMinor() { return totalCostMinor; }
    public void setTotalCostMinor(long totalCostMinor) { this.totalCostMinor = totalCostMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public List<PurchaseItem> getItems() { return items; }
    public void setItems(List<PurchaseItem> items) { this.items = items; }
    public String getRequestedBy() { return requestedBy; }
    public void setRequestedBy(String requestedBy) { this.requestedBy = requestedBy; }
    public String getApprovedBy() { return approvedBy; }
    public void setApprovedBy(String approvedBy) { this.approvedBy = approvedBy; }
}
