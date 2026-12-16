package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.util.List;

@Document(collection = "recipes")
@CompoundIndex(name = "idx_recipes_tenant_menuitem", def = "{'tenantId': 1, 'menuItemId': 1}")
public class Recipe extends BaseTenantDocument {
    private String menuItemId;
    private String menuItemName;
    private List<RecipeLine> lines = List.of();

    public static class RecipeLine {
        private String ingredientId;
        private String ingredientName;
        private double quantityPerServing;
        private String unit;

        public RecipeLine() {}
        public RecipeLine(String ingredientId, String ingredientName, double quantityPerServing, String unit) {
            this.ingredientId = ingredientId;
            this.ingredientName = ingredientName;
            this.quantityPerServing = quantityPerServing;
            this.unit = unit;
        }
        public String getIngredientId() { return ingredientId; }
        public void setIngredientId(String ingredientId) { this.ingredientId = ingredientId; }
        public String getIngredientName() { return ingredientName; }
        public void setIngredientName(String ingredientName) { this.ingredientName = ingredientName; }
        public double getQuantityPerServing() { return quantityPerServing; }
        public void setQuantityPerServing(double quantityPerServing) { this.quantityPerServing = quantityPerServing; }
        public String getUnit() { return unit; }
        public void setUnit(String unit) { this.unit = unit; }
    }

    public String getMenuItemId() { return menuItemId; }
    public void setMenuItemId(String menuItemId) { this.menuItemId = menuItemId; }
    public String getMenuItemName() { return menuItemName; }
    public void setMenuItemName(String menuItemName) { this.menuItemName = menuItemName; }
    public List<RecipeLine> getLines() { return lines; }
    public void setLines(List<RecipeLine> lines) { this.lines = lines; }
}
