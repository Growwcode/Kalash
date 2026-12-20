package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.util.List;

@Document(collection = "branches")
public class Branch extends BaseTenantDocument {
    private String code;
    private String name;
    private String address;
    private String phone;
    private String timezone = "Asia/Kolkata";
    private String businessHours = "11:00 - 23:00";
    private int taxRateBps = 500;
    private int serviceChargeBps = 500;
    private String status = "OPEN"; // OPEN, CLOSED, PAUSED
    private boolean onlineOrderingEnabled = true;
    private boolean deliveryEnabled = true;
    private boolean pickupEnabled = true;
    private List<String> kitchenStations = List.of("MAIN_KITCHEN", "TANDOOR", "BEVERAGES", "DESSERTS");
    private int deviceCount = 0;

    public String getCode() { return code; }
    public void setCode(String code) { this.code = code; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getPhone() { return phone; }
    public void setPhone(String phone) { this.phone = phone; }
    public String getTimezone() { return timezone; }
    public void setTimezone(String timezone) { this.timezone = timezone; }
    public String getBusinessHours() { return businessHours; }
    public void setBusinessHours(String businessHours) { this.businessHours = businessHours; }
    public int getTaxRateBps() { return taxRateBps; }
    public void setTaxRateBps(int taxRateBps) { this.taxRateBps = taxRateBps; }
    public int getServiceChargeBps() { return serviceChargeBps; }
    public void setServiceChargeBps(int serviceChargeBps) { this.serviceChargeBps = serviceChargeBps; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public boolean isOnlineOrderingEnabled() { return onlineOrderingEnabled; }
    public void setOnlineOrderingEnabled(boolean onlineOrderingEnabled) { this.onlineOrderingEnabled = onlineOrderingEnabled; }
    public boolean isDeliveryEnabled() { return deliveryEnabled; }
    public void setDeliveryEnabled(boolean deliveryEnabled) { this.deliveryEnabled = deliveryEnabled; }
    public boolean isPickupEnabled() { return pickupEnabled; }
    public void setPickupEnabled(boolean pickupEnabled) { this.pickupEnabled = pickupEnabled; }
    public List<String> getKitchenStations() { return kitchenStations; }
    public void setKitchenStations(List<String> kitchenStations) { this.kitchenStations = kitchenStations; }
    public int getDeviceCount() { return deviceCount; }
    public void setDeviceCount(int deviceCount) { this.deviceCount = deviceCount; }
}
