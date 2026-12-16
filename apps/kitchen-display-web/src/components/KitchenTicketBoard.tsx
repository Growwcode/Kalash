import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { KalasApiClient } from '../core/api';
import { formatElapsedSeconds } from '../core/permissions';
import type { KitchenTicketDto } from '../core/contracts';

export interface KitchenStationDto {
  id: string;
  code: string;
  name: string;
  targetPrepMinutes: number;
  active: boolean;
}

export function isTicketDelayed(kt: KitchenTicketDto, nowMs: number): boolean {
  if (kt.status === 'COMPLETED' || kt.status === 'READY' || kt.status === 'CANCELLED') return false;
  return formatElapsedSeconds(kt.createdAt, nowMs).seconds > kt.targetPrepMinutes * 60;
}

function formatStationName(code: string): string {
  return code
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatChannelLabel(orderType: string, tableNumber?: string | null): string {
  if (tableNumber && tableNumber !== 'NA') return `Table ${tableNumber}`;
  if (orderType === 'DINE_IN') return 'Dine-In (NA)';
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
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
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
  earliestCreatedAt: string;
  maxRevision: number;
  tickets: KitchenTicketDto[];
}

export function KitchenTicketBoard({
  title,
  tickets,
  stations,
  selectedStation,
  onSelectStation,
  showStationFilter = false,
  nowMs,
  api,
  onReload,
  pushToast,
}: {
  title: string;
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  selectedStation: string;
  onSelectStation: (stationCode: string) => void;
  showStationFilter?: boolean;
  nowMs: number;
  api: KalasApiClient;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [selectedOrderKey, setSelectedOrderKey] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const stationFiltered = useMemo(() => {
    if (!showStationFilter || selectedStation === 'ALL') return tickets;
    return tickets.filter((kt) => kt.station === selectedStation);
  }, [tickets, showStationFilter, selectedStation]);

  const orderGroups = useMemo<OrderGroup[]>(() => {
    const map = new Map<string, OrderGroup>();
    for (const kt of stationFiltered) {
      const key = kt.orderId || kt.orderNumber;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          orderKey: key,
          orderNumber: kt.orderNumber,
          orderType: kt.orderType,
          tableNumber: kt.tableNumber,
          earliestCreatedAt: kt.createdAt,
          maxRevision: kt.revision,
          tickets: [kt],
        });
      } else {
        existing.tickets.push(kt);
        if (kt.createdAt < existing.earliestCreatedAt) {
          existing.earliestCreatedAt = kt.createdAt;
        }
        if (kt.revision > existing.maxRevision) {
          existing.maxRevision = kt.revision;
        }
      }
    }
    return Array.from(map.values());
  }, [stationFiltered]);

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
        <h1 className="kds-page-title">{title}</h1>
        <span className="kds-order-count">
          {orderGroups.length} {orderGroups.length === 1 ? 'order' : 'orders'}
        </span>
      </div>

      {showStationFilter && (
        <div className="k-row" style={{ marginBottom: 14, gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`k-btn k-btn-sm ${selectedStation === 'ALL' ? 'k-btn-primary' : ''}`}
            onClick={() => onSelectStation('ALL')}
          >
            All Stations ({tickets.length})
          </button>
          {stations.map((s) => {
            const stCount = tickets.filter((t) => t.station === s.code).length;
            return (
              <button
                key={s.id}
                type="button"
                className={`k-btn k-btn-sm ${selectedStation === s.code ? 'k-btn-primary' : ''}`}
                onClick={() => onSelectStation(s.code)}
              >
                {formatStationName(s.code)} ({stCount})
              </button>
            );
          })}
        </div>
      )}

      {orderGroups.length === 0 ? (
        <div className="k-card" style={{ textAlign: 'center', padding: 40, color: '#6b7280' }}>
          No orders in this kitchen view.
        </div>
      ) : (
        <div className={`kds-split${mobileDetailOpen ? ' mobile-detail' : ''}`}>
          {/* Left Part: Grounded Orders List */}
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
                      <div className="kds-order-num">#{group.orderNumber}</div>
                      <div className="kds-order-sub">
                        {formatChannelLabel(group.orderType, group.tableNumber)}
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

          {/* Right Part: Kitchen Prep Sheet */}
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
                      <button
                        type="button"
                        className="kds-mobile-back"
                        onClick={() => setMobileDetailOpen(false)}
                      >
                        <ArrowLeft size={14} /> All Orders
                      </button>
                      <div className="kds-detail-head-row">
                        <div className="kds-detail-title-group">
                          <h2 className="kds-detail-title">
                            {formatChannelLabel(selectedGroup.orderType, selectedGroup.tableNumber)}
                          </h2>
                          <div className="kds-detail-sub">
                            <span>Order #{selectedGroup.orderNumber}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {totalDishes} {totalDishes === 1 ? 'item' : 'items'}
                            </span>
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
                                {item.notes && (
                                  <div className="kds-item-note">Note: {item.notes}</div>
                                )}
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
