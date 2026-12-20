package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.OutboxEvent;
import com.kalas.hospitality.domain.SyncCursor;
import com.kalas.hospitality.domain.SyncEvent;
import com.kalas.hospitality.repository.OutboxEventRepository;
import com.kalas.hospitality.repository.SyncCursorRepository;
import com.kalas.hospitality.repository.SyncEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
public class SyncService {
    private static final Logger log = LoggerFactory.getLogger(SyncService.class);
    private static final String EDGE_CURSOR_ID = "EDGE_PRIMARY";

    private final OutboxEventRepository outboxRepo;
    private final SyncEventRepository syncEventRepo;
    private final SyncCursorRepository cursorRepo;
    private final String nodeMode;
    private final String cloudBaseUrl;
    private final RestClient restClient;
    private volatile boolean lastCloudReachable = true;

    public SyncService(
            OutboxEventRepository outboxRepo,
            SyncEventRepository syncEventRepo,
            SyncCursorRepository cursorRepo,
            @Value("${app.node-mode:CLOUD}") String nodeMode,
            @Value("${app.sync.cloud-base-url:http://localhost:8080}") String cloudBaseUrl) {
        this.outboxRepo = outboxRepo;
        this.syncEventRepo = syncEventRepo;
        this.cursorRepo = cursorRepo;
        this.nodeMode = nodeMode;
        this.cloudBaseUrl = cloudBaseUrl;
        this.restClient = RestClient.builder().baseUrl(cloudBaseUrl).build();
    }

    public record IngestEventEnvelope(
            String eventId,
            String commandId,
            String tenantId,
            String branchId,
            String deviceId,
            String aggregateType,
            String aggregateId,
            long aggregateVersion,
            String eventType,
            Instant acceptedAtEdge,
            Map<String, Object> payload) {}

    public Map<String, Object> ingestBatch(List<IngestEventEnvelope> events) {
        int accepted = 0;
        int deduplicated = 0;
        for (IngestEventEnvelope env : events) {
            if (syncEventRepo.findByTenantIdAndEventId(env.tenantId(), env.eventId()).isPresent()) {
                deduplicated++;
                continue;
            }
            SyncEvent se = new SyncEvent();
            se.setEventId(env.eventId());
            se.setCommandId(env.commandId());
            se.setTenantId(env.tenantId());
            se.setBranchId(env.branchId());
            se.setDeviceId(env.deviceId());
            se.setAggregateType(env.aggregateType());
            se.setAggregateId(env.aggregateId());
            se.setAggregateVersion(env.aggregateVersion());
            se.setEventType(env.eventType());
            se.setAcceptedAtEdge(env.acceptedAtEdge());
            se.setPayload(env.payload());
            syncEventRepo.save(se);
            accepted++;
        }

        SyncCursor cursor = cursorRepo.findById(EDGE_CURSOR_ID).orElseGet(() -> {
            SyncCursor c = new SyncCursor();
            c.setId(EDGE_CURSOR_ID);
            return c;
        });
        cursor.setCursorPosition(cursor.getCursorPosition() + accepted);
        cursor.setLastSuccessfulSyncAt(Instant.now());
        cursorRepo.save(cursor);

        return Map.of(
                "accepted", accepted,
                "deduplicated", deduplicated,
                "cursorPosition", cursor.getCursorPosition(),
                "ingestedAt", Instant.now().toString()
        );
    }

    @Scheduled(fixedDelayString = "${app.sync.poll-ms:5000}")
    public void pushPendingEdgeEvents() {
        if (!"LOCAL_EDGE".equalsIgnoreCase(nodeMode)) {
            return;
        }
        List<OutboxEvent> pending = outboxRepo.findTop50BySyncStatusOrderBySequenceNumberAsc("PENDING");
        if (pending.isEmpty()) {
            return;
        }
        try {
            List<IngestEventEnvelope> batch = pending.stream()
                    .map(e -> new IngestEventEnvelope(
                            e.getId(), e.getCommandId(), e.getTenantId(), e.getBranchId(),
                            e.getDeviceId(), e.getAggregateType(), e.getAggregateId(),
                            e.getAggregateVersion(), e.getEventType(), e.getAcceptedAtEdge(), e.getPayload()))
                    .toList();
            restClient.post()
                    .uri("/api/v1/sync/ingest")
                    .body(batch)
                    .retrieve()
                    .toBodilessEntity();

            long maxSeq = 0;
            for (OutboxEvent ev : pending) {
                ev.setSyncStatus("SYNCED");
                outboxRepo.save(ev);
                maxSeq = Math.max(maxSeq, ev.getSequenceNumber());
            }
            SyncCursor cursor = cursorRepo.findById(EDGE_CURSOR_ID).orElseGet(() -> {
                SyncCursor c = new SyncCursor();
                c.setId(EDGE_CURSOR_ID);
                return c;
            });
            cursor.setCursorPosition(maxSeq);
            cursor.setLastSuccessfulSyncAt(Instant.now());
            cursorRepo.save(cursor);
            lastCloudReachable = true;
        } catch (Exception ex) {
            lastCloudReachable = false;
            log.debug("Cloud sync deferred (cloud unreachable at {}): {}", cloudBaseUrl, ex.getMessage());
            for (OutboxEvent ev : pending) {
                ev.setRetryCount(ev.getRetryCount() + 1);
                ev.setLastError(ex.getMessage());
                if (ev.getRetryCount() >= 10) {
                    ev.setSyncStatus("FAILED");
                }
                outboxRepo.save(ev);
            }
        }
    }

    public Map<String, Object> syncStatus() {
        long pendingCount = outboxRepo.countBySyncStatus("PENDING");
        long failedCount = outboxRepo.countBySyncStatus("FAILED");
        List<OutboxEvent> pending = outboxRepo.findTop50BySyncStatusOrderBySequenceNumberAsc("PENDING");
        long oldestAgeSec = pending.isEmpty()
                ? 0L
                : Duration.between(pending.getFirst().getAcceptedAtEdge(), Instant.now()).toSeconds();
        SyncCursor cursor = cursorRepo.findById(EDGE_CURSOR_ID).orElse(null);

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("nodeMode", nodeMode);
        status.put("edgeConnectedToCloud", "CLOUD".equalsIgnoreCase(nodeMode) || lastCloudReachable);
        status.put("pendingEventsCount", pendingCount);
        status.put("failedEventsCount", failedCount);
        status.put("oldestPendingAgeSeconds", Math.max(0L, oldestAgeSec));
        status.put("lastSuccessfulSyncAt", cursor != null && cursor.getLastSuccessfulSyncAt() != null
                ? cursor.getLastSuccessfulSyncAt().toString() : Instant.now().toString());
        status.put("cursorPosition", cursor != null ? cursor.getCursorPosition() : 0L);
        return status;
    }

    public List<SyncEvent> recentIngestedEvents() {
        return syncEventRepo.findTop50ByOrderByIngestedAtCloudDesc();
    }
}
