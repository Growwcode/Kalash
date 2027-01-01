import { col, COLLECTIONS } from '../config/db.js';
import { newId, nowIso } from '../common/moneyMath.js';
export async function recordAudit(actor, tenantId, branchId, action, entityType, entityId, reason, beforeValue, afterValue) {
    try {
        await col(COLLECTIONS.auditLogs).insertOne({
            _id: newId(),
            tenantId: tenantId ?? actor?.tenantId ?? null,
            branchId: branchId ?? actor?.branchId ?? null,
            actorUserId: actor?.userId ?? 'system',
            actorEmail: actor?.email ?? 'system',
            actorRole: actor?.role ?? 'SYSTEM',
            action,
            entityType,
            entityId: entityId ?? null,
            resourceType: entityType,
            resourceId: entityId ?? '',
            reason: reason ?? null,
            beforeValue: beforeValue ?? null,
            afterValue: afterValue ?? null,
            createdAt: nowIso(),
        });
    }
    catch {
        // audit logging is best-effort
    }
}
//# sourceMappingURL=auditService.js.map