import { useMemo, useState } from 'react';
import { ArrowRightLeft, Utensils } from 'lucide-react';
import { Modal, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';

interface TableOrderGroup {
  key: string;
  tableNumber: string;
  sectionName: string;
  isTable: boolean;
  orders: OrderDto[];
  totalMinor: number;
  currency: string;
}

export function WaiterOrdersBoard({
  title: _title,
  mode,
  api,
  orders,
  tables,
  onAddItems,
  onReload,
  pushToast,
}: {
  title: string;
  mode: 'active' | 'kitchen' | 'ready' | 'bill-req';
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onAddItems: (order: OrderDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [transferTarget, setTransferTarget] = useState<OrderDto | null>(null);
  const [transferTableId, setTransferTableId] = useState('');

  const tableMap = useMemo(() => {
    const map = new Map<string, DiningTableDto>();
    for (const t of tables) map.set(t.id, t);
    return map;
  }, [tables]);

  const visibleOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (mode === 'ready') return o.status === 'READY';
        if (mode === 'bill-req') return !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status);
        return !['PAID', 'CANCELLED'].includes(o.status);
      }),
    [mode, orders]
  );

  const tableGroups = useMemo<TableOrderGroup[]>(() => {
    const grouped = new Map<string, TableOrderGroup>();
    for (const o of visibleOrders) {
      const tbl = o.tableId ? tableMap.get(o.tableId) : undefined;
      const tNum = o.tableNumber ?? tbl?.tableNumber ?? '';
      const key = o.tableId ? `table:${o.tableId}` : `other:${o.orderType}`;
      const existing = grouped.get(key);
      const orderTotal = o.totals?.totalMinor ?? 0;
      if (existing) {
        existing.orders.push(o);
        existing.totalMinor += orderTotal;
      } else {
        grouped.set(key, {
          key,
          tableNumber: tNum,
          sectionName: tbl?.sectionName ?? (tNum ? 'Dining' : o.orderType.replace(/_/g, ' ')),
          isTable: Boolean(o.tableId && tNum),
          orders: [o],
          totalMinor: orderTotal,
          currency: o.totals?.currency ?? 'INR',
        });
      }
    }

    return Array.from(grouped.values()).sort((a, b) => {
      if (a.isTable !== b.isTable) return a.isTable ? -1 : 1;
      return a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true });
    });
  }, [tableMap, visibleOrders]);

  return (
    <>
      {tableGroups.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>No active orders</div>
          <div className="k-muted">Select a table from My Orders to place a new order.</div>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {tableGroups.map((group) => (
            <div key={group.key} className="k-card" style={{ padding: 12 }}>
              <div className="k-between" style={{ marginBottom: 10 }}>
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
                    <div style={{ fontWeight: 700, fontSize: 15 }}>
                      {group.isTable ? `Table ${group.tableNumber}` : group.sectionName}
                    </div>
                    <div className="k-muted" style={{ fontSize: 11.5 }}>
                      {group.isTable ? `${group.sectionName} · ` : ''}
                      {group.orders.length} order{group.orders.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="k-muted" style={{ fontSize: 11 }}>Table Total</div>
                  <strong style={{ fontSize: 15 }}>
                    {formatMoneyMinor(group.totalMinor, group.currency)}
                  </strong>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {group.orders.map((o, idx) => {
                  const seatInfo =
                    o.chairNumbers && o.chairNumbers.length > 0
                      ? `Chairs ${o.chairNumbers.map((c) => `C${c}`).join(', ')}`
                      : 'Full Table';

                  return (
                    <div
                      key={o.id}
                      style={{
                        borderTop: '1px solid var(--border)',
                        paddingTop: idx === 0 ? 10 : 12,
                      }}
                    >
                      <div className="k-between" style={{ marginBottom: 6 }}>
                        <div style={{ fontSize: 13 }}>
                          <strong className="k-mono">{o.orderNumber}</strong>
                          <span className="k-muted"> · {seatInfo}</span>
                        </div>
                        <StatusBadge status={o.status} />
                      </div>

                      <div style={{ marginBottom: 8 }}>
                        {o.items.map((it) => (
                          <div key={it.lineId} className="k-between" style={{ padding: '2.5px 0', fontSize: 12.5 }}>
                            <span>
                              {it.quantity}× {it.nameSnapshot} {it.variantName ? `(${it.variantName})` : ''}
                            </span>
                            <StatusBadge status={it.kitchenStatus} />
                          </div>
                        ))}
                      </div>

                      {group.orders.length > 1 && (
                        <div className="k-between" style={{ marginBottom: 8, fontSize: 13 }}>
                          <span className="k-muted">Order Total</span>
                          <strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong>
                        </div>
                      )}

                      <div className="w-order-actions">
                        {o.status === 'DRAFT' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-primary"
                            onClick={async () => {
                              await api.post(`/api/v1/orders/${o.id}/confirm`);
                              pushToast('Draft sent to kitchen', 'success');
                              await onReload();
                            }}
                          >
                            Send Draft
                          </button>
                        )}
                        {o.status === 'PENDING_WAITER' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-primary"
                            onClick={async () => {
                              await api.post(`/api/v1/orders/${o.id}/accept-to-kitchen`);
                              pushToast(`Order ${o.orderNumber} confirmed — sent to kitchen`, 'success');
                              await onReload();
                            }}
                          >
                            Confirm → Kitchen
                          </button>
                        )}
                        {!['BILLED', 'PAID', 'CANCELLED', 'PENDING_WAITER'].includes(o.status) && (
                          <button type="button" className="k-btn k-btn-sm" onClick={() => onAddItems(o)}>
                            + Items
                          </button>
                        )}
                        {o.status === 'READY' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-success"
                            onClick={async () => {
                              await api.patch(`/api/v1/orders/${o.id}/status`, {
                                status: 'SERVED',
                                reason: 'Served by waiter',
                              });
                              await onReload();
                            }}
                          >
                            Served
                          </button>
                        )}
                        {o.orderType === 'DINE_IN' && !['PAID', 'CANCELLED'].includes(o.status) && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm"
                            onClick={() => {
                              setTransferTarget(o);
                              setTransferTableId('');
                            }}
                          >
                            <ArrowRightLeft size={12} /> Transfer
                          </button>
                        )}
                        {!['BILL_REQUESTED', 'BILLED', 'PAID', 'CANCELLED', 'DRAFT'].includes(o.status) && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-primary"
                            onClick={async () => {
                              await api.post(`/api/v1/orders/${o.id}/bill-requests`);
                              pushToast('Bill requested from Cashier', 'success');
                              await onReload();
                            }}
                          >
                            Bill
                          </button>
                        )}
                        {!['PAID', 'CANCELLED'].includes(o.status) && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm w-btn-danger-outline"
                            onClick={async () => {
                              await api.post(`/api/v1/orders/${o.id}/cancel-requests`, {
                                reason: 'Guest changed mind',
                              });
                              pushToast('Cancel request sent to Manager', 'info');
                            }}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(transferTarget)}
        title={`Transfer ${transferTarget?.orderNumber ?? ''}`}
        onClose={() => setTransferTarget(null)}
      >
        <div className="k-field">
          <label className="k-label">Target Available Table</label>
          <select
            className="k-select"
            value={transferTableId}
            onChange={(e) => setTransferTableId(e.target.value)}
          >
            <option value="">Select table...</option>
            {tables
              .filter((t) => t.status === 'AVAILABLE')
              .map((t) => (
                <option key={t.id} value={t.id}>
                  Table {t.tableNumber} ({t.sectionName})
                </option>
              ))}
          </select>
        </div>
        <button
          type="button"
          className="k-btn k-btn-primary"
          disabled={!transferTableId || !transferTarget}
          onClick={async () => {
            if (!transferTarget) return;
            await api.post(`/api/v1/orders/${transferTarget.id}/transfer-table`, {
              targetTableId: transferTableId,
              reason: 'Guest moved table',
            });
            pushToast('Table transferred & audited', 'success');
            setTransferTarget(null);
            await onReload();
          }}
        >
          Confirm Table Transfer
        </button>
      </Modal>
    </>
  );
}
