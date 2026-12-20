import { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import type { SyncEventDto, SyncStatusDto } from '../../../core/contracts';

export function IntegrationsSyncPage({
  api,
  syncStatus,
  syncEvents = [],
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  syncStatus: SyncStatusDto | null;
  syncEvents?: SyncEventDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [syncing, setSyncing] = useState(false);

  const handleTriggerSync = async () => {
    setSyncing(true);
    try {
      await api.post('/api/v1/sync/trigger');
      pushToast('Synchronization cycle completed', 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Edge Sync & API Connectivity"
        subtitle="Monitor local branch offline sync health, trigger manual cloud sync, and inspect ingested event logs."
        actions={
          <>
            <a
              className="k-btn"
              href="http://localhost:8080/swagger-ui.html"
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={14} /> OpenAPI Swagger Docs
            </a>
            <button type="button" className="k-btn k-btn-primary" disabled={syncing} onClick={() => void handleTriggerSync()}>
              <RefreshCw size={14} /> {syncing ? 'Syncing...' : 'Trigger Sync Now'}
            </button>
          </>
        }
      />

      <div className="k-help">
        When your branch runs on <strong>Edge LAN mode</strong> during internet outages, POS and Waiter orders queue locally and automatically push to Cloud when connectivity returns.
      </div>

      {syncStatus && (
        <div className="k-grid k-grid-4" style={{ marginBottom: 18 }}>
          <StatCard label="Node Mode" value={syncStatus.nodeMode} />
          <StatCard
            label="Cloud Link"
            value={syncStatus.edgeConnectedToCloud ? 'CONNECTED' : 'DEGRADED'}
            tone={syncStatus.edgeConnectedToCloud ? 'success' : 'warning'}
          />
          <StatCard
            label="Pending Sync"
            value={syncStatus.pendingEventsCount}
            tone={syncStatus.pendingEventsCount > 0 ? 'warning' : 'success'}
            hint={`Failed: ${syncStatus.failedEventsCount ?? 0}`}
          />
          <StatCard
            label="Cursor Position"
            value={syncStatus.cursorPosition}
            hint={syncStatus.lastSuccessfulSyncAt ? `Last sync: ${new Date(syncStatus.lastSuccessfulSyncAt).toLocaleTimeString()}` : 'Live'}
          />
        </div>
      )}

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 12 }}>
          <h3 className="k-card-title" style={{ margin: 0 }}>Recent Ingested Sync Events ({syncEvents.length})</h3>
          <span className="k-muted">Idempotent edge-to-cloud event stream</span>
        </div>

        {syncEvents.length === 0 ? (
          <EmptyState
            title="No edge sync events recorded yet"
            description="Offline/edge events synced from branch POS or Waiter terminals appear here."
          />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Event Type</th>
                  <th>Aggregate</th>
                  <th>Version</th>
                  <th>Device</th>
                  <th>Ingested At</th>
                </tr>
              </thead>
              <tbody>
                {syncEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td><StatusBadge status="INFO" label={ev.eventType} /></td>
                    <td>
                      <strong>{ev.aggregateType}</strong>
                      <div className="k-mono k-muted">{ev.aggregateId.slice(0, 12)}</div>
                    </td>
                    <td className="k-mono">v{ev.aggregateVersion}</td>
                    <td className="k-mono k-muted">{ev.deviceId || 'cloud'}</td>
                    <td className="k-muted">{new Date(ev.ingestedAtCloud).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
