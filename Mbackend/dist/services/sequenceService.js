import { col, COLLECTIONS } from '../config/db.js';
const seededKeys = new Set();
export async function nextSequence(key, baselineFn) {
    if (!seededKeys.has(key)) {
        const baseline = Math.max(0, await baselineFn());
        if (baseline > 0) {
            await col(COLLECTIONS.sequenceCounters).updateOne({ _id: key }, { $max: { seq: baseline } }, { upsert: true });
        }
        seededKeys.add(key);
    }
    const res = await col(COLLECTIONS.sequenceCounters).findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    return Number(res?.seq ?? 1);
}
//# sourceMappingURL=sequenceService.js.map