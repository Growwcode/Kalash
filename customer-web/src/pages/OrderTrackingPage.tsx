import { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  ChefHat,
  Clock,
  Receipt,
  Sparkles,
  Store,
  UtensilsCrossed,
} from 'lucide-react';
import { EmptyState } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto, WaiterCallDto } from '../core/contracts';

const BILL_REQUEST_COOLDOWN_SECONDS = 60;

function calcRemainingCooldown(startedAt: number | null | undefined): number {
  return startedAt
    ? Math.max(0, Math.ceil((startedAt + BILL_REQUEST_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000))
    : 0;
}

function resolveDineInStepIndex(status: string): number {
  switch ((status || '').toUpperCase()) {
    case 'BILL_REQUESTED':
    case 'BILLED':
    case 'PAID':
      return 3;
    case 'READY':
    case 'SERVED':
      return 2;
    case 'CONFIRMED':
    case 'IN_KITCHEN':
      return 1;
    case 'PENDING_WAITER':
    default:
      return 0;
  }
}

function resolveTakeAwayStepIndex(status: string, kitchenStatus?: string | null): number {
  const eff =
    ['PAID', 'BILLED'].includes((status || '').toUpperCase()) && kitchenStatus
      ? kitchenStatus.toUpperCase()
      : (status || '').toUpperCase();
  if (['READY', 'COMPLETED', 'SERVED'].includes(eff)) return 2;
  if (['IN_KITCHEN', 'CONFIRMED', 'PENDING', 'PAID', 'BILLED'].includes(eff) && status !== 'PENDING_WAITER') {
    return 1;
  }
  return 0;
}

function statusPillMeta(
  order: OrderDto,
  kitchenStatus?: string | null
): { label: string; bg: string; fg: string; border: string } {
  const effective =
    order.orderType === 'TAKEAWAY' &&
    ['PAID', 'BILLED'].includes((order.status || '').toUpperCase()) &&
    kitchenStatus
      ? kitchenStatus.toUpperCase()
      : (order.status || '').toUpperCase();

  switch (effective) {
    case 'PENDING_WAITER':
      return {
        label: order.orderType === 'TAKEAWAY' ? 'Confirm at Counter' : 'Waiting Confirmation',
        bg: '#fef3c7',
        fg: '#92400e',
        border: '#f59e0b',
      };
    case 'CONFIRMED':
      return { label: 'Confirmed', bg: '#fef3c7', fg: '#92400e', border: '#f59e0b' };
    case 'IN_KITCHEN':
    case 'PENDING':
      return { label: 'Cooking in Kitchen', bg: '#ffedd5', fg: '#9a3412', border: '#f97316' };
    case 'READY':
    case 'COMPLETED':
      return {
        label: order.orderType === 'TAKEAWAY' ? 'Ready for Pickup' : 'Ready to Serve',
        bg: '#dcfce7',
        fg: '#166534',
        border: '#22c55e',
      };
    case 'SERVED':
      return { label: 'Served', bg: '#dbeafe', fg: '#1e40af', border: '#60a5fa' };
    case 'BILL_REQUESTED':
      return { label: 'Bill Requested', bg: '#fef3c7', fg: '#92400e', border: '#f59e0b' };
    case 'BILLED':
      return { label: 'Bill Generated', bg: '#e0e7ff', fg: '#3730a3', border: '#818cf8' };
    case 'PAID':
      return { label: 'Paid', bg: '#dcfce7', fg: '#166534', border: '#22c55e' };
    case 'CANCELLED':
      return { label: 'Cancelled', bg: '#fee2e2', fg: '#991b1b', border: '#ef4444' };
    default:
      return {
        label: effective.replace(/_/g, ' ') || 'Active',
        bg: 'var(--surface-muted)',
        fg: 'var(--text)',
        border: 'var(--border)',
      };
  }
}

function friendlyStatusHeadline(order: OrderDto, kitchenStatus?: string | null): { title: string; detail: string } {
  if (order.orderType === 'TAKEAWAY') {
    if (order.status === 'PENDING_WAITER') {
      return {
        title: 'Go to counter to confirm',
        detail: 'Show your order number at the cashier counter and pay to start cooking.',
      };
    }
    const ks = (kitchenStatus || '').toUpperCase();
    if (ks === 'SERVED' || order.status === 'SERVED') {
      return { title: 'Order Picked Up', detail: 'Enjoy your meal!' };
    }
    if (ks === 'READY' || ks === 'COMPLETED' || order.status === 'READY') {
      return { title: 'Ready for Pickup!', detail: 'Please collect your Take Away order from the counter.' };
    }
    return { title: 'Cooking in Kitchen', detail: 'Your payment is confirmed and your food is being prepared.' };
  }

  switch ((order.status || '').toUpperCase()) {
    case 'PENDING_WAITER':
      return {
        title: 'Waiting for Waiter Confirmation',
        detail: 'Your order is placed and will be sent to the kitchen shortly.',
      };
    case 'CONFIRMED':
    case 'IN_KITCHEN':
      return {
        title: 'Cooking in Kitchen',
        detail: 'Our chefs are freshly preparing your food now.',
      };
    case 'READY':
      return {
        title: 'Food is Ready!',
        detail: 'Your waiter is bringing your order to your table.',
      };
    case 'SERVED':
      return {
        title: 'Served at Your Table',
        detail: 'Enjoy your meal! Tap Request Bill whenever you are ready to pay.',
      };
    case 'BILL_REQUESTED':
      return {
        title: 'Bill Requested',
        detail: 'Our waiter or cashier is preparing your bill.',
      };
    case 'BILLED':
    case 'PAID':
      return {
        title: order.status === 'PAID' ? 'Payment Complete' : 'Bill Generated',
        detail: 'Thank you for dining with us!',
      };
    case 'CANCELLED':
      return { title: 'Order Cancelled', detail: 'Contact staff if you need help placing a new order.' };
    default:
      return { title: 'Order Active', detail: 'Following your order live.' };
  }
}

function formatPlacedTime(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function OrderTrackingPage({
  orders = [],
  trackedOrder,
  activeWaiterCall = null,
  activeBillRequest = null,
  billRequested = false,
  billRequestedAt = null,
  kitchenStatus,
  kitchenStatusByOrderId = {},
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
  kitchenStatusByOrderId?: Record<string, string>;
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
  const totalItemCount = displayOrders.reduce(
    (sum, ord) => sum + ord.items.reduce((s, it) => s + Number(it.quantity ?? 0), 0),
    0
  );
  const currency = primaryOrder?.totals?.currency || 'INR';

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

  const nonCancelledOrders = displayOrders.filter(
    (o) => !['CANCELLED', 'DRAFT', 'HOLD'].includes((o.status || '').toUpperCase())
  );
  const allOrdersServed =
    nonCancelledOrders.length > 0 &&
    nonCancelledOrders.every((o) =>
      ['SERVED', 'BILL_REQUESTED'].includes((o.status || '').toUpperCase())
    );

  const canRequestBill = Boolean(
    primaryOrder &&
      primaryOrder.tableId &&
      onRequestBill &&
      allOrdersServed &&
      !isBillAccepted &&
      !['BILLED', 'PAID', 'CANCELLED', 'DRAFT'].includes(primaryOrder.status) &&
      (!isBillWaiting || billCooldownLeft === 0)
  );

  if (displayOrders.length === 0 || !primaryOrder) {
    return (
      <div style={{ maxWidth: 680, margin: '0 auto' }}>
        <EmptyState
          title="No active order right now"
          description="Add dishes to My Plate and place an order to see live kitchen progress here."
          action={
            onBrowseMenu ? (
              <button type="button" className="k-btn k-btn-primary" onClick={onBrowseMenu}>
                <UtensilsCrossed size={15} /> Browse Menu
              </button>
            ) : undefined
          }
        />
      </div>
    );
  }

  // Show newest order first while keeping original order number label (Order 1, Order 2, ...)
  const orderedCards = displayOrders
    .map((ord, idx) => ({ ord, orderIndex: idx + 1 }))
    .reverse();

  return (
    <div style={{ maxWidth: 680, margin: '0 auto', display: 'grid', gap: 14 }}>
      {/* Session Overview & Quick Actions */}
      <section className="k-card" style={{ padding: '16px 18px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: 'var(--primary)',
              }}
            >
              Live Order Tracking
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 20, lineHeight: 1.2 }}>
              {displayOrders.length === 1 ? 'Your Active Order' : `${displayOrders.length} Active Orders`}
            </h2>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="k-muted" style={{ fontSize: 12 }}>
              {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'} total
            </div>
            <strong style={{ fontSize: 18 }}>{formatMoneyMinor(grandTotalMinor, currency)}</strong>
          </div>
        </div>

        {activeWaiterCall && (
          <div className="k-banner k-banner-info" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
            <BellRing size={16} />
            <span>
              {activeWaiterCall.status === 'ACKNOWLEDGED'
                ? `Waiter on the way${activeWaiterCall.acknowledgedByName ? ` (${activeWaiterCall.acknowledgedByName})` : ''}.`
                : 'Waiter called — coming to your table soon.'}
            </span>
          </div>
        )}

        {(isBillAccepted || isBillWaiting) && (
          <div className="k-banner k-banner-warning" style={{ margin: 0 }}>
            {isBillAccepted
              ? 'Bill request accepted! Staff is bringing your bill shortly.'
              : billCooldownLeft > 0
                ? 'Bill requested — staff will bring it to your table shortly.'
                : 'Still waiting? You can tap Request Bill Again below.'}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {onBrowseMenu && (
            <button type="button" className="k-btn" style={{ flex: '1 1 140px', justifyContent: 'center' }} onClick={onBrowseMenu}>
              <UtensilsCrossed size={15} /> Add More Food
            </button>
          )}
          {isBillAccepted ? (
            <button type="button" className="k-btn" style={{ flex: '1 1 160px', justifyContent: 'center' }} disabled>
              <Receipt size={15} /> Bill Accepted ✓
            </button>
          ) : isBillWaiting && billCooldownLeft > 0 ? (
            <button type="button" className="k-btn" style={{ flex: '1 1 160px', justifyContent: 'center' }} disabled>
              <Receipt size={15} /> Bill Requested ({billCooldownLeft}s)
            </button>
          ) : canRequestBill ? (
            <button
              type="button"
              className="k-btn k-btn-primary"
              style={{ flex: '1 1 160px', justifyContent: 'center' }}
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
              {requesting ? 'Requesting…' : isBillWaiting ? 'Request Bill Again' : 'Request Bill'}
            </button>
          ) : null}
        </div>
      </section>

      {/* Separate Card for Each Order with its own Status & Progress */}
      {orderedCards.map(({ ord, orderIndex }) => {
        const isTakeAway = ord.orderType === 'TAKEAWAY';
        const orderKitchenStatus =
          kitchenStatusByOrderId[ord.id] ?? (ord.id === primaryOrder.id ? kitchenStatus : null);
        const pill = statusPillMeta(ord, orderKitchenStatus);
        const headline = friendlyStatusHeadline(ord, orderKitchenStatus);
        const currentStep = isTakeAway
          ? resolveTakeAwayStepIndex(ord.status, orderKitchenStatus)
          : resolveDineInStepIndex(ord.status);
        const steps = isTakeAway
          ? [
              { label: 'Confirm', sub: 'Counter', icon: <Store size={15} /> },
              { label: 'Cooking', sub: 'Kitchen', icon: <ChefHat size={15} /> },
              { label: 'Ready', sub: 'Pick Up', icon: <Sparkles size={15} /> },
            ]
          : [
              { label: 'Placed', sub: 'Sent', icon: <Clock size={15} /> },
              { label: 'Cooking', sub: 'Kitchen', icon: <ChefHat size={15} /> },
              { label: 'Served', sub: 'At Table', icon: <UtensilsCrossed size={15} /> },
              { label: 'Bill', sub: 'Finish', icon: <Receipt size={15} /> },
            ];
        const ordItemCount = ord.items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0);
        const ordCurrency = ord.totals?.currency || currency;
        const placedTime = formatPlacedTime(ord.createdAt);
        const seatText = isTakeAway
          ? 'Take Away'
          : ord.tableNumber
            ? /^table\b/i.test(ord.tableNumber.trim())
              ? ord.tableNumber.trim()
              : `Table ${ord.tableNumber.trim()}`
            : 'Dine In';

        return (
          <article key={ord.id} className="k-card" style={{ padding: '18px', display: 'grid', gap: 14 }}>
            {/* Card Header: Order label + number + clear status badge */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {displayOrders.length > 1 && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'var(--primary-soft)',
                        color: 'var(--primary)',
                      }}
                    >
                      Order #{orderIndex}
                    </span>
                  )}
                  <strong className="k-mono" style={{ fontSize: 14.5 }}>
                    {ord.orderNumber}
                  </strong>
                  <span className="k-muted" style={{ fontSize: 12 }}>
                    {seatText}
                    {placedTime ? ` · ${placedTime}` : ''}
                  </span>
                </div>
                <h3 style={{ margin: '6px 0 2px', fontSize: 19, lineHeight: 1.2 }}>{headline.title}</h3>
                <p className="k-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.4 }}>
                  {headline.detail}
                </p>
              </div>

              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  padding: '5px 11px',
                  borderRadius: 999,
                  background: pill.bg,
                  color: pill.fg,
                  border: `1px solid ${pill.border}`,
                  whiteSpace: 'nowrap',
                }}
              >
                {pill.label}
              </span>
            </div>

            {/* Take Away Pending Counter Callout for this specific order */}
            {isTakeAway && ord.status === 'PENDING_WAITER' && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
                  border: '1.5px solid #f97316',
                  color: '#7c2d12',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                Go to counter to confirm · Pay{' '}
                <strong>{formatMoneyMinor(ord.totals?.totalMinor ?? 0, ordCurrency)}</strong> at the cashier counter.
              </div>
            )}

            {/* Step-by-Step Progress Bar for this order */}
            {ord.status !== 'CANCELLED' && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
                  gap: 6,
                  padding: '12px 8px',
                  borderRadius: 12,
                  background: 'var(--surface-muted)',
                }}
              >
                {steps.map((step, idx) => {
                  const done = idx < currentStep;
                  const active = idx === currentStep;
                  return (
                    <div
                      key={step.label}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        textAlign: 'center',
                        gap: 5,
                      }}
                    >
                      <div
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: done || active ? 'var(--primary)' : 'var(--surface)',
                          color: done || active ? '#ffffff' : 'var(--text-muted)',
                          border: done || active ? '2px solid var(--primary)' : '1.5px solid var(--border)',
                          boxShadow: active ? '0 0 0 3px var(--primary-soft)' : undefined,
                        }}
                      >
                        {done ? <Check size={14} strokeWidth={2.6} /> : step.icon}
                      </div>
                      <div>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: active || done ? 700 : 600,
                            color: active || done ? 'var(--text)' : 'var(--text-muted)',
                          }}
                        >
                          {step.label}
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{step.sub}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Order Footer (Order-level count & total) */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: 10,
                borderTop: '1px solid var(--border)',
                fontSize: 14,
              }}
            >
              <span className="k-muted">
                {ordItemCount} {ordItemCount === 1 ? 'item' : 'items'}
              </span>
              <strong style={{ fontSize: 16 }}>
                {formatMoneyMinor(ord.totals?.totalMinor ?? 0, ordCurrency)}
              </strong>
            </div>
          </article>
        );
      })}
    </div>
  );
}
