package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "stock_movements")
public class StockMovement extends BaseTenantDocument {
    private String ingredientId;
    private String ingredientName;
    private String movementType; // RECEIPT, ORDER_DEDUCTION, WASTAGE, ADJUSTMENT, TRANSFER
    private double deltaQuantity;
    private String unit;
    private String referenceId;
    private String reason;
    private String recordedBy;

    public String getIngredientId() { return ingredientId; }
    public void setIngredientId(String ingredientId) { this.ingredientId = ingredientId; }
    public String getIngredientName() { return ingredientName; }
    public void setIngredientName(String ingredientName) { this.ingredientName = ingredientName; }
    public String getMovementType() { return movementType; }
    public void setMovementType(String movementType) { this.movementType = movementType; }
    public double getDeltaQuantity() { return deltaQuantity; }
    public void setDeltaQuantity(double deltaQuantity) { this.deltaQuantity = deltaQuantity; }
    public String getUnit() { return unit; }
    public void setUnit(String unit) { this.unit = unit; }
    public String getReferenceId() { return referenceId; }
    public void setReferenceId(String referenceId) { this.referenceId = referenceId; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getRecordedBy() { return recordedBy; }
    public void setRecordedBy(String recordedBy) { this.recordedBy = recordedBy; }
}
