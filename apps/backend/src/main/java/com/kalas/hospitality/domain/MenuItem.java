package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.util.List;
import java.util.Map;

@Document(collection = "menu_items")
public class MenuItem extends BaseTenantDocument {
    private String categoryId;
    private String name;
    private String description;
    private long basePriceMinor;
    private Long takeawayPriceMinor;
    private Long deliveryPriceMinor;
    private String currency = "INR";
    private int taxRateBps = 500;
    private String station = "MAIN_KITCHEN";
    private boolean vegetarian = true;
    private boolean available = true;
    private int prepTimeMinutes = 15;
    private List<MenuVariant> variants = List.of();
    private List<MenuModifier> modifiers = List.of();
    private String imageUrl;
    private String shortCode;
    private String dietaryType = "VEG"; // VEG, NON_VEG, EGG
    private boolean favorite;
    private List<AddonGroup> addonGroups = List.of();
    private List<String> includedItems = List.of();

    public static class AddonOption {
        private String id;
        private String name;
        private long priceMinor;
        private Map<String, Long> variantPricesMinor = Map.of();
        private boolean available = true;

        public AddonOption() {}
        public AddonOption(String id, String name, long priceMinor, Map<String, Long> variantPricesMinor, boolean available) {
            this.id = id;
            this.name = name;
            this.priceMinor = priceMinor;
            this.variantPricesMinor = variantPricesMinor != null ? variantPricesMinor : Map.of();
            this.available = available;
        }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public long getPriceMinor() { return priceMinor; }
        public void setPriceMinor(long priceMinor) { this.priceMinor = priceMinor; }
        public Map<String, Long> getVariantPricesMinor() { return variantPricesMinor; }
        public void setVariantPricesMinor(Map<String, Long> variantPricesMinor) { this.variantPricesMinor = variantPricesMinor != null ? variantPricesMinor : Map.of(); }
        public boolean isAvailable() { return available; }
        public void setAvailable(boolean available) { this.available = available; }
    }

    public static class AddonGroup {
        private String id;
        private String name;
        private int minSelect = 0;
        private int maxSelect = 10;
        private List<AddonOption> options = List.of();

        public AddonGroup() {}
        public AddonGroup(String id, String name, int minSelect, int maxSelect, List<AddonOption> options) {
            this.id = id;
            this.name = name;
            this.minSelect = minSelect;
            this.maxSelect = maxSelect;
            this.options = options != null ? options : List.of();
        }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public int getMinSelect() { return minSelect; }
        public void setMinSelect(int minSelect) { this.minSelect = minSelect; }
        public int getMaxSelect() { return maxSelect; }
        public void setMaxSelect(int maxSelect) { this.maxSelect = maxSelect; }
        public List<AddonOption> getOptions() { return options; }
        public void setOptions(List<AddonOption> options) { this.options = options != null ? options : List.of(); }
    }

    public static class MenuVariant {
        private String id;
        private String name;
        private long priceDeltaMinor;

        public MenuVariant() {}
        public MenuVariant(String id, String name, long priceDeltaMinor) {
            this.id = id;
            this.name = name;
            this.priceDeltaMinor = priceDeltaMinor;
        }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public long getPriceDeltaMinor() { return priceDeltaMinor; }
        public void setPriceDeltaMinor(long priceDeltaMinor) { this.priceDeltaMinor = priceDeltaMinor; }
    }

    public static class MenuModifier {
        private String id;
        private String name;
        private long priceMinor;
        private boolean available = true;

        public MenuModifier() {}
        public MenuModifier(String id, String name, long priceMinor, boolean available) {
            this.id = id;
            this.name = name;
            this.priceMinor = priceMinor;
            this.available = available;
        }
        public String getId() { return id; }
        public void setId(String id) { this.id = id; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public long getPriceMinor() { return priceMinor; }
        public void setPriceMinor(long priceMinor) { this.priceMinor = priceMinor; }
        public boolean isAvailable() { return available; }
        public void setAvailable(boolean available) { this.available = available; }
    }

    public String getCategoryId() { return categoryId; }
    public void setCategoryId(String categoryId) { this.categoryId = categoryId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public long getBasePriceMinor() { return basePriceMinor; }
    public void setBasePriceMinor(long basePriceMinor) { this.basePriceMinor = basePriceMinor; }
    public Long getTakeawayPriceMinor() { return takeawayPriceMinor; }
    public void setTakeawayPriceMinor(Long takeawayPriceMinor) { this.takeawayPriceMinor = takeawayPriceMinor; }
    public Long getDeliveryPriceMinor() { return deliveryPriceMinor; }
    public void setDeliveryPriceMinor(Long deliveryPriceMinor) { this.deliveryPriceMinor = deliveryPriceMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public int getTaxRateBps() { return taxRateBps; }
    public void setTaxRateBps(int taxRateBps) { this.taxRateBps = taxRateBps; }
    public String getStation() { return station; }
    public void setStation(String station) { this.station = station; }
    public boolean isVegetarian() { return vegetarian; }
    public void setVegetarian(boolean vegetarian) {
        this.vegetarian = vegetarian;
        if (this.dietaryType == null || ("VEG".equals(this.dietaryType) && !vegetarian) || ("NON_VEG".equals(this.dietaryType) && vegetarian)) {
            this.dietaryType = vegetarian ? "VEG" : "NON_VEG";
        }
    }
    public boolean isAvailable() { return available; }
    public void setAvailable(boolean available) { this.available = available; }
    public int getPrepTimeMinutes() { return prepTimeMinutes; }
    public void setPrepTimeMinutes(int prepTimeMinutes) { this.prepTimeMinutes = prepTimeMinutes; }
    public List<MenuVariant> getVariants() { return variants; }
    public void setVariants(List<MenuVariant> variants) { this.variants = variants != null ? variants : List.of(); }
    public List<MenuModifier> getModifiers() { return modifiers; }
    public void setModifiers(List<MenuModifier> modifiers) { this.modifiers = modifiers != null ? modifiers : List.of(); }
    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public String getShortCode() { return shortCode; }
    public void setShortCode(String shortCode) { this.shortCode = shortCode; }
    public String getDietaryType() { return dietaryType != null ? dietaryType : (vegetarian ? "VEG" : "NON_VEG"); }
    public void setDietaryType(String dietaryType) {
        this.dietaryType = dietaryType;
        if (dietaryType != null) {
            this.vegetarian = "VEG".equalsIgnoreCase(dietaryType);
        }
    }
    public boolean isFavorite() { return favorite; }
    public void setFavorite(boolean favorite) { this.favorite = favorite; }
    public List<AddonGroup> getAddonGroups() { return addonGroups; }
    public void setAddonGroups(List<AddonGroup> addonGroups) { this.addonGroups = addonGroups != null ? addonGroups : List.of(); }
    public List<String> getIncludedItems() { return includedItems; }
    public void setIncludedItems(List<String> includedItems) { this.includedItems = includedItems != null ? includedItems : List.of(); }
}
