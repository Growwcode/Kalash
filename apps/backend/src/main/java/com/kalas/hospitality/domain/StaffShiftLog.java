package com.kalas.hospitality.domain;

import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "staff_shift_logs")
public class StaffShiftLog extends BaseTenantDocument {
    private String membershipId;
    private String staffName;
    private String staffRole;
    private String shiftLabel = "FULL_DAY"; // MORNING, EVENING, FULL_DAY
    private String scheduledStart = "09:00";
    private String scheduledEnd = "21:00";
    private Instant clockInAt;
    private Instant clockOutAt;
    private long durationMinutes = 0L;
    private String status = "CLOCKED_IN"; // CLOCKED_IN or CLOCKED_OUT
    private String notes;

    public String getMembershipId() { return membershipId; }
    public void setMembershipId(String membershipId) { this.membershipId = membershipId; }
    public String getStaffName() { return staffName; }
    public void setStaffName(String staffName) { this.staffName = staffName; }
    public String getStaffRole() { return staffRole; }
    public void setStaffRole(String staffRole) { this.staffRole = staffRole; }
    public String getShiftLabel() { return shiftLabel; }
    public void setShiftLabel(String shiftLabel) { this.shiftLabel = shiftLabel; }
    public String getScheduledStart() { return scheduledStart; }
    public void setScheduledStart(String scheduledStart) { this.scheduledStart = scheduledStart; }
    public String getScheduledEnd() { return scheduledEnd; }
    public void setScheduledEnd(String scheduledEnd) { this.scheduledEnd = scheduledEnd; }
    public Instant getClockInAt() { return clockInAt; }
    public void setClockInAt(Instant clockInAt) { this.clockInAt = clockInAt; }
    public Instant getClockOutAt() { return clockOutAt; }
    public void setClockOutAt(Instant clockOutAt) { this.clockOutAt = clockOutAt; }
    public long getDurationMinutes() { return durationMinutes; }
    public void setDurationMinutes(long durationMinutes) { this.durationMinutes = durationMinutes; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
}
