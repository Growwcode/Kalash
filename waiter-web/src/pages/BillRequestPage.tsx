import { useMemo, useState } from 'react';
import { Receipt, Utensils } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';

type BillStatusTab = 'PENDING' | 'DONE';

interface TableBillGroup {
  key: string;
  tableNumber: string;
  sectionName: string;
  isTable: boolean;
  orders: OrderDto[];
  totalMinor: number;
  currency: string;
}

export function BillRequestPage({
  orders,
  tables,
  onAddItems,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onAddItems: (order: OrderDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<BillStatusTab>('PENDING');

  const tableMap = useMemo(() => {
    const map = new Map<string, DiningTableDto>();
    for (const t of tables) map.set(t.id, t);
    return map;
  }, [tables]);

  const pendingOrders = useMemo(
    () => orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT', 'HOLD'].includes(o.status)),
    [orders]
  );

  const doneOrders = useMemo(
    () => orders.filter((o) => o.status === 'PAID'),
    [orders]
  );

  const visibleOrders = tab === 'PENDING' ? pendingOrders : doneOrders;

  const tableGroups = useMemo<TableBillGroup[]>(() => {
    const grouped = new Map<string, TableBillGroup>();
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

  const totalAmountMinor = useMemo(
    () => tableGroups.reduce((sum, g) => sum + g.totalMinor, 0),
    [tableGroups]
  );

  const isDoneTab = tab === 'DONE';

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12 }}>
        <div className="w-menu-diet-row" style={{ flex: 1, minWidth: 0 }}>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'PENDING' ? 'is-active' : ''}`}
            onClick={() => setTab('PENDING')}
          >
            Bill Pending ({pendingOrders.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${tab === 'DONE' ? 'is-active' : ''}`}
            onClick={() => setTab('DONE')}
          >
            Bill Done ({doneOrders.length})
          </button>
        </div>
        <span className={`k-badge ${isDoneTab ? 'k-badge-success' : 'k-badge-warning'}`}>
          <Receipt size={13} />
          {tableGroups.length} Table{tableGroups.length === 1 ? '' : 's'} · {formatMoneyMinor(totalAmountMinor)}
        </span>
      </div>

      {tableGroups.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            {isDoneTab ? 'No completed bills yet' : 'No pending bills'}
          </div>
          <div className="k-muted">
            {isDoneTab ? 'Settled table bills will appear here.' : 'All active table bills are settled.'}
          </div>
        </div>
      ) : (
        <div className="k-grid k-grid-2">
          {tableGroups.map((group) => (
            <div
              key={group.key}
              className="k-card"
              style={{
                borderLeft: `4px solid ${isDoneTab ? '#16a34a' : '#d97706'}`,
                padding: 14,
              }}
            >
              <div className="k-between" style={{ marginBottom: 10 }}>
                <div className="k-row" style={{ gap: 10 }}>
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      background: isDoneTab ? 'var(--success-soft)' : 'var(--warning-soft)',
                      color: isDoneTab ? '#065f46' : '#92400e',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Utensils size={16} />
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16, color: '#111827' }}>
                      {group.isTable ? group.tableNumber : group.sectionName}
                    </div>
                    <div style={{ fontSize: 12.5, marginTop: 1 }}>
                      {group.isTable && (
                        <>
                          <span style={{ color: '#111827', fontWeight: 700 }}>{group.sectionName}</span>
                          <span className="k-muted"> · </span>
                        </>
                      )}
                      <span className="k-muted">
                        {group.orders.length} bill{group.orders.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span className={`k-badge ${isDoneTab ? 'k-badge-success' : 'k-badge-warning'}`}>
                    {isDoneTab ? 'Bill Done' : 'Bill Pending'}
                  </span>
                  <div style={{ marginTop: 4 }}>
                    <strong style={{ fontSize: 16 }}>
                      {formatMoneyMinor(group.totalMinor, group.currency)}
                    </strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {group.orders.map((o, idx) => {
                  const isPaid = o.status === 'PAID';
                  const isCustomerRequested = o.status === 'BILL_REQUESTED';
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
                        <span className={`k-badge ${isPaid ? 'k-badge-success' : 'k-badge-warning'}`}>
                          {isPaid ? 'Bill Done' : isCustomerRequested ? 'Customer Requested' : 'Bill Pending'}
                        </span>
                      </div>

                      <div style={{ marginBottom: 8 }}>
                        {o.items.map((it) => (
                          <div key={it.lineId} className="k-between" style={{ padding: '2px 0', fontSize: 12.5 }}>
                            <span>
                              {it.quantity}× {it.nameSnapshot}
                              {it.variantName ? ` (${it.variantName})` : ''}
                            </span>
                            <span className="k-muted">
                              {formatMoneyMinor(
                                (it.unitPriceMinor + (it.modifierTotalMinor ?? 0)) * it.quantity,
                                o.totals.currency
                              )}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="k-between">
                        <div style={{ fontSize: 13 }}>
                          <span className="k-muted">Bill: </span>
                          <strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong>
                        </div>
                        {!isPaid && !['BILLED', 'PENDING_WAITER'].includes(o.status) && (
                          <div className="k-row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className="k-btn k-btn-sm"
                              onClick={() => onAddItems(o)}
                            >
                              + Add Items
                            </button>
                          </div>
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
    </>
  );
}
