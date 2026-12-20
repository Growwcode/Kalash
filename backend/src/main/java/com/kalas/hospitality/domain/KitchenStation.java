package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "kitchen_stations")
public class KitchenStation extends BaseTenantDocument {
    private String code;
    private String name;
    private int targetPrepMinutes = 15;
    private boolean active = true;

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public int getTargetPrepMinutes() { return targetPrepMinutes; }
    public void setTargetPrepMinutes(int targetPrepMinutes) { this.targetPrepMinutes = targetPrepMinutes; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
}
