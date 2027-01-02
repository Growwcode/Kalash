import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Flame, PauseCircle, PlayCircle } from 'lucide-react';
import type { KalasApiClient } from '../../../core/api';
import { formatElapsedSeconds } from '../../../core/permissions';
import { EmptyState, StatusBadge } from '../../../core/ui';
import type { KitchenStationDto, KitchenTicketDto } from '../../../core/contracts';

function isTicketDelayed(kt: KitchenTicketDto, nowMs: number): boolean {
  if (kt.status === 'COMPLETED' || kt.status === 'READY') return false;
  return formatElapsedSeconds(kt.createdAt, nowMs).seconds > kt.targetPrepMinutes * 60;
}

function formatTableOnly(orderType: string, tableNumber?: string | null): string {
  const raw = String(tableNumber ?? '').trim();
  if (raw && raw !== 'NA') return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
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

function areaToneClass(label: string): string {
  const str = label.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 5;
  }
  return `tone-${Math.abs(hash)}`;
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

function deriveGroupStatus(groupTickets: KitchenTicketDto[]): KitchenTicketDto['status'] {
  if (groupTickets.every((t) => t.status === 'COMPLETED')) return 'COMPLETED';
  if (groupTickets.every((t) => t.status === 'READY' || t.status === 'COMPLETED')) return 'READY';
  if (groupTickets.some((t) => t.status === 'IN_PROGRESS' || t.status === 'READY')) return 'IN_PROGRESS';
  return 'PENDING';
}

function statusMeta(status: KitchenTicketDto['status']): { label: string; tone: 'pending' | 'cooking' | 'ready' | 'done' } {
  if (status === 'IN_PROGRESS') return { label: 'In Progress', tone: 'cooking' };
  if (status === 'READY') return { label: 'Ready', tone: 'ready' };
  if (status === 'COMPLETED') return { label: 'Completed', tone: 'done' };
  return { label: 'Pending', tone: 'pending' };
}

interface OrderGroup {
  orderKey: string;
  orderNumber: string;
  orderType: KitchenTicketDto['orderType'];
  tableNumber?: string | null;
  sectionName?: string | null;
  earliestCreatedAt: string;
  maxRevision: number;
  tickets: KitchenTicketDto[];
}

export function KitchenStatusPage({
  api,
  tickets,
  stations,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [viewMode, setViewMode] = useState<'ACTIVE' | 'COMPLETED' | 'STATIONS'>('ACTIVE');
  const [stationFilter, setStationFilter] = useState<string | null>(null);
  const [selectedOrderKey, setSelectedOrderKey] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const scopedTickets = useMemo(() => {
    return tickets.filter((kt) => {
      const modeOk = viewMode === 'COMPLETED' ? kt.status === 'COMPLETED' : kt.status !== 'COMPLETED';
      if (!modeOk) return false;
      if (stationFilter && (kt.station || 'MAIN_KITCHEN') !== stationFilter) return false;
      return true;
    });
  }, [tickets, viewMode, stationFilter]);

  const orderGroups = useMemo<OrderGroup[]>(() => {
    const map = new Map<string, OrderGroup>();
    for (const kt of scopedTickets) {
      const key = kt.orderId || kt.orderNumber;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          orderKey: key,
          orderNumber: kt.orderNumber,
          orderType: kt.orderType,
          tableNumber: kt.tableNumber,
          sectionName: kt.sectionName,
          earliestCreatedAt: kt.createdAt,
          maxRevision: kt.revision,
          tickets: [kt],
        });
      } else {
        existing.tickets.push(kt);
        if (kt.createdAt < existing.earliestCreatedAt) existing.earliestCreatedAt = kt.createdAt;
        if (kt.revision > existing.maxRevision) existing.maxRevision = kt.revision;
      }
    }
    return Array.from(map.values());
  }, [scopedTickets]);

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

  const runAction = async (key: string, fn: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update kitchen ticket', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <>
      <div className="kds-header-bar">
        <div className="kds-header-title-row">
          <h1 className="kds-page-title">
            {viewMode === 'ACTIVE'
              ? 'Kitchen Queue'
              : viewMode === 'COMPLETED'
                ? 'Completed Orders'
                : 'Kitchen Stations & SLA'}
          </h1>
          {viewMode !== 'STATIONS' && (
            <span className="kds-order-count">
              {orderGroups.length} {orderGroups.length === 1 ? 'order' : 'orders'}
            </span>
          )}
        </div>

        <div className="kds-mode-tabs" role="tablist" aria-label="Kitchen view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'ACTIVE'}
            className={`kds-mode-tab${viewMode === 'ACTIVE' ? ' active' : ''}`}
            onClick={() => setViewMode('ACTIVE')}
          >
            Active Queue
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'COMPLETED'}
            className={`kds-mode-tab${viewMode === 'COMPLETED' ? ' active' : ''}`}
            onClick={() => setViewMode('COMPLETED')}
          >
            Completed
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'STATIONS'}
            className={`kds-mode-tab${viewMode === 'STATIONS' ? ' active' : ''}`}
            onClick={() => setViewMode('STATIONS')}
          >
            Stations &amp; SLA ({stations.length})
          </button>
        </div>
      </div>

      {stationFilter && viewMode !== 'STATIONS' && (
        <div className="k-banner k-banner-info" style={{ marginBottom: 12 }}>
          <span>Filtering queue by station: <strong>{stationFilter.replace(/_/g, ' ')}</strong></span>
          <button type="button" className="k-btn k-btn-sm" onClick={() => setStationFilter(null)}>
            Show All Stations
          </button>
        </div>
      )}

      {viewMode === 'STATIONS' ? (
        stations.length === 0 ? (
          <EmptyState title="No kitchen stations found" description="Stations are initialized automatically per branch." />
        ) : (
          <div className="k-grid k-grid-2">
            {stations.map((st) => {
              const activeCount = tickets.filter(
                (kt) => kt.station === st.code && kt.status !== 'COMPLETED'
              ).length;
              return (
                <div key={st.id} className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="k-between">
                    <div className="k-row" style={{ gap: 8 }}>
                      <Flame size={18} color={st.active ? 'var(--primary)' : '#9ca3af'} />
                      <div>
                        <strong style={{ fontSize: 15 }}>{st.name || st.code}</strong>
                        <div className="k-muted k-mono">{st.code} · {activeCount} active tickets</div>
                      </div>
                    </div>
                    <StatusBadge status={st.active ? 'ACTIVE' : 'PAUSED'} />
                  </div>

                  <div className="k-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <div className="k-row" style={{ gap: 8 }}>
                      <span className="k-muted">Target Prep SLA:</span>
                      <select
                        className="k-select"
                        style={{ width: 'auto' }}
                        disabled={busyKey === st.id}
                        value={st.targetPrepMinutes}
                        onChange={(e) =>
                          void runAction(st.id, async () => {
                            await api.patch(`/api/v1/kitchen/stations/${st.id}`, {
                              targetPrepMinutes: Number(e.target.value),
                              active: st.active,
                            });
                            pushToast(`Updated ${st.name} SLA to ${e.target.value} mins`, 'success');
                          })
                        }
                      >
                        {[10, 12, 15, 20, 25, 30, 45].map((m) => (
                          <option key={m} value={m}>{m} mins</option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      className={`k-btn k-btn-sm ${st.active ? '' : 'k-btn-success'}`}
                      disabled={busyKey === st.id}
                      onClick={() =>
                        void runAction(st.id, async () => {
                          await api.patch(`/api/v1/kitchen/stations/${st.id}`, {
                            targetPrepMinutes: st.targetPrepMinutes,
                            active: !st.active,
                          });
                          pushToast(`${st.name} ${st.active ? 'paused' : 'resumed'}`, 'success');
                        })
                      }
                    >
                      {st.active ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                      {st.active ? 'Pause Station' : 'Resume Station'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : orderGroups.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 40, color: '#6b7280' }}>
          No orders in this kitchen view.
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
                const groupStatus = deriveGroupStatus(group.tickets);
                const statusInfo = statusMeta(groupStatus);
                const elapsed = formatElapsedSeconds(group.earliestCreatedAt, nowMs);
                const dishCount = group.tickets.reduce(
                  (sum, kt) => sum + kt.items.reduce((s, i) => s + i.quantity, 0),
                  0
                );
                const areaLabel = areaBadgeLabel(group.orderType, group.sectionName);
                const areaTone = areaToneClass(areaLabel);
                const tableTitle = formatTableOnly(group.orderType, group.tableNumber);
                return (
                  <button
                    key={group.orderKey}
                    type="button"
                    className={`kds-order-item ${areaTone}${isSelected ? ' selected' : ''}`}
                    onClick={() => {
                      setSelectedOrderKey(group.orderKey);
                      setMobileDetailOpen(true);
                    }}
                  >
                    <div className="kds-order-item-main">
                      <span className={`kds-area-pill ${areaTone}`}>{areaLabel}</span>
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
                const groupStatus = deriveGroupStatus(selectedGroup.tickets);
                const statusInfo = statusMeta(groupStatus);
                const elapsed = formatElapsedSeconds(selectedGroup.earliestCreatedAt, nowMs);
                const totalDishes = selectedGroup.tickets.reduce(
                  (sum, kt) => sum + kt.items.reduce((s, i) => s + i.quantity, 0),
                  0
                );
                const pendingTickets = selectedGroup.tickets.filter((kt) => kt.status === 'PENDING');
                const activeTickets = selectedGroup.tickets.filter((kt) => kt.status !== 'COMPLETED');
                const completedTickets = selectedGroup.tickets.filter((kt) => kt.status === 'COMPLETED');

                return (
                  <>
                    <div className="kds-detail-head">
                      <button type="button" className="kds-mobile-back" onClick={() => setMobileDetailOpen(false)}>
                        <ArrowLeft size={14} /> All Orders
                      </button>
                      <div className="kds-detail-head-row">
                        <div className="kds-detail-title-group">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className={`kds-area-pill ${areaToneClass(areaBadgeLabel(selectedGroup.orderType, selectedGroup.sectionName))}`}>
                              {areaBadgeLabel(selectedGroup.orderType, selectedGroup.sectionName)}
                            </span>
                            <h2 className="kds-detail-title" style={{ margin: 0 }}>
                              {formatTableOnly(selectedGroup.orderType, selectedGroup.tableNumber)}
                            </h2>
                          </div>
                          <div className="kds-detail-sub">
                            <span>Order #{selectedGroup.orderNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>{totalDishes} {totalDishes === 1 ? 'item' : 'items'}</span>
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
                            <div key={`${kt.id}-${item.lineId}`} className="kds-item-row">
                              <span className={`kds-item-qty${item.quantity > 1 ? ' multi' : ''}`}>
                                {item.quantity}×
                              </span>
                              <div className="kds-item-info">
                                <div className="kds-item-name">
                                  {item.name}
                                  {!isAddonOnly && item.variantName && (
                                    <span className="kds-item-variant"> · {item.variantName}</span>
                                  )}
                                </div>
                                {isAddonOnly ? (
                                  <div className="kds-item-mod">
                                    Extra Addon · {item.variantName?.replace(/^Extra · /, '')}
                                  </div>
                                ) : (
                                  item.modifiers.length > 0 && (
                                    <div className="kds-item-mod">+ {item.modifiers.join(', ')}</div>
                                  )
                                )}
                                {item.notes && <div className="kds-item-note">Note: {item.notes}</div>}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <div className="kds-detail-foot">
                      {pendingTickets.length > 0 && (
                        <button
                          type="button"
                          className="kds-action-btn start"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(`start-ord-${selectedGroup.orderKey}`, async () => {
                              await Promise.all(pendingTickets.map((kt) => api.post(`/api/v1/kitchen/tickets/${kt.id}/start`)));
                            })
                          }
                        >
                          {busyKey === `start-ord-${selectedGroup.orderKey}` ? 'Starting...' : 'Start Preparation'}
                        </button>
                      )}
                      {activeTickets.length > 0 && pendingTickets.length === 0 && (
                        <button
                          type="button"
                          className="kds-action-btn complete"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(`bump-ord-${selectedGroup.orderKey}`, async () => {
                              await Promise.all(activeTickets.map((kt) => api.post(`/api/v1/kitchen/tickets/${kt.id}/complete`)));
                              pushToast(`Completed Order #${selectedGroup.orderNumber}`, 'success');
                            })
                          }
                        >
                          {busyKey === `bump-ord-${selectedGroup.orderKey}` ? 'Completing...' : 'Complete Order'}
                        </button>
                      )}
                      {activeTickets.length === 0 && completedTickets.length > 0 && (
                        <button
                          type="button"
                          className="k-btn"
                          disabled={busyKey !== null}
                          onClick={() =>
                            void runAction(`recall-ord-${selectedGroup.orderKey}`, async () => {
                              await Promise.all(completedTickets.map((kt) => api.post(`/api/v1/kitchen/tickets/${kt.id}/recall`)));
                              pushToast(`Recalled Order #${selectedGroup.orderNumber}`, 'info');
                            })
                          }
                        >
                          Recall Order
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </>
  );
}
