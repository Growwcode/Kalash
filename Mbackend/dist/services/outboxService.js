import { col, COLLECTIONS } from '../config/db.js';
import { env } from '../config/env.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { broadcastTopic } from '../ws/stompServer.js';
let seq = Date.now();
export async function recordAndBroadcast(tenantId, branchId, aggregateType, aggregateId, aggregateVersion, eventType, topicCategory, payload = {}) {
    const id = newId();
    const now = nowIso();
    const event = {
        _id: id,
        tenantId: tenantId ?? null,
        branchId: branchId ?? null,
        deviceId: env.nodeMode,
        commandId: newId(),
        aggregateType,
        aggregateId,
        aggregateVersion,
        eventType,
        occurredAtDevice: now,
        acceptedAtEdge: now,
        payload,
        syncStatus: env.nodeMode.toUpperCase() === 'LOCAL_EDGE' ? 'PENDING' : 'SYNCED',
        sequenceNumber: ++seq,
    };
    setImmediate(async () => {
        try {
            await col(COLLECTIONS.outboxEvents).insertOne(event);
        }
        catch {
            // best-effort
        }
        if (branchId && branchId.trim() && topicCategory) {
            const envelope = {
                eventId: id,
                eventType,
                aggregateType,
                aggregateId,
                branchId,
                occurredAt: now,
                payload,
            };
            try {
                broadcastTopic(`/topic/branches/${branchId}/${topicCategory}`, envelope);
            }
            catch {
                // best-effort
            }
            const tableId = typeof payload?.tableId === 'string' && payload.tableId.trim() ? payload.tableId.trim() : null;
            const orderId = typeof payload?.orderId === 'string' && payload.orderId.trim()
                ? payload.orderId.trim()
                : aggregateType.toUpperCase() === 'ORDER' && aggregateId
                    ? String(aggregateId)
                    : null;
            if (tableId || orderId) {
                const publicEnvelope = {
                    eventId: id,
                    eventType,
                    aggregateType,
                    aggregateId,
                    branchId,
                    occurredAt: now,
                    payload: {
                        tableId,
                        orderId,
                        status: payload?.status ?? null,
                    },
                };
                try {
                    if (tableId)
                        broadcastTopic(`/topic/public/tables/${tableId}`, publicEnvelope);
                    if (orderId)
                        broadcastTopic(`/topic/public/orders/${orderId}`, publicEnvelope);
                }
                catch {
                    // best-effort
                }
            }
        }
    });
    return event;
}
//# sourceMappingURL=outboxService.js.map