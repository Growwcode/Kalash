import { useMemo, useState } from 'react';
import { Check, Plus, Utensils } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';
import { OrderItemsList } from './OrderItemsList';

type OrdersFilter = 'ALL' | 'CONFIRM';

function formatOrderTableHeading(tableNumber?: string | null, orderType?: string): string {
  const raw = (tableNumber ?? '').trim();
  if (raw) {
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }
  if (orderType === 'ONLINE_PICKUP' || orderType === 'TAKEAWAY') return 'Take Away';
  if (orderType === 'DELIVERY') return 'Delivery Order';
  return 'Counter Order';
}

function friendlyOrderStatus(status: string, orderType?: string): { label: string; cls: string; border: string } {
  switch (status) {
    case 'PENDING_WAITER':
      return {
        label: orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP' ? 'New Take Away' : 'New Dine In',
        cls: 'k-badge-warning',
        border: '#d97706',
      };
    case 'READY':
      return { label: 'Ready!', cls: 'k-badge-success', border: '#16a34a' };
    case 'SERVED':
      return { label: 'Served', cls: 'k-badge-info', border: '#2563eb' };
    case 'BILL_REQUESTED':
    case 'BILLED':
      return { label: 'Bill Asked', cls: 'k-badge-info', border: '#2563eb' };
    default:
      return { label: 'Cooking', cls: 'k-badge-warning', border: '#ea580c' };
  }
}

export function WaiterOrdersBoard({
  api,
  orders,
  tables,
  onAddItems,
  onTakeNewOrder,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onAddItems: (order: OrderDto) => void;
  onTakeNewOrder: () => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [filter, setFilter] = useState<OrdersFilter>('CONFIRM');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const tableMap = useMemo(() => {
    const map = new Map<string, DiningTableDto>();
    for (const t of tables) map.set(t.id, t);
    return map;
  }, [tables]);

  const activeOrders = useMemo(
    () =>
      orders
        .filter((o) => !['PAID', 'CANCELLED', 'DRAFT', 'HOLD'].includes(o.status))
        .sort((a, b) => {
          // Put New QR Orders and Ready orders right at the top
          const rank = (s: string) => (s === 'PENDING_WAITER' ? 0 : s === 'READY' ? 1 : 2);
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }),
    [orders]
  );

  const pendingConfirmCount = activeOrders.filter((o) => o.status === 'PENDING_WAITER').length;
  const visibleOrders =
    filter === 'CONFIRM'
      ? activeOrders.filter((o) => o.status === 'PENDING_WAITER')
      : activeOrders;

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="w-menu-diet-row">
          <button
            type="button"
            className={`w-menu-chip ${filter === 'CONFIRM' ? 'is-active' : ''}`}
            onClick={() => setFilter('CONFIRM')}
          >
            Need Confirm ({pendingConfirmCount})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${filter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setFilter('ALL')}
          >
            All Orders ({activeOrders.length})
          </button>
        </div>
        <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={onTakeNewOrder}>
          <Plus size={14} /> New Order
        </button>
      </div>

      {visibleOrders.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
            {filter === 'CONFIRM' ? 'No QR orders waiting to confirm' : 'No active orders right now'}
          </div>
          <div className="k-muted" style={{ marginBottom: 14 }}>
            Tap &ldquo;New Order&rdquo; to take a table order.
          </div>
          <button type="button" className="k-btn k-btn-primary" onClick={onTakeNewOrder}>
            <Plus size={15} /> Take Manual Order
          </button>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {visibleOrders.map((o) => {
            const tbl = o.tableId ? tableMap.get(o.tableId) : undefined;
            const tableNum = o.tableNumber ?? tbl?.tableNumber ?? '';
            const titleLabel = formatOrderTableHeading(tableNum, o.orderType);
            const badge = friendlyOrderStatus(o.status, o.orderType);
            const isBusy = busyOrderId === o.id;

            return (
              <div
                key={o.id}
                className="k-card"
                style={{ padding: 14, borderLeft: `4px solid ${badge.border}` }}
              >
                <div className="k-between" style={{ marginBottom: 8 }}>
                  <div className="k-row" style={{ gap: 8 }}>
                    <span
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 8,
                        background: 'var(--primary-soft)',
                        color: 'var(--primary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Utensils size={15} />
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>{titleLabel}</div>
                      <div className="k-muted" style={{ fontSize: 12 }}>
                        {o.orderNumber} · {new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                  <span className={`k-badge ${badge.cls}`}>{badge.label}</span>
                </div>

                <OrderItemsList items={o.items} readyLabel="Ready" withBottomBorder />

                <div className="k-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    {formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}
                  </div>
                  <div className="k-row" style={{ gap: 8 }}>
                    {o.status === 'PENDING_WAITER' && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyOrderId(o.id);
                          try {
                            await api.post(`/api/v1/orders/${o.id}/accept-to-kitchen`);
                            pushToast(`${titleLabel} sent to kitchen!`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to send order', 'error');
                          } finally {
                            setBusyOrderId(null);
                          }
                        }}
                      >
                        <Check size={14} />
                        {isBusy ? 'Sending...' : 'Confirm → Kitchen'}
                      </button>
                    )}
                    {o.status === 'READY' && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-success"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyOrderId(o.id);
                          try {
                            await api.patch(`/api/v1/orders/${o.id}/status`, {
                              status: 'SERVED',
                              reason: 'Served by waiter',
                            });
                            pushToast(`${titleLabel} marked served`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update status', 'error');
                          } finally {
                            setBusyOrderId(null);
                          }
                        }}
                      >
                        <Check size={14} />
                        {isBusy ? 'Saving...' : 'Mark Served'}
                      </button>
                    )}
                    {!['BILLED', 'BILL_REQUESTED', 'PENDING_WAITER'].includes(o.status) && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        onClick={() => onAddItems(o)}
                      >
                        <Plus size={14} /> Add Food
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
