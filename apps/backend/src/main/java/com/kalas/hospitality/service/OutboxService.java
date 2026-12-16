package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.OutboxEvent;
import com.kalas.hospitality.repository.OutboxEventRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicLong;

@Service
public class OutboxService {
    private final OutboxEventRepository outboxRepo;
    private final SimpMessagingTemplate messagingTemplate;
    private final String nodeMode;
    private final Executor asyncExecutor;
    private final AtomicLong sequence = new AtomicLong(System.currentTimeMillis());

    public OutboxService(
            OutboxEventRepository outboxRepo,
            SimpMessagingTemplate messagingTemplate,
            @Value("${app.node-mode:CLOUD}") String nodeMode) {
        this(outboxRepo, messagingTemplate, nodeMode, null);
    }

    @Autowired
    public OutboxService(
            OutboxEventRepository outboxRepo,
            SimpMessagingTemplate messagingTemplate,
            @Value("${app.node-mode:CLOUD}") String nodeMode,
            @Qualifier("posAsyncExecutor") Executor asyncExecutor) {
        this.outboxRepo = outboxRepo;
        this.messagingTemplate = messagingTemplate;
        this.nodeMode = nodeMode;
        this.asyncExecutor = asyncExecutor;
    }

    public OutboxEvent recordAndBroadcast(
            String tenantId,
            String branchId,
            String aggregateType,
            String aggregateId,
            long aggregateVersion,
            String eventType,
            String topicCategory,
            Map<String, Object> payload) {
        OutboxEvent event = new OutboxEvent();
        event.setId(UUID.randomUUID().toString());
        event.setTenantId(tenantId);
        event.setBranchId(branchId);
        event.setDeviceId(nodeMode);
        event.setCommandId(UUID.randomUUID().toString());
        event.setAggregateType(aggregateType);
        event.setAggregateId(aggregateId);
        event.setAggregateVersion(aggregateVersion);
        event.setEventType(eventType);
        Instant now = Instant.now();
        event.setOccurredAtDevice(now);
        event.setAcceptedAtEdge(now);
        event.setPayload(payload != null ? payload : Map.of());
        event.setSyncStatus("LOCAL_EDGE".equalsIgnoreCase(nodeMode) ? "PENDING" : "SYNCED");
        event.setSequenceNumber(sequence.incrementAndGet());

        Runnable task = () -> {
            try {
                outboxRepo.save(event);
            } catch (Exception ignored) {
                // best-effort background persistence
            }
            if (branchId != null && !branchId.isBlank() && topicCategory != null) {
                try {
                    messagingTemplate.convertAndSend(
                            "/topic/branches/" + branchId + "/" + topicCategory,
                            Map.of(
                                    "eventId", event.getId(),
                                    "eventType", eventType,
                                    "aggregateType", aggregateType,
                                    "aggregateId", aggregateId,
                                    "branchId", branchId,
                                    "occurredAt", now.toString(),
                                    "payload", event.getPayload()
                            )
                    );
                } catch (Exception ignored) {
                    // WebSocket delivery is best-effort notification
                }
            }
        };

        if (asyncExecutor != null) {
            asyncExecutor.execute(task);
        } else {
            task.run();
        }
        return event;
    }
}
