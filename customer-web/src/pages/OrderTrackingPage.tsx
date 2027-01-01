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
  const totalItemCount = displayOrders.reduce(
    (sum, ord) => sum + ord.items.reduce((s, it) => s + Number(it.quantity ?? 0), 0),
    0
  );
  const currency = primaryOrder?.totals?.currency || 'INR';

  const isTakeAwayPending = displayOrders.some(
    (o) => o.orderType === 'TAKEAWAY' && o.status === 'PENDING_WAITER'
  );
  const pendingTakeAwayOrder = displayOrders.find(
    (o) => o.orderType === 'TAKEAWAY' && o.status === 'PENDING_WAITER'
  );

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

  if (displayOrders.length === 0 || !primaryOrder) {
    return (
      <div style={{ maxWidth: 620, margin: '0 auto' }}>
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

  const isTakeAway = primaryOrder.orderType === 'TAKEAWAY';
  const headline = friendlyStatusHeadline(primaryOrder, kitchenStatus);
  const currentStep = isTakeAway
    ? resolveTakeAwayStepIndex(primaryOrder.status, kitchenStatus)
    : resolveDineInStepIndex(primaryOrder.status);

  const steps = isTakeAway
    ? [
        { label: 'Confirm', sub: 'At Counter', icon: <Store size={16} /> },
        { label: 'Cooking', sub: 'In Kitchen', icon: <ChefHat size={16} /> },
        { label: 'Ready', sub: 'Pick Up', icon: <Sparkles size={16} /> },
      ]
    : [
        { label: 'Placed', sub: 'Sent', icon: <Clock size={16} /> },
        { label: 'Cooking', sub: 'Kitchen', icon: <ChefHat size={16} /> },
        { label: 'Served', sub: 'At Table', icon: <UtensilsCrossed size={16} /> },
        { label: 'Bill', sub: 'Finish', icon: <Receipt size={16} /> },
      ];

  return (
    <div style={{ maxWidth: 620, margin: '0 auto', display: 'grid', gap: 14 }}>
      {/* Take Away Pending Counter Callout */}
      {isTakeAwayPending && pendingTakeAwayOrder && (
        <div
          style={{
            padding: '20px 18px',
            borderRadius: 16,
            background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
            border: '2px solid #f97316',
            textAlign: 'center',
            color: '#7c2d12',
          }}
        >
          <div style={{ fontSize: 'clamp(22px, 5vw, 30px)', fontWeight: 900, lineHeight: 1.2 }}>
            Go to counter to confirm the order
          </div>
          <div style={{ marginTop: 8, fontSize: 14.5, fontWeight: 600 }}>
            Order <span className="k-mono">{pendingTakeAwayOrder.orderNumber}</span> · Pay{' '}
            <strong>{formatMoneyMinor(pendingTakeAwayOrder.totals.totalMinor, currency)}</strong> at the cashier counter.
          </div>
        </div>
      )}

      {/* Main Clean Hero Status + Visual Stepper Card */}
      <section className="k-card" style={{ padding: '20px 18px', display: 'grid', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.14em',
                textTransform: 'uppercase',
                color: 'var(--primary)',
              }}
            >
              {isTakeAway
                ? 'Take Away'
                : primaryOrder.tableNumber
                  ? /^table\b/i.test(primaryOrder.tableNumber.trim())
                    ? primaryOrder.tableNumber.trim()
                    : `Table ${primaryOrder.tableNumber.trim()}`
                  : 'Dine In'}
              {' · '}
              <span className="k-mono">{primaryOrder.orderNumber}</span>
            </span>
            <h2 style={{ margin: '4px 0 4px', fontSize: 23, lineHeight: 1.15 }}>{headline.title}</h2>
            <p className="k-muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.45 }}>
              {headline.detail}
            </p>
          </div>
        </div>

        {/* Visual Step-by-Step Progress Bar */}
        {primaryOrder.status !== 'CANCELLED' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
              gap: 6,
              padding: '14px 8px',
              borderRadius: 14,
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
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: done || active ? 'var(--primary)' : 'var(--surface)',
                      color: done || active ? '#ffffff' : 'var(--text-muted)',
                      border: done || active ? '2px solid var(--primary)' : '1.5px solid var(--border)',
                      boxShadow: active ? '0 0 0 4px var(--primary-soft)' : undefined,
                    }}
                  >
                    {done ? <Check size={16} strokeWidth={2.6} /> : step.icon}
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: active || done ? 700 : 600,
                        color: active || done ? 'var(--text)' : 'var(--text-muted)',
                      }}
                    >
                      {step.label}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{step.sub}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Active Waiter / Bill Notifications */}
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

        {/* Simple Order Summary Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
            fontSize: 15,
          }}
        >
          <span className="k-muted">
            {displayOrders.length > 1 ? `${displayOrders.length} Orders · ` : ''}
            {totalItemCount} {totalItemCount === 1 ? 'item' : 'items'}
          </span>
          <strong style={{ fontSize: 18 }}>{formatMoneyMinor(grandTotalMinor, currency)}</strong>
        </div>

        {/* Clean Action Buttons */}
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
    </div>
  );
}
