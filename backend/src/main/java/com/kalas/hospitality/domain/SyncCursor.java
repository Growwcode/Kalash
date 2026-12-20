package com.kalas.hospitality.domain;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document(collection = "sync_cursors")
public class SyncCursor {
    @Id
    private String id; // e.g. "EDGE_PRIMARY" or branchId
    private long cursorPosition = 0L;
    private Instant lastSuccessfulSyncAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public long getCursorPosition() { return cursorPosition; }
    public void setCursorPosition(long cursorPosition) { this.cursorPosition = cursorPosition; }
    public Instant getLastSuccessfulSyncAt() { return lastSuccessfulSyncAt; }
    public void setLastSuccessfulSyncAt(Instant lastSuccessfulSyncAt) { this.lastSuccessfulSyncAt = lastSuccessfulSyncAt; }
}
