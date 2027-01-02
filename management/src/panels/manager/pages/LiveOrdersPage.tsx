import { useMemo, useState } from 'react';
import { ArrowRightLeft, Eye, RefreshCw, Search, XCircle } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor, formatTableWithArea } from '../../../core/permissions';
import type { DiningTableDto, OrderDto } from '../../../core/contracts';

type OrdersTab = 'active' | 'ready' | 'bill_requested' | 'all';

export function LiveOrdersPage({
  api,
  orders,
  allOrders,
  tables,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  allOrders: OrderDto[];
  tables: DiningTableDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<OrdersTab>('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<OrderDto | null>(null);
  const [transferOrder, setTransferOrder] = useState<OrderDto | null>(null);
  const [targetTableId, setTargetTableId] = useState('');
  const [cancelOrder, setCancelOrder] = useState<OrderDto | null>(null);
  const [cancelReason, setCancelReason] = useState('Customer requested cancellation');

  const readyCount = useMemo(() => orders.filter((o) => o.status === 'READY').length, [orders]);
  const billReqCount = useMemo(() => orders.filter((o) => o.status === 'BILL_REQUESTED').length, [orders]);
  const pendingWaiterCount = useMemo(() => orders.filter((o) => o.status === 'PENDING_WAITER').length, [orders]);
  const inKitchenCount = useMemo(() => orders.filter((o) => ['CONFIRMED', 'IN_KITCHEN'].includes(o.status)).length, [orders]);

  const sourceList = useMemo(() => {
    if (tab === 'active') return orders;
    if (tab === 'ready') return orders.filter((o) => o.status === 'READY');
    if (tab === 'bill_requested') return orders.filter((o) => o.status === 'BILL_REQUESTED');
    return allOrders.length > 0 ? allOrders : orders;
  }, [tab, orders, allOrders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableNumber ?? '').toLowerCase().includes(q) ||
        (o.sectionName ?? '').toLowerCase().includes(q) ||
        (o.customerName ?? '').toLowerCase().includes(q) ||
        o.orderType.toLowerCase().includes(q)
    );
  }, [sourceList, search]);

  const transitionStatus = async (orderId: string, status: string, reason: string) => {
    setBusyId(orderId);
    try {
      await api.patch(`/api/v1/orders/${orderId}/status`, { status, reason });
      pushToast(`Order moved to ${status.replace(/_/g, ' ')}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update status', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Live Orders & Service Control"
        subtitle="Track dining/takeaway/delivery progression, transfer tables, mark served, or cancel orders cleanly."
        actions={
          <button type="button" className="k-btn" onClick={() => void onReload()}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Awaiting Confirm" value={pendingWaiterCount} tone="warning" />
        <StatCard label="In Kitchen" value={inKitchenCount} tone="info" />
        <StatCard label="Ready to Serve" value={readyCount} tone="success" />
        <StatCard label="Bill Requested" value={billReqCount} />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'active' ? 'k-btn-primary' : ''}`} onClick={() => setTab('active')}>
              Active ({orders.length})
            </button>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'ready' ? 'k-btn-primary' : ''}`} onClick={() => setTab('ready')}>
              Ready to Serve ({readyCount})
            </button>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'bill_requested' ? 'k-btn-primary' : ''}`} onClick={() => setTab('bill_requested')}>
              Bill Requested ({billReqCount})
            </button>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'all' ? 'k-btn-primary' : ''}`} onClick={() => setTab('all')}>
              All History ({allOrders.length})
            </button>
          </div>
          <div style={{ position: 'relative', width: 240 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search order #, table, guest..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No orders matching filter" description="Live branch orders will appear here in real time." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Order #</th><th>Table / Channel</th><th>Items</th><th>Total</th><th>Status</th><th>Time</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr key={o.id}>
                    <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                    <td>{formatTableWithArea(o.tableNumber, o.sectionName) || o.orderType.replace(/_/g, ' ')}</td>
                    <td>{(o.items ?? []).map((i) => `${i.quantity}× ${i.nameSnapshot}`).join(', ')}</td>
                    <td><strong>{formatMoneyMinor(o.totals?.totalMinor ?? 0, o.totals?.currency)}</strong></td>
                    <td><StatusBadge status={o.status} /></td>
                    <td className="k-muted">{new Date(o.createdAt).toLocaleTimeString()}</td>
                    <td>
                      <div className="k-row" style={{ gap: 6 }}>
                        <button type="button" className="k-btn k-btn-sm" onClick={() => setDetailOrder(o)}>
                          <Eye size={13} /> Details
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
                        {['CONFIRMED', 'IN_KITCHEN'].includes(o.status) && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm"
                            disabled={busyId === o.id}
                            onClick={() => void transitionStatus(o.id, 'READY', 'Manager marked ready')}
                          >
                            Mark Ready
                          </button>
                        )}
                        {o.status === 'READY' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-success"
                            disabled={busyId === o.id}
                            onClick={() => void transitionStatus(o.id, 'SERVED', 'Manager marked served')}
                          >
                            Mark Served
                          </button>
                        )}
                        {['IN_KITCHEN', 'READY', 'SERVED'].includes(o.status) && o.orderType === 'DINE_IN' && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm"
                            onClick={() => {
                              setTransferOrder(o);
                              setTargetTableId(tables.find((t) => t.id !== o.tableId && t.status === 'AVAILABLE')?.id ?? tables[0]?.id ?? '');
                            }}
                          >
                            <ArrowRightLeft size={13} /> Move Table
                          </button>
                        )}
                        {!['PAID', 'CANCELLED', 'BILLED'].includes(o.status) && (
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            onClick={() => {
                              setCancelOrder(o);
                              setCancelReason('Customer requested cancellation');
                            }}
                          >
                            <XCircle size={13} /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={Boolean(detailOrder)} title={detailOrder ? `Order ${detailOrder.orderNumber}` : ''} onClose={() => setDetailOrder(null)}>
        {detailOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between">
              <span>{formatTableWithArea(detailOrder.tableNumber, detailOrder.sectionName) || detailOrder.orderType} · By {detailOrder.createdByName || '-'}</span>
              <StatusBadge status={detailOrder.status} />
            </div>
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Kitchen</th><th>Price</th></tr></thead>
                <tbody>
                  {detailOrder.items.map((it) => (
                    <tr key={it.lineId}>
                      <td><strong>{it.nameSnapshot}</strong>{it.variantName ? ` (${it.variantName})` : ''}</td>
                      <td>{it.quantity}</td>
                      <td><StatusBadge status={it.kitchenStatus} /></td>
                      <td>{formatMoneyMinor((it.unitPriceMinor + it.modifierTotalMinor) * it.quantity, detailOrder.totals.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="k-between" style={{ fontWeight: 700, fontSize: 15 }}>
              <span>Total</span>
              <span>{formatMoneyMinor(detailOrder.totals.totalMinor, detailOrder.totals.currency)}</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(transferOrder)} title={`Transfer Table — ${transferOrder?.orderNumber ?? ''}`} onClose={() => setTransferOrder(null)}>
        {transferOrder && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!targetTableId) return;
              setBusyId(transferOrder.id);
              try {
                await api.post(`/api/v1/orders/${transferOrder.id}/transfer-table`, {
                  targetTableId,
                  reason: 'Manager table transfer',
                });
                pushToast(`Transferred ${transferOrder.orderNumber}`, 'success');
                setTransferOrder(null);
                await onReload();
              } catch (err) {
                pushToast(err instanceof Error ? err.message : 'Unable to transfer table', 'error');
              } finally {
                setBusyId(null);
              }
            }}
          >
            <div className="k-field">
              <label className="k-label">Target Table</label>
              <select className="k-select" required value={targetTableId} onChange={(e) => setTargetTableId(e.target.value)}>
                {tables
                  .filter((t) => t.id !== transferOrder.tableId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} ({t.sectionName} · {t.status})
                    </option>
                  ))}
              </select>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="k-btn" onClick={() => setTransferOrder(null)}>Cancel</button>
              <button type="submit" className="k-btn k-btn-primary" disabled={busyId === transferOrder.id}>Transfer</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(cancelOrder)} title={`Cancel Order ${cancelOrder?.orderNumber ?? ''}`} onClose={() => setCancelOrder(null)}>
        {cancelOrder && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await transitionStatus(cancelOrder.id, 'CANCELLED', cancelReason.trim() || 'Cancelled by Manager');
              setCancelOrder(null);
            }}
          >
            <div className="k-banner k-banner-warning">
              Cancelling automatically releases the dining table.
            </div>
            <div className="k-field">
              <label className="k-label">Cancellation Reason</label>
              <input className="k-input" required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="k-btn" onClick={() => setCancelOrder(null)}>Keep Order</button>
              <button type="submit" className="k-btn k-btn-danger" disabled={busyId === cancelOrder.id}>Confirm Cancellation</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
