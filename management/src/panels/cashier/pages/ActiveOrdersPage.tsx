import { useMemo, useState } from 'react';
import { ArrowRightLeft, Check, CheckCircle2, Printer, Receipt, Search, Trash2 } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor, formatTableWithArea } from '../../../core/permissions';
import type { DiningTableDto, InvoiceDto, OrderDto, WaiterCallDto } from '../../../core/contracts';
import type { PrintPreviewTarget } from '../PrintReceiptModal';

type OrdersFilterTab = 'ALL_ACTIVE' | 'HOLD' | 'READY' | 'BILL_REQUESTED' | 'COMPLETED';

export function ActiveOrdersPage({
  api,
  orders,
  activeOrdersList,
  invoices,
  tables,
  waiterCalls = [],
  onOpenOrder,
  onConfirmTakeaway,
  onOpenSplitPayment,
  onPrintTarget,
  onDiscardOrder,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  activeOrdersList: OrderDto[];
  invoices: InvoiceDto[];
  tables: DiningTableDto[];
  waiterCalls?: WaiterCallDto[];
  onOpenOrder: (order: OrderDto) => void;
  onConfirmTakeaway?: (order: OrderDto) => void;
  onOpenSplitPayment: (invoice: InvoiceDto) => void;
  onPrintTarget: (target: PrintPreviewTarget) => void;
  onDiscardOrder: (order: OrderDto, reason: string) => Promise<void>;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<OrdersFilterTab>('ALL_ACTIVE');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [moveOrder, setMoveOrder] = useState<OrderDto | null>(null);
  const [targetTableId, setTargetTableId] = useState('');
  const [discardTarget, setDiscardTarget] = useState<OrderDto | null>(null);
  const [discardReason, setDiscardReason] = useState('Customer cancelled / Wrong punch');

  const holdCount = useMemo(() => activeOrdersList.filter((o) => o.status === 'HOLD' || o.status === 'DRAFT').length, [activeOrdersList]);
  const readyCount = useMemo(() => activeOrdersList.filter((o) => o.status === 'READY' || o.status === 'SERVED').length, [activeOrdersList]);
  const billReqCount = useMemo(() => activeOrdersList.filter((o) => o.status === 'BILL_REQUESTED' || o.status === 'BILLED').length, [activeOrdersList]);
  const completedList = useMemo(() => orders.filter((o) => o.status === 'PAID' || o.status === 'CANCELLED'), [orders]);
  const openCustomerBillRequests = useMemo(
    () =>
      waiterCalls
        .filter((c) => c.reason === 'BILL_REQUEST' && c.status !== 'COMPLETED')
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [waiterCalls]
  );

  const list = useMemo(() => {
    let src = activeOrdersList;
    if (tab === 'HOLD') src = activeOrdersList.filter((o) => o.status === 'HOLD' || o.status === 'DRAFT');
    else if (tab === 'READY') src = activeOrdersList.filter((o) => o.status === 'READY' || o.status === 'SERVED');
    else if (tab === 'BILL_REQUESTED') src = activeOrdersList.filter((o) => o.status === 'BILL_REQUESTED' || o.status === 'BILLED');
    else if (tab === 'COMPLETED') src = completedList;

    const q = search.trim().toLowerCase();
    if (!q) return src;
    return src.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableNumber ?? '').toLowerCase().includes(q) ||
        (o.sectionName ?? '').toLowerCase().includes(q) ||
        (o.customerName ?? '').toLowerCase().includes(q) ||
        o.orderType.toLowerCase().includes(q)
    );
  }, [tab, activeOrdersList, completedList, search]);

  return (
    <div style={{ padding: 20 }}>
      <PageHeader
        title="Active, Hold & Live Branch Orders"
        subtitle="Resume Hold bills, move tables, print KOTs, collect split payments, or handle customer bill requests."
      />

      {openCustomerBillRequests.length > 0 && (
        <div className="k-card" style={{ marginBottom: 16, borderLeft: '4px solid #d97706', background: '#fffbeb' }}>
          <div className="k-between" style={{ marginBottom: 10 }}>
            <div className="k-row" style={{ gap: 8 }}>
              <Receipt size={16} color="#b45309" />
              <strong style={{ color: '#92400e' }}>
                Customer Bill Requests ({openCustomerBillRequests.length})
              </strong>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {openCustomerBillRequests.map((req) => {
              const matchedOrder = req.orderId
                ? orders.find((o) => o.id === req.orderId)
                : orders.find((o) => o.tableId === req.tableId && !['PAID', 'CANCELLED'].includes(o.status));
              const label = req.seatLabel || String(req.tableNumber ?? '');
              const isAccepted = req.status === 'ACKNOWLEDGED';
              return (
                <div
                  key={req.id}
                  className="k-between"
                  style={{
                    background: '#ffffff',
                    border: '1px solid #fde68a',
                    borderRadius: 8,
                    padding: '10px 14px',
                    gap: 10,
                  }}
                >
                  <div>
                    <div className="k-row" style={{ gap: 8 }}>
                      <StatusBadge status={isAccepted ? 'ACCEPTED' : 'PENDING'} label={isAccepted ? 'ACCEPTED' : 'REQUESTED'} />
                      <strong>{label}</strong>
                      {(req.orderNumber || matchedOrder?.orderNumber) && (
                        <span className="k-mono k-muted" style={{ fontSize: 12 }}>
                          {req.orderNumber || matchedOrder?.orderNumber}
                        </span>
                      )}
                      {(matchedOrder?.totals?.totalMinor ?? req.totalMinor) ? (
                        <strong>
                          {formatMoneyMinor(
                            matchedOrder?.totals?.totalMinor ?? Number(req.totalMinor ?? 0),
                            matchedOrder?.totals?.currency ?? 'INR'
                          )}
                        </strong>
                      ) : null}
                    </div>
                    <div className="k-muted" style={{ fontSize: 12, marginTop: 3 }}>
                      Requested at {new Date(req.createdAt).toLocaleTimeString()}
                      {req.acknowledgedBy || req.acknowledgedByName
                        ? ` · Accepted by ${req.acknowledgedBy || req.acknowledgedByName}${req.acknowledgedByRole ? ` (${req.acknowledgedByRole.replace(/_/g, ' ')})` : ''}`
                        : ''}
                    </div>
                  </div>
                  <div className="k-row" style={{ gap: 6 }}>
                    {req.status === 'OPEN' && (
                      <button
                        type="button"
                        className="pp-btn-red"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        disabled={busyId === req.id}
                        onClick={async () => {
                          setBusyId(req.id);
                          try {
                            await api.post(`/api/v1/waiter/calls/${req.id}/ack`);
                            pushToast(`Accepted bill request for ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to accept bill request', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <Check size={13} /> Accept
                      </button>
                    )}
                    {matchedOrder && !['PAID', 'CANCELLED'].includes(matchedOrder.status) && (
                      <button
                        type="button"
                        className="pp-btn-outline"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        onClick={() => onOpenOrder(matchedOrder)}
                      >
                        Open in POS
                      </button>
                    )}
                    {isAccepted && (
                      <button
                        type="button"
                        className="pp-btn-dark"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        disabled={busyId === req.id}
                        onClick={async () => {
                          setBusyId(req.id);
                          try {
                            await api.post(`/api/v1/waiter/calls/${req.id}/complete`);
                            pushToast(`Marked bill request done for ${label}`, 'success');
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update bill request', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                      >
                        <CheckCircle2 size={13} /> Mark Done
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            {[
              { id: 'ALL_ACTIVE', label: `Active (${activeOrdersList.length})` },
              { id: 'HOLD', label: `Hold Bills (${holdCount})` },
              { id: 'READY', label: `Ready / Served (${readyCount})` },
              { id: 'BILL_REQUESTED', label: `Bill Req / Open (${billReqCount})` },
              { id: 'COMPLETED', label: `Paid / Cancelled (${completedList.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? 'pp-btn-red' : 'pp-btn-outline'}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={() => setTab(t.id as OrdersFilterTab)}
              >
                {t.label}
              </button>
            ))}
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

        {list.length === 0 ? (
          <EmptyState title="No orders matching filter" description="Open, Hold, Takeaway, Delivery, and QR orders appear here." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Type / Table</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {list.map((o) => {
                  const inv = invoices.find((i) => i.orderId === o.id);
                  const isActiveOrRunning = !['PAID', 'CANCELLED', 'HOLD', 'DRAFT'].includes(o.status);
                  return (
                    <tr key={o.id}>
                      <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                      <td>
                        <div>{formatTableWithArea(o.tableNumber, o.sectionName) || o.orderType.replace(/_/g, ' ')}</div>
                        {o.customerName && <div className="k-muted">{o.customerName}</div>}
                      </td>
                      <td>{(o.items ?? []).map((i) => `${i.quantity}× ${i.nameSnapshot}`).join(', ')}</td>
                      <td><strong>{formatMoneyMinor(o.totals?.totalMinor ?? 0, o.totals?.currency)}</strong></td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="k-muted">{new Date(o.createdAt).toLocaleTimeString()}</td>
                      <td>
                        <div className="k-row" style={{ gap: 6 }}>
                          {(o.orderType === 'TAKEAWAY' || o.orderType === 'ONLINE_PICKUP') &&
                            o.status === 'PENDING_WAITER' &&
                            onConfirmTakeaway && (
                              <button
                                type="button"
                                className="pp-btn-red"
                                style={{ padding: '5px 10px', fontSize: 12, background: '#ea580c' }}
                                onClick={() => onConfirmTakeaway(o)}
                              >
                                Confirm &amp; Pay
                              </button>
                            )}
                          {!['PAID', 'CANCELLED'].includes(o.status) && (
                            <button type="button" className="pp-btn-outline" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onOpenOrder(o)}>
                              Open in POS
                            </button>
                          )}
                          {inv && inv.status !== 'PAID' ? (
                            <button type="button" className="pp-btn-red" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onOpenSplitPayment(inv)}>
                              Collect / Split
                            </button>
                          ) : inv ? (
                            <button type="button" className="pp-btn-outline" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onPrintTarget({ kind: 'INVOICE', invoice: inv })}>
                              <Printer size={12} /> Bill
                            </button>
                          ) : (
                            <button type="button" className="pp-btn-dark" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => onPrintTarget({ kind: 'KOT', order: o })}>
                              KOT Print
                            </button>
                          )}
                          {isActiveOrRunning && o.status !== 'BILLED' && o.status !== 'BILL_REQUESTED' && (
                            <button
                              type="button"
                              className="pp-btn-outline"
                              style={{ padding: '5px 10px', fontSize: 12 }}
                              disabled={busyId === o.id}
                              onClick={async () => {
                                setBusyId(o.id);
                                try {
                                  await api.post(`/api/v1/orders/${o.id}/bill-requests`);
                                  pushToast(`Marked ${o.orderNumber} as Bill Requested`, 'success');
                                  await onReload();
                                } catch (err) {
                                  pushToast(err instanceof Error ? err.message : 'Unable to request bill', 'error');
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                            >
                              <Receipt size={12} /> Bill Req
                            </button>
                          )}
                          {o.orderType === 'DINE_IN' && isActiveOrRunning && o.status !== 'BILLED' && (
                            <button
                              type="button"
                              className="pp-btn-outline"
                              style={{ padding: '5px 10px', fontSize: 12 }}
                              onClick={() => {
                                setMoveOrder(o);
                                setTargetTableId(tables.find((t) => t.id !== o.tableId && t.status === 'AVAILABLE')?.id ?? tables[0]?.id ?? '');
                              }}
                            >
                              <ArrowRightLeft size={12} /> Move
                            </button>
                          )}
                          {!['BILLED', 'PAID', 'CANCELLED'].includes(o.status) && (
                            <button
                              type="button"
                              className="pp-btn-outline"
                              style={{ padding: '5px 10px', fontSize: 12, color: '#dc2626', borderColor: '#fca5a5', background: '#fef2f2' }}
                              disabled={busyId === o.id}
                              onClick={() => {
                                setDiscardTarget(o);
                                setDiscardReason('Customer cancelled at counter');
                              }}
                            >
                              <Trash2 size={12} /> Discard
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
      </div>

      {/* Move Table Modal */}
      <Modal open={Boolean(moveOrder)} title={`Move Table — ${moveOrder?.orderNumber ?? ''}`} onClose={() => setMoveOrder(null)}>
        {moveOrder && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!targetTableId) return;
              setBusyId(moveOrder.id);
              try {
                await api.post(`/api/v1/orders/${moveOrder.id}/transfer-table`, {
                  targetTableId,
                  reason: 'Cashier POS Table Transfer',
                });
                pushToast(`Moved ${moveOrder.orderNumber}`, 'success');
                setMoveOrder(null);
                await onReload();
              } catch (err) {
                pushToast(err instanceof Error ? err.message : 'Unable to move table', 'error');
              } finally {
                setBusyId(null);
              }
            }}
          >
            <div className="k-field">
              <label className="k-label">Target Table</label>
              <select className="k-select" required value={targetTableId} onChange={(e) => setTargetTableId(e.target.value)}>
                {tables
                  .filter((t) => t.id !== moveOrder.tableId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} ({t.sectionName} · {t.status})
                    </option>
                  ))}
              </select>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="pp-btn-outline" onClick={() => setMoveOrder(null)}>Cancel</button>
              <button type="submit" className="pp-btn-red" disabled={busyId === moveOrder.id}>Confirm Move</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Direct Cashier Discard / Cancel Order Modal */}
      <Modal
        open={Boolean(discardTarget)}
        title={`Discard Order — ${discardTarget?.orderNumber ?? ''}`}
        onClose={() => {
          if (busyId !== discardTarget?.id) setDiscardTarget(null);
        }}
      >
        {discardTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyId(discardTarget.id);
              try {
                await onDiscardOrder(discardTarget, discardReason.trim());
                setDiscardTarget(null);
              } finally {
                setBusyId(null);
              }
            }}
          >
            <div className="k-banner k-banner-warning">
              This immediately cancels order <strong>{discardTarget.orderNumber}</strong> ({discardTarget.status}), cancels pending kitchen KOTs, restores recipe stock, and frees the table/chair.
            </div>
            <div className="k-field">
              <label className="k-label">Reason for Discard / Cancellation</label>
              <input className="k-input" required value={discardReason} onChange={(e) => setDiscardReason(e.target.value)} />
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="pp-btn-outline"
                disabled={busyId === discardTarget.id}
                onClick={() => setDiscardTarget(null)}
              >
                Keep Order
              </button>
              <button type="submit" className="pp-btn-red" disabled={busyId === discardTarget.id}>
                {busyId === discardTarget.id ? 'Discarding...' : 'Confirm Discard'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
