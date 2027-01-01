import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, Calendar, Clock, QrCode, RefreshCw } from 'lucide-react';
import type { DiningTableDto, FloorSectionDto, OrderDto } from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { findNextGridIndex, hasOpenModal, isTypingTarget } from '../../core/kbdNav';
import {
  createDefaultReservationSchedule,
  formatReservationSlotPreview,
  toLocalDateString,
  updateReservationEndDate,
  updateReservationEndTime,
  updateReservationStartDate,
  updateReservationStartTime,
  validateReservationSchedule,
  type ReservationScheduleState,
} from '../../core/reservationSchedule';
import { fetchRuntimeCustomerPortalUrl, getCustomerPortalBaseUrl } from '../../core/env';
import { Modal } from '../../core/ui';

export interface TableDraftSummary {
  slotKey: string;
  tableId: string;
  chairNumbers: number[];
  totalMinor: number;
  itemCount: number;
}

export interface MoveKotPayload {
  sourceOrderId: string;
  targetTableId: string;
  lineIds?: string[];
  targetOrderId?: string;
  targetChairNumbers?: number[];
  reason?: string;
}

export function TableViewScreen({
  sections,
  tables,
  orders,
  drafts = [],
  canAddTable,
  onRefresh,
  onSelectBlankTable,
  onSelectActiveOrder,
  onStartDineInNA,
  onStartDelivery,
  onStartPickUp,
  onAddTable,
  onReserveTable,
  onCancelReservation,
  onSeatReservation,
  onClearTable,
  onMoveTableOrOrder,
}: {
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  orders: OrderDto[];
  drafts?: TableDraftSummary[];
  canAddTable: boolean;
  onRefresh: () => Promise<void>;
  onSelectBlankTable: (table: DiningTableDto, chairNumbers?: number[]) => void;
  onSelectActiveOrder: (order: OrderDto, table: DiningTableDto) => void;
  onStartDineInNA?: () => void;
  onStartDelivery: () => void;
  onStartPickUp: () => void;
  onAddTable: (payload: { sectionId: string; tableNumber: string; capacity: number }) => Promise<void>;
  onReserveTable: (
    tableId: string,
    payload: {
      reservationName: string;
      reservationPhone: string;
      reservationTime: string;
      reservationStartDate: string;
      reservationEndDate: string;
      reservationStartTime: string;
      reservationEndTime: string;
      guestCount: number;
    }
  ) => Promise<void>;
  onCancelReservation?: (reservationId: string) => Promise<void>;
  onSeatReservation?: (
    reservationId: string,
    table: DiningTableDto,
    guest?: { customerName?: string; customerPhone?: string; guestCount?: number }
  ) => Promise<void>;
  onClearTable: (tableId: string) => Promise<void>;
  onMoveTableOrOrder: (payload: MoveKotPayload) => Promise<void>;
}) {
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveSourceOrderId, setMoveSourceOrderId] = useState('');
  const [moveScope, setMoveScope] = useState<'FULL' | 'ITEMS'>('FULL');
  const [moveLineIds, setMoveLineIds] = useState<string[]>([]);
  const [moveTargetTableId, setMoveTargetTableId] = useState('');
  const [moveTargetOrderId, setMoveTargetOrderId] = useState('');
  const [moveTargetChairs, setMoveTargetChairs] = useState<number[]>([]);
  const [moveReason, setMoveReason] = useState('Guest shifted table');
  const [moveError, setMoveError] = useState('');
  const [moveBusy, setMoveBusy] = useState(false);
  const [selectedAreaId, setSelectedAreaId] = useState<string>('ALL');
  const [addTableOpen, setAddTableOpen] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [reserveError, setReserveError] = useState('');
  const [reserveBusy, setReserveBusy] = useState(false);
  const [reservedActionTableId, setReservedActionTableId] = useState<string | null>(null);
  const [contactlessOpen, setContactlessOpen] = useState(false);
  const [customerPortalBaseUrl, setCustomerPortalBaseUrl] = useState<string>(() => getCustomerPortalBaseUrl());

  useEffect(() => {
    let alive = true;
    void fetchRuntimeCustomerPortalUrl().then((url) => {
      if (alive && url) setCustomerPortalBaseUrl(url);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [chairPickerTable, setChairPickerTable] = useState<DiningTableDto | null>(null);
  const [pickedChairs, setPickedChairs] = useState<number[]>([]);
  const [kbdTableIdx, setKbdTableIdx] = useState(0);
  const tileRefs = useRef<Array<HTMLDivElement | null>>([]);

  const [newTableForm, setNewTableForm] = useState({
    sectionId: sections[0]?.id ?? '',
    tableNumber: '',
    capacity: 4,
  });
  const [reserveForm, setReserveForm] = useState<
    {
      tableId: string;
      reservationName: string;
      reservationPhone: string;
      guestCount: number;
    } & ReservationScheduleState
  >(() => ({
    tableId: tables.find((t) => t.status === 'AVAILABLE')?.id ?? tables[0]?.id ?? '',
    reservationName: '',
    reservationPhone: '',
    guestCount: 4,
    ...createDefaultReservationSchedule(),
  }));

  const reservedActionTable = useMemo(
    () => (reservedActionTableId ? tables.find((t) => t.id === reservedActionTableId) ?? null : null),
    [reservedActionTableId, tables]
  );

  const openReserveDialog = (preferredTableId?: string) => {
    const targetId =
      preferredTableId ??
      tables.find((t) => t.status === 'AVAILABLE')?.id ??
      tables[0]?.id ??
      '';
    const picked = tables.find((t) => t.id === targetId);
    setReserveForm({
      tableId: targetId,
      reservationName: '',
      reservationPhone: '',
      guestCount: picked?.capacity ?? 4,
      ...createDefaultReservationSchedule(),
    });
    setReserveError('');
    setReserveOpen(true);
  };

  const ordersByTableId = useMemo(() => {
    const map = new Map<string, OrderDto[]>();
    for (const o of orders) {
      if (o.tableId && !['PAID', 'CANCELLED', 'HOLD'].includes(o.status)) {
        const list = map.get(o.tableId) ?? [];
        list.push(o);
        map.set(o.tableId, list);
      }
    }
    return map;
  }, [orders]);

  const draftsByTableId = useMemo(() => {
    const map = new Map<string, TableDraftSummary[]>();
    for (const d of drafts) {
      if (d.tableId && d.itemCount > 0) {
        const list = map.get(d.tableId) ?? [];
        list.push(d);
        map.set(d.tableId, list);
      }
    }
    return map;
  }, [drafts]);

  const groupedSections = useMemo(() => {
    const known = new Map<string, { id: string; name: string; tables: DiningTableDto[] }>();
    for (const s of sections) {
      known.set(s.id, { id: s.id, name: s.name, tables: [] });
    }
    for (const t of tables) {
      const bucket = known.get(t.sectionId);
      if (bucket) {
        bucket.tables.push(t);
      } else {
        const fallbackKey = `__name:${t.sectionName || 'General Area'}`;
        const existing = known.get(fallbackKey) ?? { id: fallbackKey, name: t.sectionName || 'General Area', tables: [] };
        existing.tables.push(t);
        known.set(fallbackKey, existing);
      }
    }
    return Array.from(known.values()).filter((g) => !g.id.startsWith('__name:') || g.tables.length > 0);
  }, [sections, tables]);

  const visibleGroups = useMemo(() => {
    if (selectedAreaId === 'ALL') return groupedSections;
    return groupedSections.filter((g) => g.id === selectedAreaId);
  }, [groupedSections, selectedAreaId]);

  const visibleTables = useMemo(
    () => visibleGroups.flatMap((g) => g.tables),
    [visibleGroups]
  );

  const tableIndexById = useMemo(() => {
    const map = new Map<string, number>();
    visibleTables.forEach((t, idx) => map.set(t.id, idx));
    return map;
  }, [visibleTables]);

  useEffect(() => {
    if (visibleTables.length === 0) {
      setKbdTableIdx(0);
    } else if (kbdTableIdx >= visibleTables.length) {
      setKbdTableIdx(0);
    }
  }, [visibleTables.length, kbdTableIdx]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (hasOpenModal()) return;
      if (isTypingTarget(e.target)) return;

      const key = e.key;
      if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowUp' || key === 'ArrowDown') {
        if (visibleTables.length === 0) return;
        e.preventDefault();
        const dir =
          key === 'ArrowRight' ? 'RIGHT' : key === 'ArrowLeft' ? 'LEFT' : key === 'ArrowUp' ? 'UP' : 'DOWN';
        const nextIdx = findNextGridIndex(tileRefs.current, kbdTableIdx, dir);
        if (nextIdx >= 0) {
          setKbdTableIdx(nextIdx);
          tileRefs.current[nextIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return;
      }

      if (key === 'Enter' || key === ' ') {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag === 'BUTTON' || activeTag === 'A') return;
        const target = visibleTables[kbdTableIdx];
        if (!target) return;
        e.preventDefault();
        void handleTileClick(target);
        return;
      }

      const lower = key.toLowerCase();
      if (lower === 'c') {
        const target = visibleTables[kbdTableIdx];
        if (!target || target.capacity <= 1) return;
        const vs = getVisualState(target);
        const hasFullOrder =
          vs.orders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0) ||
          vs.drafts.some((d) => d.chairNumbers.length === 0);
        const blocked =
          hasFullOrder ||
          (target.status === 'PAID' && vs.orders.length === 0 && vs.drafts.length === 0) ||
          (target.status === 'RESERVED' && vs.orders.length === 0 && vs.drafts.length === 0);
        if (!blocked) {
          e.preventDefault();
          setPickedChairs([]);
          setChairPickerTable(target);
        }
        return;
      }

      if (lower === 'n' && onStartDineInNA) {
        e.preventDefault();
        onStartDineInNA();
        return;
      }
      if (lower === 'd') {
        e.preventDefault();
        onStartDelivery();
        return;
      }
      if (lower === 'p') {
        e.preventDefault();
        onStartPickUp();
        return;
      }
      if (key === '[' || key === ']') {
        if (groupedSections.length === 0) return;
        e.preventDefault();
        const areaIds = ['ALL', ...groupedSections.map((g) => g.id)];
        const curPos = Math.max(0, areaIds.indexOf(selectedAreaId));
        const nextPos =
          key === ']'
            ? (curPos + 1) % areaIds.length
            : (curPos - 1 + areaIds.length) % areaIds.length;
        setSelectedAreaId(areaIds[nextPos]);
        setKbdTableIdx(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const getVisualState = (t: DiningTableDto): { cls: string; label: string; subLabel?: string; orders: OrderDto[]; drafts: TableDraftSummary[] } => {
    const activeOrders = ordersByTableId.get(t.id) ?? [];
    const localDrafts = draftsByTableId.get(t.id) ?? [];
    if (t.status === 'PAID' && activeOrders.length === 0 && localDrafts.length === 0) {
      return { cls: 'paid', label: 'Paid', orders: [], drafts: [] };
    }
    if (t.status === 'RESERVED' && activeOrders.length === 0 && localDrafts.length === 0) {
      const count = t.upcomingReservations?.length ?? 0;
      return {
        cls: 'reserved',
        label: t.upcomingReservations?.[0]?.slotLabel || t.reservationTime || 'Reserved',
        subLabel: count > 1 ? `+${count - 1} more slot${count - 1 > 1 ? 's' : ''}` : undefined,
        orders: [],
        drafts: [],
      };
    }
    if (activeOrders.length > 0 || localDrafts.length > 0) {
      const serverTotal = activeOrders.reduce((s, o) => s + o.totals.totalMinor, 0);
      const draftTotal = localDrafts.reduce((s, d) => s + d.totalMinor, 0);
      const totalMinor = serverTotal + draftTotal;
      const hasFull =
        activeOrders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0) ||
        localDrafts.some((d) => d.chairNumbers.length === 0);

      const occupiedChairs = new Set<number>();
      for (const o of activeOrders) {
        if (!o.chairNumbers || o.chairNumbers.length === 0) {
          for (let c = 1; c <= Math.max(1, t.capacity); c++) occupiedChairs.add(c);
        } else {
          for (const c of o.chairNumbers) occupiedChairs.add(c);
        }
      }
      for (const d of localDrafts) {
        if (d.chairNumbers.length === 0) {
          for (let c = 1; c <= Math.max(1, t.capacity); c++) occupiedChairs.add(c);
        } else {
          for (const c of d.chairNumbers) occupiedChairs.add(c);
        }
      }

      const cls = activeOrders.some((o) => o.status === 'BILLED') || t.status === 'BILL_REQUESTED'
        ? 'printed'
        : activeOrders.some((o) => o.status === 'IN_KITCHEN' || (o.kotCount ?? 0) > 0)
        ? 'kot'
        : 'running';

      const slotKeys = new Set<string>();
      activeOrders.forEach((o) => slotKeys.add((o.chairNumbers ?? []).slice().sort((a, b) => a - b).join(',') || 'FULL'));
      localDrafts.forEach((d) => slotKeys.add(d.chairNumbers.slice().sort((a, b) => a - b).join(',') || 'FULL'));

      const subLabel = hasFull
        ? activeOrders.length === 0
          ? 'Draft (Full)'
          : 'Full Table'
        : `${slotKeys.size} Bill${slotKeys.size > 1 ? 's' : ''} · ${occupiedChairs.size}/${t.capacity} Ch`;
      return { cls, label: formatMoneyMinor(totalMinor), subLabel, orders: activeOrders, drafts: localDrafts };
    }
    if (t.status === 'OCCUPIED') return { cls: 'running', label: 'Running', orders: [], drafts: [] };
    return { cls: '', label: `${t.capacity} ${t.capacity === 1 ? 'Chair' : 'Chairs'}`, orders: [], drafts: [] };
  };

  const movableOrders = useMemo(
    () => orders.filter((o) => !['PAID', 'CANCELLED', 'HOLD', 'DRAFT'].includes(o.status)),
    [orders]
  );

  const openMoveDialog = (preferredSourceOrderId?: string) => {
    const firstOrd =
      (preferredSourceOrderId ? movableOrders.find((o) => o.id === preferredSourceOrderId) : null) ??
      movableOrders[0] ??
      null;
    const firstTarget =
      tables.find((t) => t.id !== firstOrd?.tableId && t.status === 'AVAILABLE' && (ordersByTableId.get(t.id) ?? []).length === 0) ??
      tables.find((t) => t.id !== firstOrd?.tableId) ??
      tables[0];
    setMoveSourceOrderId(firstOrd?.id ?? '');
    setMoveScope('FULL');
    setMoveLineIds(firstOrd?.items.map((i) => i.lineId) ?? []);
    setMoveTargetTableId(firstTarget?.id ?? '');
    setMoveTargetOrderId('');
    setMoveTargetChairs([]);
    setMoveReason('Guest shifted table');
    setMoveError('');
    setMoveModalOpen(true);
  };

  const handleTileClick = async (t: DiningTableDto) => {
    const state = getVisualState(t);

    if (t.status === 'PAID' && state.orders.length === 0 && state.drafts.length === 0) {
      await onClearTable(t.id);
      return;
    }
    if (t.status === 'RESERVED' && state.orders.length === 0 && state.drafts.length === 0) {
      setReservedActionTableId(t.id);
      return;
    }
    const isChairSplit =
      state.orders.some((o) => Boolean(o.chairNumbers && o.chairNumbers.length > 0)) ||
      state.drafts.some((d) => d.chairNumbers.length > 0);
    if (state.orders.length === 0 && !isChairSplit) {
      onSelectBlankTable(t, []);
      return;
    }
    if (state.orders.length === 1 && !isChairSplit) {
      onSelectActiveOrder(state.orders[0], t);
      return;
    }
    setPickedChairs([]);
    setChairPickerTable(t);
  };

  return (
    <div className="pp-table-screen">
      <div className="pp-table-subbar">
        <strong style={{ fontSize: 15 }}>Table View</strong>
        <div className="k-row">
          <button type="button" className="pp-icon-btn" title="Refresh Tables" onClick={() => void onRefresh()}>
            <RefreshCw size={16} />
          </button>
          {onStartDineInNA && (
            <button type="button" className="pp-btn-red" onClick={onStartDineInNA}>Dine In (NA)</button>
          )}
          <button type="button" className="pp-btn-red" onClick={onStartDelivery}>Delivery</button>
          <button type="button" className="pp-btn-red" onClick={onStartPickUp}>Pick Up</button>
          {canAddTable && (
            <button
              type="button"
              className="pp-btn-red"
              onClick={() => {
                const defaultSection =
                  selectedAreaId !== 'ALL' && sections.some((s) => s.id === selectedAreaId)
                    ? selectedAreaId
                    : sections[0]?.id ?? '';
                setNewTableForm({ sectionId: defaultSection, tableNumber: '', capacity: 4 });
                setAddTableOpen(true);
              }}
            >
              + Add Table
            </button>
          )}
        </div>
      </div>

      <div className="pp-table-legend-bar">
        <div className="k-row">
          <button
            type="button"
            className="pp-btn-red"
            onClick={() => openReserveDialog()}
          >
            <Calendar size={14} /> + Table Reservation
          </button>
          <button type="button" className="pp-btn-red" onClick={() => setContactlessOpen(true)}>
            <QrCode size={14} /> + Contactless
          </button>
        </div>

        <div className="pp-legend-list">
          <button
            type="button"
            className="pp-btn-outline"
            style={{ padding: '5px 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
            onClick={() => openMoveDialog()}
          >
            <ArrowRightLeft size={13} /> Move KOT / Items
          </button>
          <span className="pp-legend-item"><span className="pp-dot" style={{ background: '#f4f5f7' }} /> Blank Table</span>
          <span className="pp-legend-item"><span className="pp-dot" style={{ background: '#93c5fd' }} /> Running Table</span>
          <span className="pp-legend-item"><span className="pp-dot" style={{ background: '#4ade80' }} /> Printed Table</span>
          <span className="pp-legend-item"><span className="pp-dot" style={{ background: '#fdba74' }} /> Paid Table</span>
          <span className="pp-legend-item"><span className="pp-dot" style={{ background: '#fde047' }} /> Running KOT Table</span>
        </div>
      </div>

      {groupedSections.length > 0 && (
        <div className="k-row" style={{ gap: 8, marginBottom: 12 }}>
          <button
            type="button"
            className={selectedAreaId === 'ALL' ? 'pp-btn-red' : 'pp-btn-outline'}
            style={{ padding: '5px 12px', fontSize: 12 }}
            onClick={() => setSelectedAreaId('ALL')}
          >
            All Areas ({tables.length})
          </button>
          {groupedSections.map((group) => (
            <button
              key={group.id}
              type="button"
              className={selectedAreaId === group.id ? 'pp-btn-red' : 'pp-btn-outline'}
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => setSelectedAreaId(group.id)}
            >
              {group.name} ({group.tables.length})
            </button>
          ))}
        </div>
      )}

      {visibleGroups.map((group) => (
        <div key={group.id}>
          <div className="pp-floor-title">
            {group.name} ({group.tables.length})
          </div>
          {group.tables.length === 0 ? (
            <div className="k-muted" style={{ padding: '6px 0 12px' }}>
              No tables added in {group.name} yet.
            </div>
          ) : (
            <div className="pp-table-grid">
              {group.tables.map((t) => {
                const vs = getVisualState(t);
                const flatIdx = tableIndexById.get(t.id) ?? -1;
                const isKbdSelected = flatIdx >= 0 && flatIdx === kbdTableIdx;
                const hasFullOrder =
                  vs.orders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0) ||
                  vs.drafts.some((d) => d.chairNumbers.length === 0);
                const showChairBtn =
                  t.capacity > 1 &&
                  !hasFullOrder &&
                  !(t.status === 'PAID' && vs.orders.length === 0 && vs.drafts.length === 0) &&
                  !(t.status === 'RESERVED' && vs.orders.length === 0 && vs.drafts.length === 0);
                return (
                  <div
                    key={t.id}
                    ref={(el) => {
                      if (flatIdx >= 0) tileRefs.current[flatIdx] = el;
                    }}
                    className={`pp-table-tile ${vs.cls}${isKbdSelected ? ' kbd-active' : ''}`}
                    title={t.reservationName ? `Reserved: ${t.reservationName}` : `Table ${t.tableNumber}`}
                  >
                    <button
                      type="button"
                      className="pp-table-tile-main"
                      onFocus={() => {
                        if (flatIdx >= 0) setKbdTableIdx(flatIdx);
                      }}
                      onClick={() => void handleTileClick(t)}
                    >
                      <strong style={{ fontSize: 14 }}>{t.tableNumber}</strong>
                      <span style={{ fontSize: 11, marginTop: 3, opacity: 0.9 }}>{vs.label}</span>
                      {vs.subLabel && (
                        <span style={{ fontSize: 9.5, marginTop: 2, fontWeight: 700, opacity: 0.85 }}>{vs.subLabel}</span>
                      )}
                      {t.status === 'PAID' && vs.orders.length === 0 && (
                        <span style={{ fontSize: 10, marginTop: 2, fontWeight: 700 }}>Tap to Clear</span>
                      )}
                    </button>
                    {showChairBtn && (
                      <button
                        type="button"
                        className="pp-table-chairs-btn"
                        title={`Select chairs on Table ${t.tableNumber}`}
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
          )}
        </div>
      ))}

      <Modal open={addTableOpen} title="Add Table to Area" onClose={() => setAddTableOpen(false)}>
        {sections.length === 0 ? (
          <div className="k-banner k-banner-warning" style={{ marginBottom: 0 }}>
            No dining areas configured yet. Ask Hotel Admin to add an area first (e.g. First Floor, Second Room).
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onAddTable(newTableForm);
              setAddTableOpen(false);
            }}
          >
            <div className="k-field">
              <label className="k-label">1. Select Area</label>
              <select
                className="k-select"
                required
                value={newTableForm.sectionId}
                onChange={(e) => setNewTableForm({ ...newTableForm, sectionId: e.target.value })}
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="k-grid k-grid-2">
              <div className="k-field">
                <label className="k-label">2. Table Number / Name</label>
                <input
                  className="k-input"
                  required
                  placeholder="e.g. 21 or Hall 2"
                  value={newTableForm.tableNumber}
                  onChange={(e) => setNewTableForm({ ...newTableForm, tableNumber: e.target.value })}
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
                  value={newTableForm.capacity}
                  onChange={(e) => setNewTableForm({ ...newTableForm, capacity: Number(e.target.value) })}
                />
              </div>
            </div>
            <button type="submit" className="pp-btn-red" disabled={!newTableForm.sectionId}>
              Create Table
            </button>
          </form>
        )}
      </Modal>

      <Modal
        open={reserveOpen}
        title="Table Reservation (Date & Time Slot)"
        onClose={() => {
          if (!reserveBusy) setReserveOpen(false);
        }}
      >
        {(() => {
          const pickedTable = tables.find((t) => t.id === reserveForm.tableId);
          const existingSlots = pickedTable?.upcomingReservations ?? [];
          const todayStr = toLocalDateString(new Date());
          const slotPreview = formatReservationSlotPreview(reserveForm);
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReserveError('');
                const validationErr = validateReservationSchedule(reserveForm);
                if (validationErr) {
                  setReserveError(validationErr);
                  return;
                }
                setReserveBusy(true);
                try {
                  await onReserveTable(reserveForm.tableId, {
                    reservationName: reserveForm.reservationName,
                    reservationPhone: reserveForm.reservationPhone,
                    reservationTime: slotPreview || `${reserveForm.startTime}–${reserveForm.endTime}`,
                    reservationStartDate: reserveForm.startDate,
                    reservationEndDate: reserveForm.endDate,
                    reservationStartTime: reserveForm.startTime,
                    reservationEndTime: reserveForm.endTime,
                    guestCount: reserveForm.guestCount,
                  });
                  setReserveOpen(false);
                } catch (err) {
                  setReserveError(err instanceof Error ? err.message : 'Unable to reserve selected date/time slot.');
                } finally {
                  setReserveBusy(false);
                }
              }}
            >
              {reserveError && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 12, color: '#991b1b', background: '#fef2f2', borderColor: '#fecaca' }}>
                  {reserveError}
                </div>
              )}

              <div className="k-field">
                <label className="k-label">Select Table</label>
                <select
                  className="k-select"
                  value={reserveForm.tableId}
                  onChange={(e) => {
                    const nextTbl = tables.find((t) => t.id === e.target.value);
                    setReserveError('');
                    setReserveForm({
                      ...reserveForm,
                      tableId: e.target.value,
                      guestCount: nextTbl?.capacity ?? reserveForm.guestCount,
                    });
                  }}
                >
                  {tables.map((t) => {
                    const resCount = t.upcomingReservations?.length ?? 0;
                    const suffix = resCount > 0 ? `${resCount} booked slot${resCount > 1 ? 's' : ''}` : t.status;
                    return (
                      <option key={t.id} value={t.id}>
                        Table {t.tableNumber} ({t.sectionName} · {t.capacity} Ch · {suffix})
                      </option>
                    );
                  })}
                </select>
              </div>

              {existingSlots.length > 0 && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 12, fontSize: 12 }}>
                  <strong>Already Reserved on Table {pickedTable?.tableNumber}:</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 4 }}>
                    {existingSlots.map((slot) => (
                      <span key={slot.id}>• {slot.slotLabel} — {slot.customerName}</span>
                    ))}
                  </div>
                  <div style={{ marginTop: 4, opacity: 0.85 }}>Pick any other free date or non-overlapping time slot below.</div>
                </div>
              )}

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Guest Name</label>
                  <input
                    className="k-input"
                    required
                    value={reserveForm.reservationName}
                    onChange={(e) => setReserveForm({ ...reserveForm, reservationName: e.target.value })}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">Phone</label>
                  <input
                    className="k-input"
                    value={reserveForm.reservationPhone}
                    onChange={(e) => setReserveForm({ ...reserveForm, reservationPhone: e.target.value })}
                  />
                </div>
              </div>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Start Date (कधी पासून)</label>
                  <input
                    className="k-input"
                    type="date"
                    min={todayStr}
                    required
                    value={reserveForm.startDate}
                    onChange={(e) => {
                      setReserveError('');
                      setReserveForm((prev) => ({
                        ...prev,
                        ...updateReservationStartDate(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">End Date (कधी पर्यंत)</label>
                  <input
                    className="k-input"
                    type="date"
                    min={reserveForm.startDate || todayStr}
                    required
                    value={reserveForm.endDate}
                    onChange={(e) => {
                      setReserveError('');
                      setReserveForm((prev) => ({
                        ...prev,
                        ...updateReservationEndDate(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Start Time</label>
                  <input
                    className="k-input"
                    type="time"
                    required
                    value={reserveForm.startTime}
                    onChange={(e) => {
                      setReserveError('');
                      setReserveForm((prev) => ({
                        ...prev,
                        ...updateReservationStartTime(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label">End Time (Auto +1 hr, editable)</label>
                  <input
                    className="k-input"
                    type="time"
                    required
                    value={reserveForm.endTime}
                    onChange={(e) => {
                      setReserveError('');
                      setReserveForm((prev) => ({
                        ...prev,
                        ...updateReservationEndTime(prev, e.target.value),
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="k-grid k-grid-2" style={{ alignItems: 'end' }}>
                <div className="k-field">
                  <label className="k-label">Pax / Guests</label>
                  <input
                    className="k-input"
                    type="number"
                    min={1}
                    max={pickedTable?.capacity || 100}
                    value={reserveForm.guestCount}
                    onChange={(e) => setReserveForm({ ...reserveForm, guestCount: Number(e.target.value) })}
                  />
                </div>
                {slotPreview && (
                  <div className="k-field">
                    <div style={{ padding: '8px 10px', borderRadius: 6, background: '#f5f3ff', color: '#5b21b6', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Clock size={14} /> {slotPreview}
                    </div>
                  </div>
                )}
              </div>

              <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="button" className="pp-btn-outline" disabled={reserveBusy} onClick={() => setReserveOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="pp-btn-red" disabled={reserveBusy}>
                  {reserveBusy ? 'Reserving...' : 'Confirm Reservation'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      <Modal
        open={Boolean(reservedActionTable)}
        title={`Reserved Table ${reservedActionTable?.tableNumber ?? ''}`}
        onClose={() => setReservedActionTableId(null)}
      >
        {reservedActionTable && (() => {
          const slots = reservedActionTable.upcomingReservations ?? [];
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {slots.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                  {slots.map((r) => (
                    <div
                      key={r.id}
                      style={{
                        border: '1px solid #ddd6fe',
                        background: '#faf5ff',
                        borderRadius: 8,
                        padding: 10,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div className="k-between" style={{ fontSize: 13 }}>
                        <strong>{r.customerName}</strong>
                        <span style={{ color: '#6d28d9', fontWeight: 700, fontSize: 12 }}>{r.slotLabel}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#4b5563' }}>
                        {r.customerPhone ? `Phone: ${r.customerPhone} · ` : ''}
                        Guests: {r.guestCount ?? reservedActionTable.capacity}
                      </div>
                      <div className="k-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="pp-btn-outline"
                          style={{ padding: '4px 10px', fontSize: 11.5 }}
                          onClick={async () => {
                            if (onCancelReservation) {
                              await onCancelReservation(r.id);
                            } else {
                              await onClearTable(reservedActionTable.id);
                              setReservedActionTableId(null);
                            }
                          }}
                        >
                          Cancel Slot
                        </button>
                        <button
                          type="button"
                          className="pp-btn-red"
                          style={{ padding: '4px 10px', fontSize: 11.5 }}
                          onClick={async () => {
                            const tbl = reservedActionTable;
                            setReservedActionTableId(null);
                            if (onSeatReservation) {
                              await onSeatReservation(r.id, tbl, {
                                customerName: r.customerName,
                                customerPhone: r.customerPhone,
                                guestCount: r.guestCount,
                              });
                            } else {
                              onSelectBlankTable(tbl, []);
                            }
                          }}
                        >
                          Seat &amp; Take Order
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>
                  <div><strong>Guest:</strong> {reservedActionTable.reservationName || 'Reserved Guest'}</div>
                  {reservedActionTable.reservationPhone && (
                    <div><strong>Phone:</strong> {reservedActionTable.reservationPhone}</div>
                  )}
                  {reservedActionTable.reservationTime && (
                    <div><strong>Slot:</strong> {reservedActionTable.reservationTime}</div>
                  )}
                  <div><strong>Chairs / Pax:</strong> {reservedActionTable.guestCount ?? reservedActionTable.capacity}</div>
                </div>
              )}

              <div className="k-between" style={{ paddingTop: 10, borderTop: '1px solid #e5e7eb', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  className="pp-btn-outline"
                  onClick={() => {
                    const tid = reservedActionTable.id;
                    setReservedActionTableId(null);
                    openReserveDialog(tid);
                  }}
                >
                  <Calendar size={13} /> + Book Another Time / Date
                </button>
                <div className="k-row" style={{ gap: 6 }}>
                  {slots.length === 0 && (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      onClick={async () => {
                        const tid = reservedActionTable.id;
                        setReservedActionTableId(null);
                        await onClearTable(tid);
                      }}
                    >
                      Cancel Reservation
                    </button>
                  )}
                  <button
                    type="button"
                    className="pp-btn-dark"
                    onClick={() => {
                      const tbl = reservedActionTable;
                      setReservedActionTableId(null);
                      onSelectBlankTable(tbl, []);
                    }}
                  >
                    Walk-in Order Now
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={Boolean(chairPickerTable)}
        title={`Table ${chairPickerTable?.tableNumber ?? ''} — Chairs & Active Bills`}
        onClose={() => setChairPickerTable(null)}
      >
        {chairPickerTable && (() => {
          const tbl = chairPickerTable;
          const activeOrders = ordersByTableId.get(tbl.id) ?? [];
          const localDrafts = (draftsByTableId.get(tbl.id) ?? []).filter((d) => {
            const dKey = d.chairNumbers.slice().sort((a, b) => a - b).join(',');
            return !activeOrders.some((o) => (o.chairNumbers ?? []).slice().sort((a, b) => a - b).join(',') === dKey);
          });
          const hasFullTableOrder =
            activeOrders.some((o) => !o.chairNumbers || o.chairNumbers.length === 0) ||
            localDrafts.some((d) => d.chairNumbers.length === 0);
          const occupiedChairLabelMap = new Map<number, string>();
          for (const o of activeOrders) {
            const amt = formatMoneyMinor(o.totals.totalMinor);
            if (!o.chairNumbers || o.chairNumbers.length === 0) {
              for (let c = 1; c <= tbl.capacity; c++) occupiedChairLabelMap.set(c, amt);
            } else {
              for (const c of o.chairNumbers) occupiedChairLabelMap.set(c, amt);
            }
          }
          for (const d of localDrafts) {
            const amt = `Draft ${formatMoneyMinor(d.totalMinor)}`;
            if (d.chairNumbers.length === 0) {
              for (let c = 1; c <= tbl.capacity; c++) occupiedChairLabelMap.set(c, amt);
            } else {
              for (const c of d.chairNumbers) occupiedChairLabelMap.set(c, amt);
            }
          }
          const freeChairCount = Array.from({ length: tbl.capacity }, (_, i) => i + 1)
            .filter((c) => !occupiedChairLabelMap.has(c)).length;

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="k-between" style={{ fontSize: 13, color: '#4b5563' }}>
                <span>Area: <strong>{tbl.sectionName}</strong></span>
                <span>{freeChairCount}/{tbl.capacity} Chairs Free</span>
              </div>

              {activeOrders.length === 0 && localDrafts.length === 0 && (
                <button
                  type="button"
                  className="pp-btn-red"
                  style={{ width: '100%', padding: '10px 14px', justifyContent: 'center' }}
                  onClick={() => {
                    setChairPickerTable(null);
                    onSelectBlankTable(tbl, []);
                  }}
                >
                  Full Table ({tbl.capacity} Chairs) — Start Order
                </button>
              )}

              {(activeOrders.length > 0 || localDrafts.length > 0) && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: '#111827' }}>
                    Running Bills on Table {tbl.tableNumber}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {activeOrders.map((o) => {
                      const seatTag = o.chairNumbers && o.chairNumbers.length > 0
                        ? o.chairNumbers.map((c) => `C${c}`).join(', ')
                        : 'Full Table';
                      return (
                        <div
                          key={o.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            border: '1px solid #e5e7eb',
                            borderRadius: 6,
                            background: '#f9fafb',
                          }}
                        >
                          <div style={{ fontSize: 12.5 }}>
                            <strong>{seatTag}</strong> · <span className="k-mono">{o.orderNumber}</span>
                            <div style={{ fontSize: 11, color: '#6b7280' }}>
                              {o.status} · {formatMoneyMinor(o.totals.totalMinor)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="pp-btn-dark"
                            style={{ padding: '5px 10px', fontSize: 11.5 }}
                            onClick={() => {
                              setChairPickerTable(null);
                              onSelectActiveOrder(o, tbl);
                            }}
                          >
                            Open / Bill
                          </button>
                        </div>
                      );
                    })}
                    {localDrafts.map((d) => {
                      const seatTag = d.chairNumbers.length > 0
                        ? d.chairNumbers.map((c) => `C${c}`).join(', ')
                        : 'Full Table';
                      return (
                        <div
                          key={d.slotKey}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            border: '1px solid #93c5fd',
                            borderRadius: 6,
                            background: '#eff6ff',
                          }}
                        >
                          <div style={{ fontSize: 12.5 }}>
                            <strong>{seatTag}</strong> · Unsaved Cart
                            <div style={{ fontSize: 11, color: '#1e40af' }}>
                              {d.itemCount} item(s) · {formatMoneyMinor(d.totalMinor)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="pp-btn-red"
                            style={{ padding: '5px 10px', fontSize: 11.5 }}
                            onClick={() => {
                              setChairPickerTable(null);
                              onSelectBlankTable(tbl, d.chairNumbers);
                            }}
                          >
                            Resume Draft
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!hasFullTableOrder && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: '#111827' }}>
                    Or Select Free Chair(s) for Another Customer
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8 }}>
                    {Array.from({ length: tbl.capacity }, (_, i) => i + 1).map((chairNum) => {
                      const busyLabel = occupiedChairLabelMap.get(chairNum);
                      const checked = pickedChairs.includes(chairNum);
                      return (
                        <button
                          key={chairNum}
                          type="button"
                          disabled={Boolean(busyLabel)}
                          onClick={() =>
                            setPickedChairs((prev) =>
                              prev.includes(chairNum)
                                ? prev.filter((c) => c !== chairNum)
                                : [...prev, chairNum].sort((a, b) => a - b)
                            )
                          }
                          style={{
                            padding: '9px 10px',
                            borderRadius: 6,
                            border: busyLabel
                              ? '1px solid #fde047'
                              : checked
                              ? '1.5px solid #d92b2b'
                              : '1px solid #d1d5db',
                            background: busyLabel ? '#fef9c3' : checked ? '#fff5f5' : '#ffffff',
                            color: busyLabel ? '#854d0e' : checked ? '#b91c1c' : '#1f2937',
                            cursor: busyLabel ? 'not-allowed' : 'pointer',
                            textAlign: 'left',
                            fontWeight: 600,
                            fontSize: 12.5,
                          }}
                        >
                          <div>{checked ? '✓ ' : ''}Chair {chairNum}</div>
                          <div style={{ fontSize: 10.5, fontWeight: 500, marginTop: 2 }}>
                            {busyLabel ?? (checked ? 'Selected' : 'Free')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {pickedChairs.length > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
                      <button
                        type="button"
                        className="pp-btn-red"
                        onClick={() => {
                          const chosen = [...pickedChairs];
                          setChairPickerTable(null);
                          onSelectBlankTable(tbl, chosen);
                        }}
                      >
                        Start Order ({pickedChairs.map((c) => `C${c}`).join(', ')})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <Modal open={contactlessOpen} title="Contactless QR Ordering" onClose={() => setContactlessOpen(false)}>
        <div style={{ lineHeight: 1.6, fontSize: 13.5 }}>
          <p style={{ marginTop: 0 }}>
            Print each table QR from <strong>Hotel Admin → Tables & Floors → Table QR</strong>, place it on the table, then guests scan to open the Customer Portal seated at that table.
            Call Waiter notifies staff with that table number.
          </p>
          <div className="k-mono" style={{ padding: 10, background: '#f3f4f6', borderRadius: 4, wordBreak: 'break-all' }}>
            Customer Portal: {customerPortalBaseUrl}/home?table=TABLE_ID
          </div>
        </div>
      </Modal>

      <Modal
        open={moveModalOpen}
        title="Move KOT / Items Across Tables"
        onClose={() => {
          if (!moveBusy) setMoveModalOpen(false);
        }}
      >
        {movableOrders.length === 0 ? (
          <div className="k-banner k-banner-warning" style={{ marginBottom: 0 }}>
            No active running tables or KOT orders found to move right now. Start a table KOT/order first.
          </div>
        ) : (() => {
          const sourceOrder = movableOrders.find((o) => o.id === moveSourceOrderId) ?? movableOrders[0];
          const targetTable = tables.find((t) => t.id === moveTargetTableId) ?? tables[0];
          const targetActiveOrders = targetTable
            ? (ordersByTableId.get(targetTable.id) ?? []).filter((o) => o.id !== sourceOrder.id && o.status !== 'BILLED')
            : [];
          const occupiedTargetChairs = new Set<number>();
          let targetHasFullOrder = false;
          for (const o of targetActiveOrders) {
            if (!o.chairNumbers || o.chairNumbers.length === 0) {
              targetHasFullOrder = true;
            } else {
              o.chairNumbers.forEach((c) => occupiedTargetChairs.add(c));
            }
          }
          const canSplitItems = sourceOrder.status !== 'BILLED' && sourceOrder.items.length > 0;
          const canChooseTargetChairs = Boolean(targetTable && targetTable.capacity > 1 && !targetHasFullOrder && !moveTargetOrderId);

          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!sourceOrder || !targetTable) return;
                setMoveError('');
                if (moveScope === 'ITEMS' && moveLineIds.length === 0) {
                  setMoveError('Select at least one item to move.');
                  return;
                }
                if (
                  sourceOrder.tableId === targetTable.id &&
                  !moveTargetOrderId &&
                  moveTargetChairs.length === 0
                ) {
                  setMoveError('Choose a different destination table or specific chair(s).');
                  return;
                }
                setMoveBusy(true);
                try {
                  const shouldUseMoveItems = moveScope === 'ITEMS' || Boolean(moveTargetOrderId);
                  await onMoveTableOrOrder({
                    sourceOrderId: sourceOrder.id,
                    targetTableId: targetTable.id,
                    lineIds: shouldUseMoveItems
                      ? moveScope === 'ITEMS'
                        ? moveLineIds
                        : sourceOrder.items.map((i) => i.lineId)
                      : undefined,
                    targetOrderId: moveTargetOrderId || undefined,
                    targetChairNumbers: !moveTargetOrderId && moveTargetChairs.length > 0 ? moveTargetChairs : undefined,
                    reason: moveReason.trim() || 'POS Move KOT / Items',
                  });
                  setMoveModalOpen(false);
                } catch (err) {
                  setMoveError(err instanceof Error ? err.message : 'Unable to move KOT / items.');
                } finally {
                  setMoveBusy(false);
                }
              }}
            >
              {moveError && (
                <div className="k-banner k-banner-warning" style={{ marginBottom: 12, color: '#991b1b', background: '#fef2f2', borderColor: '#fecaca' }}>
                  {moveError}
                </div>
              )}

              <div className="k-field">
                <label className="k-label">1. Source Running Order / Table</label>
                <select
                  className="k-select"
                  value={sourceOrder.id}
                  onChange={(e) => {
                    const nextOrd = movableOrders.find((o) => o.id === e.target.value);
                    setMoveSourceOrderId(e.target.value);
                    setMoveLineIds(nextOrd?.items.map((i) => i.lineId) ?? []);
                    setMoveError('');
                    if (nextOrd?.status === 'BILLED') setMoveScope('FULL');
                    if (nextOrd && nextOrd.tableId === moveTargetTableId) {
                      const alt = tables.find((t) => t.id !== nextOrd.tableId && t.status === 'AVAILABLE')
                        ?? tables.find((t) => t.id !== nextOrd.tableId);
                      if (alt) setMoveTargetTableId(alt.id);
                    }
                  }}
                >
                  {movableOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      Table {o.tableNumber || 'NA'} · {o.orderNumber} · {formatMoneyMinor(o.totals.totalMinor)} ({o.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="k-field">
                <label className="k-label">2. What to Move</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className={moveScope === 'FULL' ? 'pp-btn-red' : 'pp-btn-outline'}
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => setMoveScope('FULL')}
                  >
                    Full KOT / Order ({sourceOrder.items.length} items)
                  </button>
                  <button
                    type="button"
                    className={moveScope === 'ITEMS' ? 'pp-btn-red' : 'pp-btn-outline'}
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={!canSplitItems}
                    title={canSplitItems ? 'Pick specific items to shift/merge' : 'Billed orders move as a whole'}
                    onClick={() => {
                      setMoveScope('ITEMS');
                      if (moveLineIds.length === 0) {
                        setMoveLineIds(sourceOrder.items.slice(0, 1).map((i) => i.lineId));
                      }
                    }}
                  >
                    Selected Items Only
                  </button>
                </div>
              </div>

              {moveScope === 'ITEMS' && (
                <div className="k-field">
                  <label className="k-label">Pick Items to Move</label>
                  <div style={{ border: '1px solid #e5e7eb', borderRadius: 6, maxHeight: 165, overflowY: 'auto', padding: 6 }}>
                    {sourceOrder.items.map((item) => {
                      const checked = moveLineIds.includes(item.lineId);
                      return (
                        <label
                          key={item.lineId}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 4,
                            background: checked ? '#fef2f2' : 'transparent',
                            cursor: 'pointer',
                            fontSize: 12.5,
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setMoveLineIds((prev) => [...prev, item.lineId]);
                                } else {
                                  setMoveLineIds((prev) => prev.filter((id) => id !== item.lineId));
                                }
                              }}
                            />
                            <span>
                              <strong>{item.quantity} ×</strong> {item.nameSnapshot}
                              {item.variantName ? ` (${item.variantName})` : ''}
                            </span>
                          </span>
                          <strong>{formatMoneyMinor((item.unitPriceMinor + item.modifierTotalMinor) * item.quantity)}</strong>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="k-field">
                <label className="k-label">3. Target Table</label>
                <select
                  className="k-select"
                  value={targetTable?.id ?? ''}
                  onChange={(e) => {
                    const tid = e.target.value;
                    setMoveTargetTableId(tid);
                    setMoveTargetChairs([]);
                    setMoveError('');
                    const nextActives = (ordersByTableId.get(tid) ?? []).filter((o) => o.id !== sourceOrder.id && o.status !== 'BILLED');
                    if (moveScope === 'ITEMS' && nextActives.length > 0) {
                      setMoveTargetOrderId(nextActives[0].id);
                    } else {
                      setMoveTargetOrderId('');
                    }
                  }}
                >
                  {tables.map((t) => {
                    const activeCount = (ordersByTableId.get(t.id) ?? []).filter((o) => o.id !== sourceOrder.id).length;
                    const tag =
                      t.id === sourceOrder.tableId
                        ? 'Current'
                        : activeCount > 0
                        ? `Occupied · ${activeCount} bill`
                        : t.status === 'RESERVED'
                        ? 'Reserved'
                        : 'Available';
                    return (
                      <option key={t.id} value={t.id}>
                        Table {t.tableNumber} ({t.sectionName} · {t.capacity} Ch · {tag})
                      </option>
                    );
                  })}
                </select>
              </div>

              {targetActiveOrders.length > 0 && sourceOrder.status !== 'BILLED' && (
                <div className="k-field">
                  <label className="k-label">Target Table Action</label>
                  <select
                    className="k-select"
                    value={moveTargetOrderId}
                    onChange={(e) => setMoveTargetOrderId(e.target.value)}
                  >
                    {!targetHasFullOrder && (
                      <option value="">Create Separate Bill on Free Chair(s)</option>
                    )}
                    {targetActiveOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        Merge into {o.orderNumber} ({o.tableNumber || 'Table'} · {formatMoneyMinor(o.totals.totalMinor)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canChooseTargetChairs && targetTable && (
                <div className="k-field">
                  <label className="k-label">Seat Selection on Table {targetTable.tableNumber} (optional — empty = Full Table)</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {Array.from({ length: targetTable.capacity }, (_, i) => i + 1).map((ch) => {
                      const taken = occupiedTargetChairs.has(ch);
                      const picked = moveTargetChairs.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          disabled={taken}
                          onClick={() =>
                            setMoveTargetChairs((prev) =>
                              prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch].sort((a, b) => a - b)
                            )
                          }
                          style={{
                            padding: '5px 10px',
                            borderRadius: 5,
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: taken ? 'not-allowed' : 'pointer',
                            border: picked ? '1.5px solid #d92b2b' : '1px solid #d1d5db',
                            background: taken ? '#fef9c3' : picked ? '#fef2f2' : '#ffffff',
                            color: taken ? '#854d0e' : picked ? '#b91c1c' : '#374151',
                          }}
                        >
                          {picked ? '✓ ' : ''}C{ch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="k-field">
                <label className="k-label">Note / Reason</label>
                <input
                  className="k-input"
                  value={moveReason}
                  onChange={(e) => setMoveReason(e.target.value)}
                  placeholder="Guest shifted table"
                />
              </div>

              <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
                <button
                  type="button"
                  className="pp-btn-outline"
                  disabled={moveBusy}
                  onClick={() => setMoveModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="pp-btn-red" disabled={moveBusy || !targetTable}>
                  {moveBusy ? 'Moving...' : 'Confirm Move'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
}
