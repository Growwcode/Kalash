/**
 * Lightweight bounded in-memory TTL cache for hot public endpoints
 * (restaurant directory & menus). Automatically evicts expired entries
 * and invalidates on writes so lakhs of QR diners stay fast without stale data.
 */
class TtlCache {
    store = new Map();
    maxEntries = 2000;
    get(key) {
        const entry = this.store.get(key);
        if (!entry)
            return null;
        if (entry.expiresAt <= Date.now()) {
            this.store.delete(key);
            return null;
        }
        return entry.value;
    }
    set(key, value, ttlMs = 30_000) {
        if (this.store.size >= this.maxEntries) {
            const firstKey = this.store.keys().next().value;
            if (firstKey)
                this.store.delete(firstKey);
        }
        this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
    }
    invalidatePrefix(prefix) {
        for (const k of this.store.keys()) {
            if (k.startsWith(prefix)) {
                this.store.delete(k);
            }
        }
    }
    clear() {
        this.store.clear();
    }
}
export const publicCache = new TtlCache();
//# sourceMappingURL=cacheService.js.map