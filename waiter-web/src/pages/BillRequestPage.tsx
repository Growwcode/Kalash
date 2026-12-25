import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Receipt } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto, WaiterCallDto } from '../core/contracts';

type RequestTab = 'ACTIVE' | 'DONE';

export function BillRequestPage({
  api,
  waiterCalls,
  orders,
  currency,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  waiterCalls: WaiterCallDto[];
  orders: OrderDto[];
  currency: string;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<RequestTab>('ACTIVE');
  const [busyId, setBusyId] = useState<string | null>(null);

  const billRequests = useMemo(
    () =>
      waiterCalls
        .filter((c) => c.reason === 'BILL_REQUEST')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [waiterCalls]
  );

  const activeRequests = useMemo(
    () => billRequests.filter((c) => c.status !== 'COMPLETED' && c.status !== 'CLOSED'),
    [billRequests]
  );

  const doneRequests = useMemo(
    () => billRequests.filter((c) => c.status === 'COMPLETED' || c.status === 'CLOSED'),
    [billRequests]
  );

  const visible = tab === 'ACTIVE' ? activeRequests : doneRequests;

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12 }}>
        <div className="w-menu-diet-row">
          <button
            type="button"
            className={`w-menu-chip ${tab === 'ACTIVE' ? 'is-active' : ''}`}
            onClick={() => setTab('ACTIVE')}
          >
            Pending ({activeRequests.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'DONE' ? 'is-active' : ''}`}
            onClick={() => setTab('DONE')}
          >
            Given ({doneRequests.length})
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <Receipt size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
            {tab === 'DONE' ? 'No bills given yet' : 'No bill requests right now'}
          </div>
          <div className="k-muted">
            When a customer asks for the bill, their table and total will appear here.
          </div>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {visible.map((call) => {
            const matchedOrder = call.orderId
              ? orders.find((o) => o.id === call.orderId)
              : orders.find((o) => o.tableId === call.tableId && !['PAID', 'CANCELLED'].includes(o.status));
            const label = call.seatLabel || (call.tableNumber ? `Table ${call.tableNumber}` : 'Table');
            const amountMinor = matchedOrder?.totals?.totalMinor ?? call.totalMinor ?? null;
            const isOpen = call.status === 'OPEN';
            const isAccepted = call.status === 'ACKNOWLEDGED';
            const isDone = call.status === 'COMPLETED' || call.status === 'CLOSED';
            const isBusy = busyId === call.id;

            return (
              <div
                key={call.id}
                className="k-card"
                style={{
                  borderLeft: `4px solid ${isDone ? '#16a34a' : isAccepted ? '#2563eb' : '#d97706'}`,
                  padding: 14,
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
                    {isDone ? 'Given' : isAccepted ? 'Accepted' : 'Waiting'}
                  </span>
                </div>

                {amountMinor !== null && (
                  <div style={{ fontSize: 16, fontWeight: 700, marginBottom: isDone ? 0 : 12 }}>
                    Total: {formatMoneyMinor(amountMinor, matchedOrder?.totals?.currency ?? currency)}
                  </div>
                )}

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
                            pushToast(`Accepted bill for ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to accept bill', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <Check size={15} />
                        {isBusy ? 'Saving...' : 'Accept Bill'}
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
                            pushToast(`Bill given to ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to mark bill given', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <CheckCircle2 size={15} />
                        {isBusy ? 'Saving...' : 'Bill Given'}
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
