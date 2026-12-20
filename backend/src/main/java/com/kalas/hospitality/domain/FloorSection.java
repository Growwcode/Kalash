package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "floor_sections")
public class FloorSection extends BaseTenantDocument {
    private String name;
    private String assignedWaiterId;
    private String assignedWaiterName;

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getAssignedWaiterId() { return assignedWaiterId; }
    public void setAssignedWaiterId(String assignedWaiterId) { this.assignedWaiterId = assignedWaiterId; }
    public String getAssignedWaiterName() { return assignedWaiterName; }
    public void setAssignedWaiterName(String assignedWaiterName) { this.assignedWaiterName = assignedWaiterName; }
}
