import { useMemo, useState } from 'react';
import { Modal } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';

type TableFilter = 'ALL' | 'FREE' | 'BUSY';

function formatTableTitle(num: string): string {
  const raw = num.trim();
  if (!raw) return 'Table';
  if (/^table\b/i.test(raw)) return raw;
  return `Table ${raw}`;
}

export function WaiterTablesBoard({
  tables,
  orders,
  currency,
  searchActive = false,
  onSelectTable,
}: {
  tables: DiningTableDto[];
  orders: OrderDto[];
  currency: string;
  searchActive?: boolean;
  onSelectTable: (tableId: string, existingOrder: OrderDto | null, chairNumbers?: number[]) => void;
}) {
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<TableFilter>('ALL');
  const [chairPickerTable, setChairPickerTable] = useState<DiningTableDto | null>(null);
  const [pickedChairs, setPickedChairs] = useState<number[]>([]);

  const getActiveOrders = (tableId: string) =>
    orders.filter((o) => o.tableId === tableId && !['PAID', 'CANCELLED', 'HOLD'].includes(o.status));

  const isTableBusy = (t: DiningTableDto) =>
    getActiveOrders(t.id).length > 0 ||
    t.status === 'OCCUPIED' ||
    t.status === 'BILL_REQUESTED' ||
    t.status === 'RESERVED';

  const freeCount = tables.filter((t) => !isTableBusy(t)).length;
  const busyCount = tables.length - freeCount;

  const filteredByStatus = useMemo(() => {
    if (statusFilter === 'FREE') return tables.filter((t) => !isTableBusy(t));
    if (statusFilter === 'BUSY') return tables.filter((t) => isTableBusy(t));
    return tables;
  }, [orders, statusFilter, tables]);

  const sections = useMemo(() => {
    const grouped = new Map<string, DiningTableDto[]>();
    for (const t of filteredByStatus) {
      const key = t.sectionName || 'Dining Area';
      const list = grouped.get(key) ?? [];
      list.push(t);
      grouped.set(key, list);
    }
    return Array.from(grouped.entries()).map(([name, secTables]) => ({
      name,
      tables: [...secTables].sort((a, b) =>
        a.tableNumber.localeCompare(b.tableNumber, undefined, { numeric: true })
      ),
    }));
  }, [filteredByStatus]);

  const activeSection =
    selectedSection === 'ALL' || sections.some((s) => s.name === selectedSection)
      ? selectedSection
      : 'ALL';

  const visibleSections =
    activeSection === 'ALL'
      ? sections
      : sections.filter((s) => s.name === activeSection);

  return (
    <>
      <div className="k-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="w-menu-diet-row">
          <button
            type="button"
            className={`w-menu-chip ${statusFilter === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('ALL')}
          >
            All Tables ({tables.length})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${statusFilter === 'FREE' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('FREE')}
          >
            Free ({freeCount})
          </button>
          <button
            type="button"
            className={`w-menu-chip ${statusFilter === 'BUSY' ? 'is-active' : ''}`}
            onClick={() => setStatusFilter('BUSY')}
          >
            Busy ({busyCount})
          </button>
        </div>
      </div>

      {sections.length > 1 && (
        <div className="w-menu-tabs" style={{ marginBottom: 12 }} role="tablist" aria-label="Floor Areas">
          <button
            type="button"
            className={`w-menu-tab ${activeSection === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setSelectedSection('ALL')}
          >
            All Areas
          </button>
          {sections.map((sec) => (
            <button
              key={sec.name}
              type="button"
              className={`w-menu-tab ${activeSection === sec.name ? 'is-active' : ''}`}
              onClick={() => setSelectedSection(sec.name)}
            >
              {sec.name} ({sec.tables.length})
            </button>
          ))}
        </div>
      )}

      {visibleSections.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
            {searchActive
              ? 'No tables match your search'
              : statusFilter === 'FREE'
                ? 'No free tables right now'
                : statusFilter === 'BUSY'
                  ? 'No busy tables right now'
                  : 'No tables available yet'}
          </div>
          <div className="k-muted">
            {statusFilter !== 'ALL' ? 'Tap "All Tables" above to see every table.' : 'Tables will appear here once added.'}
          </div>
        </div>
      ) : (
        <div className="w-sections-stack">
          {visibleSections.map(({ name: secName, tables: secTables }) => {
            const secBusy = secTables.filter((t) => isTableBusy(t)).length;
            const secFree = secTables.length - secBusy;

            return (
              <section key={secName} className="w-section-card">
                <div className="w-section-head">
                  <h2 className="w-section-title">{secName}</h2>
                  <div className="k-row" style={{ gap: 6 }}>
                    <span className="k-badge k-badge-success">{secFree} Free</span>
                    {secBusy > 0 && <span className="k-badge k-badge-warning">{secBusy} Busy</span>}
                  </div>
                </div>
                <div className="ppw-table-grid">
                  {secTables.map((t) => {
                    const activeOrders = getActiveOrders(t.id);
                    const totalMinor = activeOrders.reduce((s, o) => s + o.totals.totalMinor, 0);
                    const billAsked =
                      activeOrders.some((o) => o.status === 'BILLED' || o.status === 'BILL_REQUESTED') ||
                      t.status === 'BILL_REQUESTED';
                    const reserved = t.status === 'RESERVED' && activeOrders.length === 0;
                    const busy = activeOrders.length > 0 || t.status === 'OCCUPIED';
                    const hasFullOrder = activeOrders.some(
                      (o) => !o.chairNumbers || o.chairNumbers.length === 0
                    );

                    const tileCls = reserved
                      ? 'reserved'
                      : billAsked
                        ? 'billed'
                        : busy
                          ? 'occupied'
                          : '';

                    const statusLabel = reserved
                      ? 'RESERVED'
                      : billAsked
                        ? 'BILL ASKED'
                        : busy
                          ? activeOrders.some((o) => o.status === 'PENDING_WAITER')
                            ? 'CONFIRM'
                            : 'OCCUPIED'
                          : 'AVAILABLE';

                    const fullOrder = activeOrders.find((o) => !o.chairNumbers || o.chairNumbers.length === 0) ?? activeOrders[0] ?? null;
                    const showChairBtn = t.capacity > 1 && !hasFullOrder && !reserved;

                    return (
                      <div key={t.id} className={`ppw-table-tile ${tileCls}`}>
                        <button
                          type="button"
                          className="ppw-table-tile-main"
                          onClick={() => onSelectTable(t.id, fullOrder, [])}
                        >
                          <strong className="ppw-table-name">{formatTableTitle(t.tableNumber)}</strong>
                          <span className="ppw-table-chairs">{t.capacity} Chairs</span>
                          <span className="ppw-table-status">
                            {totalMinor > 0
                              ? `${statusLabel} · ${formatMoneyMinor(totalMinor, activeOrders[0]?.totals?.currency ?? currency)}`
                              : statusLabel}
                          </span>
                        </button>
                        {showChairBtn && (
                          <button
                            type="button"
                            className="ppw-table-chairs-btn"
                            title={`Select chairs on ${formatTableTitle(t.tableNumber)}`}
                            onClick={() => {
                              setPickedChairs([]);
                              setChairPickerTable(t);
                            }}
                          >
                            Chairs
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(chairPickerTable)}
        title={chairPickerTable ? `${formatTableTitle(chairPickerTable.tableNumber)} · Select Chairs` : 'Select Chairs'}
        onClose={() => setChairPickerTable(null)}
      >
        {chairPickerTable && (() => {
          const tableOrders = getActiveOrders(chairPickerTable.id);
          const chairNumbers = Array.from({ length: Math.max(1, chairPickerTable.capacity) }, (_, i) => i + 1);
          const occupiedChairMap = new Map<number, OrderDto>();
          for (const ord of tableOrders) {
            for (const c of ord.chairNumbers ?? []) {
              occupiedChairMap.set(c, ord);
            }
          }

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="k-muted" style={{ fontSize: 13 }}>
                Tap free chairs to start an order, or tap a busy chair to add food to its order.
              </div>
              <div className="w-chair-grid">
                {chairNumbers.map((ch) => {
                  const occOrd = occupiedChairMap.get(ch) ?? null;
                  const isSelected = pickedChairs.includes(ch);
                  return (
                    <button
                      key={ch}
                      type="button"
                      className={`w-chair-pill ${occOrd ? 'is-busy' : ''} ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => {
                        if (occOrd) {
                          setChairPickerTable(null);
                          onSelectTable(chairPickerTable.id, occOrd, occOrd.chairNumbers ?? [ch]);
                          return;
                        }
                        setPickedChairs((prev) =>
                          prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch].sort((a, b) => a - b)
                        );
                      }}
                    >
                      <strong>Chair {ch}</strong>
                      <span>{occOrd ? occOrd.orderNumber : isSelected ? 'Selected' : 'Free'}</span>
                    </button>
                  );
                })}
              </div>
              <div className="k-row" style={{ justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                <button
                  type="button"
                  className="k-btn"
                  onClick={() => {
                    const tbl = chairPickerTable;
                    setChairPickerTable(null);
                    onSelectTable(tbl.id, tableOrders[0] ?? null, []);
                  }}
                >
                  Full Table
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  disabled={pickedChairs.length === 0}
                  onClick={() => {
                    const tbl = chairPickerTable;
                    const chosen = [...pickedChairs];
                    setChairPickerTable(null);
                    onSelectTable(tbl.id, null, chosen);
                  }}
                >
                  Order Selected ({pickedChairs.length})
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </>
  );
}
