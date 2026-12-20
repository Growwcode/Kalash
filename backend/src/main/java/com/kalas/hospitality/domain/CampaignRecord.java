package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "campaigns")
public class CampaignRecord extends BaseTenantDocument {
    private String title;
    private String channel = "WHATSAPP"; // WHATSAPP, SMS, EMAIL
    private String targetTier = "ALL";
    private String couponCode;
    private String message;
    private int recipientCount = 0;
    private String sentByEmail;
    private Instant sentAt = Instant.now();

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getChannel() { return channel; }
    public void setChannel(String channel) { this.channel = channel; }
    public String getTargetTier() { return targetTier; }
    public void setTargetTier(String targetTier) { this.targetTier = targetTier; }
    public String getCouponCode() { return couponCode; }
    public void setCouponCode(String couponCode) { this.couponCode = couponCode; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public int getRecipientCount() { return recipientCount; }
    public void setRecipientCount(int recipientCount) { this.recipientCount = recipientCount; }
    public String getSentByEmail() { return sentByEmail; }
    public void setSentByEmail(String sentByEmail) { this.sentByEmail = sentByEmail; }
    public Instant getSentAt() { return sentAt; }
    public void setSentAt(Instant sentAt) { this.sentAt = sentAt; }
}
