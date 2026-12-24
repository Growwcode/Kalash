import { useMemo, useState } from 'react';
import { Check, Flame } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import type { DiningTableDto, OrderDto } from '../core/contracts';
import { OrderItemsList } from '../components/OrderItemsList';

type KitchenTab = 'ALL' | 'READY' | 'COOKING';

function formatKitchenTableHeading(tableNumber?: string | null, orderType?: string): string {
  const raw = (tableNumber ?? '').trim();
  if (raw) {
    return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  }
  if (orderType === 'ONLINE_PICKUP' || orderType === 'TAKEAWAY') return 'Pickup Order';
  if (orderType === 'DELIVERY') return 'Delivery Order';
  return 'Counter Order';
}

export function KitchenStatusPage({
  api,
  orders,
  tables,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<KitchenTab>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);

  const tableMap = useMemo(() => {
    const map = new Map<string, DiningTableDto>();
    for (const t of tables) map.set(t.id, t);
    return map;
  }, [tables]);

  const kitchenOrders = useMemo(
    () =>
      orders
        .filter((o) => ['CONFIRMED', 'IN_KITCHEN', 'READY'].includes(o.status))
        .sort((a, b) => {
          const rank = (s: string) => (s === 'READY' ? 0 : s === 'IN_KITCHEN' ? 1 : 2);
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        }),
    [orders]
  );

  const readyCount = kitchenOrders.filter((o) => o.status === 'READY').length;
  const cookingCount = kitchenOrders.length - readyCount;
  const visible =
    tab === 'READY'
      ? kitchenOrders.filter((o) => o.status === 'READY')
      : tab === 'COOKING'
        ? kitchenOrders.filter((o) => o.status !== 'READY')
        : kitchenOrders;

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="w-menu-diet-row">
          <button
            type="button"
            className={`w-menu-chip ${tab === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setTab('ALL')}
          >
            All ({kitchenOrders.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'READY' ? 'is-active' : ''}`}
            onClick={() => setTab('READY')}
          >
            Ready to Serve ({readyCount})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'COOKING' ? 'is-active' : ''}`}
            onClick={() => setTab('COOKING')}
          >
            Cooking ({cookingCount})
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <Flame size={26} style={{ color: 'var(--text-muted)', marginBottom: 6 }} />
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
            {tab === 'READY' ? 'No food ready to serve right now' : 'Nothing cooking in kitchen right now'}
          </div>
          <div className="k-muted">Orders sent to the kitchen will show live cooking &amp; ready status here.</div>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {visible.map((o) => {
            const tbl = o.tableId ? tableMap.get(o.tableId) : undefined;
            const tableNum = o.tableNumber ?? tbl?.tableNumber ?? '';
            const titleLabel = formatKitchenTableHeading(tableNum, o.orderType);
            const isReady = o.status === 'READY';

            return (
              <div
                key={o.id}
                className="k-card"
                style={{
                  padding: 14,
                  borderLeft: `4px solid ${isReady ? '#16a34a' : '#d97706'}`,
                }}
              >
                <div className="k-between" style={{ marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>{titleLabel}</div>
                    <div className="k-muted" style={{ fontSize: 12 }}>
                      {o.orderNumber}
                    </div>
                  </div>
                  <span className={`k-badge ${isReady ? 'k-badge-success' : 'k-badge-warning'}`}>
                    {isReady ? 'Ready to Serve!' : 'Cooking Now'}
                  </span>
                </div>

                <OrderItemsList items={o.items} readyLabel="Ready!" />

                {isReady && (
                  <button
                    type="button"
                    className="k-btn k-btn-success"
                    style={{ width: '100%', marginTop: 12, justifyContent: 'center' }}
                    disabled={busyId === o.id}
                    onClick={async () => {
                      setBusyId(o.id);
                      try {
                        await api.patch(`/api/v1/orders/${o.id}/status`, {
                          status: 'SERVED',
                          reason: 'Served by waiter',
                        });
                        pushToast(`${titleLabel} served!`, 'success');
                        await onReload();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Unable to mark served', 'error');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Check size={15} />
                    {busyId === o.id ? 'Saving...' : 'Mark Served'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
