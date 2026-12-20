import { PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { SyncStatusDto } from '../../../core/contracts';

interface OfflineCommandItem {
  commandId: string;
  description: string;
  idempotencyKey: string;
  status: string;
}

export function SyncQueuePage({
  syncStatus,
  queue,
  onFlush,
  onReload,
  pushToast,
}: {
  syncStatus: SyncStatusDto | null;
  queue: OfflineCommandItem[];
  onFlush: () => Promise<{ flushed: number; remaining: number }>;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <div style={{ padding: 20 }}>
      <PageHeader
        title="POS Offline Queue & Sync"
        subtitle="Local browser queue and server sync metrics."
        actions={
          <button type="button" className="pp-btn-red" onClick={async () => {
            const res = await onFlush();
            pushToast(`Flushed ${res.flushed} queued commands; ${res.remaining} remaining`, 'info');
            await onReload();
          }}>Flush Offline Queue</button>
        }
      />
      {syncStatus && (
        <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
          <StatCard label="Server Node" value={syncStatus.nodeMode} />
          <StatCard label="Device Queue" value={queue.length} tone={queue.length > 0 ? 'warning' : 'success'} />
          <StatCard label="Pending Events" value={syncStatus.pendingEventsCount} />
          <StatCard label="Cursor Position" value={syncStatus.cursorPosition} />
        </div>
      )}
      <div className="k-card">
        <h3 className="k-card-title">Pending Device Commands ({queue.length})</h3>
        {queue.map((cmd) => (
          <div key={cmd.commandId} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <div><strong>{cmd.description}</strong><div className="k-mono k-muted">{cmd.idempotencyKey}</div></div>
            <StatusBadge status={cmd.status} />
          </div>
        ))}
        {queue.length === 0 && <div className="k-muted">All device commands acknowledged.</div>}
      </div>
    </div>
  );
}
