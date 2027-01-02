import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Printer, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import { formatElapsedSeconds } from '../../../core/permissions';
import type { KitchenTicketDto, OrderDto, OrderType } from '../../../core/contracts';

function isTicketDelayed(kt: KitchenTicketDto, nowMs: number): boolean {
  if (kt.status === 'COMPLETED' || kt.status === 'READY' || kt.status === 'CANCELLED') return false;
  return formatElapsedSeconds(kt.createdAt, nowMs).seconds > Math.max(1, kt.targetPrepMinutes) * 60;
}

function formatTableOnly(orderType: string, tableNumber?: string | null): string {
  const raw = String(tableNumber ?? '').trim();
  if (raw && raw !== 'NA') return raw;
  if (orderType === 'DINE_IN') return 'Dine-In (NA)';
  if (orderType === 'DELIVERY') return 'Delivery';
  if (orderType === 'TAKEAWAY') return 'Takeaway';
  if (orderType === 'ONLINE_PICKUP') return 'Pickup';
  return orderType.replace(/_/g, ' ');
}

function areaBadgeLabel(orderType: string, sectionName?: string | null): string {
  const clean = String(sectionName ?? '').trim();
  if (clean) return clean;
  if (orderType === 'DINE_IN') return 'Dine-In';
  if (orderType === 'DELIVERY') return 'Delivery';
  if (orderType === 'TAKEAWAY') return 'Takeaway';
  if (orderType === 'ONLINE_PICKUP') return 'Pickup';
  return orderType.replace(/_/g, ' ');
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
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

type GroupStatus = 'PENDING' | 'IN_PROGRESS' | 'READY' | 'COMPLETED';
type FocusFilter = 'ACTIVE' | 'COMPLETED';

function deriveGroupStatus(tickets: KitchenTicketDto[]): GroupStatus {
  if (tickets.every((t) => t.status === 'COMPLETED')) return 'COMPLETED';
  if (tickets.some((t) => t.status === 'IN_PROGRESS')) return 'IN_PROGRESS';
  if (tickets.every((t) => t.status === 'READY' || t.status === 'COMPLETED')) return 'READY';
  return 'PENDING';
}

function statusMeta(status: GroupStatus): { label: string; tone: string } {
  if (status === 'COMPLETED') return { label: 'Completed', tone: 'done' };
  if (status === 'READY') return { label: 'Ready', tone: 'ready' };
  if (status === 'IN_PROGRESS') return { label: 'Cooking', tone: 'cooking' };
  return { label: 'Pending', tone: 'pending' };
}

interface OrderGroup {
  orderKey: string;
  orderId: string;
  orderNumber: string;
  orderType: OrderType;
  tableNumber?: string | null;
  sectionName?: string | null;
  earliestCreatedAt: string;
  maxRevision: number;
  tickets: KitchenTicketDto[];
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
  const [focus, setFocus] = useState<FocusFilter>('ACTIVE');
  const [channelFilter, setChannelFilter] = useState<'ALL' | OrderType>('ALL');
  const [query, setQuery] = useState('');
  const [selectedOrderKey, setSelectedOrderKey] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const orderMap = useMemo(() => {
    const map = new Map<string, OrderDto>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const nonCancelledTickets = useMemo(
    () => tickets.filter((kt) => kt.status !== 'CANCELLED'),
    [tickets]
  );

  // Base groups filtered by channel + search query (used for accurate status counts)
  const baseGroups = useMemo<OrderGroup[]>(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, OrderGroup>();
    const sorted = [...nonCancelledTickets].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    for (const kt of sorted) {
      if (channelFilter !== 'ALL' && kt.orderType !== channelFilter) continue;
      if (q) {
        const linked = orderMap.get(kt.orderId);
        const itemText = kt.items.map((i) => i.name).join(' ');
        const haystack = [
          kt.ticketNumber,
          kt.orderNumber,
          kt.tableNumber ?? '',
          kt.sectionName ?? '',
          linked?.customerName ?? '',
          linked?.customerPhone ?? '',
          itemText,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) continue;
      }

      const key = kt.orderId || kt.orderNumber || kt.id;
      const existing = map.get(key);
      if (existing) {
        existing.tickets.push(kt);
        if (!existing.sectionName && kt.sectionName) existing.sectionName = kt.sectionName;
        if (!existing.tableNumber && kt.tableNumber) existing.tableNumber = kt.tableNumber;
        if (new Date(kt.createdAt).getTime() < new Date(existing.earliestCreatedAt).getTime()) {
          existing.earliestCreatedAt = kt.createdAt;
        }
        if (kt.revision > existing.maxRevision) existing.maxRevision = kt.revision;
      } else {
        map.set(key, {
          orderKey: key,
          orderId: kt.orderId,
          orderNumber: kt.orderNumber,
          orderType: kt.orderType,
          tableNumber: kt.tableNumber,
          sectionName: kt.sectionName,
          earliestCreatedAt: kt.createdAt,
          maxRevision: kt.revision,
          tickets: [kt],
        });
      }
    }
    return Array.from(map.values());
  }, [nonCancelledTickets, channelFilter, query, orderMap]);

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (const g of baseGroups) {
      if (deriveGroupStatus(g.tickets) === 'COMPLETED') completed += 1;
      else active += 1;
    }
    return { active, completed };
  }, [baseGroups]);

  const orderGroups = useMemo(() => {
    return baseGroups.filter((g) => {
      const isDone = deriveGroupStatus(g.tickets) === 'COMPLETED';
      return focus === 'COMPLETED' ? isDone : !isDone;
    });
  }, [baseGroups, focus]);

  useEffect(() => {
    if (orderGroups.length === 0) {
      setSelectedOrderKey(null);
      setMobileDetailOpen(false);
      return;
    }
    if (!selectedOrderKey || !orderGroups.some((g) => g.orderKey === selectedOrderKey)) {
      setSelectedOrderKey(orderGroups[0].orderKey);
      setMobileDetailOpen(false);
    }
  }, [orderGroups, selectedOrderKey]);

  const selectedGroup = useMemo(
    () => orderGroups.find((g) => g.orderKey === selectedOrderKey) ?? orderGroups[0] ?? null,
    [orderGroups, selectedOrderKey]
  );

  const hasActiveFilters = channelFilter !== 'ALL' || Boolean(query.trim());

  const resetAllFilters = () => {
    setChannelFilter('ALL');
    setQuery('');
  };

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const pageHeading = focus === 'COMPLETED' ? 'Completed Orders' : 'Kitchen Queue';

  return (
    <div style={{ padding: '16px 22px 24px', width: '100%' }}>
      <div className="kds-header-bar">
        <div className="kds-header-title-row">
          <h1 className="kds-page-title">{pageHeading}</h1>
          <span className="kds-order-count">
            {orderGroups.length} {orderGroups.length === 1 ? 'order' : 'orders'}
          </span>
        </div>

        <div className="k-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="kds-mode-tabs" role="tablist" aria-label="Kitchen order state">
            <button
              type="button"
              role="tab"
              aria-selected={focus === 'ACTIVE'}
              className={`kds-mode-tab${focus === 'ACTIVE' ? ' active' : ''}`}
              onClick={() => setFocus('ACTIVE')}
            >
              Active ({counts.active})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={focus === 'COMPLETED'}
              className={`kds-mode-tab${focus === 'COMPLETED' ? ' active' : ''}`}
              onClick={() => setFocus('COMPLETED')}
            >
              Completed ({counts.completed})
            </button>
          </div>
          <button
            type="button"
            className="pp-btn-outline"
            style={{ padding: '5px 11px', fontSize: 12, borderRadius: 0 }}
            disabled={refreshing}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={13} className={refreshing ? 'pp-spin' : undefined} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Single clean toolbar: Search + Order Type filters */}
      <div className="pp-kds-toolbar" style={{ marginBottom: 12 }}>
        <div className="pp-kds-search">
          <Search size={14} color="#6b7280" style={{ flexShrink: 0 }} />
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
          {(
            [
              { id: 'ALL', label: 'All Types' },
              { id: 'DINE_IN', label: 'Dine-In' },
              { id: 'DELIVERY', label: 'Delivery' },
              { id: 'TAKEAWAY', label: 'Takeaway' },
              { id: 'ONLINE_PICKUP', label: 'Pickup' },
            ] as const
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`pp-kds-pill-btn${channelFilter === ch.id ? ' active-dark' : ''}`}
              style={{ borderColor: channelFilter === ch.id ? '#94a3b8' : '#d1d5db' }}
              onClick={() => setChannelFilter(ch.id)}
            >
              {ch.label}
            </button>
          ))}

          {hasActiveFilters && (
            <button
              type="button"
              className="pp-kds-pill-btn"
              style={{ color: '#b91c1c', borderColor: '#fca5a5', background: '#fef2f2' }}
              onClick={resetAllFilters}
            >
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>
      </div>

      {kotError && (
        <div className="k-banner k-banner-warning" style={{ marginBottom: 12 }}>
          <span>
            <strong>Kitchen feed unavailable:</strong> {kotError}.
          </span>
          <button
            type="button"
            className="pp-btn-outline"
            style={{ padding: '4px 10px', fontSize: 12, borderRadius: 0 }}
            onClick={() => void handleRefresh()}
          >
            Retry
          </button>
        </div>
      )}

      {orderGroups.length === 0 ? (
        <div
          style={{
            border: '1px solid #d1d5db',
            background: '#ffffff',
            textAlign: 'center',
            padding: 40,
            color: '#6b7280',
          }}
        >
          No orders match the selected filters.
        </div>
      ) : (
        <div className={`kds-split${mobileDetailOpen ? ' mobile-detail' : ''}`}>
          <div className="kds-list-pane">
            <div className="kds-list-head">
              <span>Orders</span>
              <span>Status</span>
            </div>
            <div className="kds-list-scroll">
              {orderGroups.map((group) => {
                const isSelected = selectedGroup?.orderKey === group.orderKey;
                const delayed = group.tickets.some((kt) => isTicketDelayed(kt, nowMs));
                const statusInfo = statusMeta(deriveGroupStatus(group.tickets));
                const elapsed = formatElapsedSeconds(group.earliestCreatedAt, nowMs);
                const dishCount = group.tickets.reduce(
                  (sum, kt) => sum + kt.items.reduce((s, i) => s + i.quantity, 0),
                  0
                );
                const areaLabel = areaBadgeLabel(group.orderType, group.sectionName);
                const tableTitle = formatTableOnly(group.orderType, group.tableNumber);

                return (
                  <button
                    key={group.orderKey}
                    type="button"
                    className={`kds-order-item${isSelected ? ' selected' : ''}`}
                    onClick={() => {
                      setSelectedOrderKey(group.orderKey);
                      setMobileDetailOpen(true);
                    }}
                  >
                    <div className="kds-order-item-main">
                      <span className="kds-area-pill">{areaLabel}</span>
                      <div className="kds-order-num">{tableTitle}</div>
                      <div className="kds-order-sub">
                        #{group.orderNumber}
                        <span aria-hidden="true"> · </span>
                        {dishCount} {dishCount === 1 ? 'item' : 'items'}
                      </div>
                    </div>
                    <div className="kds-order-item-side">
                      <span className={`kds-status-tag ${statusInfo.tone}`}>
                        <span className="kds-status-dot" />
                        {statusInfo.label}
                      </span>
                      <span className={`kds-elapsed${delayed ? ' delayed' : ''}`}>
                        {formatDurationCompact(elapsed.seconds)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedGroup && (
            <div className="kds-detail-pane">
              {(() => {
                const delayed = selectedGroup.tickets.some((kt) => isTicketDelayed(kt, nowMs));
                const statusInfo = statusMeta(deriveGroupStatus(selectedGroup.tickets));
                const elapsed = formatElapsedSeconds(selectedGroup.earliestCreatedAt, nowMs);
                const totalDishes = selectedGroup.tickets.reduce(
                  (sum, kt) => sum + kt.items.reduce((s, i) => s + i.quantity, 0),
                  0
                );
                const linkedOrder = orderMap.get(selectedGroup.orderId);
                const canOpenOrder = Boolean(
                  linkedOrder && !['PAID', 'CANCELLED'].includes(linkedOrder.status)
                );

                return (
                  <>
                    <div className="kds-detail-head">
                      <button
                        type="button"
                        className="kds-mobile-back"
                        onClick={() => setMobileDetailOpen(false)}
                      >
                        <ArrowLeft size={14} /> All Orders
                      </button>
                      <div className="kds-detail-head-row">
                        <div className="kds-detail-title-group">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="kds-area-pill">
                              {areaBadgeLabel(selectedGroup.orderType, selectedGroup.sectionName)}
                            </span>
                            <h2 className="kds-detail-title" style={{ margin: 0 }}>
                              {formatTableOnly(selectedGroup.orderType, selectedGroup.tableNumber)}
                            </h2>
                          </div>
                          <div className="kds-detail-sub" style={{ flexWrap: 'wrap' }}>
                            <span>Order #{selectedGroup.orderNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {totalDishes} {totalDishes === 1 ? 'item' : 'items'}
                            </span>
                            {linkedOrder?.customerName && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{linkedOrder.customerName}</span>
                              </>
                            )}
                            {selectedGroup.maxRevision > 1 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Rev {selectedGroup.maxRevision}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="kds-detail-meta-right">
                          <span className={`kds-status-tag ${statusInfo.tone}`}>
                            <span className="kds-status-dot" />
                            {statusInfo.label}
                          </span>
                          <span className={`kds-detail-timer${delayed ? ' delayed' : ''}`}>
                            {formatDurationCompact(elapsed.seconds)}
                            {delayed ? ' overdue' : ''}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="kds-detail-body">
                      {selectedGroup.tickets.flatMap((kt) =>
                        kt.items.map((item) => {
                          const isAddonOnly = Boolean(item.variantName?.startsWith('Extra · '));
                          return (
                            <div key={`${kt.id}:${item.lineId}`} className="kds-item-row">
                              <span className={`kds-item-qty${item.quantity > 1 ? ' multi' : ''}`}>
                                {item.quantity}×
                              </span>
                              <div className="kds-item-info">
                                <div className="kds-item-name">
                                  {isAddonOnly ? item.variantName : item.name}
                                  {!isAddonOnly && item.variantName && (
                                    <span className="kds-item-variant"> · {item.variantName}</span>
                                  )}
                                </div>
                                {item.modifiers && item.modifiers.length > 0 && (
                                  <div className="kds-item-mod">{item.modifiers.join(' · ')}</div>
                                )}
                                {item.notes && <div className="kds-item-note">{item.notes}</div>}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {(linkedOrder || onPrintKot) && (
                      <div className="kds-detail-foot">
                        {onPrintKot && linkedOrder && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm"
                            style={{ borderRadius: 0 }}
                            onClick={() => onPrintKot(linkedOrder)}
                          >
                            <Printer size={13} /> Print KOT
                          </button>
                        )}
                        {canOpenOrder && linkedOrder && (
                          <button
                            type="button"
                            className="kds-action-btn start"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            onClick={() => onOpenOrder(linkedOrder)}
                          >
                            Open Order <ArrowUpRight size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
