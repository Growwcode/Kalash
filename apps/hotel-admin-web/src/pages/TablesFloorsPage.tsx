import React, { useMemo, useState } from 'react';
import { Armchair, ArrowLeft, ArrowRight, Layers, MapPin, Plus, QrCode, Users } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { DiningTableDto, FloorSectionDto } from '../core/contracts';

function customerPortalBase(): string {
  const fromEnv = (import.meta.env.VITE_CUSTOMER_PORTAL_URL as string | undefined)?.trim();
  return (fromEnv || 'http://localhost:5177').replace(/\/$/, '');
}

function tableQrUrl(tableId: string): string {
  return `${customerPortalBase()}/home?table=${encodeURIComponent(tableId)}`;
}

interface VisualTheme {
  tableFill: string;
  tableStroke: string;
  chairFill: string;
  chairStroke: string;
  labelColor: string;
}

function getStatusVisualTheme(status: string): VisualTheme {
  const norm = (status || '').toUpperCase();
  if (norm === 'OCCUPIED') {
    return {
      tableFill: '#fff7ed',
      tableStroke: '#ea580c',
      chairFill: '#ffedd5',
      chairStroke: '#c2410c',
      labelColor: '#9a3412',
    };
  }
  if (norm === 'BILL_REQUESTED') {
    return {
      tableFill: '#eff6ff',
      tableStroke: '#2563eb',
      chairFill: '#dbeafe',
      chairStroke: '#1d4ed8',
      labelColor: '#1e40af',
    };
  }
  if (norm === 'RESERVED') {
    return {
      tableFill: '#f5f3ff',
      tableStroke: '#7c3aed',
      chairFill: '#ede9fe',
      chairStroke: '#6d28d9',
      labelColor: '#5b21b6',
    };
  }
  if (norm === 'PAID' || norm === 'CLEANING') {
    return {
      tableFill: '#fef2f2',
      tableStroke: '#dc2626',
      chairFill: '#fee2e2',
      chairStroke: '#b91c1c',
      labelColor: '#991b1b',
    };
  }
  return {
    tableFill: '#ecfdf5',
    tableStroke: '#059669',
    chairFill: '#d1fae5',
    chairStroke: '#047857',
    labelColor: '#065f46',
  };
}

function computeChairLayout(capacity: number): {
  tableX: number;
  tableY: number;
  tableW: number;
  tableH: number;
  isRound: boolean;
  chairs: Array<{ x: number; y: number; angle: number }>;
} {
  const visualCount = Math.max(1, Math.min(capacity || 4, 12));
  const cx = 80;
  const cy = 62;

  if (visualCount <= 2) {
    const chairs =
      visualCount === 1
        ? [{ x: cx, y: 24, angle: 0 }]
        : [
            { x: 42, y: cy, angle: 270 },
            { x: 118, y: cy, angle: 90 },
          ];
    return { tableX: 58, tableY: 40, tableW: 44, tableH: 44, isRound: true, chairs };
  }

  if (visualCount <= 4) {
    const allFour = [
      { x: cx, y: 24, angle: 0 },
      { x: 120, y: cy, angle: 90 },
      { x: cx, y: 100, angle: 180 },
      { x: 40, y: cy, angle: 270 },
    ];
    return {
      tableX: 53,
      tableY: 37,
      tableW: 54,
      tableH: 50,
      isRound: false,
      chairs: allFour.slice(0, visualCount),
    };
  }

  // 5 to 12 chairs: left/right ends + balanced top & bottom rows
  const endChairs = 2; // 1 left, 1 right
  const rem = visualCount - endChairs;
  const topCount = Math.ceil(rem / 2);
  const bottomCount = Math.floor(rem / 2);
  const tableW = topCount >= 4 ? 104 : topCount >= 3 ? 92 : 76;
  const tableH = 48;
  const tableX = cx - tableW / 2;
  const tableY = cy - tableH / 2;

  const chairs: Array<{ x: number; y: number; angle: number }> = [
    { x: tableX - 13, y: cy, angle: 270 },
    { x: tableX + tableW + 13, y: cy, angle: 90 },
  ];

  const spreadX = (count: number, y: number, angle: number) => {
    const usable = tableW - 14;
    const step = count > 1 ? usable / (count - 1) : 0;
    const startX = count > 1 ? tableX + 7 : cx;
    for (let i = 0; i < count; i++) {
      chairs.push({ x: startX + i * step, y, angle });
    }
  };

  spreadX(topCount, tableY - 13, 0);
  spreadX(bottomCount, tableY + tableH + 13, 180);

  return { tableX, tableY, tableW, tableH, isRound: false, chairs };
}

