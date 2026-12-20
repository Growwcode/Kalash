package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.UUID;

@Document(collection = "support_tickets")
public class SupportTicket {
    @Id
    private String id = UUID.randomUUID().toString();
    @Indexed
    private String tenantId;
    private String subject;
    private String description;
    private String priority; // LOW, MEDIUM, HIGH, CRITICAL
    private String status;   // OPEN, IN_PROGRESS, ESCALATED, RESOLVED, CLOSED
    private String assignedTo;
    private boolean supportConsentGranted;
    private Instant supportConsentExpiresAt;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getTenantId() { return tenantId; }
    public void setTenantId(String tenantId) { this.tenantId = tenantId; }
    public String getSubject() { return subject; }
    public void setSubject(String subject) { this.subject = subject; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getPriority() { return priority; }
    public void setPriority(String priority) { this.priority = priority; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getAssignedTo() { return assignedTo; }
    public void setAssignedTo(String assignedTo) { this.assignedTo = assignedTo; }
    public boolean isSupportConsentGranted() { return supportConsentGranted; }
    public void setSupportConsentGranted(boolean supportConsentGranted) { this.supportConsentGranted = supportConsentGranted; }
    public Instant getSupportConsentExpiresAt() { return supportConsentExpiresAt; }
    public void setSupportConsentExpiresAt(Instant supportConsentExpiresAt) { this.supportConsentExpiresAt = supportConsentExpiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
