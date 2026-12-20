package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Document(collection = "subscription_plans")
public class SubscriptionPlan {
    @Id
    private String id = UUID.randomUUID().toString();
    @Indexed(unique = true)
    private String code;
    private String name;
    private long monthlyPriceMinor;
    private long annualPriceMinor;
    private String currency = "INR";
    private int trialDays;
    private int maxBranches;
    private int maxUsers;
    private int maxDevices;
    private int maxStorageMb;
    private List<String> entitlements = List.of();
    private boolean active = true;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public long getMonthlyPriceMinor() { return monthlyPriceMinor; }
    public void setMonthlyPriceMinor(long monthlyPriceMinor) { this.monthlyPriceMinor = monthlyPriceMinor; }
    public long getAnnualPriceMinor() { return annualPriceMinor; }
    public void setAnnualPriceMinor(long annualPriceMinor) { this.annualPriceMinor = annualPriceMinor; }
    public String getCurrency() { return currency; }
    public void setCurrency(String currency) { this.currency = currency; }
    public int getTrialDays() { return trialDays; }
    public void setTrialDays(int trialDays) { this.trialDays = trialDays; }
    public int getMaxBranches() { return maxBranches; }
    public void setMaxBranches(int maxBranches) { this.maxBranches = maxBranches; }
    public int getMaxUsers() { return maxUsers; }
    public void setMaxUsers(int maxUsers) { this.maxUsers = maxUsers; }
    public int getMaxDevices() { return maxDevices; }
    public void setMaxDevices(int maxDevices) { this.maxDevices = maxDevices; }
    public int getMaxStorageMb() { return maxStorageMb; }
    public void setMaxStorageMb(int maxStorageMb) { this.maxStorageMb = maxStorageMb; }
    public List<String> getEntitlements() { return entitlements; }
    public void setEntitlements(List<String> entitlements) { this.entitlements = entitlements; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
