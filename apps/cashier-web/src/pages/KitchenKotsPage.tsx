import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BellRing,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Columns3,
  History,
  LayoutGrid,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Truck,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { EmptyState } from '../core/ui';
import { formatElapsedSeconds } from '../core/permissions';
import type { KitchenTicketDto, OrderDto, OrderType } from '../core/contracts';

type FocusFilter = 'ACTIVE_BOARD' | 'PENDING' | 'IN_PROGRESS' | 'READY' | 'DELAYED' | 'COMPLETED';
type LayoutMode = 'BOARD' | 'GRID';

function isTicketDelayed(kt: KitchenTicketDto, nowMs: number): boolean {
  if (kt.status === 'READY' || kt.status === 'COMPLETED' || kt.status === 'CANCELLED') return false;
  const elapsedSec = formatElapsedSeconds(kt.createdAt, nowMs).seconds;
  return elapsedSec > Math.max(1, kt.targetPrepMinutes) * 60;
}

function formatStationName(code: string): string {
  return code
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDurationCompact(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 3600) {
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function formatOverSla(overSeconds: number): string {
  const safe = Math.max(0, Math.floor(overSeconds));
  if (safe < 3600) {
    return `+${Math.max(1, Math.ceil(safe / 60))}m`;
  }
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours < 24) {
    return mins > 0 ? `+${hours}h ${mins}m` : `+${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `+${days}d ${remHours}h` : `+${days}d`;
}

function formatShortTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function channelMeta(orderType: OrderType, tableNumber?: string | null) {
  if (orderType === 'DINE_IN') {
    return {
      label: tableNumber ? `Table ${tableNumber}` : 'Dine-In',
      icon: UtensilsCrossed,
      iconColor: '#4b5563',
    };
  }
  if (orderType === 'DELIVERY') {
    return { label: 'Delivery', icon: Truck, iconColor: '#2563eb' };
  }
  if (orderType === 'TAKEAWAY') {
    return { label: 'Takeaway', icon: ShoppingBag, iconColor: '#d97706' };
  }
  return { label: 'Pickup', icon: BellRing, iconColor: '#7c3aed' };
}

function slipStateClass(status: KitchenTicketDto['status']): string {
  if (status === 'READY') return 'ready';
  if (status === 'IN_PROGRESS') return 'cooking';
  if (status === 'PENDING') return 'pending';
  return '';
}

function KotTicketSlip({
  kt,
  linkedOrder,
  nowMs,
  showLaneStatusBadge,
  onOpenOrder,
  onPrintKot,
}: {
  kt: KitchenTicketDto;
  linkedOrder?: OrderDto;
  nowMs: number;
  showLaneStatusBadge: boolean;
  onOpenOrder: (order: OrderDto) => void;
  onPrintKot?: (order: OrderDto) => void;
}) {
  const delayed = isTicketDelayed(kt, nowMs);
  const elapsed = formatElapsedSeconds(kt.createdAt, nowMs);
  const targetSec = Math.max(60, kt.targetPrepMinutes * 60);
  const overSeconds = Math.max(0, elapsed.seconds - targetSec);
  const ch = channelMeta(kt.orderType, kt.tableNumber);
  const ChIcon = ch.icon;

  const canOpenOrder = Boolean(linkedOrder && !['PAID', 'CANCELLED'].includes(linkedOrder.status));
  const createdTime = formatShortTime(kt.createdAt);

  const timerPillLabel =
    kt.status === 'READY'
      ? 'Ready'
      : kt.status === 'COMPLETED'
        ? 'Completed'
        : delayed
          ? `${formatDurationCompact(elapsed.seconds)} (${formatOverSla(overSeconds)})`
          : formatDurationCompact(elapsed.seconds);

  const timerPillClass =
    kt.status === 'READY'
      ? 'pp-kds-timer-pill ready'
      : delayed
        ? 'pp-kds-timer-pill delayed'
        : 'pp-kds-timer-pill';

  const exactTimerTitle = `Opened ${createdTime || kt.createdAt} · Elapsed ${elapsed.label} · Target SLA ${kt.targetPrepMinutes}m`;

  return (
    <article className={`pp-kds-slip ${slipStateClass(kt.status)}`}>
      <div className="pp-kds-slip-head">
        <div className="k-between" style={{ gap: 8 }}>
          <div className="k-row" style={{ gap: 6 }}>
            <strong className="k-mono" style={{ fontSize: 13.5, color: '#111827' }}>
              {kt.ticketNumber}
            </strong>
            <span className="k-mono" style={{ fontSize: 11.5, color: '#6b7280' }}>
              #{kt.orderNumber}
            </span>
            {kt.revision > 1 && (
              <span
                className="k-badge"
                style={{
                  background: '#f3f4f6',
                  color: '#4b5563',
                  fontSize: 10,
                  padding: '1px 6px',
                }}
              >
                Rev {kt.revision}
              </span>
            )}
            {kt.priority && kt.priority !== 'NORMAL' && (
              <span
                className="k-badge"
                style={{
                  background: kt.priority === 'RUSH' ? '#dc2626' : '#f59e0b',
                  color: '#ffffff',
                  fontSize: 10,
                  padding: '1px 6px',
                }}
              >
                {kt.priority}
              </span>
            )}
          </div>

          <span className={`${timerPillClass} k-mono`} title={exactTimerTitle}>
            {kt.status === 'READY' ? <CheckCircle2 size={11} /> : <Clock size={11} />}
            {timerPillLabel}
          </span>
        </div>

        <div className="k-between" style={{ marginTop: 7, gap: 8 }}>
          <div className="k-row" style={{ gap: 8 }}>
            <span className="pp-kds-channel-chip">
              <ChIcon size={11} color={ch.iconColor} /> {ch.label}
            </span>
            <span className="pp-kds-station-text">
              <ChefHat size={12} color="#9ca3af" /> {formatStationName(kt.station)}
            </span>
          </div>
        </div>

        {linkedOrder?.customerName && (
          <div className="pp-kds-guest-row">
            <span className="k-row" style={{ gap: 4, minWidth: 0 }}>
              <User size={11} color="#9ca3af" />
              <span style={{ color: '#374151', fontWeight: 600 }}>{linkedOrder.customerName}</span>
            </span>
            {linkedOrder.customerPhone && (
              <span className="k-mono" style={{ fontSize: 11, color: '#9ca3af' }}>
                {linkedOrder.customerPhone}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="pp-kds-items">
        {kt.items.map((it) => {
          const itemReady = it.status === 'READY';
          const itemCooking = it.status === 'IN_PROGRESS';
          const showMixedItemPill =
            (kt.status === 'IN_PROGRESS' && itemReady) ||
            (showLaneStatusBadge && it.status !== kt.status);

          return (
            <div key={it.lineId} className="pp-kds-item-row">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: 1 }}>
                <span className={`pp-kds-qty${it.quantity > 1 ? ' multi' : ''}`}>{it.quantity}×</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: '#111827', lineHeight: 1.3 }}>
                    {it.name}
                    {it.variantName && (
                      <span style={{ fontWeight: 400, color: '#6b7280', fontSize: 12 }}> · {it.variantName}</span>
                    )}
                  </div>
                  {it.modifiers && it.modifiers.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 3 }}>
                      {it.modifiers.map((mod) => (
                        <span
                          key={mod}
                          style={{
                            fontSize: 11,
                            color: '#4b5563',
                            background: '#f3f4f6',
                            padding: '1px 6px',
                            borderRadius: 4,
                          }}
                        >
                          + {mod}
                        </span>
                      ))}
                    </div>
                  )}
                  {it.notes && <div className="pp-kds-note">Note: {it.notes}</div>}
                </div>
              </div>

              {showMixedItemPill ? (
                <span
                  className="k-badge"
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    background: itemReady ? '#ecfdf5' : itemCooking ? '#eff6ff' : '#fffbeb',
                    color: itemReady ? '#047857' : itemCooking ? '#1d4ed8' : '#b45309',
                    flexShrink: 0,
                  }}
                >
                  {itemReady ? 'Ready' : itemCooking ? 'Cooking' : 'Queued'}
                </span>
              ) : (
                kt.status === 'READY' && (
                  <span
                    title="Item ready at pass"
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: 999,
                      background: '#ecfdf5',
                      color: '#059669',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Check size={11} strokeWidth={2.75} />
                  </span>
                )
              )}
            </div>
          );
        })}
      </div>

      <div className="pp-kds-slip-foot">
        <div className="k-row" style={{ gap: 6, fontSize: 11.5, color: '#6b7280' }}>
          <span>SLA {kt.targetPrepMinutes}m</span>
          {createdTime && (
            <>
              <span>·</span>
              <span>{createdTime}</span>
            </>
          )}
          {showLaneStatusBadge && delayed && (
            <>
              <span>·</span>
              <span style={{ color: '#dc2626', fontWeight: 600 }}>Overdue</span>
            </>
          )}
        </div>

        <div className="k-row" style={{ gap: 5 }}>
          {onPrintKot && linkedOrder && (
            <button
              type="button"
              className="pp-kds-action-btn pp-kds-icon-action"
              title="Preview & Print KOT"
              onClick={() => onPrintKot(linkedOrder)}
            >
              <Printer size={13} />
            </button>
          )}
          {canOpenOrder && linkedOrder && (
            <button
              type="button"
              className="pp-kds-action-btn"
              onClick={() => onOpenOrder(linkedOrder)}
            >
              Open Order <ArrowUpRight size={12} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function KitchenKotsPage({
  tickets,
  orders,
  kotError,
  onOpenOrder,
  onPrintKot,
  onRefresh,
}: {
  tickets: KitchenTicketDto[];
  orders: OrderDto[];
  kotError?: string | null;
  onOpenOrder: (order: OrderDto) => void;
  onPrintKot?: (order: OrderDto) => void;
  onRefresh: () => Promise<void>;
}) {
  const [channelFilter, setChannelFilter] = useState<'ALL' | OrderType>('ALL');
  const [focus, setFocus] = useState<FocusFilter>('ACTIVE_BOARD');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('BOARD');
  const [query, setQuery] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  const orderMap = useMemo(() => {
    const map = new Map<string, OrderDto>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const counts = useMemo(() => {
    let pending = 0;
    let cooking = 0;
    let ready = 0;
    let delayed = 0;
    let completed = 0;
    for (const kt of tickets) {
      if (kt.status === 'PENDING') pending++;
      else if (kt.status === 'IN_PROGRESS') cooking++;
      else if (kt.status === 'READY') ready++;
      else if (kt.status === 'COMPLETED') completed++;
      if (isTicketDelayed(kt, nowMs)) delayed++;
    }
    return { pending, cooking, ready, delayed, completed };
  }, [tickets, nowMs]);

  const matchingCommon = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((kt) => {
      if (channelFilter !== 'ALL' && kt.orderType !== channelFilter) return false;
      if (q) {
        const linked = orderMap.get(kt.orderId);
        const haystack = [
          kt.ticketNumber,
          kt.orderNumber,
          kt.tableNumber ?? '',
          kt.station,
          linked?.customerName ?? '',
          linked?.customerPhone ?? '',
          ...kt.items.flatMap((i) => [i.name, i.notes ?? '']),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [tickets, channelFilter, query, orderMap]);

  const filteredList = useMemo(() => {
    return matchingCommon.filter((kt) => {
      if (focus === 'COMPLETED') return kt.status === 'COMPLETED';
      if (focus === 'PENDING') return kt.status === 'PENDING';
      if (focus === 'IN_PROGRESS') return kt.status === 'IN_PROGRESS';
      if (focus === 'READY') return kt.status === 'READY';
      if (focus === 'DELAYED') return isTicketDelayed(kt, nowMs);
      return kt.status !== 'COMPLETED' && kt.status !== 'CANCELLED';
    });
  }, [matchingCommon, focus, nowMs]);

  const lanes = useMemo(() => {
    const pending: KitchenTicketDto[] = [];
    const cooking: KitchenTicketDto[] = [];
    const ready: KitchenTicketDto[] = [];
    for (const kt of matchingCommon) {
      if (kt.status === 'PENDING') pending.push(kt);
      else if (kt.status === 'IN_PROGRESS') cooking.push(kt);
      else if (kt.status === 'READY') ready.push(kt);
    }
    return { pending, cooking, ready };
  }, [matchingCommon]);

  const toggleFocus = (target: FocusFilter) => {
    setFocus((prev) => (prev === target ? 'ACTIVE_BOARD' : target));
  };

  const resetAllFilters = () => {
    setFocus('ACTIVE_BOARD');
    setChannelFilter('ALL');
    setQuery('');
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
      setNowMs(Date.now());
    } finally {
      setRefreshing(false);
    }
  };

  const hasActiveFilters =
    focus !== 'ACTIVE_BOARD' || channelFilter !== 'ALL' || query.trim() !== '';
  const showBoard = focus === 'ACTIVE_BOARD' && layoutMode === 'BOARD';
  const openCount = counts.pending + counts.cooking + counts.ready;

  const kpiCards: Array<{
    id: FocusFilter;
    label: string;
    value: number;
    hint: string;
    dot: string;
  }> = [
    {
      id: 'PENDING',
      label: 'Pending Queue',
      value: counts.pending,
      hint: 'Awaiting station start',
      dot: '#f59e0b',
    },
    {
      id: 'IN_PROGRESS',
      label: 'Cooking Now',
      value: counts.cooking,
      hint: 'Firing in kitchen',
      dot: '#3b82f6',
    },
    {
      id: 'READY',
      label: 'Ready at Pass',
      value: counts.ready,
      hint: 'Ready to serve / pickup',
      dot: '#10b981',
    },
    {
      id: 'DELAYED',
      label: 'Delayed SLA',
      value: counts.delayed,
      hint: counts.delayed > 0 ? 'Past target prep time' : 'All within SLA',
      dot: counts.delayed > 0 ? '#dc2626' : '#9ca3af',
    },
  ];

  const laneDefs = [
    {
      key: 'pending',
      title: 'Pending Queue',
      dot: '#f59e0b',
      items: lanes.pending,
      emptyText: 'No tickets waiting in queue',
    },
    {
      key: 'cooking',
      title: 'Cooking Now',
      dot: '#3b82f6',
      items: lanes.cooking,
      emptyText: 'Nothing currently cooking',
    },
    {
      key: 'ready',
      title: 'Ready at Pass',
      dot: '#10b981',
      items: lanes.ready,
      emptyText: 'No dishes waiting at pass',
    },
  ];

  return (
    <div className="pp-kds-page">
      <div className="pp-kds-header">
        <div>
          <div className="pp-kds-title-row">
            <h1 className="pp-kds-title">Live Kitchen KOTs</h1>
            <span className="pp-kds-live-pill">
              <span className="pp-kds-live-dot" />
              Live · {openCount} Open
            </span>
          </div>
          <p className="pp-kds-subtitle">
            Monitor station progress, spot SLA delays, and jump directly to active orders.
          </p>
        </div>

        <div className="k-row" style={{ gap: 8 }}>
          {focus === 'ACTIVE_BOARD' && (
            <div className="pp-kds-seg" role="group" aria-label="Layout mode">
              <button
                type="button"
                className={`pp-kds-seg-btn${layoutMode === 'BOARD' ? ' active' : ''}`}
                onClick={() => setLayoutMode('BOARD')}
              >
                <Columns3 size={13} /> Board
              </button>
              <button
                type="button"
                className={`pp-kds-seg-btn${layoutMode === 'GRID' ? ' active' : ''}`}
                onClick={() => setLayoutMode('GRID')}
              >
                <LayoutGrid size={13} /> Cards
              </button>
            </div>
          )}
          <button
            type="button"
            className="pp-btn-outline"
            style={{ padding: '6px 12px', fontSize: 12.5, borderRadius: 7 }}
            disabled={refreshing}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={13} className={refreshing ? 'pp-spin' : undefined} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {kotError && (
        <div className="k-banner k-banner-warning" style={{ marginBottom: 12 }}>
          <span>
            <strong>Kitchen feed unavailable:</strong> {kotError}. Make sure the backend service is running and restarted with updated cashier permissions.
          </span>
          <button type="button" className="pp-btn-outline" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => void handleRefresh()}>
            Retry
          </button>
        </div>
      )}

      <div className="pp-kds-kpis">
        {kpiCards.map((card) => {
          const isActive = focus === card.id;
          return (
            <button
              key={card.id}
              type="button"
              className={`pp-kds-kpi${isActive ? ' active' : ''}`}
              style={{ '--kpi-accent': card.dot } as React.CSSProperties}
              title={isActive ? 'Click to return to full active board' : `Filter by ${card.label}`}
              onClick={() => toggleFocus(card.id)}
            >
              <div>
                <div className="pp-kds-kpi-label">
                  <span className="pp-kds-kpi-dot" style={{ background: card.dot }} />
                  {card.label}
                </div>
                <div className="pp-kds-kpi-hint">{isActive ? 'Filtered · Click to reset' : card.hint}</div>
              </div>
              <div
                className="pp-kds-kpi-value"
                style={{ color: card.id === 'DELAYED' && card.value > 0 ? '#dc2626' : '#111827' }}
              >
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      <div className="pp-kds-toolbar">
        <div className="pp-kds-search">
          <Search size={14} color="#9ca3af" style={{ flexShrink: 0 }} />
          <input
            placeholder="Search KOT, order, table, item..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="pp-kds-search-clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={11} />
            </button>
          )}
        </div>

        <div className="pp-kds-filter-groups">
          {[
            { id: 'ALL', label: 'All Types' },
            { id: 'DINE_IN', label: 'Dine-In' },
            { id: 'DELIVERY', label: 'Delivery' },
            { id: 'TAKEAWAY', label: 'Takeaway' },
            { id: 'ONLINE_PICKUP', label: 'Pickup' },
          ].map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`pp-kds-pill-btn${channelFilter === ch.id ? ' active-dark' : ''}`}
              style={{ borderColor: channelFilter === ch.id ? '#1f2937' : '#e5e7eb' }}
              onClick={() => setChannelFilter(ch.id as 'ALL' | OrderType)}
            >
              {ch.label}
            </button>
          ))}

          <button
            type="button"
            className={`pp-kds-pill-btn${focus === 'COMPLETED' ? ' active' : ''}`}
            style={{ borderColor: focus === 'COMPLETED' ? '#fecaca' : '#d1d5db' }}
            onClick={() => toggleFocus('COMPLETED')}
          >
            <History size={13} />
            <span>Completed</span>
            <span className="pp-kds-pill-count">{counts.completed}</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              className="pp-kds-pill-btn"
              style={{ color: '#dc2626' }}
              title="Reset all filters"
              onClick={resetAllFilters}
            >
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>
      </div>

      {showBoard ? (
        lanes.pending.length === 0 && lanes.cooking.length === 0 && lanes.ready.length === 0 ? (
          <EmptyState
            title="No active kitchen tickets match filters"
            description="Send a KOT from Billing / Table View, or clear active filters."
            action={
              hasActiveFilters ? (
                <button type="button" className="pp-btn-red" onClick={resetAllFilters}>
                  Reset Filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="pp-kds-board">
            {laneDefs.map((lane) => (
              <section key={lane.key} className="pp-kds-lane">
                <div className="pp-kds-lane-head">
                  <span className="pp-kds-lane-title">
                    <span className="pp-kds-kpi-dot" style={{ background: lane.dot }} />
                    {lane.title}
                  </span>
                  <span className="pp-kds-lane-count">{lane.items.length}</span>
                </div>
                {lane.items.length === 0 ? (
                  <div className="pp-kds-lane-empty">{lane.emptyText}</div>
                ) : (
                  lane.items.map((kt) => (
                    <KotTicketSlip
                      key={kt.id}
                      kt={kt}
                      linkedOrder={orderMap.get(kt.orderId)}
                      nowMs={nowMs}
                      showLaneStatusBadge={false}
                      onOpenOrder={onOpenOrder}
                      onPrintKot={onPrintKot}
                    />
                  ))
                )}
              </section>
            ))}
          </div>
        )
      ) : filteredList.length === 0 ? (
        <EmptyState
          title="No kitchen tickets match this view"
          description="Try clearing search/station filters or switching back to the Active Board."
          action={
            <button type="button" className="pp-btn-red" onClick={resetAllFilters}>
              Reset Filters
            </button>
          }
        />
      ) : (
        <>
          {focus !== 'ACTIVE_BOARD' && (
            <div className="k-between" style={{ marginBottom: 12 }}>
              <span className="k-muted">
                Showing <strong style={{ color: '#111827' }}>{filteredList.length}</strong>{' '}
                {filteredList.length === 1 ? 'ticket' : 'tickets'} · {focus.replace(/_/g, ' ')}
              </span>
              <button
                type="button"
                className="pp-btn-outline"
                style={{ padding: '4px 10px', fontSize: 12, borderRadius: 7 }}
                onClick={() => setFocus('ACTIVE_BOARD')}
              >
                Show Full 3-Column Board
              </button>
            </div>
          )}
          <div className="k-grid k-grid-3">
            {filteredList.map((kt) => (
              <KotTicketSlip
                key={kt.id}
                kt={kt}
                linkedOrder={orderMap.get(kt.orderId)}
                nowMs={nowMs}
                showLaneStatusBadge={focus === 'ACTIVE_BOARD' || focus === 'DELAYED'}
                onOpenOrder={onOpenOrder}
                onPrintKot={onPrintKot}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
