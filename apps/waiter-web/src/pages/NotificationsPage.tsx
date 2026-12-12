import { PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { WaiterCallDto } from '../core/contracts';

export function NotificationsPage({
  notifications,
  waiterCalls,
  api,
  onReload,
  pushToast,
}: {
  notifications: { id: string; text: string; time: string; kind?: 'call' | 'kitchen' | 'order' }[];
  waiterCalls: WaiterCallDto[];
  api: KalasApiClient;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <>
      <PageHeader title="Service Alerts" subtitle="Customer call-waiter requests and kitchen readiness." />

      <div className="k-card" style={{ marginBottom: 16 }}>
        <div className="k-between" style={{ marginBottom: 10 }}>
          <strong>Call Waiter</strong>
          <span className="k-muted">{waiterCalls.length} open</span>
        </div>
        {waiterCalls.length === 0 ? (
          <div className="k-muted">No open table calls right now.</div>
        ) : (
          waiterCalls.map((call) => (
            <div
              key={call.id}
              style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}
              className="k-between"
            >
              <div>
                <strong>{call.seatLabel || (call.tableNumber ? `Table ${call.tableNumber}` : 'Table')}</strong>
                <div style={{ fontSize: 14, marginTop: 4, fontWeight: 700 }}>
                  {(call.seatLabel || (call.tableNumber ? `Table ${call.tableNumber}` : 'A table'))} is calling you
                </div>
                <div className="k-muted" style={{ fontSize: 12, marginTop: 2 }}>
                  {new Date(call.createdAt).toLocaleTimeString()}
                </div>
              </div>
              <div className="k-row" style={{ gap: 8 }}>
                <StatusBadge status={call.status} />
                <button
                  type="button"
                  className="k-btn k-btn-sm k-btn-primary"
                  onClick={async () => {
                    try {
                      await api.post(`/api/v1/waiter/calls/${call.id}/ack`);
                      pushToast(`Acknowledged ${call.seatLabel || call.tableNumber}`, 'success');
                      await onReload();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Unable to acknowledge call', 'error');
                    }
                  }}
                >
                  I&apos;m going
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="k-card">
        <strong style={{ display: 'block', marginBottom: 10 }}>Live feed</strong>
        {notifications.length === 0 ? (
          <div className="k-muted">No new notifications yet. Calls and kitchen updates appear here in real time.</div>
        ) : (
          notifications.map((n) => (
            <div key={n.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }} className="k-between">
              <strong>{n.text}</strong>
              <span className="k-muted">{new Date(n.time).toLocaleTimeString()}</span>
            </div>
          ))
        )}
      </div>
    </>
  );
}
