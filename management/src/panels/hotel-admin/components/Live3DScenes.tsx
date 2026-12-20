import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Bike,
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  Flame,
  Layers,
  PauseCircle,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { formatElapsedSeconds, formatMoneyMinor } from '../../../core/permissions';
import type {
  ApprovalRequestDto,
  DiningTableDto,
  FloorSectionDto,
  InvoiceDto,
  KitchenStationDto,
  KitchenTicketDto,
  OrderDto,
  PaymentDto,
  WaiterCallDto,
} from '../../../core/contracts';

export type CameraMode = 'iso' | 'front' | 'top';

export function Live3DStageShell({
  title,
  subtitle,
  summaryText,
  summaryAlert = false,
  legend,
  children,
}: {
  title: string;
  subtitle: string;
  summaryText: string;
  summaryAlert?: boolean;
  legend?: React.ReactNode;
  children: (cam: CameraMode) => React.ReactNode;
}) {
  const [cam, setCam] = useState<CameraMode>('top');
  const [collapsed, setCollapsed] = useState(false);
  const [tilt, setTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cam === 'top' || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({
      x: Number((nx * 8).toFixed(2)),
      y: Number((-ny * 6).toFixed(2)),
    });
  };

  return (
    <section className="k3d-shell" aria-label={title}>
      <div className="k3d-toolbar">
        <div>
          <div className="k3d-title-wrap">
            <span className="k3d-live-pill">
              <span className="k-live-dot" aria-hidden="true" />
              Live 3D View
            </span>
            <strong style={{ fontSize: 15.5, letterSpacing: '-0.01em', color: 'var(--text)' }}>{title}</strong>
          </div>
          <div className="k-muted" style={{ marginTop: 3 }}>{subtitle}</div>
        </div>

        <div className="k-row" style={{ gap: 8 }}>
          {!collapsed && (
            <div className="k3d-cam-tabs" role="group" aria-label="3D Camera Angle">
              {(
                [
                  { id: 'top', label: 'Flat Plan' },
                  { id: 'front', label: 'Front 3D' },
                  { id: 'iso', label: '3D View' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`k3d-cam-btn ${cam === c.id ? 'active' : ''}`}
                  onClick={() => setCam(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="k-btn k-btn-sm"
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? 'Show 3D' : 'Minimize'}
          </button>
        </div>
      </div>

      <div className={`k3d-summary-strip ${summaryAlert ? 'is-alert' : ''}`}>
        <span className="k-row" style={{ gap: 8 }}>
          {summaryAlert ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} color="#059669" />}
          <strong>Right Now:</strong>
          <span>{summaryText}</span>
        </span>
        {!collapsed && (
          <span className="k-muted" style={{ fontSize: 11.5 }}>
            {cam === 'top' ? 'Click any item · Try 3D View to tilt' : 'Move cursor to tilt · Click any item'}
          </span>
        )}
      </div>

      {!collapsed && (
        <>
          {legend && (
            <div className="k-row" style={{ gap: 12, fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
              {legend}
            </div>
          )}
          <div
            className="k3d-stage"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setTilt({ x: 0, y: 0 })}
          >
            <div
              className={`k3d-floor-plane cam-${cam}`}
              style={
                {
                  '--tilt-x': `${tilt.x}deg`,
                  '--tilt-y': `${tilt.y}deg`,
                } as React.CSSProperties
              }
            >
              {children(cam)}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function channelIcon(orderType: OrderDto['orderType']) {
  if (orderType === 'DELIVERY') return <Bike size={12} />;
  if (orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP') return <ShoppingBag size={12} />;
  return <UtensilsCrossed size={12} />;
}

export function OrderPipeline3DScene({
  orders,
  waiterCalls = [],
  busyId,
  onConfirmOrder,
  onAckCall,
  onInspectOrder,
}: {
  orders: OrderDto[];
  waiterCalls?: WaiterCallDto[];
  busyId: string | null;
  onConfirmOrder: (order: OrderDto) => void;
  onAckCall: (call: WaiterCallDto) => void;
  onInspectOrder: (order: OrderDto) => void;
}) {
  const openCalls = useMemo(() => waiterCalls.filter((w) => w.status === 'OPEN'), [waiterCalls]);

  const stages = useMemo(
    () => [
      {
        id: 'incoming',
        title: '1. Needs Confirm',
        hint: 'Waiting to go to kitchen',
        accent: '#d97706',
        softBg: '#fef3c7',
        textColor: '#92400e',
        orders: orders.filter((o) => ['PENDING_WAITER', 'DRAFT', 'HOLD'].includes(o.status)),
      },
      {
        id: 'cooking',
        title: '2. Cooking Now',
        hint: 'Preparing on stations',
        accent: '#ea580c',
        softBg: '#ffedd5',
        textColor: '#9a3412',
        orders: orders.filter((o) => ['CONFIRMED', 'IN_KITCHEN'].includes(o.status)),
      },
      {
        id: 'ready',
        title: '3. Ready to Serve',
        hint: 'Pick up at kitchen pass',
        accent: '#059669',
        softBg: '#d1fae5',
        textColor: '#065f46',
        orders: orders.filter((o) => ['READY', 'SERVED'].includes(o.status)),
      },
      {
        id: 'billing',
        title: '4. Billed & Paid',
        hint: 'Latest completed bills',
        accent: '#2563eb',
        softBg: '#dbeafe',
        textColor: '#1e40af',
        orders: orders.filter((o) => ['BILL_REQUESTED', 'BILLED', 'PAID'].includes(o.status)).slice(0, 5),
      },
    ],
    [orders]
  );

  const needConfirmCount = stages[0].orders.length;
  const cookingCount = stages[1].orders.length;
  const readyCount = stages[2].orders.length;

  const summaryText =
    needConfirmCount > 0 || openCalls.length > 0
      ? `${needConfirmCount} order(s) waiting for kitchen confirmation${openCalls.length > 0 ? ` and ${openCalls.length} table(s) calling a waiter` : ''}.`
      : `${cookingCount} cooking now · ${readyCount} ready to serve · All incoming orders confirmed.`;

  return (
    <Live3DStageShell
      title="3D Live Order Journey"
      subtitle="Orders move left-to-right from guest order → kitchen cooking → ready pass → paid bill."
      summaryText={summaryText}
      summaryAlert={needConfirmCount > 0 || openCalls.length > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#d97706' }} /> Needs Confirm</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#ea580c' }} /> Cooking</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#059669' }} /> Ready</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#2563eb' }} /> Billed / Paid</span>
        </>
      }
    >
      {() => (
        <div className="k3d-pipeline-grid">
          {stages.map((st, idx) => (
            <motion.div
              key={st.id}
              className="k3d-lane-pad"
              style={{ borderColor: `${st.accent}55` }}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05, duration: 0.3 }}
            >
              {idx < stages.length - 1 && (
                <span className="k3d-flow-arrow" aria-hidden="true">
                  <ArrowRight size={12} />
                </span>
              )}

              <div className="k3d-lane-head">
                <div className="k-row" style={{ gap: 8 }}>
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      background: st.softBg,
                      color: st.textColor,
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: 11,
                      fontWeight: 800,
                      border: `1px solid ${st.accent}44`,
                    }}
                  >
                    0{idx + 1}
                  </span>
                  <div>
                    <strong style={{ fontSize: 13, color: 'var(--text)', display: 'block' }}>{st.title.replace(/^\d+\.\s*/, '')}</strong>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{st.hint}</span>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: st.softBg,
                    color: st.textColor,
                  }}
                >
                  {st.orders.length}
                </span>
              </div>

              {st.id === 'incoming' &&
                openCalls.map((c) => (
                  <motion.div
                    key={c.id}
                    className="k3d-order-cube"
                    style={{ '--cube-accent': '#d92b2b', background: '#fef2f2' } as React.CSSProperties}
                    animate={{ scale: [1, 1.02, 1] }}
                    transition={{ repeat: Infinity, duration: 1.8 }}
                  >
                    <div className="k-between" style={{ fontSize: 12 }}>
                      <span className="k-row" style={{ gap: 5, color: '#991b1b' }}>
                        <BellRing size={13} color="#d92b2b" />
                        <strong>Table {c.tableNumber} Calling</strong>
                      </span>
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                        disabled={busyId === c.id}
                        onClick={() => onAckCall(c)}
                      >
                        Attended
                      </button>
                    </div>
                  </motion.div>
                ))}

              {st.orders.length === 0 && (st.id !== 'incoming' || openCalls.length === 0) ? (
                <div className="k-muted" style={{ margin: 'auto 0', textAlign: 'center', padding: '18px 4px' }}>
                  No orders here right now
                </div>
              ) : (
                st.orders.slice(0, 4).map((o) => (
                  <div
                    key={o.id}
                    className="k3d-order-cube"
                    style={{ '--cube-accent': st.accent } as React.CSSProperties}
                    onClick={() => onInspectOrder(o)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onInspectOrder(o);
                      }
                    }}
                  >
                    <div className="k-between" style={{ fontSize: 12 }}>
                      <span className="k-row" style={{ gap: 5 }}>
                        {channelIcon(o.orderType)}
                        <strong className="k-mono">{o.orderNumber}</strong>
                      </span>
                      <strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong>
                    </div>
                    <div className="k-between k-muted" style={{ fontSize: 11, marginTop: 4 }}>
                      <span>{o.tableNumber ? `Table ${o.tableNumber}` : o.customerName || o.orderType}</span>
                      <span>{o.items.length} items</span>
                    </div>
                    {o.status === 'PENDING_WAITER' && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        style={{ width: '100%', marginTop: 6, minHeight: 26, fontSize: 11 }}
                        disabled={busyId === o.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onConfirmOrder(o);
                        }}
                      >
                        Send to Kitchen →
                      </button>
                    )}
                  </div>
                ))
              )}

              {st.orders.length > 4 && (
                <div className="k-muted" style={{ fontSize: 11, textAlign: 'center' }}>
                  +{st.orders.length - 4} more in table below
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </Live3DStageShell>
  );
}

export function KitchenStations3DScene({
  stations,
  tickets,
  nowMs,
  onSelectStation,
  onSelectOrderKey,
}: {
  stations: KitchenStationDto[];
  tickets: KitchenTicketDto[];
  nowMs: number;
  onSelectStation?: (stationCode: string) => void;
  onSelectOrderKey?: (orderKey: string) => void;
}) {
  const stationList = useMemo(() => {
    if (stations.length > 0) return stations;
    const codes = Array.from(new Set(tickets.map((t) => t.station || 'MAIN_KITCHEN')));
    return (codes.length > 0 ? codes : ['MAIN_KITCHEN', 'TANDOOR', 'BEVERAGES', 'DESSERTS']).map((code) => ({
      id: code,
      tenantId: '',
      branchId: '',
      code,
      name: code.replace(/_/g, ' '),
      targetPrepMinutes: 15,
      active: true,
    }));
  }, [stations, tickets]);

  const activeAll = useMemo(() => tickets.filter((t) => t.status !== 'COMPLETED'), [tickets]);
  const overdueAll = useMemo(
    () =>
      activeAll.filter(
        (t) =>
          t.status !== 'READY' &&
          formatElapsedSeconds(t.createdAt, nowMs).seconds > (t.targetPrepMinutes || 15) * 60
      ),
    [activeAll, nowMs]
  );

  const summaryText =
    overdueAll.length > 0
      ? `${overdueAll.length} ticket(s) running late past prep target · ${activeAll.length} total active in kitchen.`
      : `${stationList.filter((s) => s.active).length} active stations · ${activeAll.length} ticket(s) in queue · All within target time.`;

  return (
    <Live3DStageShell
      title="3D Live Kitchen Pass & Stations"
      subtitle="Each booth shows live stove activity, ready dishes, and preparation timers in real time."
      summaryText={summaryText}
      summaryAlert={overdueAll.length > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#ea580c' }} /> Cooking Now</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#059669' }} /> Ready at Pass</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#d92b2b' }} /> Overdue</span>
        </>
      }
    >
      {() => (
        <div className="k3d-kitchen-grid">
          {stationList.map((st) => {
            const active = tickets.filter(
              (kt) => (kt.station || 'MAIN_KITCHEN') === st.code && kt.status !== 'COMPLETED'
            );
            const cookingCount = active.filter((t) => t.status === 'IN_PROGRESS' || t.status === 'PENDING').length;
            const readyCount = active.filter((t) => t.status === 'READY').length;
            const overdueCount = active.filter(
              (t) =>
                t.status !== 'READY' &&
                formatElapsedSeconds(t.createdAt, nowMs).seconds > (t.targetPrepMinutes || st.targetPrepMinutes || 15) * 60
            ).length;

            const boothClass = !st.active
              ? 'is-paused'
              : cookingCount > 0
                ? 'is-cooking'
                : readyCount > 0
                  ? 'is-ready'
                  : '';

            return (
              <div
                key={st.id}
                className={`k3d-station-booth ${boothClass}`}
                onClick={() => onSelectStation?.(st.code)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStation?.(st.code);
                  }
                }}
              >
                <div className="k3d-hood">
                  <div className="k-row" style={{ gap: 6 }}>
                    {!st.active ? (
                      <PauseCircle size={16} color="#6b7280" />
                    ) : cookingCount > 0 ? (
                      <span className="k-row" style={{ gap: 3 }}>
                        <span className="k3d-flame-glow">
                          <Flame size={16} color="#ea580c" fill="#fb923c" />
                        </span>
                        <span className="k3d-steam" />
                      </span>
                    ) : readyCount > 0 ? (
                      <CheckCircle2 size={16} color="#059669" />
                    ) : (
                      <UtensilsCrossed size={15} color="#6b7280" />
                    )}
                    <strong style={{ fontSize: 13 }}>{st.name || st.code}</strong>
                  </div>
                  <span className="k-muted" style={{ fontSize: 11 }}>Target {st.targetPrepMinutes}m</span>
                </div>

                <div className="k3d-burner-row">
                  <div className="k3d-burner-rings" aria-hidden="true">
                    {[0, 1, 2].map((bIdx) => (
                      <span
                        key={bIdx}
                        className={`k3d-burner-ring ${
                          bIdx < cookingCount
                            ? 'is-lit'
                            : bIdx === 2 && readyCount > 0
                              ? 'is-pass'
                              : ''
                        }`}
                      />
                    ))}
                  </div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: cookingCount > 0 ? '#c2410c' : readyCount > 0 ? '#047857' : 'var(--text-muted)' }}>
                    {!st.active ? 'PAUSED' : cookingCount > 0 ? 'BURNERS ON' : readyCount > 0 ? 'PASS READY' : 'STANDBY'}
                  </span>
                </div>

                <div className="k-between" style={{ fontSize: 11.5, marginBottom: 8 }}>
                  <span className="k-muted">
                    {cookingCount} cooking · {readyCount} ready
                  </span>
                  {overdueCount > 0 && (
                    <span style={{ background: '#d92b2b', color: '#fff', padding: '1px 7px', borderRadius: 999, fontWeight: 700, fontSize: 10 }}>
                      {overdueCount} LATE
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {active.length === 0 ? (
                    <div className="k-muted" style={{ padding: '10px 4px', textAlign: 'center' }}>
                      {st.active ? 'Counter clear & ready' : 'Station paused'}
                    </div>
                  ) : (
                    active.slice(0, 3).map((kt) => {
                      const elapsed = formatElapsedSeconds(kt.createdAt, nowMs);
                      const isOver =
                        kt.status !== 'READY' && elapsed.seconds > (kt.targetPrepMinutes || 15) * 60;
                      const accent = kt.status === 'READY' ? '#059669' : isOver ? '#d92b2b' : '#ea580c';
                      return (
                        <button
                          key={kt.id}
                          type="button"
                          className="k3d-order-cube"
                          style={{ '--cube-accent': accent } as React.CSSProperties}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectOrderKey?.(kt.orderId || kt.orderNumber);
                          }}
                        >
                          <div className="k-between" style={{ fontSize: 11.5 }}>
                            <strong className="k-mono">#{kt.orderNumber}</strong>
                            <span style={{ color: isOver ? '#d92b2b' : 'var(--text-muted)', fontWeight: 700 }}>
                              {elapsed.label}
                            </span>
                          </div>
                          <div className="k-muted" style={{ fontSize: 11, marginTop: 2 }}>
                            {kt.tableNumber ? `Table ${kt.tableNumber}` : kt.orderType} · {kt.items.length} dishes
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Live3DStageShell>
  );
}

function ChairPositions({ count }: { count: number }) {
  const n = Math.max(1, Math.min(count || 4, 8));
  const spots: React.CSSProperties[] = [
    { top: -11, left: '50%', transform: 'translateX(-50%)' },
    { bottom: -11, left: '50%', transform: 'translateX(-50%)' },
    { left: -14, top: '50%', transform: 'translateY(-50%) rotate(90deg)' },
    { right: -14, top: '50%', transform: 'translateY(-50%) rotate(90deg)' },
    { top: -11, left: '22%' },
    { top: -11, right: '22%' },
    { bottom: -11, left: '22%' },
    { bottom: -11, right: '22%' },
  ];
  return (
    <>
      {spots.slice(0, n).map((st, idx) => (
        <span key={idx} className="k3d-chair-pip" style={st} />
      ))}
    </>
  );
}

export function FloorTables3DScene({
  sections,
  tables,
  selectedAreaId,
  waiterCalls = [],
  onSelectArea,
  onSelectTable,
}: {
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  selectedAreaId: string | null;
  waiterCalls?: WaiterCallDto[];
  onSelectArea: (sectionId: string | null) => void;
  onSelectTable: (table: DiningTableDto) => void;
}) {
  const openCallsByTable = useMemo(() => {
    const map = new Map<string, WaiterCallDto>();
    for (const c of waiterCalls) {
      if (c.status === 'OPEN') map.set(c.tableId, c);
    }
    return map;
  }, [waiterCalls]);

  const visibleTables = useMemo(
    () => (selectedAreaId ? tables.filter((t) => t.sectionId === selectedAreaId) : tables),
    [tables, selectedAreaId]
  );

  const busyCount = useMemo(() => visibleTables.filter((t) => t.status !== 'AVAILABLE').length, [visibleTables]);
  const callCount = useMemo(
    () => visibleTables.filter((t) => openCallsByTable.has(t.id)).length,
    [visibleTables, openCallsByTable]
  );
  const pctFull = visibleTables.length > 0 ? Math.round((busyCount / visibleTables.length) * 100) : 0;

  const summaryText =
    callCount > 0
      ? `${callCount} table(s) calling a waiter right now! ${busyCount} of ${visibleTables.length} tables active (${pctFull}% full).`
      : `${busyCount} of ${visibleTables.length} tables occupied/active (${pctFull}% floor occupancy) · Click any 3D table to view QR or edit.`;

  const toneForTable = (status: string) => {
    const s = (status || '').toUpperCase();
    if (s === 'OCCUPIED') return { cls: 'tone-occupied', color: '#c2410c', bg: '#fff7ed' };
    if (s === 'BILL_REQUESTED') return { cls: 'tone-bill', color: '#1d4ed8', bg: '#eff6ff' };
    if (s === 'RESERVED') return { cls: 'tone-reserved', color: '#6d28d9', bg: '#f5f3ff' };
    if (s === 'CLEANING' || s === 'PAID') return { cls: 'tone-cleaning', color: '#b91c1c', bg: '#fef2f2' };
    return { cls: 'tone-available', color: '#047857', bg: '#ecfdf5' };
  };

  return (
    <Live3DStageShell
      title="3D Live Dining Floor Twin"
      subtitle="See exact table availability, seating capacity, bill requests, and calling guests across your restaurant floor."
      summaryText={summaryText}
      summaryAlert={callCount > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#059669' }} /> Free</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#ea580c' }} /> Dining</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#2563eb' }} /> Bill Req</span>
          <span className="k-row" style={{ gap: 5 }}><span style={{ width: 9, height: 9, borderRadius: 99, background: '#7c3aed' }} /> Reserved</span>
          <div className="k-row" style={{ gap: 6, marginLeft: 'auto' }}>
            <button
              type="button"
              className={`k-btn k-btn-sm ${selectedAreaId === null ? 'k-btn-primary' : ''}`}
              onClick={() => onSelectArea(null)}
            >
              <Layers size={11} />
              All Areas ({tables.length})
            </button>
            {sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`k-btn k-btn-sm ${selectedAreaId === sec.id ? 'k-btn-primary' : ''}`}
                onClick={() => onSelectArea(sec.id)}
              >
                {sec.name}
              </button>
            ))}
          </div>
        </>
      }
    >
      {() =>
        visibleTables.length === 0 ? (
          <div className="k-muted" style={{ textAlign: 'center', padding: 28 }}>
            No tables in this area yet. Add tables below to see them in 3D!
          </div>
        ) : (
          <div className="k3d-tables-grid">
            {visibleTables.map((t) => {
              const tone = toneForTable(t.status);
              const call = openCallsByTable.get(t.id);
              const isRound = (t.capacity || 4) <= 2;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`k3d-table-pad ${tone.cls}`}
                  onClick={() => onSelectTable(t)}
                >
                  {call && (
                    <motion.span
                      className="k3d-beacon-ring"
                      style={{ background: '#d92b2b', color: '#fff' }}
                      animate={{ scale: [1, 1.12, 1] }}
                      transition={{ repeat: Infinity, duration: 1.2 }}
                    >
                      <BellRing size={10} /> CALLING
                    </motion.span>
                  )}
                  {!call && t.status === 'BILL_REQUESTED' && (
                    <span className="k3d-beacon-ring" style={{ background: '#2563eb', color: '#fff' }}>
                      <Receipt size={10} /> BILL DUE
                    </span>
                  )}

                  <div className="k-muted" style={{ fontSize: 10.5, fontWeight: 600 }}>{t.sectionName}</div>

                  <div className={`k3d-table-3d-block ${isRound ? 'is-round' : ''}`} style={{ color: tone.color }}>
                    <ChairPositions count={t.capacity || 4} />
                    <div className="k3d-table-top" style={{ background: tone.bg, color: tone.color }}>
                      <span>{t.tableNumber}</span>
                      <span style={{ fontSize: 9.5, opacity: 0.9 }}>{t.capacity} seats</span>
                      {(t.status === 'OCCUPIED' || t.status === 'BILL_REQUESTED') && (
                        <span className="k3d-plate-dot" aria-hidden="true" />
                      )}
                    </div>
                  </div>

                  <div className="k-between" style={{ fontSize: 11, marginTop: 6 }}>
                    <span style={{ color: tone.color, fontWeight: 700 }}>{t.status.replace(/_/g, ' ')}</span>
                    <span className="k-row k-muted" style={{ gap: 3, fontSize: 11 }}>
                      <Users size={11} />
                      {t.guestCount ? `${t.guestCount} guests` : t.assignedWaiterName ? t.assignedWaiterName.split(' ')[0] : 'Free'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )
      }
    </Live3DStageShell>
  );
}

export function BillingVault3DScene({
  invoices,
  payments,
  approvals,
  currency,
  decidingId,
  onInspectInvoice,
  onApprove,
  onDecline,
}: {
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  approvals: ApprovalRequestDto[];
  currency: string;
  decidingId: string | null;
  onInspectInvoice: (inv: InvoiceDto) => void;
  onApprove: (ap: ApprovalRequestDto) => void;
  onDecline: (ap: ApprovalRequestDto) => void;
}) {
  const unpaidInvoices = useMemo(
    () => invoices.filter((i) => i.status === 'ISSUED' || i.status === 'PARTIALLY_PAID'),
    [invoices]
  );
  const totalBilled = useMemo(() => invoices.reduce((s, i) => s + (i.totalMinor || 0), 0), [invoices]);
  const totalPaid = useMemo(() => invoices.reduce((s, i) => s + (i.paidMinor || 0), 0), [invoices]);
  const totalDue = Math.max(0, totalBilled - totalPaid);
  const paidPct = totalBilled > 0 ? Math.min(100, Math.round((totalPaid / totalBilled) * 100)) : 100;

  const pillars = useMemo(() => {
    const methods = [
      { key: 'CASH', color: 'linear-gradient(180deg, #10b981, #059669)' },
      { key: 'UPI', color: 'linear-gradient(180deg, #3b82f6, #2563eb)' },
      { key: 'CARD', color: 'linear-gradient(180deg, #8b5cf6, #7c3aed)' },
      { key: 'WALLET', color: 'linear-gradient(180deg, #f59e0b, #d97706)' },
    ];
    const totals = methods.map((m) => ({
      ...m,
      amountMinor: payments
        .filter((p) => p.status === 'CAPTURED' && p.method === m.key)
        .reduce((s, p) => s + (p.amountMinor || 0), 0),
    }));
    const maxAmt = Math.max(1, ...totals.map((t) => t.amountMinor));
    return totals.map((t) => ({
      ...t,
      heightPx: t.amountMinor > 0 ? Math.max(22, Math.round((t.amountMinor / maxAmt) * 96)) : 8,
    }));
  }, [payments]);

  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'PENDING'), [approvals]);

  const summaryText =
    pendingApprovals.length > 0
      ? `${formatMoneyMinor(totalPaid, currency)} collected (${paidPct}%) · ${formatMoneyMinor(totalDue, currency)} unpaid · ${pendingApprovals.length} request(s) need your approval.`
      : `${formatMoneyMinor(totalPaid, currency)} collected (${paidPct}%) · ${unpaidInvoices.length} unpaid bill(s) · Zero pending approvals.`;

  return (
    <Live3DStageShell
      title="3D Live Billing Counter & Collection Vault"
      subtitle="Compare unpaid bills, Cash/UPI/Card payment towers, and pending owner approval cards at a glance."
      summaryText={summaryText}
      summaryAlert={pendingApprovals.length > 0}
    >
      {() => (
        <div className="k3d-billing-grid">
          {/* Zone 1: Invoices & Collection Meter */}
          <div className="k3d-lane-pad" style={{ borderColor: '#93c5fd' }}>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  <Receipt size={14} color="#2563eb" />
                  <strong style={{ fontSize: 13 }}>Unpaid Bills</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>Bills awaiting payment</span>
              </div>
              <span className="k-badge k-badge-info">{paidPct}% Settled</span>
            </div>
            <div style={{ height: 8, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${paidPct}%` }}
                transition={{ duration: 0.55 }}
                style={{ height: '100%', background: 'linear-gradient(90deg, #2563eb, #059669)' }}
              />
            </div>
            {unpaidInvoices.length === 0 ? (
              <div style={{ fontSize: 12, color: '#065f46', margin: 'auto 0', textAlign: 'center', padding: 14, fontWeight: 600 }}>
                All issued bills are settled
              </div>
            ) : (
              unpaidInvoices.slice(0, 3).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  className="k3d-order-cube"
                  style={{ '--cube-accent': '#2563eb' } as React.CSSProperties}
                  onClick={() => onInspectInvoice(inv)}
                >
                  <div className="k-between" style={{ fontSize: 11.5 }}>
                    <strong className="k-mono">{inv.invoiceNumber}</strong>
                    <strong>{formatMoneyMinor(inv.totalMinor - inv.paidMinor, inv.currency)} due</strong>
                  </div>
                  <div className="k-between k-muted" style={{ fontSize: 11, marginTop: 3 }}>
                    <span>{inv.tableNumber ? `Table ${inv.tableNumber}` : inv.customerName || 'Guest'}</span>
                    <span className="k-row" style={{ gap: 3 }}><Eye size={11} /> Inspect</span>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Zone 2: 3D Payment Tender Pillars */}
          <div className="k3d-lane-pad" style={{ borderColor: '#6ee7b7' }}>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  <CreditCard size={14} color="#059669" />
                  <strong style={{ fontSize: 13 }}>3D Collection Towers</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>Total: {formatMoneyMinor(totalPaid, currency)}</span>
              </div>
              <span className="k-badge k-badge-success">{payments.length} txns</span>
            </div>

            <div className="k3d-pillar-row">
              {pillars.map((p) => (
                <div key={p.key} className="k3d-pillar-col">
                  <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text)', textAlign: 'center' }}>
                    {formatMoneyMinor(p.amountMinor, currency).replace(/\.00$/, '')}
                  </div>
                  <motion.div
                    className="k3d-pillar-bar"
                    style={{ background: p.color }}
                    initial={{ height: 8 }}
                    animate={{ height: p.heightPx }}
                    transition={{ type: 'spring', stiffness: 180, damping: 20 }}
                  />
                  <div className="k-muted" style={{ fontSize: 11, fontWeight: 700 }}>{p.key}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Zone 3: Owner Approval Desk */}
          <div className="k3d-lane-pad" style={{ borderColor: pendingApprovals.length > 0 ? '#fcd34d' : '#6ee7b7' }}>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  {pendingApprovals.length > 0 ? <Sparkles size={14} color="#d97706" /> : <ShieldCheck size={14} color="#059669" />}
                  <strong style={{ fontSize: 13 }}>Owner Approvals</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>High discounts / voids</span>
              </div>
              <span className={`k-badge ${pendingApprovals.length > 0 ? 'k-badge-warning' : 'k-badge-success'}`}>
                {pendingApprovals.length} waiting
              </span>
            </div>

            {pendingApprovals.length === 0 ? (
              <div style={{ fontSize: 12, color: '#065f46', margin: 'auto 0', textAlign: 'center', padding: 14, fontWeight: 600 }}>
                All discount &amp; refund approvals cleared
              </div>
            ) : (
              pendingApprovals.slice(0, 2).map((ap) => (
                <div key={ap.id} className="k3d-order-cube" style={{ '--cube-accent': '#d97706' } as React.CSSProperties}>
                  <div className="k-between" style={{ fontSize: 11.5 }}>
                    <strong>{ap.type.replace(/_/g, ' ')}</strong>
                    <strong>{formatMoneyMinor(ap.amountMinor, currency)}</strong>
                  </div>
                  <div className="k-muted" style={{ fontSize: 11, marginTop: 3 }}>
                    {ap.targetLabel} · {ap.requestedByName}
                  </div>
                  <div className="k-row" style={{ gap: 6, marginTop: 8 }}>
                    <button
                      type="button"
                      className="k-btn k-btn-sm k-btn-success"
                      style={{ flex: 1, minHeight: 26, fontSize: 11 }}
                      disabled={decidingId === ap.id}
                      onClick={() => onApprove(ap)}
                    >
                      <Check size={12} /> Approve
                    </button>
                    <button
                      type="button"
                      className="k-btn k-btn-sm k-btn-danger"
                      style={{ flex: 1, minHeight: 26, fontSize: 11 }}
                      disabled={decidingId === ap.id}
                      onClick={() => onDecline(ap)}
                    >
                      <X size={12} /> Decline
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Live3DStageShell>
  );
}
