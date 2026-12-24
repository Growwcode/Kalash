import { useState } from 'react';
import { Receipt, UtensilsCrossed } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto } from '../core/contracts';

export function OrderTrackingPage({
  trackedOrder,
  kitchenStatus,
  onRequestBill,
  onBrowseMenu,
}: {
  trackedOrder: OrderDto | null;
  kitchenStatus?: string | null;
  onRequestBill?: (order: OrderDto) => void | Promise<void>;
  onBrowseMenu?: () => void;
}) {
  const [requesting, setRequesting] = useState(false);

  const isTakeAwayPending =
    trackedOrder?.orderType === 'TAKEAWAY' && trackedOrder?.status === 'PENDING_WAITER';
  const isTakeAwayConfirmed =
    trackedOrder?.orderType === 'TAKEAWAY' &&
    ['PAID', 'BILLED', 'IN_KITCHEN', 'READY', 'SERVED'].includes(trackedOrder.status);

  const canRequestBill = Boolean(
    trackedOrder &&
      trackedOrder.tableId &&
      onRequestBill &&
      !['BILL_REQUESTED', 'BILLED', 'PAID', 'CANCELLED', 'DRAFT'].includes(trackedOrder.status)
  );

  return (
    <div style={{ maxWidth: 640, margin: '0 auto' }}>
      <PageHeader title="Order Status" subtitle="Follow your order in real time." />
      {trackedOrder ? (
        <div className="k-card">
          {isTakeAwayPending && (
            <div
              style={{
                marginBottom: 18,
                padding: '22px 18px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
                border: '2px solid #f97316',
                textAlign: 'center',
                color: '#7c2d12',
              }}
            >
              <div style={{ fontSize: 'clamp(24px, 5vw, 34px)', fontWeight: 900, lineHeight: 1.2, letterSpacing: '-0.02em' }}>
                Go to counter to confirm the order
              </div>
              <div style={{ marginTop: 8, fontSize: 15, fontWeight: 600 }}>
                Order <span className="k-mono">{trackedOrder.orderNumber}</span> · Show this at the cashier counter &amp; pay{' '}
                <strong>{formatMoneyMinor(trackedOrder.totals.totalMinor)}</strong> to send to kitchen.
              </div>
            </div>
          )}

          {isTakeAwayConfirmed && (
            <div
              style={{
                marginBottom: 18,
                padding: '16px 18px',
                borderRadius: 12,
                background: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)',
                border: '1px solid #10b981',
                color: '#065f46',
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 800 }}>
                {kitchenStatus === 'READY' || trackedOrder.status === 'READY'
                  ? 'Order Ready for Take Away Pickup!'
                  : kitchenStatus === 'SERVED' || trackedOrder.status === 'SERVED'
                    ? 'Order Picked Up'
                    : 'Confirmed & Paid — Sent to Kitchen'}
              </div>
              <div style={{ marginTop: 4, fontSize: 13 }}>
                Receipt generated for <strong className="k-mono">{trackedOrder.orderNumber}</strong>
                {kitchenStatus ? ` · Kitchen: ${kitchenStatus.replace(/_/g, ' ')}` : ''}.
              </div>
            </div>
          )}

          <div className="k-between">
            <div>
              <strong className="k-mono" style={{ fontSize: 18 }}>{trackedOrder.orderNumber}</strong>
              <div className="k-muted" style={{ marginTop: 2 }}>
                {trackedOrder.orderType === 'TAKEAWAY' ? 'Take Away' : 'Dine In'}
                {trackedOrder.tableNumber ? ` · Table ${trackedOrder.tableNumber}` : ''}
              </div>
            </div>
            <StatusBadge status={trackedOrder.status} />
          </div>

          <div style={{ margin: '14px 0' }}>
            {trackedOrder.items.map((it) => (
              <div key={it.lineId} className="k-between" style={{ padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
                <span>
                  <strong>{it.quantity}×</strong> {it.nameSnapshot}
                  {it.variantName ? ` (${it.variantName})` : ''}
                </span>
                <StatusBadge status={it.kitchenStatus} />
              </div>
            ))}
          </div>

          <div className="k-between" style={{ fontSize: 16 }}>
            <span>Total</span>
            <strong>{formatMoneyMinor(trackedOrder.totals.totalMinor)}</strong>
          </div>

          {trackedOrder.status === 'BILL_REQUESTED' && (
            <div className="k-banner k-banner-warning" style={{ marginTop: 14 }}>
              Bill requested. Your waiter / cashier will bring the bill to your table shortly.
            </div>
          )}

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            {onBrowseMenu && (
              <button type="button" className="k-btn" onClick={onBrowseMenu}>
                <UtensilsCrossed size={15} />
                Order More Food
              </button>
            )}
            {canRequestBill && (
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ marginLeft: 'auto' }}
                disabled={requesting}
                onClick={async () => {
                  setRequesting(true);
                  try {
                    await onRequestBill?.(trackedOrder);
                  } finally {
                    setRequesting(false);
                  }
                }}
              >
                <Receipt size={15} />
                {requesting ? 'Requesting Bill...' : 'Request Bill'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <EmptyState
          title="No active order yet"
          description="Place an order from the menu to track it here."
          action={
            onBrowseMenu ? (
              <button type="button" className="k-btn k-btn-primary" onClick={onBrowseMenu}>
                Browse Menu
              </button>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
