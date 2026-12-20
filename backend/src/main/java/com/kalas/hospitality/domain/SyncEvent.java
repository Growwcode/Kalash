package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Document(collection = "sync_events")
@CompoundIndex(name = "idx_sync_tenant_event", def = "{'tenantId': 1, 'eventId': 1}", unique = true)
public class SyncEvent {
    @Id
    private String id = UUID.randomUUID().toString();
    private String eventId;
    private String commandId;
    private String tenantId;
    private String branchId;
    private String deviceId;
    private String aggregateType;
    private String aggregateId;
    private long aggregateVersion;
    private String eventType;
    private Instant acceptedAtEdge;
    private Instant ingestedAtCloud = Instant.now();
    private Map<String, Object> payload;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }
    public String getCommandId() { return commandId; }
    public void setCommandId(String commandId) { this.commandId = commandId; }
    public String getTenantId() { return tenantId; }
    public void setTenantId(String tenantId) { this.tenantId = tenantId; }
    public String getBranchId() { return branchId; }
    public void setBranchId(String branchId) { this.branchId = branchId; }
    public String getDeviceId() { return deviceId; }
    public void setDeviceId(String deviceId) { this.deviceId = deviceId; }
    public String getAggregateType() { return aggregateType; }
    public void setAggregateType(String aggregateType) { this.aggregateType = aggregateType; }
    public String getAggregateId() { return aggregateId; }
    public void setAggregateId(String aggregateId) { this.aggregateId = aggregateId; }
    public long getAggregateVersion() { return aggregateVersion; }
    public void setAggregateVersion(long aggregateVersion) { this.aggregateVersion = aggregateVersion; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public Instant getAcceptedAtEdge() { return acceptedAtEdge; }
    public void setAcceptedAtEdge(Instant acceptedAtEdge) { this.acceptedAtEdge = acceptedAtEdge; }
    public Instant getIngestedAtCloud() { return ingestedAtCloud; }
    public void setIngestedAtCloud(Instant ingestedAtCloud) { this.ingestedAtCloud = ingestedAtCloud; }
    public Map<String, Object> getPayload() { return payload; }
    public void setPayload(Map<String, Object> payload) { this.payload = payload; }
}