function TableVisualGraphic({ table }: { table: DiningTableDto }) {
  const theme = getStatusVisualTheme(table.status);
  const chairsCount = Math.max(1, table.capacity || 4);
  const layout = computeChairLayout(chairsCount);

  return (
    <div
      style={{
        background: '#f8fafc',
        border: '1px solid var(--border)',
        borderRadius: 10,
        padding: '8px 6px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        margin: '10px 0',
      }}
    >
      <svg
        viewBox="0 0 160 124"
        width="100%"
        height="118"
        aria-label={`Table ${table.tableNumber} with ${chairsCount} chairs`}
      >
        {/* Visual Chairs facing the table */}
        {layout.chairs.map((c, idx) => (
          <g key={idx} transform={`translate(${c.x}, ${c.y}) rotate(${c.angle})`}>
            {/* Backrest */}
            <rect
              x={-8}
              y={-7}
              width={16}
              height={4}
              rx={2}
              fill={theme.chairStroke}
            />
            {/* Seat cushion */}
            <rect
              x={-7}
              y={-2}
              width={14}
              height={9}
              rx={3}
              fill={theme.chairFill}
              stroke={theme.chairStroke}
              strokeWidth={1.3}
            />
          </g>
        ))}

        {/* Tabletop */}
        {layout.isRound ? (
          <circle
            cx={80}
            cy={62}
            r={23}
            fill={theme.tableFill}
            stroke={theme.tableStroke}
            strokeWidth={2}
          />
        ) : (
          <rect
            x={layout.tableX}
            y={layout.tableY}
            width={layout.tableW}
            height={layout.tableH}
            rx={10}
            fill={theme.tableFill}
            stroke={theme.tableStroke}
            strokeWidth={2}
          />
        )}

        {/* Table identifier centered on tabletop */}
        <text
          x={80}
          y={60}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="13.5"
          fontWeight="800"
          fill={theme.labelColor}
        >
          {table.tableNumber.length > 8 ? `${table.tableNumber.slice(0, 7)}…` : table.tableNumber}
        </text>
        <text
          x={80}
          y={75}
          textAnchor="middle"
          fontSize="9"
          fontWeight="600"
          fill={theme.labelColor}
          opacity={0.85}
        >
          {chairsCount} {chairsCount === 1 ? 'chair' : 'chairs'}
        </text>
      </svg>
    </div>
  );
}

