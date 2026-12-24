import { useMemo, useState } from 'react';
import { BellRing, Check, CheckCircle2 } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import type { WaiterCallDto } from '../core/contracts';

type CallTab = 'WAITING' | 'DONE';

export function WaiterCallsPage({
  api,
  waiterCalls,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  waiterCalls: WaiterCallDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<CallTab>('WAITING');
  const [busyId, setBusyId] = useState<string | null>(null);

  const assistanceCalls = useMemo(
    () =>
      waiterCalls
        .filter((c) => c.reason !== 'BILL_REQUEST')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [waiterCalls]
  );

  const waiting = useMemo(
    () => assistanceCalls.filter((c) => c.status !== 'COMPLETED' && c.status !== 'CLOSED'),
    [assistanceCalls]
  );

  const done = useMemo(
    () => assistanceCalls.filter((c) => c.status === 'COMPLETED' || c.status === 'CLOSED'),
    [assistanceCalls]
  );

  const visible = tab === 'WAITING' ? waiting : done;

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12 }}>
        <div className="w-menu-diet-row">
          <button
            type="button"
            className={`w-menu-chip ${tab === 'WAITING' ? 'is-active' : ''}`}
            onClick={() => setTab('WAITING')}
          >
            Calling Now ({waiting.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'DONE' ? 'is-active' : ''}`}
            onClick={() => setTab('DONE')}
          >
            Done ({done.length})
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <BellRing size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
            {tab === 'DONE' ? 'No finished calls yet' : 'No table is calling right now'}
          </div>
          <div className="k-muted">
            When a customer taps Call Waiter on their table, it will pop up here right away.
          </div>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {visible.map((call) => {
            const label = call.seatLabel || (call.tableNumber ? `Table ${call.tableNumber}` : 'Table');
            const isOpen = call.status === 'OPEN';
            const isAccepted = call.status === 'ACKNOWLEDGED';
            const isDone = call.status === 'COMPLETED' || call.status === 'CLOSED';
            const isBusy = busyId === call.id;

            return (
              <div
                key={call.id}
                className="k-card"
                style={{
                  padding: 14,
                  borderLeft: `4px solid ${isDone ? '#16a34a' : isAccepted ? '#2563eb' : '#d97706'}`,
                }}
              >
                <div className="k-between" style={{ marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 17 }}>{label}</div>
                    <div className="k-muted" style={{ fontSize: 12.5 }}>
                      {new Date(call.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <span className={`k-badge ${isDone ? 'k-badge-success' : isAccepted ? 'k-badge-info' : 'k-badge-warning'}`}>
                    {isDone ? 'Done' : isAccepted ? 'Going' : 'Calling'}
                  </span>
                </div>

                <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: isDone ? 0 : 12 }}>
                  Customer is calling you
                </div>

                {!isDone && (
                  <div className="k-row" style={{ gap: 8 }}>
                    {isOpen && (
                      <button
                        type="button"
                        className="k-btn k-btn-primary"
                        style={{ flex: 1, justifyContent: 'center' }}
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(call.id);
                          try {
                            await api.post(`/api/v1/waiter/calls/${call.id}/ack`);
                            pushToast(`Going to ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update call', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <Check size={15} />
                        {isBusy ? 'Saving...' : "I'm Going"}
                      </button>
                    )}
                    {isAccepted && (
                      <button
                        type="button"
                        className="k-btn k-btn-success"
                        style={{ flex: 1, justifyContent: 'center' }}
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(call.id);
                          try {
                            await api.post(`/api/v1/waiter/calls/${call.id}/complete`);
                            pushToast(`${label} marked done`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to complete call', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <CheckCircle2 size={15} />
                        {isBusy ? 'Saving...' : 'Done'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
