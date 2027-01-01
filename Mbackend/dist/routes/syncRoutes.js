import { Router } from 'express';
import { col, COLLECTIONS, toDtoList } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
export const syncRouter = Router();
const EDGE_CURSOR_ID = 'edge-cloud-cursor';
async function getSyncStatus() {
    const pendingEventsCount = await col(COLLECTIONS.outboxEvents).countDocuments({ syncStatus: 'PENDING' });
    const failedEventsCount = await col(COLLECTIONS.outboxEvents).countDocuments({ syncStatus: 'FAILED' });
    const cursor = await col(COLLECTIONS.syncCursors).findOne({ _id: EDGE_CURSOR_ID });
    const oldest = await col(COLLECTIONS.outboxEvents)
        .find({ syncStatus: 'PENDING' })
        .sort({ occurredAtDevice: 1 })
        .limit(1)
        .toArray();
    const oldestPendingAgeSeconds = oldest.length > 0 && oldest[0].occurredAtDevice
        ? Math.max(0, Math.floor((Date.now() - new Date(oldest[0].occurredAtDevice).getTime()) / 1000))
        : 0;
    return {
        nodeMode: env.nodeMode,
        edgeConnectedToCloud: true,
        pendingEventsCount,
        failedEventsCount,
        oldestPendingAgeSeconds,
        lastSuccessfulSyncAt: cursor?.lastSuccessfulSyncAt ?? nowIso(),
        cursorPosition: Number(cursor?.cursorPosition ?? 0),
    };
}
syncRouter.get('/status', asyncHandler(async (req, res) => {
    sendOk(res, await getSyncStatus(), req);
}));
syncRouter.post('/ingest', asyncHandler(async (req, res) => {
    const events = Array.isArray(req.body) ? req.body : [];
    let accepted = 0;
    let duplicates = 0;
    const now = nowIso();
    for (const ev of events) {
        const eventId = ev.eventId || newId();
        const exists = await col(COLLECTIONS.syncEvents).findOne({ eventId });
        if (exists) {
            duplicates++;
            continue;
        }
        await col(COLLECTIONS.syncEvents).insertOne({
            _id: newId(),
            eventId,
            commandId: ev.commandId ?? null,
            branchId: ev.branchId ?? null,
            deviceId: ev.deviceId ?? null,
            aggregateType: ev.aggregateType ?? 'UNKNOWN',
            aggregateId: ev.aggregateId ?? '',
            aggregateVersion: Number(ev.aggregateVersion ?? 1),
            eventType: ev.eventType ?? 'SYNC_EVENT',
            acceptedAtEdge: ev.acceptedAtEdge ?? now,
            ingestedAtCloud: now,
        });
        accepted++;
    }
    await col(COLLECTIONS.syncCursors).updateOne({ _id: EDGE_CURSOR_ID }, { $inc: { cursorPosition: accepted }, $set: { lastSuccessfulSyncAt: now } }, { upsert: true });
    sendOk(res, { accepted, duplicates, status: await getSyncStatus() }, req);
}));
syncRouter.post('/trigger', asyncHandler(async (req, res) => {
    const now = nowIso();
    const pending = await col(COLLECTIONS.outboxEvents).find({ syncStatus: 'PENDING' }).limit(200).toArray();
    for (const ev of pending) {
        await col(COLLECTIONS.outboxEvents).updateOne({ _id: ev._id }, { $set: { syncStatus: 'SYNCED' } });
        await col(COLLECTIONS.syncEvents).updateOne({ eventId: ev._id }, {
            $setOnInsert: {
                _id: newId(),
                eventId: ev._id,
                commandId: ev.commandId,
                branchId: ev.branchId,
                deviceId: ev.deviceId,
                aggregateType: ev.aggregateType,
                aggregateId: ev.aggregateId,
                aggregateVersion: ev.aggregateVersion,
                eventType: ev.eventType,
                acceptedAtEdge: ev.acceptedAtEdge,
                ingestedAtCloud: now,
            },
        }, { upsert: true });
    }
    await col(COLLECTIONS.syncCursors).updateOne({ _id: EDGE_CURSOR_ID }, { $inc: { cursorPosition: pending.length }, $set: { lastSuccessfulSyncAt: now } }, { upsert: true });
    sendOk(res, await getSyncStatus(), req);
}));
syncRouter.get('/events', asyncHandler(async (req, res) => {
    const list = await col(COLLECTIONS.syncEvents)
        .find({})
        .sort({ ingestedAtCloud: -1 })
        .limit(100)
        .toArray();
    sendOk(res, toDtoList(list), req);
}));
//# sourceMappingURL=syncRoutes.js.map