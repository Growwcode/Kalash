import { EmptyState, PageHeader, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto } from '../core/contracts';

export function OrderTrackingPage({ trackedOrder }: { trackedOrder: OrderDto | null }) {
  return (
    <>
      <PageHeader title="Order Tracking" subtitle="Live kitchen & fulfillment progression." />
      {trackedOrder ? (
        <div className="k-card" style={{ maxWidth: 640 }}>
          <div className="k-between">
            <div>
              <strong className="k-mono" style={{ fontSize: 18 }}>{trackedOrder.orderNumber}</strong>
              <div className="k-muted">
                {trackedOrder.orderType}
                {trackedOrder.tableNumber ? ` · Table ${trackedOrder.tableNumber}` : ''}
              </div>
            </div>
            <StatusBadge status={trackedOrder.status} />
          </div>
          <div style={{ margin: '14px 0' }}>
            {trackedOrder.items.map((it) => (
              <div key={it.lineId} className="k-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                <span>{it.quantity}× {it.nameSnapshot}</span>
                <StatusBadge status={it.kitchenStatus} />
              </div>
            ))}
          </div>
          <div className="k-between"><span>Total Paid / Due</span><strong>{formatMoneyMinor(trackedOrder.totals.totalMinor)}</strong></div>
        </div>
      ) : (
        <EmptyState title="No active tracked order" description="Place an order or select one from Order History." />
      )}
    </>
  );
}
