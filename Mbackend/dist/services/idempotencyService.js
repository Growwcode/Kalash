import { col, COLLECTIONS } from '../config/db.js';
import { newId } from '../common/moneyMath.js';
export async function executeIdempotent(tenantScope, operation, idempotencyKey, action) {
    if (!idempotencyKey || !idempotencyKey.trim()) {
        return action();
    }
    const scope = tenantScope || 'GLOBAL';
    const key = idempotencyKey.trim();
    const existing = await col(COLLECTIONS.idempotencyRecords).findOne({
        tenantId: scope,
        operation,
        idempotencyKey: key,
    });
    if (existing?.responseJson) {
        try {
            return JSON.parse(String(existing.responseJson));
        }
        catch {
            // fall through and recompute
        }
    }
    const result = await action();
    try {
        await col(COLLECTIONS.idempotencyRecords).insertOne({
            _id: newId(),
            tenantId: scope,
            operation,
            idempotencyKey: key,
            responseJson: JSON.stringify(result),
            createdAt: new Date(),
        });
    }
    catch {
        // concurrent duplicate insert is safe
    }
    return result;
}
//# sourceMappingURL=idempotencyService.js.map