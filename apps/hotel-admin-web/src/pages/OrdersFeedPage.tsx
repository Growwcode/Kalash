import { useState } from 'react';
import { PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto } from '../core/contracts';

export function OrdersFeedPage({
  api,
  orders,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const sorted = [...orders].sort((a, b) => {
    if (a.status === 'PENDING_WAITER' && b.status !== 'PENDING_WAITER') return -1;
    if (b.status === 'PENDING_WAITER' && a.status !== 'PENDING_WAITER') return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return (
    <>
      <PageHeader
        title="Live Order Feed"
        subtitle="Customer orders appear here first. Confirm to release them to the kitchen."
      />
      <div className="k-table-wrap">
        <table className="k-table">
          <thead>
            <tr>
              <th>Order #</th>
              <th>Type</th>
              <th>Table / Guest</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((o) => (
              <tr key={o.id}>
                <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                <td>{o.orderType}</td>
                <td>{o.tableNumber ?? o.customerName ?? '-'}</td>
                <td>{o.items.length}</td>
                <td>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</td>
                <td><StatusBadge status={o.status} /></td>
                <td className="k-muted">{new Date(o.createdAt).toLocaleString()}</td>
                <td>
                  {o.status === 'PENDING_WAITER' ? (
                    <button
                      type="button"
                      className="k-btn k-btn-sm k-btn-primary"
                      disabled={busyId === o.id}
                      onClick={async () => {
                        setBusyId(o.id);
                        try {
                          await api.post(`/api/v1/orders/${o.id}/accept-to-kitchen`);
                          pushToast(`Order ${o.orderNumber} sent to kitchen`, 'success');
                          await onReload();
                        } catch (err) {
                          pushToast(err instanceof Error ? err.message : 'Unable to confirm order', 'error');
                        } finally {
                          setBusyId(null);
                        }
                      }}
                    >
                      Confirm → Kitchen
                    </button>
                  ) : (
                    <span className="k-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
