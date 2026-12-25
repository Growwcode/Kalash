import { useMemo, useState } from 'react';
import { Download, Eye, Lock, Plus, Printer, RefreshCw, Search } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CashShiftDto, DayCloseRecordDto, ExpenseDto, InvoiceDto, OrderDto, PaymentDto, ZReportDto } from '../../../core/contracts';

type DatePreset = 'TODAY' | '7D' | '30D' | 'ALL' | 'CUSTOM';

const EXPENSE_CATEGORIES = [
  'SUPPLIES',
  'UTILITIES',
  'RENT',
  'PAYROLL',
  'MAINTENANCE',
  'MARKETING',
  'OTHER',
] as const;

export function FinancePage({
  api,
  activeBranchId,
  finance,
  orders = [],
  invoices = [],
  expenses,
  payments,
  cashShifts,
  zReport = null,
  dayCloses = [],
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  finance: Record<string, unknown> | null;
  orders?: OrderDto[];
  invoices?: InvoiceDto[];
  expenses: ExpenseDto[];
  payments: PaymentDto[];
  cashShifts: CashShiftDto[];
  zReport?: ZReportDto | null;
  dayCloses?: DayCloseRecordDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [preset, setPreset] = useState<DatePreset>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [zModalOpen, setZModalOpen] = useState(false);
  const [zCloseNotes, setZCloseNotes] = useState('');
  const [closingDay, setClosingDay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [selectedShift, setSelectedShift] = useState<CashShiftDto | null>(null);
  const [newExpense, setNewExpense] = useState({
    category: 'SUPPLIES',
    description: '',
    amountRupees: '2500',
  });

  const isFiltered = preset !== 'ALL';

  const inRange = (iso?: string | null): boolean => {
    if (!isFiltered) return true;
    if (!iso) return false;
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return false;
    const now = new Date();
    if (preset === 'TODAY') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      return t >= start;
    }
    if (preset === '7D') return t >= Date.now() - 7 * 24 * 60 * 60 * 1000;
    if (preset === '30D') return t >= Date.now() - 30 * 24 * 60 * 60 * 1000;
    if (preset === 'CUSTOM') {
      if (fromDate && t < new Date(`${fromDate}T00:00:00`).getTime()) return false;
      if (toDate && t > new Date(`${toDate}T23:59:59.999`).getTime()) return false;
    }
    return true;
  };

  const scopedOrders = useMemo(() => orders.filter((o) => inRange(o.createdAt)), [orders, preset, fromDate, toDate]);
  const validOrders = useMemo(
    () => scopedOrders.filter((o) => !['CANCELLED', 'DRAFT', 'HOLD'].includes(o.status)),
    [scopedOrders]
  );
  const scopedInvoices = useMemo(() => invoices.filter((i) => inRange(i.issuedAt)), [invoices, preset, fromDate, toDate]);
  const scopedPayments = useMemo(() => payments.filter((p) => inRange(p.capturedAt)), [payments, preset, fromDate, toDate]);
  const scopedExpenses = useMemo(() => expenses.filter((e) => inRange(e.incurredAt)), [expenses, preset, fromDate, toDate]);
  const scopedShifts = useMemo(() => cashShifts.filter((s) => inRange(s.openedAt)), [cashShifts, preset, fromDate, toDate]);

  const grossSalesMinor = isFiltered
    ? validOrders.reduce((s, o) => s + (o.totals?.subtotalMinor ?? 0), 0)
    : Number(finance?.grossSalesMinor ?? 0);
  const discountsMinor = isFiltered
    ? validOrders.reduce((s, o) => s + (o.totals?.discountMinor ?? 0), 0)
    : Number(finance?.discountsMinor ?? 0);
  const netSalesMinor = isFiltered
    ? grossSalesMinor - discountsMinor
    : Number(finance?.netSalesMinor ?? grossSalesMinor - discountsMinor);
  const taxMinor = isFiltered
    ? validOrders.reduce((s, o) => s + (o.totals?.taxMinor ?? 0), 0)
    : Number(finance?.taxCollectedMinor ?? 0);
  const serviceChargeMinor = isFiltered
    ? validOrders.reduce((s, o) => s + (o.totals?.serviceChargeMinor ?? 0), 0)
    : Number(finance?.serviceChargeMinor ?? 0);
  const billedTotalMinor = isFiltered
    ? scopedInvoices.reduce((s, inv) => s + (inv.totalMinor ?? 0), 0)
    : Number(finance?.billedTotalMinor ?? 0);
  const invoiceCount = isFiltered ? scopedInvoices.length : Number(finance?.invoiceCount ?? 0);
  const pendingInvoiceBalanceMinor = isFiltered
    ? scopedInvoices.reduce((s, inv) => {
        const due = (inv.totalMinor ?? 0) - (inv.paidMinor ?? 0);
        return s + (due > 0 ? due : 0);
      }, 0)
    : Number(finance?.pendingInvoiceBalanceMinor ?? 0);
  const unbilledOrdersMinor = isFiltered
    ? validOrders
        .filter((o) => !['BILLED', 'PAID'].includes(o.status))
        .reduce((s, o) => s + (o.totals?.totalMinor ?? 0), 0)
    : Number(finance?.unbilledOrdersMinor ?? 0);
  const grossCollectedMinor = isFiltered
    ? scopedPayments.filter((p) => p.status === 'CAPTURED').reduce((s, p) => s + p.amountMinor, 0)
    : Number(finance?.grossCollectedPaymentsMinor ?? finance?.collectedPaymentsMinor ?? 0);
  const collectedPaymentsMinor = isFiltered
    ? grossCollectedMinor
    : Number(finance?.collectedPaymentsMinor ?? 0);
  const refundsMinor = isFiltered ? 0 : Number(finance?.refundsMinor ?? 0);
  const recordedExpensesMinor = isFiltered
    ? scopedExpenses.reduce((s, e) => s + e.amountMinor, 0)
    : Number(finance?.recordedExpensesMinor ?? 0);
  const operatingSurplusMinor = isFiltered
    ? netSalesMinor - recordedExpensesMinor
    : Number(finance?.operatingSurplusMinor ?? netSalesMinor - refundsMinor - recordedExpensesMinor);
  const currency = String(finance?.currency ?? expenses[0]?.currency ?? 'INR');

  const paymentMethodEntries = useMemo(() => {
    if (!isFiltered) {
      const raw = finance?.paymentMethodBreakdown as Record<string, number> | undefined;
      if (raw && Object.keys(raw).length > 0) {
        return Object.entries(raw);
      }
    }
    const map = new Map<string, number>();
    for (const p of scopedPayments) {
      if (p.status === 'CAPTURED') {
        map.set(p.method, (map.get(p.method) ?? 0) + p.amountMinor);
      }
    }
    return Array.from(map.entries());
  }, [isFiltered, finance, scopedPayments]);

  const expenseCategoryEntries = useMemo(() => {
    if (!isFiltered) {
      const raw = finance?.expenseCategoryBreakdown as Record<string, number> | undefined;
      if (raw && Object.keys(raw).length > 0) {
        return Object.entries(raw).sort((a, b) => b[1] - a[1]);
      }
    }
    const map = new Map<string, number>();
    for (const ex of scopedExpenses) {
      const k = (ex.category || 'OTHER').toUpperCase();
      map.set(k, (map.get(k) ?? 0) + ex.amountMinor);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [isFiltered, finance, scopedExpenses]);

  const shiftStats = useMemo(() => {
    if (!isFiltered) {
      const raw = finance?.cashShiftSummary as Record<string, number> | undefined;
      if (raw) return raw;
    }
    return {
      totalShifts: scopedShifts.length,
      openShifts: scopedShifts.filter((s) => s.status === 'OPEN').length,
      closedShifts: scopedShifts.filter((s) => s.status === 'CLOSED').length,
      openingFloatMinor: scopedShifts.reduce((s, x) => s + x.openingFloatMinor, 0),
      cashSalesMinor: scopedShifts.reduce((s, x) => s + x.cashSalesMinor, 0),
      cashOutMinor: scopedShifts.reduce(
        (s, x) => s + (x.movements ?? []).filter((m) => m.type === 'CASH_OUT' || m.type === 'SAFE_DROP').reduce((a, m) => a + m.amountMinor, 0),
        0
      ),
      expectedCashMinor: scopedShifts.reduce((s, x) => s + x.expectedCashMinor, 0),
      countedCashMinor: scopedShifts.reduce((s, x) => s + (x.countedCashMinor ?? 0), 0),
      varianceMinor: scopedShifts.reduce((s, x) => s + (x.varianceMinor ?? 0), 0),
    };
  }, [isFiltered, finance, scopedShifts]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedExpenses.filter((ex) => {
      if (catFilter !== 'ALL' && (ex.category || 'OTHER').toUpperCase() !== catFilter) return false;
      if (!q) return true;
      return (
        ex.description.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q) ||
        (ex.referenceId ?? '').toLowerCase().includes(q) ||
        (ex.recordedBy ?? '').toLowerCase().includes(q)
      );
    });
  }, [scopedExpenses, catFilter, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = Math.round((Number(newExpense.amountRupees) || 0) * 100);
    if (amountMinor <= 0) {
      pushToast('Expense amount must be greater than ₹0', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/v1/expenses?branchId=${activeBranchId}`, {
        category: newExpense.category,
        description: newExpense.description.trim(),
        amountMinor,
      });
      pushToast('Expense recorded', 'success');
      setNewExpense({ ...newExpense, description: '' });
      setModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to record expense', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = () => {
    const headers = ['Date,Category,Description,Reference,RecordedBy,AmountINR'];
    const rows = filteredExpenses.map((ex) =>
      [
        ex.incurredAt,
        ex.category,
        `"${ex.description.replace(/"/g, '""')}"`,
        ex.referenceId ?? '',
        ex.recordedBy ?? '',
        ((ex.amountMinor || 0) / 100).toFixed(2),
      ].join(',')
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalas-accounting-expenses-${activeBranchId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        title="Accounting"
        subtitle="Total sales (after discounts) minus all expenses"
        actions={
          <>
            <button
              type="button"
              className="k-btn"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await onReload();
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="k-btn" onClick={() => setZModalOpen(true)}>
              <Lock size={15} /> Day Summary ({zReport?.businessDate ?? 'Today'})
            </button>
            <button type="button" className="k-btn" onClick={exportCsv}>
              <Download size={15} /> Download CSV
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={15} /> Add Expense
            </button>
          </>
        }
      />

      {/* Date Range Filter Bar */}
      <div className="k-card" style={{ marginBottom: 16, padding: '12px 14px' }}>
        <div className="k-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="k-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {([
              { id: 'TODAY', label: 'Today' },
              { id: '7D', label: 'Last 7 Days' },
              { id: '30D', label: 'Last 30 Days' },
              { id: 'ALL', label: 'All Time' },
              { id: 'CUSTOM', label: 'Custom Dates' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`k-btn k-btn-sm ${preset === p.id ? 'k-btn-primary' : ''}`}
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === 'CUSTOM' && (
            <div className="k-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input
                className="k-input"
                style={{ width: 150 }}
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <span className="k-muted">to</span>
              <input
                className="k-input"
                style={{ width: 150 }}
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>

      {!finance ? (
        <EmptyState
          title="Financial summary unavailable"
          description="Refresh to reload accounting metrics."
          action={
            <button type="button" className="k-btn k-btn-primary" onClick={() => void onReload()}>
              Retry
            </button>
          }
        />
      ) : (
        <>
          {/* Row 1: Complete P&L Summary */}
          <div className="k-grid k-kpi-grid" style={{ marginBottom: 16 }}>
            <StatCard
              label="Total Sales (No Tax)"
              value={formatMoneyMinor(netSalesMinor, currency)}
              hint={`Sales ${formatMoneyMinor(grossSalesMinor, currency)} − Discount ${formatMoneyMinor(discountsMinor, currency)}`}
            />
            <StatCard
              label="Money Received"
              value={formatMoneyMinor(collectedPaymentsMinor, currency)}
              hint={`Total received: ${formatMoneyMinor(grossCollectedMinor, currency)}`}
              tone="success"
            />
            <StatCard
              label="Tax & Service Charge"
              value={formatMoneyMinor(taxMinor + serviceChargeMinor, currency)}
              hint={`GST ${formatMoneyMinor(taxMinor, currency)} · Svc ${formatMoneyMinor(serviceChargeMinor, currency)}`}
              tone="info"
            />
            <StatCard
              label="Total Expenses"
              value={formatMoneyMinor(recordedExpensesMinor, currency)}
              hint="Daily expenses & stock bills"
              tone="danger"
            />
            <StatCard
              label="Profit / Loss"
              value={formatMoneyMinor(operatingSurplusMinor, currency)}
              hint="Total Sales − Total Expenses"
              tone={operatingSurplusMinor >= 0 ? 'success' : 'danger'}
            />
          </div>

          {/* Row 2: Bill & Payment Status */}
          <div className="k-card" style={{ marginBottom: 16 }}>
            <div className="k-between" style={{ marginBottom: 10 }}>
              <h3 className="k-card-title" style={{ margin: 0 }}>Bill &amp; Payment Status</h3>
              <span className="k-muted">Why total sales and money received can be different</span>
            </div>
            <div className="k-grid k-grid-3">
              <div style={{ padding: 12, background: 'var(--surface-muted)', borderRadius: 8 }}>
                <div className="k-stat-label">Bills Made</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{formatMoneyMinor(billedTotalMinor, currency)}</div>
                <div className="k-muted">{invoiceCount} total bills created</div>
              </div>
              <div style={{ padding: 12, background: 'var(--surface-muted)', borderRadius: 8 }}>
                <div className="k-stat-label">Unpaid Bills</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: pendingInvoiceBalanceMinor > 0 ? 'var(--warning)' : 'var(--text)' }}>
                  {formatMoneyMinor(pendingInvoiceBalanceMinor, currency)}
                </div>
                <div className="k-muted">Bills made, payment still pending</div>
              </div>
              <div style={{ padding: 12, background: 'var(--surface-muted)', borderRadius: 8 }}>
                <div className="k-stat-label">Running Orders (No Bill Yet)</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: unbilledOrdersMinor > 0 ? 'var(--info)' : 'var(--text)' }}>
                  {formatMoneyMinor(unbilledOrdersMinor, currency)}
                </div>
                <div className="k-muted">Orders in progress, bill not made yet</div>
              </div>
            </div>
          </div>

          {/* Row 3: Payments & Cash Box + Expense Breakdown */}
          <div className="k-grid k-grid-2" style={{ marginBottom: 16 }}>
            <div className="k-card">
              <h3 className="k-card-title">Payments &amp; Cash Box</h3>
              {paymentMethodEntries.length === 0 ? (
                <div className="k-muted" style={{ marginBottom: 12 }}>No payments received yet.</div>
              ) : (
                <div className="k-row" style={{ gap: 8, marginBottom: 14 }}>
                  {paymentMethodEntries.map(([method, amt]) => (
                    <span key={method} className="k-badge k-badge-neutral" style={{ fontSize: 12.5, padding: '5px 11px' }}>
                      <strong>{method}:</strong> {formatMoneyMinor(amt, currency)}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div className="k-between" style={{ marginBottom: 8 }}>
                  <strong>Cash Box Summary</strong>
                  <span className="k-muted">
                    {Number(shiftStats.openShifts ?? 0)} Open · {Number(shiftStats.closedShifts ?? 0)} Closed
                  </span>
                </div>
                <div className="k-grid k-grid-2" style={{ fontSize: 13, gap: 8 }}>
                  <div className="k-between"><span>Starting Cash</span><strong>{formatMoneyMinor(Number(shiftStats.openingFloatMinor ?? 0), currency)}</strong></div>
                  <div className="k-between"><span>Cash Sales</span><strong>{formatMoneyMinor(Number(shiftStats.cashSalesMinor ?? 0), currency)}</strong></div>
                  <div className="k-between"><span>Cash Taken Out</span><strong>{formatMoneyMinor(Number(shiftStats.cashOutMinor ?? 0), currency)}</strong></div>
                  <div className="k-between"><span>Cash Should Be</span><strong>{formatMoneyMinor(Number(shiftStats.expectedCashMinor ?? 0), currency)}</strong></div>
                  <div className="k-between"><span>Short / Extra Cash</span><strong style={{ color: Number(shiftStats.varianceMinor ?? 0) < 0 ? 'var(--danger)' : 'var(--success)' }}>{formatMoneyMinor(Number(shiftStats.varianceMinor ?? 0), currency)}</strong></div>
                </div>
              </div>
            </div>

            <div className="k-card">
              <h3 className="k-card-title">Expenses by Category</h3>
              {expenseCategoryEntries.length === 0 ? (
                <div className="k-muted">No expenses recorded for this scope yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {expenseCategoryEntries.map(([cat, amt]) => {
                    const pct = recordedExpensesMinor > 0 ? Math.min(100, Math.round((amt / recordedExpensesMinor) * 100)) : 0;
                    return (
                      <div key={cat}>
                        <div className="k-between" style={{ fontSize: 13 }}>
                          <strong>{cat}</strong>
                          <span>{formatMoneyMinor(amt, currency)} ({pct}%)</span>
                        </div>
                        <div style={{ height: 6, background: 'var(--surface-muted)', borderRadius: 999, marginTop: 4, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: 'var(--primary)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Row 3b: Cashier Shift Cash Log */}
      {scopedShifts.length > 0 && (
        <div className="k-card" style={{ marginBottom: 16 }}>
          <div className="k-between" style={{ marginBottom: 10 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Cashier Shift Cash Log ({scopedShifts.length})</h3>
            <span className="k-muted">Check starting cash, cash taken out, and short/extra cash</span>
          </div>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Cashier</th>
                  <th>Opened</th>
                  <th>Starting Cash</th>
                  <th>Cash Sales</th>
                  <th>Should Be</th>
                  <th>Actual Cash</th>
                  <th>Short / Extra</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {scopedShifts.slice(0, 12).map((sh) => (
                  <tr key={sh.id}>
                    <td><strong>{sh.cashierName}</strong></td>
                    <td className="k-muted">{new Date(sh.openedAt).toLocaleString()}</td>
                    <td>{formatMoneyMinor(sh.openingFloatMinor, sh.currency)}</td>
                    <td>{formatMoneyMinor(sh.cashSalesMinor, sh.currency)}</td>
                    <td>{formatMoneyMinor(sh.expectedCashMinor, sh.currency)}</td>
                    <td>{sh.countedCashMinor !== undefined ? formatMoneyMinor(sh.countedCashMinor, sh.currency) : '-'}</td>
                    <td style={{ fontWeight: 600, color: (sh.varianceMinor ?? 0) < 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {sh.varianceMinor !== undefined ? formatMoneyMinor(sh.varianceMinor, sh.currency) : '-'}
                    </td>
                    <td><StatusBadge status={sh.status} /></td>
                    <td>
                      <button type="button" className="k-btn k-btn-sm" onClick={() => setSelectedShift(sh)}>
                        <Eye size={13} /> {sh.movements?.length ?? 0}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row 4: Searchable & Filterable Expense List */}
      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 12 }}>
          <div>
            <h3 className="k-card-title" style={{ margin: 0 }}>Expense List ({filteredExpenses.length})</h3>
            <div className="k-muted">All daily expenses and stock purchases</div>
          </div>
          <div className="k-row" style={{ gap: 8 }}>
            <select
              className="k-select"
              style={{ width: 155, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div style={{ position: 'relative', width: 230 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
              <input
                className="k-input"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
                placeholder="Search expense name or ref..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <EmptyState
            title="No expenses matching filter"
            description="Record expenses such as utilities, rent, supplies, payroll, or maintenance."
            action={
              <button type="button" className="k-btn k-btn-primary" onClick={() => setModalOpen(true)}>
                <Plus size={15} /> Add Expense
              </button>
            }
          />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Reference</th>
                  <th>Recorded By</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="k-muted">{new Date(ex.incurredAt).toLocaleString()}</td>
                    <td><StatusBadge status={ex.category} /></td>
                    <td><strong>{ex.description}</strong></td>
                    <td className="k-mono">{ex.referenceId || '-'}</td>
                    <td className="k-muted">{ex.recordedBy || '-'}</td>
                    <td><strong>{formatMoneyMinor(ex.amountMinor, ex.currency)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Expense Modal */}
      <Modal open={modalOpen} title="Record Expense" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit}>
          <div className="k-field">
            <label className="k-label">Category</label>
            <select
              className="k-select"
              value={newExpense.category}
              onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label">Description</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. Milk & dairy bill, LPG refill, Electrician repair"
              value={newExpense.description}
              onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Amount (₹)</label>
            <input
              className="k-input"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={newExpense.amountRupees}
              onChange={(e) => setNewExpense({ ...newExpense, amountRupees: e.target.value })}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedShift)}
        title={selectedShift ? `Shift Drawer — ${selectedShift.cashierName}` : ''}
        onClose={() => setSelectedShift(null)}
      >
        {selectedShift && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-between">
              <span className="k-muted">Opened: {new Date(selectedShift.openedAt).toLocaleString()}</span>
              <StatusBadge status={selectedShift.status} />
            </div>
            {(!selectedShift.movements || selectedShift.movements.length === 0) ? (
              <div className="k-muted">No drawer movements logged in this shift.</div>
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead><tr><th>Type</th><th>Amount</th><th>Reason</th><th>By</th><th>Time</th></tr></thead>
                  <tbody>
                    {selectedShift.movements.map((mv) => (
                      <tr key={mv.id}>
                        <td><span className="k-badge k-badge-neutral">{mv.type.replace(/_/g, ' ')}</span></td>
                        <td><strong>{formatMoneyMinor(mv.amountMinor, selectedShift.currency)}</strong></td>
                        <td>{mv.reason || '-'}</td>
                        <td className="k-muted">{mv.recordedBy}</td>
                        <td className="k-muted">{new Date(mv.recordedAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={zModalOpen}
        title={`Daily Business Z-Report — ${zReport?.businessDate ?? 'Today'}`}
        onClose={() => setZModalOpen(false)}
        maxWidth={560}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!zReport ? (
            <div className="k-muted">Daily Z-Report feed not loaded yet. Click Refresh and retry.</div>
          ) : (
            <>
              <div className="k-grid k-grid-3" style={{ gap: 10 }}>
                <div style={{ padding: 10, borderRadius: 8, background: 'var(--surface-muted)' }}>
                  <div className="k-muted" style={{ fontSize: 11 }}>Net Sales</div>
                  <strong style={{ fontSize: 16 }}>{formatMoneyMinor(zReport.netSalesMinor, zReport.currency)}</strong>
                  <div className="k-muted" style={{ fontSize: 11 }}>{zReport.ordersCount} valid · {zReport.cancelledCount} void</div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: 'var(--surface-muted)' }}>
                  <div className="k-muted" style={{ fontSize: 11 }}>GST (CGST + SGST)</div>
                  <strong style={{ fontSize: 16 }}>{formatMoneyMinor(zReport.taxMinor, zReport.currency)}</strong>
                  <div className="k-muted" style={{ fontSize: 11 }}>CGST {formatMoneyMinor(zReport.cgstMinor, zReport.currency)} + SGST {formatMoneyMinor(zReport.sgstMinor, zReport.currency)}</div>
                </div>
                <div style={{ padding: 10, borderRadius: 8, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                  <div className="k-muted" style={{ fontSize: 11 }}>Net Collected</div>
                  <strong style={{ fontSize: 16, color: '#065f46' }}>{formatMoneyMinor(zReport.totalCollectedMinor, zReport.currency)}</strong>
                  <div className="k-muted" style={{ fontSize: 11 }}>{zReport.invoicesCount} bills</div>
                </div>
              </div>

              <div className="k-table-wrap">
                <table className="k-table">
                  <tbody>
                    <tr><td>Cash Collected</td><td><strong>{formatMoneyMinor(zReport.cashCollectedMinor, zReport.currency)}</strong></td></tr>
                    <tr><td>UPI Collected</td><td><strong>{formatMoneyMinor(zReport.upiCollectedMinor, zReport.currency)}</strong></td></tr>
                    <tr><td>Card Collected</td><td><strong>{formatMoneyMinor(zReport.cardCollectedMinor, zReport.currency)}</strong></td></tr>
                    <tr><td>Discounts Given</td><td>{formatMoneyMinor(zReport.discountsMinor, zReport.currency)}</td></tr>
                    <tr><td>Refunds Processed</td><td>{formatMoneyMinor(zReport.refundsMinor, zReport.currency)}</td></tr>
                    <tr><td>Expenses</td><td>{formatMoneyMinor(zReport.expensesMinor, zReport.currency)}</td></tr>
                    <tr><td>Shift Cash Variance</td><td style={{ color: zReport.varianceMinor < 0 ? 'var(--danger)' : 'inherit' }}><strong>{formatMoneyMinor(zReport.varianceMinor, zReport.currency)}</strong></td></tr>
                  </tbody>
                </table>
              </div>

              <div className="k-field">
                <label className="k-label">Closing Verification Note (optional)</label>
                <input
                  className="k-input"
                  placeholder="e.g. Safe drop verified with Cashier Priya"
                  value={zCloseNotes}
                  onChange={(e) => setZCloseNotes(e.target.value)}
                />
              </div>

              <div className="k-between">
                <button type="button" className="k-btn" onClick={() => window.print()}>
                  <Printer size={14} /> Print Z-Report
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-primary"
                  disabled={closingDay}
                  onClick={async () => {
                    setClosingDay(true);
                    try {
                      await api.post(`/api/v1/reports/z-report/close?branchId=${activeBranchId}`, {
                        date: zReport.businessDate,
                        notes: zCloseNotes.trim() || 'Day-End Z-Report closed by Owner',
                      });
                      pushToast(`Locked & saved Z-Report for ${zReport.businessDate}`, 'success');
                      setZCloseNotes('');
                      setZModalOpen(false);
                      await onReload();
                    } catch (err) {
                      pushToast(err instanceof Error ? err.message : 'Unable to lock Z-Report', 'error');
                    } finally {
                      setClosingDay(false);
                    }
                  }}
                >
                  <Lock size={14} /> {closingDay ? 'Locking...' : 'Close & Archive Business Day'}
                </button>
              </div>
            </>
          )}

          {dayCloses.length > 0 && (
            <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <strong style={{ fontSize: 12.5 }}>Recent Archived Day Closes ({dayCloses.length})</strong>
              <div className="k-table-wrap" style={{ marginTop: 8 }}>
                <table className="k-table">
                  <thead><tr><th>Date</th><th>Collected</th><th>GST</th><th>Orders</th><th>Closed By</th></tr></thead>
                  <tbody>
                    {dayCloses.slice(0, 5).map((dc) => (
                      <tr key={dc.id}>
                        <td className="k-mono"><strong>{dc.businessDate}</strong></td>
                        <td>{formatMoneyMinor(dc.totalCollectedMinor)}</td>
                        <td>{formatMoneyMinor(dc.taxMinor)}</td>
                        <td>{dc.ordersCount}</td>
                        <td className="k-muted">{dc.closedByEmail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
