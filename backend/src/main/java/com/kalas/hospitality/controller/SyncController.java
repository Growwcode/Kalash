package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.SyncEvent;
import com.kalas.hospitality.service.SyncService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/sync")
public class SyncController {
    private final SyncService syncService;

    public SyncController(SyncService syncService) {
        this.syncService = syncService;
    }

    @GetMapping("/status")
    public ApiResponse<Map<String, Object>> status() {
        return ApiResponse.ok(syncService.syncStatus());
    }

    @PostMapping("/ingest")
    public ApiResponse<Map<String, Object>> ingest(@RequestBody List<SyncService.IngestEventEnvelope> events) {
        return ApiResponse.ok(syncService.ingestBatch(events));
    }

    @PostMapping("/trigger")
    public ApiResponse<Map<String, Object>> triggerSync() {
        syncService.pushPendingEdgeEvents();
        return ApiResponse.ok(syncService.syncStatus());
    }

    @GetMapping("/events")
    public ApiResponse<List<SyncEvent>> recentEvents() {
        return ApiResponse.ok(syncService.recentIngestedEvents());
    }
}
