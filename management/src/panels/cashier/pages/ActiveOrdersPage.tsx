import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Printer,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Modal, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { DiningTableDto, InvoiceDto, OrderDto, WaiterCallDto } from '../../../core/contracts';
import type { PrintPreviewTarget } from '../PrintReceiptModal';

type OrdersFilterTab = 'ALL_ACTIVE' | 'HOLD' | 'READY' | 'BILL_REQUESTED' | 'COMPLETED';

function areaBadgeLabel(orderType: string, sectionName?: string | null): string {
  const clean = String(sectionName ?? '').trim();
  if (clean) return clean;
  if (orderType === 'DINE_IN') return 'Dine-In';
  if (orderType === 'DELIVERY') return 'Delivery';
  if (orderType === 'TAKEAWAY') return 'Takeaway';
  if (orderType === 'ONLINE_PICKUP') return 'Pickup';
  return orderType.replace(/_/g, ' ');
}

function tableTitleLabel(orderType: string, tableNumber?: string | null): string {
  const raw = String(tableNumber ?? '').trim();
  if (raw && raw !== 'NA') return raw;
  if (orderType === 'DINE_IN') return 'Dine-In (NA)';
  if (orderType === 'DELIVERY') return 'Delivery';
  if (orderType === 'TAKEAWAY') return 'Takeaway';
  if (orderType === 'ONLINE_PICKUP') return 'Pickup';
  return orderType.replace(/_/g, ' ');
}

