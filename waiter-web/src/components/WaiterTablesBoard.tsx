import { useMemo, useState } from 'react';
import { Modal } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';

export function WaiterTablesBoard({
  title: _title,
  tables,
  orders,
  onSelectTable,
}: {
  title: string;
  tables: DiningTableDto[];
  orders: OrderDto[];
  onSelectTable: (tableId: string, existingOrder: OrderDto | null, chairNumbers?: number[]) => void;
}) {
  const [chairModalTable, setChairModalTable] = useState<DiningTableDto | null>(null);
  const [pickedChairs, setPickedChairs] = useState<number[]>([]);
  const [selectedSection, setSelectedSection] = useState<string>('ALL');

  const sections = useMemo(() => {
    const grouped = new Map<string, DiningTableDto[]>();
    for (const t of tables) {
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
  }, [tables]);

  const activeSection =
    selectedSection === 'ALL' || sections.some((s) => s.name === selectedSection)
      ? selectedSection
      : 'ALL';

  const visibleSections =
    activeSection === 'ALL'
      ? sections
      : sections.filter((s) => s.name === activeSection);

  const getActiveOrders = (tableId: string) =>
    orders.filter((o) => o.tableId === tableId && !['PAID', 'CANCELLED', 'HOLD'].includes(o.status));

  return (
    <>
      {sections.length > 1 && (
        <div className="w-menu-tabs" style={{ marginBottom: 10 }} role="tablist" aria-label="Floor Sections">
          <button
            type="button"
            className={`w-menu-tab ${activeSection === 'ALL' ? 'is-active' : ''}`}
            onClick={() => setSelectedSection('ALL')}
          >
            All ({tables.length})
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
        <div className="k-card" style={{ textAlign: 'center', padding: 24 }}>
          <div className="k-muted">No tables match your search.</div>
        </div>
      ) : (
        <div className="w-sections-stack">
          {visibleSections.map(({ name: secName, tables: secTables }) => {
            const activeCount = secTables.filter(
              (t) => getActiveOrders(t.id).length > 0 || t.status === 'OCCUPIED' || t.status === 'BILL_REQUESTED'
            ).length;
            const freeCount = secTables.length - activeCount;

            return (
              <section key={secName} className="w-section-card">
                <div className="w-section-head">
                  <h2 className="w-section-title">{secName}</h2>
                  <div className="k-row" style={{ gap: 6 }}>
                    {activeCount > 0 && (
                      <span className="k-badge k-badge-warning">{activeCount} Active</span>
                    )}
                    <span className="k-badge k-badge-success">{freeCount} Free</span>
                  </div>
                </div>
                <div className="ppw-table-grid">
            {secTables.map((t) => {
              const activeOrders = getActiveOrders(t.id);
              const totalMinor = activeOrders.reduce((s, o) => s + o.totals.totalMinor, 0);
              const hasFull = activeOrders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0);
              const occupiedChairs = new Set<number>();
              for (const o of activeOrders) {
                if (!o.chairNumbers || o.chairNumbers.length === 0) {
                  for (let c = 1; c <= Math.max(1, t.capacity); c++) occupiedChairs.add(c);
                } else {
                  for (const c of o.chairNumbers) occupiedChairs.add(c);
                }
              }

              const tileCls =
                t.status === 'RESERVED' && activeOrders.length === 0
                  ? 'reserved'
                  : activeOrders.some((o) => o.status === 'BILLED') || t.status === 'BILL_REQUESTED'
                    ? 'billed'
                    : activeOrders.some((o) => o.status === 'IN_KITCHEN' || (o.kotCount ?? 0) > 0)
                      ? 'kot'
                      : activeOrders.length > 0 || t.status === 'OCCUPIED'
                        ? 'occupied'
                        : '';

              const showChairBtn =
                t.capacity > 1 &&
                !hasFull &&
                !(t.status === 'RESERVED' && activeOrders.length === 0);

              return (
                <div key={t.id} className={`ppw-table-tile ${tileCls}`}>
                  <button
                    type="button"
                    className="ppw-table-tile-main"
                    onClick={() => {
                      const isChairSplit = activeOrders.some((o) => Boolean(o.chairNumbers && o.chairNumbers.length > 0));
                      if (activeOrders.length === 0) {
                        onSelectTable(t.id, null, []);
                        return;
                      }
                      if (activeOrders.length === 1 && !isChairSplit) {
                        onSelectTable(t.id, activeOrders[0], []);
                        return;
                      }
                      setPickedChairs([]);
                      setChairModalTable(t);
                    }}
                  >
                    <strong style={{ fontSize: 15 }}>{t.tableNumber}</strong>
                    <span style={{ fontSize: 11, marginTop: 3 }}>
                      {activeOrders.length > 0 ? formatMoneyMinor(totalMinor) : `${t.capacity} Chairs`}
                    </span>
                    <span style={{ fontSize: 10, opacity: 0.78, marginTop: 2 }}>
                      {activeOrders.length > 0
                        ? hasFull
                          ? `${activeOrders[0].status} · Full`
                          : `${activeOrders.length} Ord · ${occupiedChairs.size}/${t.capacity} Ch`
                        : t.status === 'RESERVED' && (t.upcomingReservations?.[0]?.slotLabel || t.reservationTime)
                          ? t.upcomingReservations?.[0]?.slotLabel || t.reservationTime
                          : t.status}
                    </span>
                  </button>
                  {showChairBtn && (
                    <button
                      type="button"
                      className="ppw-table-chairs-btn"
                      onClick={() => {
                        setPickedChairs([]);
                        setChairModalTable(t);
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
        open={Boolean(chairModalTable)}
        title={`Table ${chairModalTable?.tableNumber ?? ''} — Chairs & Orders`}
        onClose={() => setChairModalTable(null)}
      >
        {chairModalTable && (() => {
          const tbl = chairModalTable;
          const activeOrders = getActiveOrders(tbl.id);
          const hasFull = activeOrders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0);
          const occupiedChairMap = new Map<number, OrderDto>();
          for (const o of activeOrders) {
            if (!o.chairNumbers || o.chairNumbers.length === 0) {
              for (let c = 1; c <= tbl.capacity; c++) occupiedChairMap.set(c, o);
            } else {
              for (const c of o.chairNumbers) occupiedChairMap.set(c, o);
            }
          }

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {((tbl.upcomingReservations && tbl.upcomingReservations.length > 0) ||
                (tbl.status === 'RESERVED' && activeOrders.length === 0)) && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 0 }}>
                  {tbl.upcomingReservations && tbl.upcomingReservations.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <strong>Upcoming Reservations:</strong>
                      {tbl.upcomingReservations.map((r) => (
                        <span key={r.id}>
                          • {r.customerName} ({r.slotLabel})
                        </span>
                      ))}
                    </div>
                  ) : (
                    <>Reserved for <strong>{tbl.reservationName || 'Guest'}</strong> ({tbl.reservationTime || 'Booked'})</>
                  )}
                </div>
              )}

              {activeOrders.length === 0 && (
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  style={{ width: '100%', padding: '10px 14px' }}
                  onClick={() => {
                    setChairModalTable(null);
                    onSelectTable(tbl.id, null, []);
                  }}
                >
                  Full Table ({tbl.capacity} Chairs) — New Order
                </button>
              )}

              {activeOrders.length > 0 && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Running Orders on {tbl.tableNumber}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeOrders.map((o) => {
                      const seatTag = o.chairNumbers && o.chairNumbers.length > 0
                        ? o.chairNumbers.map((c) => `C${c}`).join(', ')
                        : 'Full Table';
                      return (
                        <div key={o.id} className="k-between" style={{ padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 8 }}>
                          <div style={{ fontSize: 12.5 }}>
                            <strong>{seatTag}</strong> · <span className="k-mono">{o.orderNumber}</span>
                            <div className="k-muted" style={{ fontSize: 11 }}>
                              {o.status} · {formatMoneyMinor(o.totals.totalMinor)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-primary"
                            onClick={() => {
                              setChairModalTable(null);
                              onSelectTable(tbl.id, o, o.chairNumbers ?? []);
                            }}
                          >
                            + Add Items
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!hasFull && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                    Select Chair(s) for Separate Customer Order
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: 8 }}>
                    {Array.from({ length: tbl.capacity }, (_, i) => i + 1).map((chairNum) => {
                      const busy = occupiedChairMap.get(chairNum);
                      const checked = pickedChairs.includes(chairNum);
                      return (
                        <button
                          key={chairNum}
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() =>
                            setPickedChairs((prev) =>
                              prev.includes(chairNum)
                                ? prev.filter((c) => c !== chairNum)
                                : [...prev, chairNum].sort((a, b) => a - b)
                            )
                          }
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: busy
                              ? '1px solid #eab308'
                              : checked
                              ? '1.5px solid #d92b2b'
                              : '1px solid var(--border)',
                            background: busy ? '#fef9c3' : checked ? '#fef2f2' : '#ffffff',
                            color: busy ? '#713f12' : checked ? '#b91c1c' : '#1f2937',
                            cursor: busy ? 'not-allowed' : 'pointer',
                            textAlign: 'left',
                            fontWeight: 600,
                            fontSize: 12.5,
                          }}
                        >
                          <div>{checked ? '✓ ' : ''}Chair {chairNum}</div>
                          <div style={{ fontSize: 10.5, fontWeight: 500 }}>
                            {busy ? formatMoneyMinor(busy.totals.totalMinor) : checked ? 'Selected' : 'Free'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {pickedChairs.length > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                      <button
                        type="button"
                        className="k-btn k-btn-primary"
                        onClick={() => {
                          const chosen = [...pickedChairs];
                          setChairModalTable(null);
                          onSelectTable(tbl.id, null, chosen);
                        }}
                      >
                        Take Order ({pickedChairs.map((c) => `C${c}`).join(', ')})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </>
  );
}
