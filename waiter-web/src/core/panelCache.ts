const PANEL_CACHE_PREFIX = 'kalas:panel-cache:v1:';
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface CacheEnvelope<T> {
  savedAt: number;
  data: T;
}

export function capList<T>(items: T[], limit: number): T[] {
  return items.length > limit ? items.slice(0, limit) : items;
}

function buildKey(panelId: string, userId: string, branchId: string): string {
  return `${PANEL_CACHE_PREFIX}${panelId}:${userId}:${branchId || 'default'}`;
}

export function readPanelCache<T>(
  panelId: string,
  userId?: string | null,
  branchId?: string | null,
  maxAgeMs = DEFAULT_MAX_AGE_MS
): T | null {
  if (typeof window === 'undefined' || !userId || !branchId) return null;
  try {
    const raw = window.localStorage.getItem(buildKey(panelId, userId, branchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.data) return null;
    if (Date.now() - parsed.savedAt > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writePanelCache<T>(
  panelId: string,
  userId: string | null | undefined,
  branchId: string | null | undefined,
  data: T
): void {
  if (typeof window === 'undefined' || !userId || !branchId) return;
  try {
    window.localStorage.setItem(buildKey(panelId, userId, branchId), JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAllPanelCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PANEL_CACHE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}
