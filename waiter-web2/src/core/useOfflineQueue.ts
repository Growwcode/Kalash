import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, type KalasApiClient } from './api';
import type { OfflineQueuedCommand } from './contracts';
import { createIdempotencyKey } from './permissions';

export function useOfflineQueue(storageKey: string, api: KalasApiClient) {
  const [queue, setQueue] = useState<OfflineQueuedCommand[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as OfflineQueuedCommand[]) : [];
    } catch {
      return [];
    }
  });
  const [syncing, setSyncing] = useState(false);

  const persist = useCallback((next: OfflineQueuedCommand[]) => {
    setQueue(next);
    localStorage.setItem(storageKey, JSON.stringify(next));
  }, [storageKey]);

  const executeOrQueue = useCallback(async <TResponse>(options: {
    endpoint: string;
    method?: 'POST' | 'PATCH' | 'PUT';
    payload: unknown;
    description: string;
    idempotencyKey?: string;
  }): Promise<{ synced: true; data: TResponse } | { synced: false; queuedCommand: OfflineQueuedCommand }> => {
    const idempotencyKey = options.idempotencyKey ?? createIdempotencyKey('offline');
    const method = options.method ?? 'POST';

    try {
      const res = await api.request<TResponse>(options.endpoint, {
        method,
        body: options.payload !== undefined ? JSON.stringify(options.payload) : undefined,
        idempotencyKey,
      });
      return { synced: true, data: res.data };
    } catch (err) {
      if (err instanceof ApiClientError && !err.isNetworkError && err.status > 0 && err.status < 500) {
        throw err; // validation/permission error must surface immediately, never queue
      }
      const cmd: OfflineQueuedCommand = {
        commandId: createIdempotencyKey('cmd'),
        idempotencyKey,
        endpoint: options.endpoint,
        method,
        payload: options.payload,
        description: options.description,
        createdAtDevice: new Date().toISOString(),
        attempts: 1,
        status: 'QUEUED',
        lastError: err instanceof Error ? err.message : 'Edge/Cloud unreachable',
      };
      persist([...queue, cmd]);
      return { synced: false, queuedCommand: cmd };
    }
  }, [api, persist, queue]);

  const flushQueue = useCallback(async (): Promise<{ flushed: number; remaining: number }> => {
    if (queue.length === 0 || syncing) return { flushed: 0, remaining: queue.length };
    setSyncing(true);
    let flushed = 0;
    const remaining: OfflineQueuedCommand[] = [];

    for (const cmd of queue) {
      try {
        await api.request(cmd.endpoint, {
          method: cmd.method,
          body: cmd.payload !== undefined ? JSON.stringify(cmd.payload) : undefined,
          idempotencyKey: cmd.idempotencyKey,
        });
        flushed++;
      } catch (err) {
        remaining.push({
          ...cmd,
          attempts: cmd.attempts + 1,
          status: err instanceof ApiClientError && !err.isNetworkError && err.status >= 400 && err.status < 500 ? 'FAILED' : 'QUEUED',
          lastError: err instanceof Error ? err.message : 'Sync failed',
        });
      }
    }
    persist(remaining);
    setSyncing(false);
    return { flushed, remaining: remaining.length };
  }, [api, persist, queue, syncing]);

  const removeCommand = useCallback((commandId: string) => {
    persist(queue.filter((c) => c.commandId !== commandId));
  }, [persist, queue]);

  useEffect(() => {
    const onOnline = () => {
      void flushQueue();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushQueue]);

  return { queue, syncing, executeOrQueue, flushQueue, removeCommand };
}

