import { StatusBadge } from '../core/ui';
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
      <div className="k-card" style={{ marginBottom: 16 }}>
        <div className="k-between" style={{ marginBottom: 10 }}>
          <strong>Customer Requests</strong>
          <span className="k-muted">{waiterCalls.filter((c) => c.status !== 'COMPLETED').length} open</span>
        </div>
        {waiterCalls.filter((c) => c.status !== 'COMPLETED').length === 0 ? (
          <div className="k-muted">No open table calls or bill requests right now.</div>
        ) : (
          waiterCalls
            .filter((c) => c.status !== 'COMPLETED')
            .map((call) => {
              const isBillReq = call.reason === 'BILL_REQUEST';
              const label = call.seatLabel || (call.tableNumber ? `Table ${call.tableNumber}` : 'Table');
              return (
                <div
                  key={call.id}
                  style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}
                  className="k-between"
                >
                  <div>
                    <strong>{label}</strong>
                    {call.orderNumber ? <span className="k-muted k-mono" style={{ marginLeft: 8, fontSize: 12 }}>{call.orderNumber}</span> : null}
                    <div style={{ fontSize: 14, marginTop: 4, fontWeight: 700 }}>
                      {isBillReq ? `${label} requested the bill` : `${label} is calling you`}
                    </div>
                    <div className="k-muted" style={{ fontSize: 12, marginTop: 2 }}>
                      {new Date(call.createdAt).toLocaleTimeString()}
                      {call.acknowledgedByName ? ` · Accepted by ${call.acknowledgedByName}` : ''}
                    </div>
                  </div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <StatusBadge status={call.status} />
                    {call.status === 'OPEN' ? (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        onClick={async () => {
                          try {
                            await api.post(`/api/v1/waiter/calls/${call.id}/ack`);
                            pushToast(
                              isBillReq ? `Accepted bill request for ${label}` : `Acknowledged ${label}`,
                              'success'
                            );
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to accept request', 'error');
                          }
                        }}
                      >
                        {isBillReq ? 'Accept' : "I'm going"}
                      </button>
                    ) : isBillReq ? (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-success"
                        onClick={async () => {
                          try {
                            await api.post(`/api/v1/waiter/calls/${call.id}/complete`);
                            pushToast(`Marked bill delivered for ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update request', 'error');
                          }
                        }}
                      >
                        Delivered
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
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
