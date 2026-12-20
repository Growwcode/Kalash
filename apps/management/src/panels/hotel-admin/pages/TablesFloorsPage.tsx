import React, { useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Edit3,
  Layers,
  MapPin,
  Plus,
  Printer,
  QrCode,
  Trash2,
  Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { FloorTables3DScene } from '../components/Live3DScenes';
import type { DiningTableDto, FloorSectionDto, ReservationSummaryDto, WaiterCallDto } from '../../../core/contracts';

function customerPortalBase(): string {
  const fromEnv = (import.meta.env.VITE_CUSTOMER_PORTAL_URL as string | undefined)?.trim();
  return (fromEnv || 'http://localhost:5177').replace(/\/$/, '');
}

function tableQrUrl(tableId: string): string {
  return `${customerPortalBase()}/home?table=${encodeURIComponent(tableId)}`;
}

function LocalQrImage({ value, size = 210, alt }: { value: string; size?: number; alt: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { width: size, margin: 1 })
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          border: '1px solid var(--border)',
          display: 'grid',
          placeItems: 'center',
          fontSize: 12,
          color: 'var(--text-muted)',
        }}
      >
        Generating QR...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      style={{ borderRadius: 12, border: '1px solid var(--border)', background: '#fff' }}
    />
  );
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

