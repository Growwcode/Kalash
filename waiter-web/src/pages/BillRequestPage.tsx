import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Receipt } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import { StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto, WaiterCallDto } from '../core/contracts';

type RequestTab = 'ACTIVE' | 'DONE';

export function BillRequestPage({
  api,
  waiterCalls,
  orders,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  waiterCalls: WaiterCallDto[];
  orders: OrderDto[];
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

  const acceptRequest = async (call: WaiterCallDto) => {
    setBusyId(call.id);
    try {
      await api.post(`/api/v1/waiter/calls/${call.id}/ack`);
      pushToast(`Accepted bill request for ${call.seatLabel || `Table ${call.tableNumber ?? ''}`}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to accept bill request', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const markDelivered = async (call: WaiterCallDto) => {
    setBusyId(call.id);
    try {
      await api.post(`/api/v1/waiter/calls/${call.id}/complete`);
      pushToast(`Bill delivered to ${call.seatLabel || `Table ${call.tableNumber ?? ''}`}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to mark bill delivered', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12 }}>
        <div className="w-menu-diet-row" style={{ flex: 1, minWidth: 0 }}>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'ACTIVE' ? 'is-active' : ''}`}
            onClick={() => setTab('ACTIVE')}
          >
            Customer Requests ({activeRequests.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'DONE' ? 'is-active' : ''}`}
            onClick={() => setTab('DONE')}
          >
            Delivered ({doneRequests.length})
          </button>
        </div>
        <span className={`k-badge ${tab === 'DONE' ? 'k-badge-success' : 'k-badge-warning'}`}>
          <Receipt size={13} />
          {visible.length}
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            {tab === 'DONE' ? 'No delivered bills yet' : 'No customer bill requests'}
          </div>
          <div className="k-muted">
            {tab === 'DONE'
              ? 'Bill requests marked delivered will appear here.'
              : 'When a customer requests the bill from their table, it will appear here to accept.'}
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
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{label}</div>
                    <div className="k-muted" style={{ fontSize: 12 }}>
                      {call.orderNumber || matchedOrder?.orderNumber
                        ? `${call.orderNumber || matchedOrder?.orderNumber} · `
                        : ''}
                      Requested at {new Date(call.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <StatusBadge status={isDone ? 'DELIVERED' : isAccepted ? 'ACCEPTED' : 'REQUESTED'} />
                </div>

                {amountMinor !== null && (
                  <div style={{ fontSize: 14, marginBottom: 8 }}>
                    <span className="k-muted">Bill Amount: </span>
                    <strong>{formatMoneyMinor(amountMinor, matchedOrder?.totals?.currency ?? 'INR')}</strong>
                  </div>
                )}

                {call.acknowledgedByName && (
                  <div className="k-muted" style={{ fontSize: 12, marginBottom: 8 }}>
                    Accepted by <strong>{call.acknowledgedByName}</strong>
                    {call.acknowledgedByRole ? ` (${call.acknowledgedByRole.replace(/_/g, ' ')})` : ''}
                  </div>
                )}

                {isDone && call.completedByName && (
                  <div className="k-muted" style={{ fontSize: 12 }}>
                    Delivered by <strong>{call.completedByName}</strong>
                    {call.completedAt ? ` at ${new Date(call.completedAt).toLocaleTimeString()}` : ''}
                  </div>
                )}

                {!isDone && (
                  <div className="k-row" style={{ gap: 8, marginTop: 10 }}>
                    {isOpen && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        disabled={busyId === call.id}
                        onClick={() => void acceptRequest(call)}
                      >
                        <Check size={14} />
                        {busyId === call.id ? 'Accepting...' : 'Accept'}
                      </button>
                    )}
                    {isAccepted && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-success"
                        disabled={busyId === call.id}
                        onClick={() => void markDelivered(call)}
                      >
                        <CheckCircle2 size={14} />
                        {busyId === call.id ? 'Saving...' : 'Mark Bill Delivered'}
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
