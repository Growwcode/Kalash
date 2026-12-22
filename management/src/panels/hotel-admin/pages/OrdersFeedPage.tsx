import { useMemo, useState } from 'react';
import { BellRing, Check, Eye, Receipt, Search, Trash2 } from 'lucide-react';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { OrderDto, WaiterCallDto } from '../../../core/contracts';

export function OrdersFeedPage({
  api,
  orders,
  waiterCalls = [],
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  waiterCalls?: WaiterCallDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [detailOrder, setDetailOrder] = useState<OrderDto | null>(null);
  const [discardTarget, setDiscardTarget] = useState<OrderDto | null>(null);
  const [discardReason, setDiscardReason] = useState('Cancelled by Owner');
  const [discarding, setDiscarding] = useState(false);

  const openCalls = useMemo(
    () => waiterCalls.filter((c) => c.status === 'OPEN' && c.reason !== 'BILL_REQUEST'),
    [waiterCalls]
  );
  const billRequestRecords = useMemo(
    () =>
      waiterCalls
        .filter((c) => c.reason === 'BILL_REQUEST')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [waiterCalls]
  );

  const sorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...orders]
      .filter((o) => {
        if (statusFilter === 'ACTIVE' && ['PAID', 'CANCELLED'].includes(o.status)) return false;
        if (statusFilter !== 'ALL' && statusFilter !== 'ACTIVE' && o.status !== statusFilter) return false;
        if (channelFilter !== 'ALL' && o.orderType !== channelFilter) return false;
        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          (o.tableNumber ?? '').toLowerCase().includes(q) ||
          (o.customerName ?? '').toLowerCase().includes(q) ||
          (o.customerPhone ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'PENDING_WAITER' && b.status !== 'PENDING_WAITER') return -1;
        if (b.status === 'PENDING_WAITER' && a.status !== 'PENDING_WAITER') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [orders, search, statusFilter, channelFilter]);

  const awaitingCount = useMemo(() => orders.filter((o) => o.status === 'PENDING_WAITER').length, [orders]);
  const activeCount = useMemo(() => orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status)).length, [orders]);

  const handleDiscard = async () => {
    if (!discardTarget) return;
    setDiscarding(true);
    try {
      await api.post(`/api/v1/orders/${discardTarget.id}/discard`, {
        reason: discardReason.trim() || 'Cancelled by Owner',
      });
      pushToast(`Order ${discardTarget.orderNumber} discarded`, 'info');
      setDiscardTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to discard order', 'error');
    } finally {
      setDiscarding(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Live orders and table waiter calls"
      />

      {openCalls.length > 0 && (
        <div className="k-card" style={{ marginBottom: 16, borderLeft: '4px solid var(--primary)', background: '#fff5f5' }}>
          <div className="k-row" style={{ marginBottom: 8, gap: 8 }}>
            <BellRing size={16} color="var(--primary)" />
            <strong style={{ color: '#991b1b' }}>Live Table Waiter Calls ({openCalls.length})</strong>
          </div>
          <div className="k-row" style={{ gap: 8 }}>
            {openCalls.map((call) => (
              <div
                key={call.id}
                className="k-row"
                style={{
                  background: '#fff',
                  border: '1px solid #fecaca',
                  borderRadius: 8,
                  padding: '6px 10px',
                  gap: 10,
                }}
              >
                <span>
                  <strong>Table {call.tableNumber}</strong>
                  {call.note ? ` · ${call.note}` : ''}
                </span>
                <button
                  type="button"
                  className="k-btn k-btn-sm k-btn-primary"
                  disabled={busyId === call.id}
                  onClick={async () => {
                    setBusyId(call.id);
                    try {
                      await api.post(`/api/v1/waiter/calls/${call.id}/ack`);
                      pushToast(`Acknowledged Table ${call.tableNumber}`, 'success');
                      await onReload();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Unable to acknowledge call', 'error');
                    } finally {
                      setBusyId(null);
                    }
                  }}
                >
                  <Check size={13} /> Acknowledge
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Awaiting Kitchen Confirm" value={awaitingCount} tone={awaitingCount > 0 ? 'warning' : 'neutral'} onClick={() => setStatusFilter('PENDING_WAITER')} />
        <StatCard label="Active Orders" value={activeCount} tone="info" onClick={() => setStatusFilter('ACTIVE')} />
        <StatCard label="Open Table Calls" value={openCalls.length} tone={openCalls.length > 0 ? 'danger' : 'success'} />
      </div>

      {billRequestRecords.length > 0 && (
        <div className="k-card" style={{ marginBottom: 16 }}>
          <div className="k-between" style={{ marginBottom: 10 }}>
            <div className="k-row" style={{ gap: 8 }}>
              <Receipt size={16} color="var(--primary)" />
              <h3 className="k-card-title" style={{ margin: 0 }}>
                Customer Bill Requests ({billRequestRecords.length})
              </h3>
            </div>
            <span className="k-muted" style={{ fontSize: 12 }}>
              {billRequestRecords.filter((r) => r.status !== 'COMPLETED').length} active
            </span>
          </div>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Table</th>
                  <th>Order #</th>
                  <th>Amount</th>
                  <th>Requested At</th>
                  <th>Status</th>
                  <th>Accepted By</th>
                  <th>Delivered By</th>
                </tr>
              </thead>
              <tbody>
                {billRequestRecords.slice(0, 15).map((req) => (
                  <tr key={req.id}>
                    <td><strong>{req.seatLabel || `Table ${req.tableNumber}`}</strong></td>
                    <td className="k-mono">{req.orderNumber || '-'}</td>
                    <td>{req.totalMinor != null ? formatMoneyMinor(req.totalMinor) : '-'}</td>
                    <td className="k-muted">{new Date(req.createdAt).toLocaleString()}</td>
                    <td>
                      <StatusBadge
                        status={req.status === 'COMPLETED' ? 'PAID' : req.status === 'ACKNOWLEDGED' ? 'ACTIVE' : 'PENDING'}
                        label={req.status === 'COMPLETED' ? 'DELIVERED' : req.status === 'ACKNOWLEDGED' ? 'ACCEPTED' : 'REQUESTED'}
                      />
                    </td>
                    <td>
                      {req.acknowledgedBy || req.acknowledgedByName ? (
                        <>
                          <strong>{req.acknowledgedBy || req.acknowledgedByName}</strong>
                          {req.acknowledgedByRole ? (
                            <div className="k-muted" style={{ fontSize: 11 }}>{req.acknowledgedByRole.replace(/_/g, ' ')}</div>
                          ) : null}
                        </>
                      ) : (
                        <span className="k-muted">-</span>
                      )}
                    </td>
                    <td>
                      {req.completedBy || req.completedByName ? (
                        <>
                          <strong>{req.completedBy || req.completedByName}</strong>
                          {req.completedAt ? (
                            <div className="k-muted" style={{ fontSize: 11 }}>{new Date(req.completedAt).toLocaleTimeString()}</div>
                          ) : null}
                        </>
                      ) : (
                        <span className="k-muted">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div className="k-row" style={{ gap: 8 }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 32 }}
              placeholder="Search order #, table, guest, phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="k-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Statuses</option>
            <option value="PENDING_WAITER">Awaiting Confirm</option>
            <option value="ACTIVE">All Active</option>
            <option value="IN_KITCHEN">In Kitchen</option>
            <option value="READY">Ready</option>
            <option value="BILLED">Billed</option>
            <option value="PAID">Paid</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <select className="k-select" style={{ width: 'auto' }} value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}>
            <option value="ALL">All Channels</option>
            <option value="DINE_IN">Dine In</option>
            <option value="DELIVERY">Delivery</option>
            <option value="TAKEAWAY">Takeaway</option>
            <option value="ONLINE_PICKUP">Pickup</option>
          </select>
        </div>
      </div>

      {sorted.length === 0 ? (
        <EmptyState title="No orders match filter" description="New customer, QR, waiter, and POS orders appear here in real time." />
      ) : (
        <div className="k-table-wrap">
          <table className="k-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Channel</th>
                <th>Table / Guest</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((o) => {
                const canDiscard = !['PAID', 'CANCELLED', 'BILLED'].includes(o.status);
                return (
                  <tr key={o.id}>
                    <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                    <td>{o.orderType.replace(/_/g, ' ')}</td>
                    <td>{o.tableNumber ? `Table ${o.tableNumber}` : o.customerName ?? '-'}</td>
                    <td>{o.items.length}</td>
                    <td><strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong></td>
                    <td><StatusBadge status={o.status} /></td>
                    <td className="k-muted">{new Date(o.createdAt).toLocaleString()}</td>
                    <td>
                      <div className="k-row" style={{ gap: 6 }}>
                        <button type="button" className="k-btn k-btn-sm" onClick={() => setDetailOrder(o)}>
                          <Eye size={13} /> Items
                        </button>
                        {o.status === 'PENDING_WAITER' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-primary"
                            disabled={busyId === o.id}
                            onClick={async () => {
                              setBusyId(o.id);
                              try {
                                await api.post(`/api/v1/orders/${o.id}/accept-to-kitchen`);
                                pushToast(`Order ${o.orderNumber} sent to kitchen`, 'success');
                                await onReload();
                              } catch (err) {
                                pushToast(err instanceof Error ? err.message : 'Unable to confirm order', 'error');
                              } finally {
                                setBusyId(null);
                              }
                            }}
                          >
                            Confirm → Kitchen
                          </button>
                        )}
                        {canDiscard && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            onClick={() => {
                              setDiscardReason('Cancelled by Owner');
                              setDiscardTarget(o);
                            }}
                            aria-label={`Discard ${o.orderNumber}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(detailOrder)} title={detailOrder ? `Order ${detailOrder.orderNumber}` : ''} onClose={() => setDetailOrder(null)}>
        {detailOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between" style={{ fontSize: 13 }}>
              <span>
                <strong>{detailOrder.orderType.replace(/_/g, ' ')}</strong> ·{' '}
                {detailOrder.tableNumber ? `Table ${detailOrder.tableNumber}` : detailOrder.customerName ?? 'Guest'}
                {detailOrder.customerPhone ? ` · ${detailOrder.customerPhone}` : ''}
              </span>
              <StatusBadge status={detailOrder.status} />
            </div>
            {detailOrder.deliveryAddress && (
              <div className="k-muted">Delivery Address: {detailOrder.deliveryAddress}</div>
            )}
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Kitchen</th></tr></thead>
                <tbody>
                  {detailOrder.items.map((it) => (
                    <tr key={it.lineId}>
                      <td>
                        <strong>{it.nameSnapshot}</strong>
                        {it.variantName ? <span className="k-muted"> ({it.variantName})</span> : null}
                      </td>
                      <td>{it.quantity}</td>
                      <td>{formatMoneyMinor(it.unitPriceMinor + it.modifierTotalMinor, detailOrder.totals.currency)}</td>
                      <td><StatusBadge status={it.kitchenStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="k-between" style={{ fontWeight: 700, fontSize: 15 }}>
              <span>Order Total</span>
              <span>{formatMoneyMinor(detailOrder.totals.totalMinor, detailOrder.totals.currency)}</span>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(discardTarget)}
        title={`Discard Order ${discardTarget?.orderNumber ?? ''}?`}
        message="This cancels the unbilled order, frees any occupied chairs/tables, and restores deducted inventory."
        confirmLabel="Discard Order"
        busy={discarding}
        onConfirm={handleDiscard}
        onClose={() => setDiscardTarget(null)}
      />
    </>
  );
}