function orderStatusMeta(status: string): { label: string; tone: 'pending' | 'cooking' | 'ready' | 'done' } {
  if (status === 'IN_KITCHEN' || status === 'IN_PROGRESS') return { label: 'Cooking', tone: 'cooking' };
  if (status === 'READY') return { label: 'Ready', tone: 'ready' };
  if (status === 'SERVED') return { label: 'Served', tone: 'done' };
  if (status === 'PAID') return { label: 'Paid', tone: 'done' };
  if (status === 'CANCELLED') return { label: 'Cancelled', tone: 'done' };
  if (status === 'BILLED') return { label: 'Billed', tone: 'done' };
  if (status === 'BILL_REQUESTED') return { label: 'Bill Req', tone: 'pending' };
  if (status === 'HOLD' || status === 'DRAFT') return { label: 'Hold', tone: 'pending' };
  if (status === 'PENDING_WAITER') return { label: 'New', tone: 'pending' };
  return { label: status.replace(/_/g, ' '), tone: 'pending' };
}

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
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [moveOrder, setMoveOrder] = useState<OrderDto | null>(null);
  const [targetTableId, setTargetTableId] = useState('');
  const [discardTarget, setDiscardTarget] = useState<OrderDto | null>(null);
  const [discardReason, setDiscardReason] = useState('Customer cancelled / Wrong punch');

  const holdCount = useMemo(
    () => activeOrdersList.filter((o) => o.status === 'HOLD' || o.status === 'DRAFT').length,
    [activeOrdersList]
  );
  const readyCount = useMemo(
    () => activeOrdersList.filter((o) => o.status === 'READY' || o.status === 'SERVED').length,
    [activeOrdersList]
  );
  const billReqCount = useMemo(
    () => activeOrdersList.filter((o) => o.status === 'BILL_REQUESTED' || o.status === 'BILLED').length,
    [activeOrdersList]
  );
  const completedList = useMemo(
    () => orders.filter((o) => o.status === 'PAID' || o.status === 'CANCELLED'),
    [orders]
  );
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
    else if (tab === 'BILL_REQUESTED')
      src = activeOrdersList.filter((o) => o.status === 'BILL_REQUESTED' || o.status === 'BILLED');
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

  useEffect(() => {
    if (list.length === 0) {
      setSelectedOrderId(null);
      setMobileDetailOpen(false);
      return;
    }
    if (!selectedOrderId || !list.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(list[0].id);
      setMobileDetailOpen(false);
    }
  }, [list, selectedOrderId]);

  const selectedOrder = useMemo(
    () => list.find((o) => o.id === selectedOrderId) ?? list[0] ?? null,
    [list, selectedOrderId]
  );

  return (
    <div style={{ padding: '16px 22px 24px', width: '100%' }}>
      <div className="kds-header-bar">
        <div className="kds-header-title-row">
          <h1 className="kds-page-title">Active Orders</h1>
          <span className="kds-order-count">
            {list.length} {list.length === 1 ? 'order' : 'orders'}
          </span>
        </div>
      </div>

      {openCustomerBillRequests.length > 0 && (
        <div
          style={{
            marginBottom: 12,
            border: '1px solid #fcd34d',
            borderLeft: '4px solid #d97706',
            background: '#fffbeb',
            padding: '10px 14px',
          }}
        >
          <div className="k-row" style={{ gap: 8, marginBottom: 8 }}>
            <Receipt size={15} color="#b45309" />
            <strong style={{ color: '#92400e', fontSize: 13 }}>
              Customer Bill Requests ({openCustomerBillRequests.length})
            </strong>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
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
                    padding: '8px 12px',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div className="k-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <StatusBadge
                        status={isAccepted ? 'ACCEPTED' : 'PENDING'}
                        label={isAccepted ? 'ACCEPTED' : 'REQUESTED'}
                      />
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
                    <div className="k-muted" style={{ fontSize: 11.5, marginTop: 2 }}>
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
                        style={{ padding: '4px 10px', fontSize: 12, borderRadius: 0 }}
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
                        style={{ padding: '4px 10px', fontSize: 12, borderRadius: 0 }}
                        onClick={() => onOpenOrder(matchedOrder)}
                      >
                        Open in POS
                      </button>
                    )}
                    {isAccepted && (
                      <button
                        type="button"
                        className="pp-btn-dark"
                        style={{ padding: '4px 10px', fontSize: 12, borderRadius: 0 }}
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

      {/* Single sharp toolbar: Filter tabs + Search */}
      <div className="pp-kds-toolbar" style={{ marginBottom: 12 }}>
        <div className="pp-kds-filter-groups">
          {(
            [
              { id: 'ALL_ACTIVE', label: 'Active', count: activeOrdersList.length },
              { id: 'HOLD', label: 'Hold Bills', count: holdCount },
              { id: 'READY', label: 'Ready / Served', count: readyCount },
              { id: 'BILL_REQUESTED', label: 'Bill Req / Open', count: billReqCount },
              { id: 'COMPLETED', label: 'Paid / Cancelled', count: completedList.length },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`pp-kds-pill-btn${tab === t.id ? ' active' : ''}`}
              style={{ borderColor: tab === t.id ? '#94a3b8' : '#d1d5db' }}
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              <span className="pp-kds-pill-count">{t.count}</span>
            </button>
          ))}
        </div>

        <div className="pp-kds-search">
          <Search size={14} color="#6b7280" style={{ flexShrink: 0 }} />
          <input
            placeholder="Search order #, table, guest..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="pp-kds-search-clear"
              aria-label="Clear search"
              onClick={() => setSearch('')}
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <div
          style={{
            border: '1px solid #d1d5db',
            background: '#ffffff',
            textAlign: 'center',
            padding: 40,
            color: '#6b7280',
          }}
        >
          No orders matching this filter.
        </div>
      ) : (
        <div className={`kds-split${mobileDetailOpen ? ' mobile-detail' : ''}`}>
          {/* Left pane: clean order list */}
          <div className="kds-list-pane">
            <div className="kds-list-head">
              <span>Orders</span>
              <span>Status</span>
            </div>
            <div className="kds-list-scroll">
              {list.map((o) => {
                const isSelected = selectedOrder?.id === o.id;
                const meta = orderStatusMeta(o.status);
                const areaLabel = areaBadgeLabel(o.orderType, o.sectionName);
                const titleLabel = tableTitleLabel(o.orderType, o.tableNumber);
                const dishCount = (o.items ?? []).reduce((sum, i) => sum + (i.quantity || 1), 0);

                return (
                  <button
                    key={o.id}
                    type="button"
                    className={`kds-order-item${isSelected ? ' selected' : ''}`}
                    onClick={() => {
                      setSelectedOrderId(o.id);
                      setMobileDetailOpen(true);
                    }}
                  >
                    <div className="kds-order-item-main">
                      <span className="kds-area-pill">{areaLabel}</span>
                      <div className="kds-order-num">{titleLabel}</div>
                      <div className="kds-order-sub">
                        #{o.orderNumber}
                        <span aria-hidden="true"> · </span>
                        {dishCount} {dishCount === 1 ? 'item' : 'items'}
                        {o.customerName ? ` · ${o.customerName}` : ''}
                      </div>
                    </div>
                    <div className="kds-order-item-side">
                      <span className={`kds-status-tag ${meta.tone}`}>
                        <span className="kds-status-dot" />
                        {meta.label}
                      </span>
                      <span className="kds-elapsed" style={{ color: '#0f172a', fontWeight: 700 }}>
                        {formatMoneyMinor(o.totals?.totalMinor ?? 0, o.totals?.currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right pane: order detail + totals + actions */}
          {selectedOrder && (() => {
            const o = selectedOrder;
            const meta = orderStatusMeta(o.status);
            const inv = invoices.find((i) => i.orderId === o.id);
            const isActiveOrRunning = !['PAID', 'CANCELLED', 'HOLD', 'DRAFT'].includes(o.status);
            const dishCount = (o.items ?? []).reduce((sum, i) => sum + (i.quantity || 1), 0);

            return (
              <div className="kds-detail-pane">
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
                          {areaBadgeLabel(o.orderType, o.sectionName)}
                        </span>
                        <h2 className="kds-detail-title" style={{ margin: 0 }}>
                          {tableTitleLabel(o.orderType, o.tableNumber)}
                        </h2>
                      </div>
                      <div className="kds-detail-sub" style={{ flexWrap: 'wrap' }}>
                        <span>Order #{o.orderNumber}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {dishCount} {dishCount === 1 ? 'item' : 'items'}
                        </span>
                        {o.customerName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{o.customerName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{new Date(o.createdAt).toLocaleTimeString()}</span>
                      </div>
                    </div>

                    <div className="kds-detail-meta-right">
                      <span className={`kds-status-tag ${meta.tone}`}>
                        <span className="kds-status-dot" />
                        {meta.label}
                      </span>
                      <strong style={{ fontSize: 17, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                        {formatMoneyMinor(o.totals?.totalMinor ?? 0, o.totals?.currency)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="kds-detail-body">
                  {(o.items ?? []).map((item) => {
                    const lineTotal =
                      (item.unitPriceMinor + (item.modifierTotalMinor ?? 0)) * (item.quantity || 1);
                    return (
                      <div
                        key={item.lineId}
                        className="kds-item-row"
                        style={{ justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0, flex: 1 }}>
                          <span className={`kds-item-qty${item.quantity > 1 ? ' multi' : ''}`}>
                            {item.quantity}×
                          </span>
                          <div className="kds-item-info">
                            <div className="kds-item-name">
                              {item.nameSnapshot}
                              {item.variantName && (
                                <span className="kds-item-variant"> · {item.variantName}</span>
                              )}
                            </div>
                            {item.notes && <div className="kds-item-note">{item.notes}</div>}
                          </div>
                        </div>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: '#374151', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                          {formatMoneyMinor(lineTotal, o.totals?.currency)}
                        </span>
                      </div>
                    );
                  })}

                  <div
                    style={{
                      marginTop: 'auto',
                      padding: '12px 20px',
                      borderTop: '1px solid #e5e7eb',
                      background: '#fafafa',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      fontSize: 13,
                    }}
                  >
                    <div className="k-between">
                      <span className="k-muted">Subtotal</span>
                      <span className="k-mono">
                        {formatMoneyMinor(o.totals?.subtotalMinor ?? 0, o.totals?.currency)}
                      </span>
                    </div>
                    {(o.totals?.discountMinor ?? 0) > 0 && (
                      <div className="k-between" style={{ color: '#b91c1c' }}>
                        <span>Discount</span>
                        <span className="k-mono">
                          -{formatMoneyMinor(o.totals?.discountMinor ?? 0, o.totals?.currency)}
                        </span>
                      </div>
                    )}
                    {(o.totals?.taxMinor ?? 0) > 0 && (
                      <div className="k-between">
                        <span className="k-muted">Tax</span>
                        <span className="k-mono">
                          {formatMoneyMinor(o.totals?.taxMinor ?? 0, o.totals?.currency)}
                        </span>
                      </div>
                    )}
                    <div className="k-between" style={{ paddingTop: 6, borderTop: '1px solid #e5e7eb', fontWeight: 700, fontSize: 14.5 }}>
                      <span>Total</span>
                      <span className="k-mono">
                        {formatMoneyMinor(o.totals?.totalMinor ?? 0, o.totals?.currency)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="kds-detail-foot" style={{ flexWrap: 'wrap' }}>
                  {!['BILLED', 'PAID', 'CANCELLED'].includes(o.status) && (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{
                        padding: '7px 12px',
                        fontSize: 12.5,
                        borderRadius: 0,
                        color: '#b91c1c',
                        borderColor: '#fca5a5',
                        background: '#fef2f2',
                        marginRight: 'auto',
                      }}
                      disabled={busyId === o.id}
                      onClick={() => {
                        setDiscardTarget(o);
                        setDiscardReason('Customer cancelled at counter');
                      }}
                    >
                      <Trash2 size={13} /> Discard
                    </button>
                  )}

                  {o.orderType === 'DINE_IN' && isActiveOrRunning && o.status !== 'BILLED' && (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 0 }}
                      onClick={() => {
                        setMoveOrder(o);
                        setTargetTableId(
                          tables.find((t) => t.id !== o.tableId && t.status === 'AVAILABLE')?.id ??
                            tables[0]?.id ??
                            ''
                        );
                      }}
                    >
                      <ArrowRightLeft size={13} /> Move
                    </button>
                  )}

                  {isActiveOrRunning && o.status !== 'BILLED' && o.status !== 'BILL_REQUESTED' && (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 0 }}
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
                      <Receipt size={13} /> Bill Req
                    </button>
                  )}

                  {inv && inv.status === 'PAID' ? (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 0 }}
                      onClick={() => onPrintTarget({ kind: 'INVOICE', invoice: inv })}
                    >
                      <Printer size={13} /> Bill
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 0 }}
                      onClick={() => onPrintTarget({ kind: 'KOT', order: o })}
                    >
                      <Printer size={13} /> KOT Print
                    </button>
                  )}

                  {!['PAID', 'CANCELLED'].includes(o.status) && (
                    <button
                      type="button"
                      className="pp-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 12.5, borderRadius: 0 }}
                      onClick={() => onOpenOrder(o)}
                    >
                      Open in POS
                    </button>
                  )}

                  {inv && inv.status !== 'PAID' && (
                    <button
                      type="button"
                      className="pp-btn-red"
                      style={{ padding: '7px 14px', fontSize: 12.5, borderRadius: 0 }}
                      onClick={() => onOpenSplitPayment(inv)}
                    >
                      Collect / Split
                    </button>
                  )}

                  {(o.orderType === 'TAKEAWAY' || o.orderType === 'ONLINE_PICKUP') &&
                    o.status === 'PENDING_WAITER' &&
                    onConfirmTakeaway && (
                      <button
                        type="button"
                        className="pp-btn-red"
                        style={{ padding: '7px 14px', fontSize: 12.5, borderRadius: 0, background: '#ea580c' }}
                        onClick={() => onConfirmTakeaway(o)}
                      >
                        Confirm &amp; Pay
                      </button>
                    )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Move Table Modal */}
      <Modal
        open={Boolean(moveOrder)}
        title={`Move Table — ${moveOrder?.orderNumber ?? ''}`}
        onClose={() => setMoveOrder(null)}
      >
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
              <select
                className="k-select"
                required
                value={targetTableId}
                onChange={(e) => setTargetTableId(e.target.value)}
              >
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
              <button
                type="button"
                className="pp-btn-outline"
                style={{ borderRadius: 0 }}
                onClick={() => setMoveOrder(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="pp-btn-red"
                style={{ borderRadius: 0 }}
                disabled={busyId === moveOrder.id}
              >
                Confirm Move
              </button>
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
              This immediately cancels order <strong>{discardTarget.orderNumber}</strong> (
              {discardTarget.status}), cancels pending kitchen KOTs, restores recipe stock, and frees
              the table/chair.
            </div>
            <div className="k-field">
              <label className="k-label">Reason for Discard / Cancellation</label>
              <input
                className="k-input"
                required
                value={discardReason}
                onChange={(e) => setDiscardReason(e.target.value)}
              />
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="pp-btn-outline"
                style={{ borderRadius: 0 }}
                disabled={busyId === discardTarget.id}
                onClick={() => setDiscardTarget(null)}
              >
                Keep Order
              </button>
              <button
                type="submit"
                className="pp-btn-red"
                style={{ borderRadius: 0 }}
                disabled={busyId === discardTarget.id}
              >
                {busyId === discardTarget.id ? 'Discarding...' : 'Confirm Discard'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
