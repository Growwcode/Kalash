import { col, COLLECTIONS } from '../config/db.js';
import { env } from '../config/env.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { broadcastTopic } from '../ws/stompServer.js';

let seq = Date.now();

export async function recordAndBroadcast(
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  aggregateType: string,
  aggregateId: string,
  aggregateVersion: number,
  eventType: string,
  topicCategory: string | null | undefined,
  payload: Record<string, any> = {}
) {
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
    } catch {
      // best-effort
    }
    if (branchId && branchId.trim() && topicCategory) {
      try {
        broadcastTopic(`/topic/branches/${branchId}/${topicCategory}`, {
          eventId: id,
          eventType,
          aggregateType,
          aggregateId,
          branchId,
          occurredAt: now,
          payload,
        });
      } catch {
        // best-effort
      }
    }
  });

  return event;
}
