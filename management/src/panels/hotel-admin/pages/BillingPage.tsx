import { useMemo, useState } from 'react';
import { Check, Eye, Printer, RefreshCw, RotateCcw, Search, X } from 'lucide-react';
import type { KalasApiClient } from '../../../core/api';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { createIdempotencyKey, formatMoneyMinor } from '../../../core/permissions';
import { BillingVault3DScene } from '../components/Live3DScenes';
import type { ApprovalRequestDto, InvoiceDto, OrderDto, PaymentDto, RefundRecordDto } from '../../../core/contracts';

type BillingTab = 'invoices' | 'payments' | 'refunds' | 'orders' | 'approvals';

export function BillingPage({
  api,
  orders,
  invoices,
  payments,
  refunds = [],
  approvals,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  orders: OrderDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  refunds?: RefundRecordDto[];
  approvals: ApprovalRequestDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<BillingTab>('invoices');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<OrderDto | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDto | null>(null);
  const [declineTarget, setDeclineTarget] = useState<ApprovalRequestDto | null>(null);

  const [refundTarget, setRefundTarget] = useState<PaymentDto | null>(null);
  const [refundRupees, setRefundRupees] = useState('');
  const [refundReason, setRefundReason] = useState('Customer requested refund');
  const [submittingRefund, setSubmittingRefund] = useState(false);

  const currency = invoices[0]?.currency ?? payments[0]?.currency ?? orders[0]?.totals.currency ?? 'INR';

  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'PENDING'), [approvals]);
  const activeOrdersCount = useMemo(() => orders.filter((o) => !['PAID', 'CANCELLED'].includes(o.status)).length, [orders]);
  const paidOrdersCount = useMemo(() => orders.filter((o) => o.status === 'PAID').length, [orders]);
  const totalBilledMinor = useMemo(() => invoices.reduce((sum, i) => sum + (i.totalMinor || 0), 0), [invoices]);
  const unpaidInvoicesCount = useMemo(
    () => invoices.filter((i) => i.status === 'ISSUED' || i.status === 'PARTIALLY_PAID').length,
    [invoices]
  );
  const capturedMinor = useMemo(
    () => payments.filter((p) => p.status === 'CAPTURED').reduce((sum, p) => sum + (p.amountMinor || 0), 0),
    [payments]
  );

  const methodBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (p.status !== 'CAPTURED') continue;
      map.set(p.method, (map.get(p.method) ?? 0) + (p.amountMinor || 0));
    }
    return Array.from(map.entries());
  }, [payments]);

  const q = search.trim().toLowerCase();

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter === 'ACTIVE' && ['PAID', 'CANCELLED'].includes(o.status)) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'ACTIVE' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableNumber ?? '').toLowerCase().includes(q) ||
        (o.customerName ?? '').toLowerCase().includes(q) ||
        o.orderType.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, q]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((i) => {
      if (statusFilter !== 'ALL' && i.status !== statusFilter) return false;
      if (!q) return true;
      return (
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.orderNumber.toLowerCase().includes(q) ||
        (i.tableNumber ?? '').toLowerCase().includes(q) ||
        (i.customerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, q]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (!q) return true;
      return (
        p.providerReference.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        p.capturedBy.toLowerCase().includes(q)
      );
    });
  }, [payments, methodFilter, q]);

  const filteredRefunds = useMemo(() => {
    return refunds.filter((r) => {
      if (!q) return true;
      return (
        r.reason.toLowerCase().includes(q) ||
        r.requestedBy.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [refunds, q]);

  const filteredApprovals = useMemo(() => {
    return approvals.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.targetLabel.toLowerCase().includes(q) ||
        a.type.toLowerCase().includes(q) ||
        a.requestedByName.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q)
      );
    });
  }, [approvals, statusFilter, q]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onReload();
    } finally {
      setRefreshing(false);
    }
  };

  const handleDecision = async (ap: ApprovalRequestDto, approve: boolean) => {
    setDecidingId(ap.id);
    try {
      await api.post(`/api/v1/approvals/${ap.id}/decision`, {
        approve,
        note: approve ? 'Approved by Owner' : 'Declined by Owner',
      });
      pushToast(`${ap.type.replace(/_/g, ' ')} ${approve ? 'approved' : 'declined'}`, 'success');
      setDeclineTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update approval', 'error');
    } finally {
      setDecidingId(null);
    }
  };

  const handleReprint = async (inv: InvoiceDto) => {
    setReprintingId(inv.id);
    try {
      const updated = await api.post<InvoiceDto>(`/api/v1/bills/${inv.id}/reprint`);
      setSelectedInvoice(updated);
      pushToast(`Reprint logged for ${inv.invoiceNumber}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to reprint invoice', 'error');
    } finally {
      setReprintingId(null);
    }
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    const amountMinor = Math.round((Number(refundRupees) || 0) * 100);
    if (amountMinor <= 0 || amountMinor > refundTarget.amountMinor) {
      pushToast('Enter a valid refund amount up to the payment total', 'error');
      return;
    }
    setSubmittingRefund(true);
    try {
      await api.post(
        `/api/v1/payments/${refundTarget.id}/refund-requests`,
        { amountMinor, reason: refundReason.trim() || 'Owner refund' },
        createIdempotencyKey('refund')
      );
      pushToast('Refund processed / requested', 'success');
      setRefundTarget(null);
      setTab('refunds');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to process refund', 'error');
    } finally {
      setSubmittingRefund(false);
    }
  };

  const switchTab = (next: BillingTab) => {
    setTab(next);
    setStatusFilter('ALL');
    setMethodFilter('ALL');
  };

  return (
    <>
      <PageHeader
        title="Orders, Bills, Payments & Refunds"
        subtitle="Inspect GST invoices, reprint bills, issue refunds, and approve high-value discounts or void requests."
        actions={
          <button type="button" className="k-btn" onClick={() => void handleRefresh()} disabled={refreshing}>
            <RefreshCw size={15} /> {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        }
      />

      <BillingVault3DScene
        invoices={invoices}
        payments={payments}
        approvals={approvals}
        currency={currency}
        decidingId={decidingId}
        onInspectInvoice={(inv) => setSelectedInvoice(inv)}
        onApprove={(ap) => void handleDecision(ap, true)}
        onDecline={(ap) => setDeclineTarget(ap)}
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Orders" value={orders.length} hint={`${activeOrdersCount} Active · ${paidOrdersCount} Paid`} onClick={() => switchTab('orders')} />
        <StatCard
          label="Issued Bills"
          value={formatMoneyMinor(totalBilledMinor, currency)}
          hint={`${invoices.length} Invoices · ${unpaidInvoicesCount} Unpaid`}
          tone="info"
          onClick={() => switchTab('invoices')}
        />
        <StatCard
          label="Captured Payments"
          value={formatMoneyMinor(capturedMinor, currency)}
          hint={`${payments.length} Transactions · ${refunds.length} Refunds`}
          tone="success"
          onClick={() => switchTab('payments')}
        />
        <StatCard
          label="Pending Approvals"
          value={pendingApprovals.length}
          hint={pendingApprovals.length > 0 ? 'Needs Owner review' : 'All requests cleared'}
          tone={pendingApprovals.length > 0 ? 'warning' : 'neutral'}
          onClick={() => switchTab('approvals')}
        />
      </div>

      {pendingApprovals.length > 0 && (
        <div className="k-card" style={{ marginBottom: 16, borderLeft: '4px solid var(--warning)', background: '#fffbeb' }}>
          <div className="k-between" style={{ marginBottom: 10 }}>
            <div>
              <strong style={{ fontSize: 15, color: '#92400e' }}>Pending Approvals ({pendingApprovals.length})</strong>
              <div className="k-muted" style={{ color: '#78350f' }}>
                Discounts, voids, or refunds above manager limits awaiting owner review
              </div>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => switchTab('approvals')}>
              View All Approvals ({approvals.length})
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pendingApprovals.map((ap) => (
              <div
                key={ap.id}
                className="k-between"
                style={{ background: '#ffffff', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 14px' }}
              >
                <div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <StatusBadge status="PENDING" />
                    <strong>{ap.type.replace(/_/g, ' ')}</strong>
                    <span className="k-mono">{ap.targetLabel}</span>
                    <strong>{formatMoneyMinor(ap.amountMinor, currency)}</strong>
                  </div>
                  <div className="k-muted" style={{ marginTop: 4 }}>
                    Requested by <strong>{ap.requestedByName}</strong> · Reason: {ap.reason || 'Not specified'} ·{' '}
                    {new Date(ap.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="k-row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-success"
                    disabled={decidingId === ap.id}
                    onClick={() => void handleDecision(ap, true)}
                  >
                    <Check size={14} /> Approve
                  </button>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-danger"
                    disabled={decidingId === ap.id}
                    onClick={() => setDeclineTarget(ap)}
                  >
                    <X size={14} /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-tabs">
            <button type="button" className={`k-tab ${tab === 'invoices' ? 'active' : ''}`} onClick={() => switchTab('invoices')}>
              Invoices ({invoices.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'payments' ? 'active' : ''}`} onClick={() => switchTab('payments')}>
              Payments ({payments.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'refunds' ? 'active' : ''}`} onClick={() => switchTab('refunds')}>
              Refunds ({refunds.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => switchTab('orders')}>
              Orders ({orders.length})
            </button>
            <button type="button" className={`k-tab ${tab === 'approvals' ? 'active' : ''}`} onClick={() => switchTab('approvals')}>
              Approvals ({approvals.length})
            </button>
          </div>

          <div style={{ position: 'relative', width: 260, maxWidth: '100%' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search order, bill #, ref, guest..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {tab === 'invoices' && (
          <>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              {['ALL', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`k-btn k-btn-sm ${statusFilter === st ? 'k-btn-primary' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'ALL' ? 'All Invoices' : st.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            {filteredInvoices.length === 0 ? (
              <EmptyState title="No invoices found" description="Bills generated from POS or settled orders appear here with full GST details." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Invoice #</th>
                      <th>Order #</th>
                      <th>Table / Guest</th>
                      <th>Subtotal</th>
                      <th>GST</th>
                      <th>Total</th>
                      <th>Paid</th>
                      <th>Reprints</th>
                      <th>Status</th>
                      <th>Issued At</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="k-mono"><strong>{inv.invoiceNumber}</strong></td>
                        <td className="k-mono">{inv.orderNumber}</td>
                        <td>{inv.tableNumber ? `Table ${inv.tableNumber}` : inv.customerName ?? inv.orderType ?? '-'}</td>
                        <td>{formatMoneyMinor(inv.subtotalMinor, inv.currency)}</td>
                        <td>{formatMoneyMinor(inv.taxMinor, inv.currency)}</td>
                        <td><strong>{formatMoneyMinor(inv.totalMinor, inv.currency)}</strong></td>
                        <td>{formatMoneyMinor(inv.paidMinor, inv.currency)}</td>
                        <td>{inv.reprintCount}</td>
                        <td><StatusBadge status={inv.status} /></td>
                        <td className="k-muted">{new Date(inv.issuedAt).toLocaleString()}</td>
                        <td>
                          <div className="k-row" style={{ gap: 6 }}>
                            <button type="button" className="k-btn k-btn-sm" onClick={() => setSelectedInvoice(inv)}>
                              <Eye size={13} /> View
                            </button>
                            <button
                              type="button"
                              className="k-btn k-btn-sm"
                              disabled={reprintingId === inv.id}
                              onClick={() => void handleReprint(inv)}
                            >
                              <Printer size={13} /> Reprint
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'payments' && (
          <>
            <div className="k-between" style={{ marginBottom: 12 }}>
              <div className="k-row" style={{ gap: 6 }}>
                {['ALL', 'CASH', 'UPI', 'CARD', 'WALLET', 'OTHER'].map((m) => (
                  <button key={m} type="button" className={`k-btn k-btn-sm ${methodFilter === m ? 'k-btn-primary' : ''}`} onClick={() => setMethodFilter(m)}>
                    {m === 'ALL' ? 'All Methods' : m}
                  </button>
                ))}
              </div>
              {methodBreakdown.length > 0 && (
                <div className="k-row" style={{ gap: 10, fontSize: 12.5 }}>
                  {methodBreakdown.map(([method, amt]) => (
                    <span key={method} className="k-badge k-badge-neutral">{method}: {formatMoneyMinor(amt, currency)}</span>
                  ))}
                </div>
              )}
            </div>
            {filteredPayments.length === 0 ? (
              <EmptyState title="No payments recorded yet" description="Cash, UPI, Card, and Gateway settlements appear here." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Method</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Collected By</th>
                      <th>Captured At</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPayments.map((p) => (
                      <tr key={p.id}>
                        <td className="k-mono"><strong>{p.providerReference}</strong></td>
                        <td><span className="k-badge k-badge-neutral">{p.method}</span></td>
                        <td><strong>{formatMoneyMinor(p.amountMinor, p.currency)}</strong></td>
                        <td><StatusBadge status={p.status} /></td>
                        <td>{p.capturedBy}</td>
                        <td className="k-muted">{new Date(p.capturedAt).toLocaleString()}</td>
                        <td>
                          {p.status === 'CAPTURED' ? (
                            <button
                              type="button"
                              className="k-btn k-btn-sm"
                              onClick={() => {
                                setRefundTarget(p);
                                setRefundRupees(((p.amountMinor || 0) / 100).toFixed(2));
                                setRefundReason('Customer requested refund');
                              }}
                            >
                              <RotateCcw size={13} /> Refund
                            </button>
                          ) : (
                            <span className="k-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'refunds' && (
          filteredRefunds.length === 0 ? (
            <EmptyState
              title="No refunds recorded"
              description="Processed or pending refund requests appear here with full audit tracking."
            />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr>
                    <th>Refund ID</th>
                    <th>Amount</th>
                    <th>Reason</th>
                    <th>Requested By</th>
                    <th>Approved By</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRefunds.map((rf) => (
                    <tr key={rf.id}>
                      <td className="k-mono">{rf.id.slice(0, 8)}</td>
                      <td><strong>{formatMoneyMinor(rf.amountMinor, rf.currency)}</strong></td>
                      <td>{rf.reason}</td>
                      <td>{rf.requestedBy}</td>
                      <td>{rf.approvedBy || '-'}</td>
                      <td><StatusBadge status={rf.status} /></td>
                      <td className="k-muted">{new Date(rf.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'orders' && (
          <>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              {[
                { id: 'ALL', label: 'All Orders' },
                { id: 'ACTIVE', label: 'Active' },
                { id: 'BILLED', label: 'Billed' },
                { id: 'PAID', label: 'Paid' },
                { id: 'CANCELLED', label: 'Cancelled' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`k-btn k-btn-sm ${statusFilter === opt.id ? 'k-btn-primary' : ''}`}
                  onClick={() => setStatusFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {filteredOrders.length === 0 ? (
              <EmptyState title="No matching orders" description="Dine-in, Takeaway, Delivery, and QR orders appear here." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Order #</th>
                      <th>Channel</th>
                      <th>Table / Customer</th>
                      <th>Items</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>Created By</th>
                      <th>Time</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((o) => (
                      <tr key={o.id}>
                        <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                        <td>{o.orderType.replace(/_/g, ' ')}</td>
                        <td>{o.tableNumber ? `Table ${o.tableNumber}` : o.customerName ?? '-'}</td>
                        <td>{o.items.length}</td>
                        <td><strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong></td>
                        <td><StatusBadge status={o.status} /></td>
                        <td className="k-muted">{o.createdByName || '-'}</td>
                        <td className="k-muted">{new Date(o.createdAt).toLocaleString()}</td>
                        <td>
                          <button type="button" className="k-btn k-btn-sm" onClick={() => setSelectedOrder(o)}>
                            <Eye size={13} /> Items
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'approvals' && (
          <>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              {['ALL', 'PENDING', 'APPROVED', 'REJECTED'].map((st) => (
                <button key={st} type="button" className={`k-btn k-btn-sm ${statusFilter === st ? 'k-btn-primary' : ''}`} onClick={() => setStatusFilter(st)}>
                  {st === 'ALL' ? 'All Requests' : st}
                </button>
              ))}
            </div>
            {filteredApprovals.length === 0 ? (
              <EmptyState title="No approval requests" description="High-value discount, void, refund, and PO approval requests appear here." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Target</th>
                      <th>Requested By</th>
                      <th>Reason</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Decision / Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredApprovals.map((ap) => (
                      <tr key={ap.id}>
                        <td><strong>{ap.type.replace(/_/g, ' ')}</strong></td>
                        <td className="k-mono">{ap.targetLabel}</td>
                        <td>{ap.requestedByName}</td>
                        <td className="k-muted">{ap.reason || '-'}</td>
                        <td><strong>{formatMoneyMinor(ap.amountMinor, currency)}</strong></td>
                        <td><StatusBadge status={ap.status} /></td>
                        <td>
                          {ap.status === 'PENDING' ? (
                            <div className="k-row" style={{ gap: 6 }}>
                              <button type="button" className="k-btn k-btn-sm k-btn-success" disabled={decidingId === ap.id} onClick={() => void handleDecision(ap, true)}>
                                Approve
                              </button>
                              <button type="button" className="k-btn k-btn-sm k-btn-danger" disabled={decidingId === ap.id} onClick={() => setDeclineTarget(ap)}>
                                Decline
                              </button>
                            </div>
                          ) : (
                            <span className="k-muted">{ap.decisionNote || 'Processed'}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Order Snapshot Modal */}
      <Modal open={Boolean(selectedOrder)} title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : ''} onClose={() => setSelectedOrder(null)}>
        {selectedOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between" style={{ fontSize: 13 }}>
              <span>
                <strong>Channel:</strong> {selectedOrder.orderType.replace(/_/g, ' ')} ·{' '}
                {selectedOrder.tableNumber ? `Table ${selectedOrder.tableNumber}` : selectedOrder.customerName ?? 'Walk-in'}
              </span>
              <StatusBadge status={selectedOrder.status} />
            </div>
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Kitchen</th></tr></thead>
                <tbody>
                  {selectedOrder.items.map((it) => (
                    <tr key={it.lineId}>
                      <td><strong>{it.nameSnapshot}</strong>{it.variantName ? <span className="k-muted"> ({it.variantName})</span> : null}</td>
                      <td>{it.quantity}</td>
                      <td>{formatMoneyMinor(it.unitPriceMinor + it.modifierTotalMinor, selectedOrder.totals.currency)}</td>
                      <td><StatusBadge status={it.kitchenStatus} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="k-card" style={{ padding: 12, fontSize: 13 }}>
              <div className="k-between"><span>Subtotal</span><span>{formatMoneyMinor(selectedOrder.totals.subtotalMinor, selectedOrder.totals.currency)}</span></div>
              {selectedOrder.totals.discountMinor > 0 && (
                <div className="k-between"><span>Discount</span><span>-{formatMoneyMinor(selectedOrder.totals.discountMinor, selectedOrder.totals.currency)}</span></div>
              )}
              <div className="k-between"><span>Tax (GST)</span><span>{formatMoneyMinor(selectedOrder.totals.taxMinor, selectedOrder.totals.currency)}</span></div>
              <div className="k-between" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)', fontWeight: 700, fontSize: 15 }}>
                <span>Total</span>
                <span>{formatMoneyMinor(selectedOrder.totals.totalMinor, selectedOrder.totals.currency)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Invoice Bill Breakdown Modal */}
      <Modal open={Boolean(selectedInvoice)} title={selectedInvoice ? `Invoice ${selectedInvoice.invoiceNumber}` : ''} onClose={() => setSelectedInvoice(null)}>
        {selectedInvoice && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between" style={{ fontSize: 13 }}>
              <span>
                <strong>Order:</strong> <span className="k-mono">{selectedInvoice.orderNumber}</span> ·{' '}
                {selectedInvoice.tableNumber ? `Table ${selectedInvoice.tableNumber}` : selectedInvoice.customerName ?? '-'}
              </span>
              <StatusBadge status={selectedInvoice.status} />
            </div>
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Price</th></tr></thead>
                <tbody>
                  {selectedInvoice.items.map((it) => (
                    <tr key={it.lineId}>
                      <td><strong>{it.nameSnapshot}</strong>{it.variantName ? <span className="k-muted"> ({it.variantName})</span> : null}</td>
                      <td>{it.quantity}</td>
                      <td>{formatMoneyMinor((it.unitPriceMinor + it.modifierTotalMinor) * it.quantity, selectedInvoice.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="k-card" style={{ padding: 12, fontSize: 13 }}>
              <div className="k-between"><span>Subtotal</span><span>{formatMoneyMinor(selectedInvoice.subtotalMinor, selectedInvoice.currency)}</span></div>
              {selectedInvoice.discountMinor > 0 && (
                <div className="k-between"><span>Discount</span><span>-{formatMoneyMinor(selectedInvoice.discountMinor, selectedInvoice.currency)}</span></div>
              )}
              {selectedInvoice.serviceChargeMinor > 0 && (
                <div className="k-between"><span>Service Charge</span><span>{formatMoneyMinor(selectedInvoice.serviceChargeMinor, selectedInvoice.currency)}</span></div>
              )}
              <div className="k-between"><span>Tax (GST)</span><span>{formatMoneyMinor(selectedInvoice.taxMinor, selectedInvoice.currency)}</span></div>
              <div className="k-between" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--border)', fontWeight: 700, fontSize: 15 }}>
                <span>Bill Total</span>
                <span>{formatMoneyMinor(selectedInvoice.totalMinor, selectedInvoice.currency)}</span>
              </div>
              <div className="k-between k-muted" style={{ marginTop: 4 }}>
                <span>Paid</span>
                <span>{formatMoneyMinor(selectedInvoice.paidMinor, selectedInvoice.currency)}</span>
              </div>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="k-btn k-btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Issue Refund Modal */}
      <Modal open={Boolean(refundTarget)} title="Issue Payment Refund" onClose={() => setRefundTarget(null)} maxWidth={440}>
        {refundTarget && (
          <form onSubmit={handleSubmitRefund}>
            <div className="k-help">
              Payment Ref: <span className="k-mono">{refundTarget.providerReference}</span> · Max refundable:{' '}
              <strong>{formatMoneyMinor(refundTarget.amountMinor, refundTarget.currency)}</strong>
            </div>
            <div className="k-field">
              <label className="k-label">Refund Amount (₹)</label>
              <input
                className="k-input"
                type="number"
                step="0.01"
                min="0.01"
                max={(refundTarget.amountMinor / 100).toFixed(2)}
                required
                value={refundRupees}
                onChange={(e) => setRefundRupees(e.target.value)}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Reason (Audited)</label>
              <input
                className="k-input"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="k-btn" onClick={() => setRefundTarget(null)}>Cancel</button>
              <button type="submit" className="k-btn k-btn-danger" disabled={submittingRefund}>
                {submittingRefund ? 'Processing...' : 'Process Refund'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(declineTarget)}
        title="Decline Approval Request?"
        message={`Decline ${declineTarget?.type.replace(/_/g, ' ') ?? ''} request for ${declineTarget?.targetLabel ?? ''}?`}
        confirmLabel="Decline Request"
        busy={Boolean(decidingId)}
        onConfirm={() => {
          if (declineTarget) return handleDecision(declineTarget, false);
        }}
        onClose={() => setDeclineTarget(null)}
      />
    </>
  );
}
