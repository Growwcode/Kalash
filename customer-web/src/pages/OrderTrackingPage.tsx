import { useEffect, useState } from 'react';
import { BellRing, Receipt, UtensilsCrossed } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto, WaiterCallDto } from '../core/contracts';

const BILL_REQUEST_COOLDOWN_SECONDS = 60;

function calcRemainingCooldown(startedAt: number | null | undefined): number {
  return startedAt
    ? Math.max(0, Math.ceil((startedAt + BILL_REQUEST_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000))
    : 0;
}

export function OrderTrackingPage({
  orders = [],
  trackedOrder,
  activeWaiterCall = null,
  activeBillRequest = null,
  billRequested = false,
  billRequestedAt = null,
  kitchenStatus,
  onRequestBill,
  onBrowseMenu,
}: {
  orders?: OrderDto[];
  trackedOrder: OrderDto | null;
  activeWaiterCall?: WaiterCallDto | null;
  activeBillRequest?: WaiterCallDto | null;
  billRequested?: boolean;
  billRequestedAt?: number | null;
  kitchenStatus?: string | null;
  onRequestBill?: (order: OrderDto) => void | Promise<void>;
  onBrowseMenu?: () => void;
}) {
  const [requesting, setRequesting] = useState(false);
  const [billCooldownLeft, setBillCooldownLeft] = useState(() => calcRemainingCooldown(billRequestedAt));

  useEffect(() => {
    setBillCooldownLeft(calcRemainingCooldown(billRequestedAt));
    if (!billRequestedAt || calcRemainingCooldown(billRequestedAt) <= 0) return;
    const timer = window.setInterval(() => {
      setBillCooldownLeft(calcRemainingCooldown(billRequestedAt));
    }, 500);
    return () => window.clearInterval(timer);
  }, [billRequestedAt]);

  const displayOrders = orders.length > 0 ? orders : trackedOrder ? [trackedOrder] : [];
  const primaryOrder = displayOrders[displayOrders.length - 1] ?? trackedOrder;
  const grandTotalMinor = displayOrders.reduce((s, o) => s + Number(o.totals?.totalMinor ?? 0), 0);
  const currency = primaryOrder?.totals?.currency || 'INR';

  const isTakeAwayPending = displayOrders.some(
    (o) => o.orderType === 'TAKEAWAY' && o.status === 'PENDING_WAITER'
  );
  const pendingTakeAwayOrder = displayOrders.find(
    (o) => o.orderType === 'TAKEAWAY' && o.status === 'PENDING_WAITER'
  );
  const isTakeAwayConfirmed =
    primaryOrder?.orderType === 'TAKEAWAY' &&
    ['PAID', 'BILLED', 'IN_KITCHEN', 'READY', 'SERVED'].includes(primaryOrder.status);

  const isBillAccepted = Boolean(
    activeBillRequest && ['ACKNOWLEDGED', 'COMPLETED', 'CLOSED'].includes(activeBillRequest.status)
  );
  const isBillWaiting =
    !isBillAccepted &&
    Boolean(
      activeBillRequest?.status === 'OPEN' ||
        billRequested ||
        displayOrders.some((o) => o.status === 'BILL_REQUESTED')
    );

  const canRequestBill = Boolean(
    primaryOrder &&
      primaryOrder.tableId &&
      onRequestBill &&
      !isBillAccepted &&
      !['BILLED', 'PAID', 'CANCELLED', 'DRAFT'].includes(primaryOrder.status) &&
      (!isBillWaiting || billCooldownLeft === 0)
  );

  return (
    <div style={{ maxWidth: 640, margin: '0 auto' }}>
      <PageHeader title="Order Status" subtitle="Follow your order in real time." />
      {displayOrders.length > 0 && primaryOrder ? (
        <div className="k-card">
          {isTakeAwayPending && pendingTakeAwayOrder && (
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
                Order <span className="k-mono">{pendingTakeAwayOrder.orderNumber}</span> · Show this at the cashier counter &amp; pay{' '}
                <strong>{formatMoneyMinor(pendingTakeAwayOrder.totals.totalMinor, currency)}</strong> to send to kitchen.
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
                {kitchenStatus === 'READY' || primaryOrder.status === 'READY'
                  ? 'Order Ready for Take Away Pickup!'
                  : kitchenStatus === 'SERVED' || primaryOrder.status === 'SERVED'
                    ? 'Order Picked Up'
                    : 'Confirmed & Paid — Sent to Kitchen'}
              </div>
              <div style={{ marginTop: 4, fontSize: 13 }}>
                Receipt generated for <strong className="k-mono">{primaryOrder.orderNumber}</strong>
                {kitchenStatus ? ` · Kitchen: ${kitchenStatus.replace(/_/g, ' ')}` : ''}.
              </div>
            </div>
          )}

          {activeWaiterCall && (
            <div className="k-banner k-banner-info" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
              <BellRing size={16} />
              <span>
                {activeWaiterCall.status === 'ACKNOWLEDGED'
                  ? `Waiter accepted your call${activeWaiterCall.acknowledgedByName ? ` (${activeWaiterCall.acknowledgedByName})` : ''} — coming to your table.`
                  : 'Waiter has been notified and will come to your table shortly.'}
              </span>
            </div>
          )}

          {(isBillAccepted || isBillWaiting) && (
            <div className="k-banner k-banner-warning" style={{ marginBottom: 14 }}>
              {isBillAccepted
                ? 'Bill request accepted. Your waiter / cashier is bringing the bill shortly.'
                : billCooldownLeft > 0
                  ? 'Bill requested. Your waiter / cashier will bring the bill to your table shortly.'
                  : 'Waiting for waiter response. You can tap Request Bill Again if needed.'}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {displayOrders.map((ord, idx) => {
              const itemCount = ord.items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0);
              return (
                <div
                  key={ord.id}
                  style={{
                    paddingBottom: idx < displayOrders.length - 1 ? 12 : 0,
                    borderBottom: idx < displayOrders.length - 1 ? '1px dashed var(--border)' : 'none',
                  }}
                >
                  <div className="k-between">
                    <div>
                      <strong className="k-mono" style={{ fontSize: 16 }}>{ord.orderNumber}</strong>
                      <div className="k-muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                        {ord.orderType === 'TAKEAWAY' ? 'Take Away' : 'Dine In'}
                        {ord.tableNumber ? ` · Table ${ord.tableNumber}` : ''}
                        {displayOrders.length > 1 ? ` · Round ${idx + 1}` : ''}
                        {itemCount > 0 ? ` · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : ''}
                      </div>
                    </div>
                    <StatusBadge
                      status={
                        ord.orderType === 'TAKEAWAY' &&
                        ['PAID', 'BILLED'].includes(ord.status) &&
                        kitchenStatus
                          ? kitchenStatus
                          : ord.status
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="k-between" style={{ fontSize: 17, marginTop: 14, paddingTop: 10, borderTop: '1.5px solid var(--border)' }}>
            <span>{displayOrders.length > 1 ? `Combined Total (${displayOrders.length} orders)` : 'Total'}</span>
            <strong>{formatMoneyMinor(grandTotalMinor, currency)}</strong>
          </div>

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            {onBrowseMenu && (
              <button type="button" className="k-btn" onClick={onBrowseMenu}>
                <UtensilsCrossed size={15} />
                Add More Food
              </button>
            )}
            {isBillAccepted ? (
              <button type="button" className="k-btn" style={{ marginLeft: 'auto' }} disabled>
                <Receipt size={15} />
                Bill Requested ✓ · Accepted
              </button>
            ) : isBillWaiting && billCooldownLeft > 0 ? (
              <button type="button" className="k-btn" style={{ marginLeft: 'auto' }} disabled>
                <Receipt size={15} />
                {`Bill Requested ✓ (${billCooldownLeft}s)`}
              </button>
            ) : canRequestBill ? (
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ marginLeft: 'auto' }}
                disabled={requesting}
                onClick={async () => {
                  setRequesting(true);
                  try {
                    await onRequestBill?.(primaryOrder);
                  } finally {
                    setRequesting(false);
                  }
                }}
              >
                <Receipt size={15} />
                {requesting
                  ? 'Requesting Bill...'
                  : isBillWaiting
                    ? 'Request Bill Again'
                    : 'Request Bill'}
              </button>
            ) : null}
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