function computeChairLayout(capacity: number) {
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

  const endChairs = 2;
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
      <svg viewBox="0 0 160 124" width="100%" height="114" aria-label={`Table ${table.tableNumber} with ${chairsCount} chairs`}>
        {layout.chairs.map((c, idx) => (
          <g key={idx} transform={`translate(${c.x}, ${c.y}) rotate(${c.angle})`}>
            <rect x={-8} y={-7} width={16} height={4} rx={2} fill={theme.chairStroke} />
            <rect x={-7} y={-2} width={14} height={9} rx={3} fill={theme.chairFill} stroke={theme.chairStroke} strokeWidth={1.3} />
          </g>
        ))}
        {layout.isRound ? (
          <circle cx={80} cy={62} r={23} fill={theme.tableFill} stroke={theme.tableStroke} strokeWidth={2} />
        ) : (
          <rect x={layout.tableX} y={layout.tableY} width={layout.tableW} height={layout.tableH} rx={10} fill={theme.tableFill} stroke={theme.tableStroke} strokeWidth={2} />
        )}
        <text x={80} y={60} textAnchor="middle" dominantBaseline="central" fontSize="13.5" fontWeight="800" fill={theme.labelColor}>
          {table.tableNumber.length > 8 ? `${table.tableNumber.slice(0, 7)}…` : table.tableNumber}
        </text>
        <text x={80} y={75} textAnchor="middle" fontSize="9" fontWeight="600" fill={theme.labelColor} opacity={0.85}>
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
  waiterCalls = [],
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  waiterCalls?: WaiterCallDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [viewTab, setViewTab] = useState<'areas' | 'reservations'>('areas');
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [floor3dAreaId, setFloor3dAreaId] = useState<string | null>(null);
  const [inspectedTable, setInspectedTable] = useState<DiningTableDto | null>(null);

  const [areaModalOpen, setAreaModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<FloorSectionDto | null>(null);
  const [areaName, setAreaName] = useState('');
  const [savingArea, setSavingArea] = useState(false);
  const [deletingArea, setDeletingArea] = useState<FloorSectionDto | null>(null);
  const [busyDeleteArea, setBusyDeleteArea] = useState(false);

  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<DiningTableDto | null>(null);
  const [tableForm, setTableForm] = useState({ sectionId: '', tableNumber: '', capacity: 4, status: 'AVAILABLE' });
  const [savingTable, setSavingTable] = useState(false);
  const [deletingTable, setDeletingTable] = useState<DiningTableDto | null>(null);
  const [busyDeleteTable, setBusyDeleteTable] = useState(false);

  const [qrTable, setQrTable] = useState<DiningTableDto | null>(null);
  const [bulkQrOpen, setBulkQrOpen] = useState(false);

  const [reserveModalOpen, setReserveModalOpen] = useState(false);
  const [reserveForm, setReserveForm] = useState({
    tableId: '',
    customerName: '',
    customerPhone: '',
    guestCount: 2,
    startDate: new Date().toISOString().slice(0, 10),
    startTime: '19:30',
    endTime: '21:00',
  });
  const [savingReserve, setSavingReserve] = useState(false);
  const [busyResId, setBusyResId] = useState<string | null>(null);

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

  const allReservations = useMemo(() => {
    const list: Array<ReservationSummaryDto & { tableId: string; tableNumber: string; sectionName: string }> = [];
    for (const t of tables) {
      for (const r of t.upcomingReservations ?? []) {
        list.push({ ...r, tableId: t.id, tableNumber: t.tableNumber, sectionName: t.sectionName });
      }
    }
    return list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  }, [tables]);

  const totalChairs = useMemo(() => tables.reduce((sum, t) => sum + Math.max(0, t.capacity || 0), 0), [tables]);
  const selectedSection = useMemo(
    () => (selectedAreaId ? sections.find((s) => s.id === selectedAreaId) ?? null : null),
    [sections, selectedAreaId]
  );
  const selectedAreaTables = useMemo(
    () => (selectedSection ? tables.filter((t) => t.sectionId === selectedSection.id) : []),
    [tables, selectedSection]
  );

  const openCreateArea = () => {
    setEditingArea(null);
    setAreaName('');
    setAreaModalOpen(true);
  };

  const openEditArea = (sec: FloorSectionDto, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingArea(sec);
    setAreaName(sec.name);
    setAreaModalOpen(true);
  };

  const openCreateTable = (preferredSectionId?: string) => {
    setEditingTable(null);
    setTableForm({
      sectionId: preferredSectionId ?? selectedSection?.id ?? sections[0]?.id ?? '',
      tableNumber: '',
      capacity: 4,
      status: 'AVAILABLE',
    });
    setTableModalOpen(true);
  };

  const openEditTable = (t: DiningTableDto) => {
    setEditingTable(t);
    setTableForm({
      sectionId: t.sectionId,
      tableNumber: t.tableNumber,
      capacity: t.capacity || 4,
      status: t.status,
    });
    setTableModalOpen(true);
  };

  const handleSaveArea = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = areaName.trim();
    if (!trimmed) return;
    setSavingArea(true);
    try {
      if (editingArea) {
        await api.patch(`/api/v1/tables/sections/${editingArea.id}`, { name: trimmed });
        pushToast(`Renamed area to "${trimmed}"`, 'success');
      } else {
        const created = await api.post<FloorSectionDto>(`/api/v1/tables/sections?branchId=${activeBranchId}`, { name: trimmed });
        pushToast(`Area "${created.name}" added`, 'success');
      }
      setAreaModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save area', 'error');
    } finally {
      setSavingArea(false);
    }
  };

  const handleDeleteArea = async () => {
    if (!deletingArea) return;
    setBusyDeleteArea(true);
    try {
      await api.delete(`/api/v1/tables/sections/${deletingArea.id}`);
      pushToast(`Deleted area "${deletingArea.name}"`, 'success');
      if (selectedAreaId === deletingArea.id) setSelectedAreaId(null);
      setDeletingArea(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete area', 'error');
    } finally {
      setBusyDeleteArea(false);
    }
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableForm.sectionId) {
      pushToast('Please select an area first', 'error');
      return;
    }
    const trimmedNumber = tableForm.tableNumber.trim();
    const chairs = Math.round(Number(tableForm.capacity));
    if (!trimmedNumber || !Number.isFinite(chairs) || chairs < 1) {
      pushToast('Enter a valid table name and at least 1 chair', 'error');
      return;
    }
    setSavingTable(true);
    try {
      if (editingTable) {
        await api.patch(`/api/v1/tables/${editingTable.id}`, {
          sectionId: tableForm.sectionId,
          tableNumber: trimmedNumber,
          capacity: chairs,
          status: tableForm.status,
        });
        pushToast(`Updated Table ${trimmedNumber}`, 'success');
      } else {
        await api.post(`/api/v1/tables?branchId=${activeBranchId}`, {
          sectionId: tableForm.sectionId,
          tableNumber: trimmedNumber,
          capacity: chairs,
        });
        pushToast(`Table ${trimmedNumber} (${chairs} chairs) added`, 'success');
      }
      if (selectedAreaId !== null) setSelectedAreaId(tableForm.sectionId);
      setTableModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save table', 'error');
    } finally {
      setSavingTable(false);
    }
  };

  const handleDeleteTable = async () => {
    if (!deletingTable) return;
    setBusyDeleteTable(true);
    try {
      await api.delete(`/api/v1/tables/${deletingTable.id}`);
      pushToast(`Deleted Table ${deletingTable.tableNumber}`, 'success');
      setDeletingTable(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete table', 'error');
    } finally {
      setBusyDeleteTable(false);
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reserveForm.tableId) return;
    setSavingReserve(true);
    try {
      await api.post(`/api/v1/tables/${reserveForm.tableId}/assign`, {
        status: 'RESERVED',
        guestCount: Number(reserveForm.guestCount) || 2,
        reservationName: reserveForm.customerName.trim(),
        reservationPhone: reserveForm.customerPhone.trim(),
        reservationStartDate: reserveForm.startDate,
        reservationEndDate: reserveForm.startDate,
        reservationStartTime: reserveForm.startTime,
        reservationEndTime: reserveForm.endTime,
        reservationTime: `${reserveForm.startTime} - ${reserveForm.endTime}`,
      });
      pushToast('Table reservation booked', 'success');
      setReserveModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to book reservation', 'error');
    } finally {
      setSavingReserve(false);
    }
  };

  return (
    <>
      {viewTab === 'reservations' ? (
        <>
          <PageHeader
            title="Table Reservations"
            subtitle="Track upcoming guest bookings, seat guests on arrival, or cancel reservations."
            actions={
              <>
                <div className="k-tabs">
                  <button type="button" className="k-tab" onClick={() => setViewTab('areas')}>
                    Floor &amp; Areas
                  </button>
                  <button type="button" className="k-tab active" onClick={() => setViewTab('reservations')}>
                    Reservations ({allReservations.length})
                  </button>
                </div>
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  disabled={tables.length === 0}
                  onClick={() => {
                    setReserveForm((p) => ({ ...p, tableId: tables[0]?.id ?? '', customerName: '', customerPhone: '' }));
                    setReserveModalOpen(true);
                  }}
                >
                  <CalendarClock size={15} /> + Book Table
                </button>
              </>
            }
          />

          {allReservations.length === 0 ? (
            <EmptyState
              title="No upcoming table reservations"
              description="Guest QR bookings or staff reservations appear here automatically."
              action={
                tables.length > 0 && (
                  <button
                    type="button"
                    className="k-btn k-btn-primary"
                    onClick={() => {
                      setReserveForm((p) => ({ ...p, tableId: tables[0]?.id ?? '' }));
                      setReserveModalOpen(true);
                    }}
                  >
                    <CalendarClock size={15} /> Book First Reservation
                  </button>
                )
              }
            />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr>
                    <th>Table</th>
                    <th>Area</th>
                    <th>Guest</th>
                    <th>Party Size</th>
                    <th>Slot</th>
                    <th>Source</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {allReservations.map((r) => (
                    <tr key={r.id}>
                      <td><strong>Table {r.tableNumber}</strong></td>
                      <td>{r.sectionName}</td>
                      <td>
                        <strong>{r.customerName}</strong>
                        {r.customerPhone && <div className="k-muted">{r.customerPhone}</div>}
                      </td>
                      <td>{r.guestCount ?? '-'} guests</td>
                      <td>{r.slotLabel}</td>
                      <td><span className="k-badge k-badge-neutral">{r.source || 'STAFF'}</span></td>
                      <td>
                        <div className="k-row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-success"
                            disabled={busyResId === r.id}
                            onClick={async () => {
                              setBusyResId(r.id);
                              try {
                                await api.post(`/api/v1/tables/reservations/${r.id}/seat`);
                                pushToast(`Seated ${r.customerName} at Table ${r.tableNumber}`, 'success');
                                await onReload();
                              } catch (err) {
                                pushToast(err instanceof Error ? err.message : 'Unable to seat guest', 'error');
                              } finally {
                                setBusyResId(null);
                              }
                            }}
                          >
                            Seat Now
                          </button>
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            disabled={busyResId === r.id}
                            onClick={async () => {
                              setBusyResId(r.id);
                              try {
                                await api.post(`/api/v1/tables/reservations/${r.id}/cancel`);
                                pushToast('Reservation cancelled', 'info');
                                await onReload();
                              } catch (err) {
                                pushToast(err instanceof Error ? err.message : 'Unable to cancel reservation', 'error');
                              } finally {
                                setBusyResId(null);
                              }
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : selectedSection ? (
        <>
          <PageHeader
            title={selectedSection.name}
            subtitle={`${selectedAreaTables.length} Tables · ${selectedAreaTables.reduce((s, t) => s + Math.max(0, t.capacity || 0), 0)} Total Chairs`}
            actions={
              <>
                <button type="button" className="k-btn" onClick={() => setSelectedAreaId(null)}>
                  <ArrowLeft size={15} /> All Areas
                </button>
                {selectedAreaTables.length > 0 && (
                  <button type="button" className="k-btn" onClick={() => setBulkQrOpen(true)}>
                    <Printer size={15} /> Print All QRs
                  </button>
                )}
                <button type="button" className="k-btn k-btn-primary" onClick={() => openCreateTable(selectedSection.id)}>
                  <Plus size={15} /> Add Table
                </button>
              </>
            }
          />

          <FloorTables3DScene
            sections={sections}
            tables={tables}
            selectedAreaId={selectedSection.id}
            waiterCalls={waiterCalls}
            onSelectArea={(id) => setSelectedAreaId(id)}
            onSelectTable={(t) => setInspectedTable(t)}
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
              <span className="k-muted">Click Edit on any table to resize chairs or move area</span>
            </div>
          </div>

          {selectedAreaTables.length === 0 ? (
            <EmptyState
              title={`No tables in ${selectedSection.name} yet`}
              description={`Add tables to ${selectedSection.name} and specify how many chairs each table has.`}
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={() => openCreateTable(selectedSection.id)}>
                  <Plus size={15} /> Add Table to {selectedSection.name}
                </button>
              }
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))', gap: 16 }}>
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
                  {t.upcomingReservations && t.upcomingReservations.length > 0 && (
                    <div style={{ marginTop: 6, fontSize: 11.5, color: '#5b21b6', background: '#f5f3ff', padding: '5px 8px', borderRadius: 6 }}>
                      {t.upcomingReservations.map((r) => (
                        <div key={r.id}>Reserved: {r.customerName} ({r.slotLabel})</div>
                      ))}
                    </div>
                  )}
                  <div className="k-row" style={{ marginTop: 10, gap: 6 }}>
                    <button type="button" className="k-btn k-btn-sm" style={{ flex: 1 }} onClick={() => setQrTable(t)}>
                      <QrCode size={13} /> QR
                    </button>
                    <button type="button" className="k-btn k-btn-sm" onClick={() => openEditTable(t)} aria-label={`Edit Table ${t.tableNumber}`}>
                      <Edit3 size={13} />
                    </button>
                    <button type="button" className="k-btn k-btn-sm k-btn-danger" onClick={() => setDeletingTable(t)} aria-label={`Delete Table ${t.tableNumber}`}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <PageHeader
            title="Dining Areas, Tables & Reservations"
            subtitle={`Select an area to manage tables & printable QRs. (${sections.length} Areas · ${tables.length} Tables · ${totalChairs} Chairs)`}
            actions={
              <>
                <div className="k-tabs">
                  <button type="button" className="k-tab active" onClick={() => setViewTab('areas')}>
                    Floor &amp; Areas
                  </button>
                  <button type="button" className="k-tab" onClick={() => setViewTab('reservations')}>
                    Reservations ({allReservations.length})
                  </button>
                </div>
                <button type="button" className="k-btn" onClick={openCreateArea}>
                  <Layers size={15} /> + Add Area
                </button>
                <button type="button" className="k-btn k-btn-primary" onClick={() => openCreateTable()}>
                  <Plus size={15} /> Add Table
                </button>
              </>
            }
          />

          <FloorTables3DScene
            sections={sections}
            tables={tables}
            selectedAreaId={floor3dAreaId ?? selectedAreaId}
            waiterCalls={waiterCalls}
            onSelectArea={(id) => {
              setFloor3dAreaId(id);
              if (id) setSelectedAreaId(id);
            }}
            onSelectTable={(t) => setInspectedTable(t)}
          />

          {sections.length === 0 ? (
            <EmptyState
              title="No dining areas created yet"
              description="Create areas like Main Hall, Garden, AC Room, or Rooftop before adding tables."
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={openCreateArea}>
                  <Layers size={15} /> + Add First Area
                </button>
              }
            />
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(265px, 1fr))', gap: 16 }}>
              {sections.map((sec) => {
                const stats = areaStats.get(sec.id) ?? { tables: [], chairs: 0, available: 0, busy: 0 };
                return (
                  <div
                    key={sec.id}
                    className="k-card k-card-clickable"
                    onClick={() => setSelectedAreaId(sec.id)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 20 }}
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
                            {stats.tables.length} {stats.tables.length === 1 ? 'Table' : 'Tables'} · {stats.chairs} Chairs
                          </div>
                        </div>
                      </div>
                      <div className="k-row" style={{ gap: 4 }}>
                        <button type="button" className="k-btn k-btn-sm" onClick={(e) => openEditArea(sec, e)} aria-label={`Rename ${sec.name}`}>
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="k-btn k-btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeletingArea(sec);
                          }}
                          aria-label={`Delete ${sec.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="k-between" style={{ width: '100%', paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12.5 }}>
                      {stats.tables.length === 0 ? (
                        <span className="k-muted">No tables added yet</span>
                      ) : (
                        <div className="k-row" style={{ gap: 8 }}>
                          <span className="k-badge k-badge-success">{stats.available} Available</span>
                          {stats.busy > 0 && <span className="k-badge k-badge-warning">{stats.busy} Active</span>}
                        </div>
                      )}
                      <span className="k-row" style={{ color: 'var(--primary)', fontWeight: 600, gap: 4 }}>
                        Open <ArrowRight size={14} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Single Table Offline QR Modal */}
      <Modal open={Boolean(qrTable)} title={qrTable ? `Table ${qrTable.tableNumber} QR` : 'Table QR'} onClose={() => setQrTable(null)}>
        {qrTable && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', textAlign: 'center' }}>
            <p className="k-muted" style={{ margin: 0, fontSize: 13.5 }}>
              Generated locally (works even offline). Guests scan to browse the menu or call a waiter to <strong>Table {qrTable.tableNumber}</strong>.
            </p>
            <LocalQrImage value={tableQrUrl(qrTable.id)} size={210} alt={`QR for Table ${qrTable.tableNumber}`} />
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
              <button type="button" className="k-btn" onClick={() => window.open(tableQrUrl(qrTable.id), '_blank', 'noopener,noreferrer')}>
                Open guest link
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Area QR Print Sheet Modal */}
      <Modal
        open={bulkQrOpen}
        title={selectedSection ? `Print QRs — ${selectedSection.name}` : 'Print Area QRs'}
        onClose={() => setBulkQrOpen(false)}
        maxWidth={820}
      >
        <div className="k-between" style={{ marginBottom: 14 }}>
          <span className="k-muted">Print-ready tabletop QR cards for all {selectedAreaTables.length} tables in {selectedSection?.name}.</span>
          <button type="button" className="k-btn k-btn-primary" onClick={() => window.print()}>
            <Printer size={14} /> Print Sheet
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14 }}>
          {selectedAreaTables.map((t) => (
            <div
              key={t.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                background: '#fff',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 16 }}>Table {t.tableNumber}</div>
              <LocalQrImage value={tableQrUrl(t.id)} size={145} alt={`QR Table ${t.tableNumber}`} />
              <div className="k-muted" style={{ fontSize: 11 }}>{selectedSection?.name} · Scan to Order</div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Area Create / Rename Modal */}
      <Modal open={areaModalOpen} title={editingArea ? `Rename Area — ${editingArea.name}` : 'Add Dining Area'} onClose={() => setAreaModalOpen(false)}>
        <form onSubmit={handleSaveArea}>
          <div className="k-field">
            <label className="k-label">Area Name</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. First Floor, AC Hall, Garden"
              value={areaName}
              onChange={(e) => setAreaName(e.target.value)}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="k-btn" onClick={() => setAreaModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingArea || !areaName.trim()}>
              {savingArea ? 'Saving...' : editingArea ? 'Save Area Name' : 'Create Area'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Table Create / Edit Modal */}
      <Modal
        open={tableModalOpen}
        title={editingTable ? `Edit Table ${editingTable.tableNumber}` : 'Add Table to Area'}
        onClose={() => setTableModalOpen(false)}
      >
        {sections.length === 0 ? (
          <div>
            <div className="k-banner k-banner-warning">
              <span>Create a dining area first (for example Main Hall or Garden).</span>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="k-btn k-btn-primary"
                onClick={() => {
                  setTableModalOpen(false);
                  openCreateArea();
                }}
              >
                + Add Area First
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveTable}>
            <div className="k-field">
              <label className="k-label">Area</label>
              <select className="k-select" required value={tableForm.sectionId} onChange={(e) => setTableForm((p) => ({ ...p, sectionId: e.target.value }))}>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="k-grid k-grid-2">
              <div className="k-field">
                <label className="k-label">Table Number / Name</label>
                <input
                  className="k-input"
                  required
                  placeholder="e.g. T1, 101, Cabin 2"
                  value={tableForm.tableNumber}
                  onChange={(e) => setTableForm((p) => ({ ...p, tableNumber: e.target.value }))}
                />
              </div>
              <div className="k-field">
                <label className="k-label">Number of Chairs</label>
                <input
                  className="k-input"
                  type="number"
                  min={1}
                  max={100}
                  required
                  value={tableForm.capacity}
                  onChange={(e) => setTableForm((p) => ({ ...p, capacity: Number(e.target.value) }))}
                />
              </div>
            </div>
            {editingTable && (
              <div className="k-field">
                <label className="k-label">Table Status</label>
                <select className="k-select" value={tableForm.status} onChange={(e) => setTableForm((p) => ({ ...p, status: e.target.value }))}>
                  <option value="AVAILABLE">AVAILABLE</option>
                  <option value="CLEANING">CLEANING</option>
                  <option value="OCCUPIED">OCCUPIED</option>
                  <option value="RESERVED">RESERVED</option>
                </select>
              </div>
            )}
            <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="k-btn" onClick={() => setTableModalOpen(false)}>Cancel</button>
              <button type="submit" className="k-btn k-btn-primary" disabled={savingTable}>
                {savingTable ? 'Saving...' : editingTable ? 'Save Table Changes' : 'Add Table'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Book Reservation Modal */}
      <Modal open={reserveModalOpen} title="Book Table Reservation" onClose={() => setReserveModalOpen(false)}>
        <form onSubmit={handleCreateReservation}>
          <div className="k-field">
            <label className="k-label">Select Table</label>
            <select className="k-select" required value={reserveForm.tableId} onChange={(e) => setReserveForm({ ...reserveForm, tableId: e.target.value })}>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  Table {t.tableNumber} ({t.sectionName} · {t.capacity} chairs)
                </option>
              ))}
            </select>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Guest Name</label>
              <input className="k-input" required value={reserveForm.customerName} onChange={(e) => setReserveForm({ ...reserveForm, customerName: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">Phone</label>
              <input className="k-input" placeholder="+91..." value={reserveForm.customerPhone} onChange={(e) => setReserveForm({ ...reserveForm, customerPhone: e.target.value })} />
            </div>
          </div>
          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Date</label>
              <input className="k-input" type="date" required value={reserveForm.startDate} onChange={(e) => setReserveForm({ ...reserveForm, startDate: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">From</label>
              <input className="k-input" type="time" required value={reserveForm.startTime} onChange={(e) => setReserveForm({ ...reserveForm, startTime: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">To</label>
              <input className="k-input" type="time" required value={reserveForm.endTime} onChange={(e) => setReserveForm({ ...reserveForm, endTime: e.target.value })} />
            </div>
          </div>
          <div className="k-field">
            <label className="k-label">Party Size</label>
            <input className="k-input" type="number" min={1} max={40} value={reserveForm.guestCount} onChange={(e) => setReserveForm({ ...reserveForm, guestCount: Number(e.target.value) })} />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="k-btn" onClick={() => setReserveModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingReserve}>
              {savingReserve ? 'Booking...' : 'Confirm Reservation'}
            </button>
          </div>
        </form>
      </Modal>

      {/* 3D Table Inspector Modal */}
      <Modal
        open={Boolean(inspectedTable)}
        title={inspectedTable ? `Table ${inspectedTable.tableNumber} (${inspectedTable.sectionName})` : ''}
        onClose={() => setInspectedTable(null)}
        maxWidth={440}
      >
        {inspectedTable && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="k-between">
              <StatusBadge status={inspectedTable.status} />
              <span className="k-badge k-badge-neutral">{inspectedTable.capacity} Chairs</span>
            </div>
            <div className="k-card" style={{ padding: 12, fontSize: 13 }}>
              <div className="k-between"><span>Assigned Waiter</span><strong>{inspectedTable.assignedWaiterName || 'Unassigned'}</strong></div>
              <div className="k-between" style={{ marginTop: 6 }}><span>Current Guests</span><strong>{inspectedTable.guestCount ?? 0}</strong></div>
              <div className="k-between" style={{ marginTop: 6 }}><span>Reservations</span><strong>{inspectedTable.upcomingReservations?.length ?? 0}</strong></div>
            </div>
            <div className="k-row" style={{ gap: 8 }}>
              <button
                type="button"
                className="k-btn"
                style={{ flex: 1 }}
                onClick={() => {
                  const target = inspectedTable;
                  setInspectedTable(null);
                  setQrTable(target);
                }}
              >
                <QrCode size={14} /> Show QR
              </button>
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  const target = inspectedTable;
                  setInspectedTable(null);
                  openEditTable(target);
                }}
              >
                <Edit3 size={14} /> Edit Table
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingArea)}
        title={`Delete Area "${deletingArea?.name ?? ''}"?`}
        message="Only empty dining areas with zero tables can be deleted."
        confirmLabel="Delete Area"
        busy={busyDeleteArea}
        onConfirm={handleDeleteArea}
        onClose={() => setDeletingArea(null)}
      />

      <ConfirmModal
        open={Boolean(deletingTable)}
        title={`Delete Table ${deletingTable?.tableNumber ?? ''}?`}
        message="This will remove the table and cancel any upcoming reservations on it."
        confirmLabel="Delete Table"
        busy={busyDeleteTable}
        onConfirm={handleDeleteTable}
        onClose={() => setDeletingTable(null)}
      />
    </>
  );
}
