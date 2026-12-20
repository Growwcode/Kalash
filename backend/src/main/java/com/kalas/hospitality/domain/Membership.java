package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Document(collection = "memberships")
public class Membership {
    @Id
    private String id = UUID.randomUUID().toString();
    @Indexed
    private String userId;
    @Indexed
    private String tenantId;
    private List<String> branchIds = List.of();
    private String defaultBranchId;
    private String role;
    private List<String> permissions = List.of();
    private int maxDiscountPercent = 0;
    private long maxRefundMinor = 0;
    private boolean onDuty = true;
    private String status = "ACTIVE"; // ACTIVE, INVITED, DEACTIVATED
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getTenantId() { return tenantId; }
    public void setTenantId(String tenantId) { this.tenantId = tenantId; }
    public List<String> getBranchIds() { return branchIds; }
    public void setBranchIds(List<String> branchIds) { this.branchIds = branchIds; }
    public String getDefaultBranchId() { return defaultBranchId; }
    public void setDefaultBranchId(String defaultBranchId) { this.defaultBranchId = defaultBranchId; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public List<String> getPermissions() { return permissions; }
    public void setPermissions(List<String> permissions) { this.permissions = permissions; }
    public int getMaxDiscountPercent() { return maxDiscountPercent; }
    public void setMaxDiscountPercent(int maxDiscountPercent) { this.maxDiscountPercent = maxDiscountPercent; }
    public long getMaxRefundMinor() { return maxRefundMinor; }
    public void setMaxRefundMinor(long maxRefundMinor) { this.maxRefundMinor = maxRefundMinor; }
    public boolean isOnDuty() { return onDuty; }
    public void setOnDuty(boolean onDuty) { this.onDuty = onDuty; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