export function TablesFloorsPage({
  api,
  activeBranchId,
  sections,
  tables,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  // Start with null so ONLY Areas render initially; clicking an Area opens its visual tables view.
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [addAreaOpen, setAddAreaOpen] = useState(false);
  const [addTableOpen, setAddTableOpen] = useState(false);
  const [newAreaName, setNewAreaName] = useState('');
  const [newTable, setNewTable] = useState({ sectionId: '', tableNumber: '', capacity: 4 });
  const [savingArea, setSavingArea] = useState(false);
  const [savingTable, setSavingTable] = useState(false);
  const [qrTable, setQrTable] = useState<DiningTableDto | null>(null);

  const areaStats = useMemo(() => {
    const map = new Map<string, { tables: DiningTableDto[]; chairs: number; available: number; busy: number }>();
    for (const sec of sections) {
      map.set(sec.id, { tables: [], chairs: 0, available: 0, busy: 0 });
    }
    for (const tbl of tables) {
      const bucket = map.get(tbl.sectionId);
      if (!bucket) continue;
      bucket.tables.push(tbl);
      bucket.chairs += Math.max(0, tbl.capacity || 0);
      if (tbl.status === 'AVAILABLE') bucket.available += 1;
      else bucket.busy += 1;
    }
    return map;
  }, [sections, tables]);

  const totalChairs = useMemo(
    () => tables.reduce((sum, t) => sum + Math.max(0, t.capacity || 0), 0),
    [tables]
  );

  const selectedSection = useMemo(
    () => (selectedAreaId ? sections.find((s) => s.id === selectedAreaId) ?? null : null),
    [sections, selectedAreaId]
  );

  const selectedAreaTables = useMemo(() => {
    if (!selectedSection) return [];
    return tables.filter((t) => t.sectionId === selectedSection.id);
  }, [tables, selectedSection]);

  const openAddAreaModal = () => {
    setNewAreaName('');
    setAddAreaOpen(true);
  };

  const openAddTableModal = (preferredSectionId?: string) => {
    setNewTable({
      sectionId: preferredSectionId ?? selectedSection?.id ?? sections[0]?.id ?? '',
      tableNumber: '',
      capacity: 4,
    });
    setAddTableOpen(true);
  };

  const handleCreateArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAreaName.trim();
    if (!trimmed) {
      pushToast('Please enter an area name', 'error');
      return;
    }
    setSavingArea(true);
    try {
      const created = await api.post<FloorSectionDto>(
        `/api/v1/tables/sections?branchId=${activeBranchId}`,
        { name: trimmed }
      );
      setNewAreaName('');
      setAddAreaOpen(false);
      pushToast(`Area "${created.name}" added`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add area', 'error');
    } finally {
      setSavingArea(false);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTable.sectionId) {
      pushToast('Please select an area first', 'error');
      return;
    }
    const trimmedNumber = newTable.tableNumber.trim();
    if (!trimmedNumber) {
      pushToast('Please enter a table number or name', 'error');
      return;
    }
    const chairs = Number(newTable.capacity);
    if (!Number.isFinite(chairs) || chairs < 1) {
      pushToast('Number of chairs must be at least 1', 'error');
      return;
    }
    setSavingTable(true);
    try {
      await api.post(`/api/v1/tables?branchId=${activeBranchId}`, {
        sectionId: newTable.sectionId,
        tableNumber: trimmedNumber,
        capacity: Math.round(chairs),
      });
      setAddTableOpen(false);
      // If admin was already inside an area view, switch to the area where the table was added so it appears immediately
      if (selectedAreaId !== null) {
        setSelectedAreaId(newTable.sectionId);
      }
      const targetArea = sections.find((s) => s.id === newTable.sectionId)?.name;
      pushToast(
        `Table ${trimmedNumber} (${Math.round(chairs)} chairs) added${targetArea ? ` to ${targetArea}` : ''}`,
        'success'
      );
      setNewTable({ sectionId: newTable.sectionId, tableNumber: '', capacity: 4 });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add table', 'error');
    } finally {
      setSavingTable(false);
    }
  };

  return (
    <>
      {selectedSection ? (
        <>
          <PageHeader
            title={selectedSection.name}
            subtitle={`${selectedAreaTables.length} ${selectedAreaTables.length === 1 ? 'Table' : 'Tables'} · ${selectedAreaTables.reduce((s, t) => s + Math.max(0, t.capacity || 0), 0)} Total Chairs · Synced live to Cashier POS`}
            actions={
              <>
                <button type="button" className="k-btn" onClick={() => setSelectedAreaId(null)}>
                  <ArrowLeft size={15} /> Back to Areas
                </button>
                <button type="button" className="k-btn" onClick={openAddAreaModal}>
                  <Layers size={15} /> + Add Area
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  onClick={() => openAddTableModal(selectedSection.id)}
                >
                  <Plus size={15} /> Add Table
                </button>
              </>
            }
          />

          <div className="k-card" style={{ marginBottom: 16, padding: '12px 16px' }}>
            <div className="k-between">
              <div className="k-row" style={{ gap: 16, fontSize: 12.5 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: '#10b981', display: 'inline-block' }} />
                  Available ({selectedAreaTables.filter((t) => t.status === 'AVAILABLE').length})
                </span>
                <span className="k-row" style={{ gap: 6 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: '#f97316', display: 'inline-block' }} />
                  Occupied ({selectedAreaTables.filter((t) => t.status === 'OCCUPIED').length})
                </span>
                <span className="k-row" style={{ gap: 6 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: '#7c3aed', display: 'inline-block' }} />
                  Reserved ({selectedAreaTables.filter((t) => t.status === 'RESERVED').length})
                </span>
                <span className="k-row" style={{ gap: 6 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 999, background: '#2563eb', display: 'inline-block' }} />
                  Bill Requested ({selectedAreaTables.filter((t) => t.status === 'BILL_REQUESTED').length})
                </span>
              </div>
              <span className="k-muted">Visual layout with table &amp; chair count</span>
            </div>
          </div>

          {selectedAreaTables.length === 0 ? (
            <EmptyState
              title={`No tables in ${selectedSection.name} yet`}
              description={`Add tables to ${selectedSection.name} and specify how many chairs each table has.`}
              action={
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  onClick={() => openAddTableModal(selectedSection.id)}
                >
                  <Plus size={15} /> Add Table to {selectedSection.name}
                </button>
              }
            />
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                gap: 16,
              }}
            >
              {selectedAreaTables.map((t) => (
                <div key={t.id} className="k-card" style={{ padding: 15 }}>
                  <div className="k-between">
                    <strong style={{ fontSize: 15 }}>Table {t.tableNumber}</strong>
                    <StatusBadge status={t.status} />
                  </div>

                  <TableVisualGraphic table={t} />

                  <div className="k-between" style={{ fontSize: 12.5 }}>
                    <span className="k-badge k-badge-neutral">
                      <Armchair size={13} /> {t.capacity} {t.capacity === 1 ? 'Chair' : 'Chairs'}
                    </span>
                    <span className="k-muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Users size={13} />
                      {t.guestCount ? `${t.guestCount} Guests` : (t.assignedWaiterName ?? 'Unassigned')}
                    </span>
                  </div>
                  {t.assignedWaiterName && t.guestCount ? (
                    <div className="k-muted" style={{ marginTop: 6, fontSize: 12 }}>
                      Waiter: {t.assignedWaiterName}
                    </div>
                  ) : null}
                  {t.upcomingReservations && t.upcomingReservations.length > 0 ? (
                    <div style={{ marginTop: 6, fontSize: 11.5, color: '#5b21b6', background: '#f5f3ff', padding: '5px 8px', borderRadius: 6 }}>
                      {t.upcomingReservations.map((r) => (
                        <div key={r.id}>Reserved: {r.customerName} ({r.slotLabel})</div>
                      ))}
                    </div>
                  ) : t.reservationName ? (
                    <div className="k-muted" style={{ marginTop: 4, fontSize: 12 }}>
                      Reserved: {t.reservationName} {t.reservationTime ? `(${t.reservationTime})` : ''}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    style={{ marginTop: 10, width: '100%' }}
                    onClick={() => setQrTable(t)}
                  >
                    <QrCode size={14} /> Table QR
                  </button>
                </div>
              ))}
            </div>
          )}

          <Modal
            open={Boolean(qrTable)}
            title={qrTable ? `Table ${qrTable.tableNumber} QR` : 'Table QR'}
            onClose={() => setQrTable(null)}
          >
            {qrTable && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
                <p className="k-muted" style={{ margin: 0, fontSize: 13.5 }}>
                  Print this QR and place it on the table. When a guest scans it, Call Waiter sends
                  {' '}<strong>Table {qrTable.tableNumber}</strong> to the waiter panel.
                </p>
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(tableQrUrl(qrTable.id))}`}
                  alt={`QR for Table ${qrTable.tableNumber}`}
                  width={220}
                  height={220}
                  style={{ borderRadius: 12, border: '1px solid var(--border)', background: '#fff' }}
                />
                <div className="k-mono" style={{ fontSize: 12, wordBreak: 'break-all', padding: 10, background: '#f3f4f6', borderRadius: 8, width: '100%' }}>
                  {tableQrUrl(qrTable.id)}
                </div>
                <div className="k-row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="k-btn k-btn-primary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(tableQrUrl(qrTable.id));
                        pushToast('QR link copied', 'success');
                      } catch {
                        pushToast('Unable to copy link', 'error');
                      }
                    }}
                  >
                    Copy link
                  </button>
                  <button
                    type="button"
                    className="k-btn"
                    onClick={() => window.open(tableQrUrl(qrTable.id), '_blank', 'noopener,noreferrer')}
                  >
                    Open guest link
                  </button>
                </div>
              </div>
            )}
          </Modal>
        </>
      ) : (
        <>
          <PageHeader
            title="Dining Areas"
            subtitle={`Select an area to open its visual tables & chairs layout. (${sections.length} Areas · ${tables.length} Tables · ${totalChairs} Chairs)`}
            actions={
              <>
                <button type="button" className="k-btn" onClick={openAddAreaModal}>
                  <Layers size={15} /> + Add Area
                </button>
                <button type="button" className="k-btn k-btn-primary" onClick={() => openAddTableModal()}>
                  <Plus size={15} /> Add Table
                </button>
              </>
            }
          />

          {sections.length === 0 ? (
            <EmptyState
              title="No dining areas created yet"
              description="Each hotel can use custom area names like First Floor, Second Room, AC Hall, or Garden. Create your first area to start adding tables."
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={openAddAreaModal}>
                  <Layers size={15} /> + Add First Area
                </button>
              }
            />
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 16,
              }}
            >
              {sections.map((sec) => {
                const stats = areaStats.get(sec.id) ?? { tables: [], chairs: 0, available: 0, busy: 0 };
                return (
                  <button
                    key={sec.id}
                    type="button"
                    className="k-card"
                    onClick={() => setSelectedAreaId(sec.id)}
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      padding: 20,
                      transition: 'border-color 0.15s, box-shadow 0.15s',
                    }}
                  >
                    <div className="k-between" style={{ width: '100%' }}>
                      <div className="k-row" style={{ gap: 8 }}>
                        <span
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 8,
                            background: 'var(--sidebar-active)',
                            color: 'var(--primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <MapPin size={17} />
                        </span>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{sec.name}</div>
                          <div className="k-muted" style={{ fontSize: 12 }}>
                            {stats.tables.length} {stats.tables.length === 1 ? 'Table' : 'Tables'} · {stats.chairs}{' '}
                            {stats.chairs === 1 ? 'Chair' : 'Chairs'}
                          </div>
                        </div>
                      </div>
                      <ArrowRight size={17} color="#9ca3af" />
                    </div>

                    <div
                      className="k-between"
                      style={{
                        width: '100%',
                        paddingTop: 10,
                        borderTop: '1px solid var(--border)',
                        fontSize: 12.5,
                      }}
                    >
                      {stats.tables.length === 0 ? (
                        <span className="k-muted">No tables added yet</span>
                      ) : (
                        <div className="k-row" style={{ gap: 8 }}>
                          <span className="k-badge k-badge-success">{stats.available} Available</span>
                          {stats.busy > 0 && <span className="k-badge k-badge-warning">{stats.busy} Active</span>}
                        </div>
                      )}
                      <span style={{ color: 'var(--primary)', fontWeight: 600 }}>Open Tables →</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal open={addAreaOpen} title="Add Dining Area" onClose={() => setAddAreaOpen(false)}>
        <form onSubmit={handleCreateArea}>
          <div className="k-field">
            <label className="k-label">Area Name</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. First Floor, Second Room, AC Hall, Garden"
              value={newAreaName}
              onChange={(e) => setNewAreaName(e.target.value)}
            />
            <span className="k-muted">
              Give any custom name matching this hotel branch (every hotel can have different area names).
            </span>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="k-btn" onClick={() => setAddAreaOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="k-btn k-btn-primary"
              disabled={savingArea || !newAreaName.trim()}
            >
              {savingArea ? 'Creating...' : 'Create Area'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={addTableOpen} title="Add Table to Area" onClose={() => setAddTableOpen(false)}>
        {sections.length === 0 ? (
          <div>
            <div className="k-banner k-banner-warning">
              <span>No dining areas created yet. Create an area first (for example First Floor or Second Room).</span>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="k-btn k-btn-primary"
                onClick={() => {
                  setAddTableOpen(false);
                  openAddAreaModal();
                }}
              >
                + Add Area First
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateTable}>
            <div className="k-field">
              <label className="k-label">1. Select Area</label>
              <select
                className="k-select"
                required
                value={newTable.sectionId}
                onChange={(e) => setNewTable((p) => ({ ...p, sectionId: e.target.value }))}
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="k-grid k-grid-2">
              <div className="k-field">
                <label className="k-label">2. Table Number / Name</label>
                <input
                  className="k-input"
                  required
                  placeholder="e.g. T1, 101, Cabin 2"
                  value={newTable.tableNumber}
                  onChange={(e) => setNewTable((p) => ({ ...p, tableNumber: e.target.value }))}
                />
              </div>
              <div className="k-field">
                <label className="k-label">3. Number of Chairs</label>
                <input
                  className="k-input"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={newTable.capacity}
                  onChange={(e) => setNewTable((p) => ({ ...p, capacity: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="k-btn" onClick={() => setAddTableOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="k-btn k-btn-primary" disabled={savingTable}>
                {savingTable ? 'Adding...' : 'Add Table'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
