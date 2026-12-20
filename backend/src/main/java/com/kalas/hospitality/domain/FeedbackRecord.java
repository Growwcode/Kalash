package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

@Document(collection = "feedback")
public class FeedbackRecord extends BaseTenantDocument {
    private String orderId;
    private String customerUserId;
    private String customerName;
    private int rating;
    private String comment;
    private String status = "OPEN"; // OPEN, RESOLVED
    private String resolutionNote;

    public String getOrderId() { return orderId; }
    public void setOrderId(String orderId) { this.orderId = orderId; }
    public String getCustomerUserId() { return customerUserId; }
    public void setCustomerUserId(String customerUserId) { this.customerUserId = customerUserId; }
    public String getCustomerName() { return customerName; }
    public void setCustomerName(String customerName) { this.customerName = customerName; }
    public int getRating() { return rating; }
    public void setRating(int rating) { this.rating = rating; }
    public String getComment() { return comment; }
    public void setComment(String comment) { this.comment = comment; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getResolutionNote() { return resolutionNote; }
    public void setResolutionNote(String resolutionNote) { this.resolutionNote = resolutionNote; }
}
