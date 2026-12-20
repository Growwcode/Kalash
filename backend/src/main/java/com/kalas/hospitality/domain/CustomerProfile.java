package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "customers")
public class CustomerProfile extends BaseTenantDocument {
    private String userId;
    private String fullName;
    private String email;
    private String phone;
    private int loyaltyPoints = 0;
    private String tier = "BRONZE";
    private boolean marketingOptIn = false;
    private int totalOrders = 0;
    private long totalSpentMinor = 0;

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public int getLoyaltyPoints() { return loyaltyPoints; }
    public void setLoyaltyPoints(int loyaltyPoints) { this.loyaltyPoints = loyaltyPoints; }
    public String getTier() { return tier; }
    public void setTier(String tier) { this.tier = tier; }
    public boolean isMarketingOptIn() { return marketingOptIn; }
    public void setMarketingOptIn(boolean marketingOptIn) { this.marketingOptIn = marketingOptIn; }
    public int getTotalOrders() { return totalOrders; }
    public void setTotalOrders(int totalOrders) { this.totalOrders = totalOrders; }
    public long getTotalSpentMinor() { return totalSpentMinor; }
    public void setTotalSpentMinor(long totalSpentMinor) { this.totalSpentMinor = totalSpentMinor; }
}
