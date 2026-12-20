import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { createIdempotencyKey, formatMoneyMinor } from '../../../core/permissions';
import type { InvoiceDto, PaymentDto } from '../../../core/contracts';
import type { PrintPreviewTarget } from '../PrintReceiptModal';

type TabKind = 'ALL_BILLS' | 'DUE_BILLS' | 'PAYMENTS';

export function InvoicesRefundsPage({
  api,
  invoices,
  payments,
  onPrintTarget,
  onOpenPartPay,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  onPrintTarget: (target: PrintPreviewTarget) => void;
  onOpenPartPay: (invoice: InvoiceDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<TabKind>('ALL_BILLS');
  const [search, setSearch] = useState('');
  const [refundTarget, setRefundTarget] = useState<PaymentDto | null>(null);
  const [refundForm, setRefundForm] = useState({ amountMinor: 0, reason: '' });

  const totalBilledMinor = useMemo(() => invoices.reduce((s, i) => s + i.totalMinor, 0), [invoices]);
  const totalCollectedMinor = useMemo(
    () => payments.filter((p) => p.status === 'CAPTURED').reduce((s, p) => s + p.amountMinor, 0),
    [payments]
  );
  const dueInvoices = useMemo(
    () => invoices.filter((i) => i.status !== 'PAID' && i.status !== 'REFUNDED' && i.status !== 'CREDITED' && i.totalMinor > i.paidMinor),
    [invoices]
  );
  const totalDueMinor = useMemo(
    () => dueInvoices.reduce((s, i) => s + Math.max(0, i.totalMinor - i.paidMinor), 0),
    [dueInvoices]
  );
  const totalReprints = useMemo(() => invoices.reduce((s, i) => s + (i.reprintCount || 0), 0), [invoices]);

  const q = search.trim().toLowerCase();
  const filteredInvoices = useMemo(() => {
    const src = tab === 'DUE_BILLS' ? dueInvoices : invoices;
    if (!q) return src;
    return src.filter(
      (i) =>
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.orderNumber.toLowerCase().includes(q) ||
        (i.tableNumber ?? '').toLowerCase().includes(q) ||
        (i.customerName ?? '').toLowerCase().includes(q)
    );
  }, [tab, dueInvoices, invoices, q]);

  const filteredPayments = useMemo(() => {
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.providerReference.toLowerCase().includes(q) ||
        p.method.toLowerCase().includes(q) ||
        p.capturedBy.toLowerCase().includes(q)
    );
  }, [payments, q]);

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;
    try {
      await api.post(`/api/v1/payments/${refundTarget.id}/refund-requests`, refundForm, createIdempotencyKey('refund'));
      pushToast('Refund request submitted for approval', 'success');
      setRefundTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to submit refund request', 'error');
    }
  };

  const exportCsv = () => {
    const headers = ['InvoiceNumber,OrderNumber,Table,Customer,TotalINR,PaidINR,DueINR,Reprints,Status,IssuedAt'];
    const rows = filteredInvoices.map((i) =>
      [
        i.invoiceNumber,
        i.orderNumber,
        i.tableNumber ?? '',
        `"${(i.customerName ?? '').replace(/"/g, '""')}"`,
        (i.totalMinor / 100).toFixed(2),
        (i.paidMinor / 100).toFixed(2),
        (Math.max(0, i.totalMinor - i.paidMinor) / 100).toFixed(2),
        i.reprintCount,
        i.status,
        i.issuedAt,
      ].join(',')
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalas-pos-bills.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ padding: 20 }}>
      <PageHeader
        title="Invoices, Due / Credit & Refunds"
        subtitle="Settle pending customer dues, collect split payments, print/reprint audited bills, or raise refunds."
        actions={
          <button type="button" className="pp-btn-outline" onClick={exportCsv}>
            <Download size={14} /> Export Bills CSV
          </button>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Issued Bills" value={formatMoneyMinor(totalBilledMinor)} hint={`${invoices.length} invoices`} />
        <StatCard label="Collected" value={formatMoneyMinor(totalCollectedMinor)} tone="success" hint={`${payments.length} txns`} />
        <StatCard
          label="Pending Credit / Due"
          value={formatMoneyMinor(totalDueMinor)}
          tone={totalDueMinor > 0 ? 'warning' : 'neutral'}
          hint={`${dueInvoices.length} unpaid bill(s)`}
        />
        <StatCard label="Duplicate Reprints" value={totalReprints} />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            <button
              type="button"
              className={tab === 'ALL_BILLS' ? 'pp-btn-red' : 'pp-btn-outline'}
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => setTab('ALL_BILLS')}
            >
              All Invoices ({invoices.length})
            </button>
            <button
              type="button"
              className={tab === 'DUE_BILLS' ? 'pp-btn-red' : 'pp-btn-outline'}
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => setTab('DUE_BILLS')}
            >
              Pending Credit / Due ({dueInvoices.length})
            </button>
            <button
              type="button"
              className={tab === 'PAYMENTS' ? 'pp-btn-red' : 'pp-btn-outline'}
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => setTab('PAYMENTS')}
            >
              Payments &amp; Refunds ({payments.length})
            </button>
          </div>
          <div style={{ position: 'relative', width: 240 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search bill #, order #, guest..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {tab !== 'PAYMENTS' ? (
          filteredInvoices.length === 0 ? (
            <EmptyState
              title={tab === 'DUE_BILLS' ? 'No pending due bills' : 'No invoices found'}
              description="Bills issued from Cashier POS appear here."
            />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Invoice</th><th>Order</th><th>Table / Guest</th><th>Total</th><th>Paid</th><th>Due</th><th>Reprints</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((i) => {
                    const dueMinor = Math.max(0, i.totalMinor - i.paidMinor);
                    return (
                      <tr key={i.id}>
                        <td className="k-mono"><strong>{i.invoiceNumber}</strong></td>
                        <td className="k-mono">{i.orderNumber}</td>
                        <td>{i.tableNumber ? `Table ${i.tableNumber}` : i.customerName ?? i.orderType ?? '-'}</td>
                        <td><strong>{formatMoneyMinor(i.totalMinor, i.currency)}</strong></td>
                        <td>{formatMoneyMinor(i.paidMinor, i.currency)}</td>
                        <td style={{ color: dueMinor > 0 ? 'var(--warning)' : 'inherit', fontWeight: dueMinor > 0 ? 700 : 400 }}>
                          {formatMoneyMinor(dueMinor, i.currency)}
                        </td>
                        <td>{i.reprintCount}</td>
                        <td><StatusBadge status={i.status} /></td>
                        <td>
                          <div className="k-row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className="pp-btn-outline"
                              style={{ padding: '5px 10px', fontSize: 12 }}
                              onClick={() =>
                                onPrintTarget({
                                  kind: 'INVOICE',
                                  invoice: i,
                                  triggerReprint: async () => {
                                    const updated = await api.post<InvoiceDto>(`/api/v1/bills/${i.id}/reprint`);
                                    onPrintTarget({ kind: 'INVOICE', invoice: updated });
                                    await onReload();
                                  },
                                })
                              }
                            >
                              Receipt / Print
                            </button>
                            {i.status !== 'PAID' && i.status !== 'REFUNDED' && (
                              <button
                                type="button"
                                className="pp-btn-red"
                                style={{ padding: '5px 10px', fontSize: 12 }}
                                onClick={() => onOpenPartPay(i)}
                              >
                                {dueMinor > 0 ? 'Settle Due / Split' : 'Settle'}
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
          )
        ) : filteredPayments.length === 0 ? (
          <EmptyState title="No payments captured" description="Cash, UPI, Card, and Wallet receipts appear here." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th>Payment Ref</th><th>Method</th><th>Amount</th><th>Status</th><th>Time</th><th>Action</th></tr></thead>
              <tbody>
                {filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="k-mono"><strong>{p.providerReference}</strong></td>
                    <td><span className="k-badge k-badge-neutral">{p.method}</span></td>
                    <td><strong>{formatMoneyMinor(p.amountMinor, p.currency)}</strong></td>
                    <td><StatusBadge status={p.status} /></td>
                    <td className="k-muted">{new Date(p.capturedAt).toLocaleString()}</td>
                    <td>
                      {p.status === 'CAPTURED' && (
                        <button
                          type="button"
                          className="pp-btn-red"
                          style={{ padding: '5px 10px', fontSize: 12 }}
                          onClick={() => {
                            setRefundTarget(p);
                            setRefundForm({ amountMinor: p.amountMinor, reason: '' });
                          }}
                        >
                          Request Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={Boolean(refundTarget)} title="Request Payment Refund" onClose={() => setRefundTarget(null)}>
        <form onSubmit={handleRefundSubmit}>
          <div className="k-field">
            <label className="k-label">Amount (₹)</label>
            <input
              className="k-input"
              type="number"
              step="0.01"
              max={(refundTarget?.amountMinor ?? 0) / 100}
              min={0.01}
              value={refundForm.amountMinor / 100}
              onChange={(e) => setRefundForm({ ...refundForm, amountMinor: Math.round(Number(e.target.value) * 100) })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Reason</label>
            <input className="k-input" required value={refundForm.reason} onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })} />
          </div>
          <button type="submit" className="pp-btn-red">Submit Refund Request</button>
        </form>
      </Modal>
    </div>
  );
}
