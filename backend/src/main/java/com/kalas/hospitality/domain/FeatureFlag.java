package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Document(collection = "feature_flags")
public class FeatureFlag {
    @Id
    private String id = UUID.randomUUID().toString();
    @Indexed(unique = true)
    private String key;
    private String name;
    private String description;
    private boolean enabledGlobally;
    private boolean killSwitchActive;
    private List<String> enabledPlans = List.of();
    private List<String> enabledTenants = List.of();
    private List<String> enabledRegions = List.of();
    private int rolloutPercent = 100;
    private String updatedBy;
    private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getKey() { return key; }
    public void setKey(String key) { this.key = key; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public boolean isEnabledGlobally() { return enabledGlobally; }
    public void setEnabledGlobally(boolean enabledGlobally) { this.enabledGlobally = enabledGlobally; }
    public boolean isKillSwitchActive() { return killSwitchActive; }
    public void setKillSwitchActive(boolean killSwitchActive) { this.killSwitchActive = killSwitchActive; }
    public List<String> getEnabledPlans() { return enabledPlans; }
    public void setEnabledPlans(List<String> enabledPlans) { this.enabledPlans = enabledPlans; }
    public List<String> getEnabledTenants() { return enabledTenants; }
    public void setEnabledTenants(List<String> enabledTenants) { this.enabledTenants = enabledTenants; }
    public List<String> getEnabledRegions() { return enabledRegions; }
    public void setEnabledRegions(List<String> enabledRegions) { this.enabledRegions = enabledRegions; }
    public int getRolloutPercent() { return rolloutPercent; }
    public void setRolloutPercent(int rolloutPercent) { this.rolloutPercent = rolloutPercent; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
