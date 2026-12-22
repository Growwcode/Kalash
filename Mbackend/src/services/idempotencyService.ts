import { col, COLLECTIONS } from '../config/db.js';
import { newId, nowIso } from '../common/moneyMath.js';

export async function executeIdempotent<T>(
  tenantScope: string | null | undefined,
  operation: string,
  idempotencyKey: string | null | undefined,
  action: () => Promise<T>
): Promise<T> {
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
      return JSON.parse(String(existing.responseJson)) as T;
    } catch {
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
  } catch {
    // concurrent duplicate insert is safe
  }
  return result;
}
