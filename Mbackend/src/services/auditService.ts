import { col, COLLECTIONS } from '../config/db.js';
import { newId, nowIso } from '../common/moneyMath.js';
import type { TenantPrincipal } from '../security/permissions.js';

export async function recordAudit(
  actor: TenantPrincipal | null,
  tenantId: string | null | undefined,
  branchId: string | null | undefined,
  action: string,
  entityType: string,
  entityId: string | null | undefined,
  reason?: string | null,
  beforeValue?: unknown,
  afterValue?: unknown
): Promise<void> {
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
  } catch {
    // audit logging is best-effort
  }
}
