import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { formatMoneyMinor } from '../../../core/permissions';
import type {
  CashShiftDto,
  DayCloseRecordDto,
  ExpenseDto,
  Gstr1SummaryDto,
  IngredientDto,
  InvoiceDto,
  OrderDto,
  PaymentDto,
  StockMovementDto,
} from '../../../core/contracts';

type ReportTab = 'sales' | 'gst' | 'items' | 'payments' | 'expenses' | 'inventory';
type DatePreset = 'TODAY' | '7D' | '30D' | 'ALL' | 'CUSTOM';

export function ReportsPage({
  activeBranchId,
  orders,
  invoices,
  payments,
  expenses,
  ingredients,
  movements,
  cashShifts,
  gstr1 = null,
  dayCloses = [],
}: {
  activeBranchId: string;
  orders: OrderDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  expenses: ExpenseDto[];
  ingredients: IngredientDto[];
  movements: StockMovementDto[];
  cashShifts: CashShiftDto[];
  gstr1?: Gstr1SummaryDto | null;
  dayCloses?: DayCloseRecordDto[];
}) {
  const [tab, setTab] = useState<ReportTab>('sales');
  const [preset, setPreset] = useState<DatePreset>('30D');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const inRange = (iso?: string | null): boolean => {
    if (!iso || preset === 'ALL') return true;
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return true;
    const now = new Date();
    if (preset === 'TODAY') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      return t >= start;
    }
    if (preset === '7D') {
      return t >= Date.now() - 7 * 24 * 60 * 60 * 1000;
    }
    if (preset === '30D') {
      return t >= Date.now() - 30 * 24 * 60 * 60 * 1000;
    }
    if (preset === 'CUSTOM') {
      if (fromDate && t < new Date(`${fromDate}T00:00:00`).getTime()) return false;
      if (toDate && t > new Date(`${toDate}T23:59:59`).getTime()) return false;
    }
    return true;
  };

  const fOrders = useMemo(() => orders.filter((o) => inRange(o.createdAt)), [orders, preset, fromDate, toDate]);
  const validOrders = useMemo(
    () => fOrders.filter((o) => !['CANCELLED', 'DRAFT', 'HOLD'].includes(o.status)),
    [fOrders]
  );
  const fInvoices = useMemo(() => invoices.filter((i) => inRange(i.issuedAt)), [invoices, preset, fromDate, toDate]);
  const fPayments = useMemo(() => payments.filter((p) => inRange(p.capturedAt)), [payments, preset, fromDate, toDate]);
  const fExpenses = useMemo(() => expenses.filter((e) => inRange(e.incurredAt)), [expenses, preset, fromDate, toDate]);
  const fMovements = useMemo(() => movements.filter((m) => inRange(m.createdAt)), [movements, preset, fromDate, toDate]);
  const fShifts = useMemo(() => cashShifts.filter((s) => inRange(s.openedAt)), [cashShifts, preset, fromDate, toDate]);

  const grossSalesMinor = validOrders.reduce((s, o) => s + o.totals.subtotalMinor, 0);
  const discountsMinor = validOrders.reduce((s, o) => s + o.totals.discountMinor, 0);
  const netSalesMinor = grossSalesMinor - discountsMinor;
  const taxMinor = validOrders.reduce((s, o) => s + o.totals.taxMinor, 0);
  const svcMinor = validOrders.reduce((s, o) => s + o.totals.serviceChargeMinor, 0);
  const collectedMinor = fPayments
    .filter((p) => p.status === 'CAPTURED')
    .reduce((s, p) => s + p.amountMinor, 0);
  const expensesMinor = fExpenses.reduce((s, e) => s + e.amountMinor, 0);

  const channelSummary = useMemo(() => {
    const map = new Map<string, { orders: number; netMinor: number; taxMinor: number; totalMinor: number }>();
    for (const o of validOrders) {
      const ch = o.orderType;
      const cur = map.get(ch) ?? { orders: 0, netMinor: 0, taxMinor: 0, totalMinor: 0 };
      cur.orders += 1;
      cur.netMinor += o.totals.subtotalMinor - o.totals.discountMinor;
      cur.taxMinor += o.totals.taxMinor;
      cur.totalMinor += o.totals.totalMinor;
      map.set(ch, cur);
    }
    return Array.from(map.entries());
  }, [validOrders]);

  const itemSales = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenueMinor: number }>();
    for (const o of validOrders) {
      for (const it of o.items) {
        const key = it.nameSnapshot;
        const cur = map.get(key) ?? { name: it.nameSnapshot, qty: 0, revenueMinor: 0 };
        cur.qty += it.quantity;
        cur.revenueMinor += (it.unitPriceMinor + it.modifierTotalMinor) * it.quantity;
        map.set(key, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenueMinor - a.revenueMinor);
  }, [validOrders]);

  const paymentSummary = useMemo(() => {
    const map = new Map<string, { count: number; amountMinor: number }>();
    for (const p of fPayments) {
      if (!['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.status)) continue;
      const cur = map.get(p.method) ?? { count: 0, amountMinor: 0 };
      cur.count += 1;
      cur.amountMinor += p.amountMinor;
      map.set(p.method, cur);
    }
    return Array.from(map.entries());
  }, [fPayments]);

  const movementStats = useMemo(() => {
    const map = new Map<string, { count: number; sumQty: number }>();
    for (const mv of fMovements) {
      const cur = map.get(mv.movementType) ?? { count: 0, sumQty: 0 };
      cur.count += 1;
      cur.sumQty += mv.deltaQuantity;
      map.set(mv.movementType, cur);
    }
    return Array.from(map.entries());
  }, [fMovements]);

  const triggerDownload = (filename: string, lines: string[]) => {
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentTab = () => {
    if (tab === 'sales') {
      const headers = ['OrderNumber,Type,Status,SubtotalINR,DiscountINR,TaxINR,ServiceChargeINR,TotalINR,CreatedAt'];
      const rows = fOrders.map((o) =>
        [
          o.orderNumber,
          o.orderType,
          o.status,
          (o.totals.subtotalMinor / 100).toFixed(2),
          (o.totals.discountMinor / 100).toFixed(2),
          (o.totals.taxMinor / 100).toFixed(2),
          (o.totals.serviceChargeMinor / 100).toFixed(2),
          (o.totals.totalMinor / 100).toFixed(2),
          o.createdAt,
        ].join(',')
      );
      triggerDownload(`kalas-sales-gst-${activeBranchId}.csv`, headers.concat(rows));
    } else if (tab === 'gst') {
      const headers = ['GSTIN,LegalName,RatePercent,OrderCount,TaxableINR,CGST_INR,SGST_INR,TotalGST_INR,GrossInclusiveINR'];
      const slabs = gstr1?.slabs ?? [];
      const rows = slabs.map((s) =>
        [
          gstr1?.gstin || '',
          `"${(gstr1?.legalName || '').replace(/"/g, '""')}"`,
          s.ratePercent.toFixed(2),
          s.orderCount,
          (s.taxableMinor / 100).toFixed(2),
          (s.cgstMinor / 100).toFixed(2),
          (s.sgstMinor / 100).toFixed(2),
          (s.totalTaxMinor / 100).toFixed(2),
          (s.grossInclusiveMinor / 100).toFixed(2),
        ].join(',')
      );
      triggerDownload(`kalas-gstr1-${activeBranchId}.csv`, headers.concat(rows));
    } else if (tab === 'items') {
      const headers = ['ItemName,QuantitySold,RevenueINR'];
      const rows = itemSales.map((it) =>
        [`"${it.name.replace(/"/g, '""')}"`, it.qty, (it.revenueMinor / 100).toFixed(2)].join(',')
      );
      triggerDownload(`kalas-item-sales-${activeBranchId}.csv`, headers.concat(rows));
    } else if (tab === 'payments') {
      const headers = ['Cashier,Status,OpeningFloatINR,CashSalesINR,ExpectedCashINR,CountedCashINR,VarianceINR,OpenedAt'];
      const rows = fShifts.map((s) =>
        [
          `"${s.cashierName.replace(/"/g, '""')}"`,
          s.status,
          (s.openingFloatMinor / 100).toFixed(2),
          (s.cashSalesMinor / 100).toFixed(2),
          (s.expectedCashMinor / 100).toFixed(2),
          s.countedCashMinor !== undefined ? (s.countedCashMinor / 100).toFixed(2) : '',
          s.varianceMinor !== undefined ? (s.varianceMinor / 100).toFixed(2) : '',
          s.openedAt,
        ].join(',')
      );
      triggerDownload(`kalas-cash-shifts-${activeBranchId}.csv`, headers.concat(rows));
    } else if (tab === 'expenses') {
      const headers = ['Date,Category,Description,Reference,RecordedBy,AmountINR'];
      const rows = fExpenses.map((e) =>
        [
          e.incurredAt,
          e.category,
          `"${e.description.replace(/"/g, '""')}"`,
          e.referenceId ?? '',
          e.recordedBy ?? '',
          (e.amountMinor / 100).toFixed(2),
        ].join(',')
      );
      triggerDownload(`kalas-expenses-report-${activeBranchId}.csv`, headers.concat(rows));
    } else {
      const headers = ['Ingredient,Unit,Quantity,ReorderThreshold,UnitCostINR,ValuationINR,LowStock'];
      const rows = ingredients.map((i) =>
        [
          `"${i.name.replace(/"/g, '""')}"`,
          i.unit,
          i.currentQuantity.toFixed(2),
          i.reorderThreshold.toFixed(2),
          ((i.unitCostMinor || 0) / 100).toFixed(2),
          ((i.currentQuantity * (i.unitCostMinor || 0)) / 100).toFixed(2),
          i.lowStock ? 'LOW' : 'OK',
        ].join(',')
      );
      triggerDownload(`kalas-inventory-report-${activeBranchId}.csv`, headers.concat(rows));
    }
  };

  return (
    <>
      <PageHeader
        title="Reports & Business Analytics"
        subtitle="Audited sales, GST tax breakdown, item performance, cash shift variances, expenses, and stock reports."
        actions={
          <button type="button" className="k-btn k-btn-primary" onClick={handleExportCurrentTab}>
            <Download size={15} /> Export Current Report CSV
          </button>
        }
      />

      {/* Date Range Filter Bar */}
      <div className="k-card" style={{ marginBottom: 16 }}>
        <div className="k-between" style={{ gap: 12 }}>
          <div className="k-row" style={{ gap: 6 }}>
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
            <div className="k-row" style={{ gap: 8 }}>
              <input className="k-input" style={{ width: 145 }} type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              <span className="k-muted">to</span>
              <input className="k-input" style={{ width: 145 }} type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>
          )}
        </div>
      </div>

      {/* Period KPI Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 14,
          marginBottom: 16,
        }}
      >
        <StatCard label="Valid Orders" value={validOrders.length} hint={`${fOrders.length - validOrders.length} Cancelled / Hold`} />
        <StatCard label="Net Sales" value={formatMoneyMinor(netSalesMinor)} hint={`Disc: ${formatMoneyMinor(discountsMinor)}`} tone="info" />
        <StatCard label="GST & Charges" value={formatMoneyMinor(taxMinor + svcMinor)} hint={`GST: ${formatMoneyMinor(taxMinor)}`} />
        <StatCard label="Captured Payments" value={formatMoneyMinor(collectedMinor)} hint={`${fInvoices.length} Bills Issued`} tone="success" />
        <StatCard
          label="Period Contribution"
          value={formatMoneyMinor(netSalesMinor - expensesMinor)}
          hint={`Expenses: ${formatMoneyMinor(expensesMinor)}`}
          tone={netSalesMinor - expensesMinor >= 0 ? 'success' : 'danger'}
        />
      </div>

      {/* Report Tabs */}
      <div className="k-card">
        <div className="k-row" style={{ gap: 6, marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'sales' ? 'k-btn-primary' : ''}`} onClick={() => setTab('sales')}>
            Sales &amp; GST Tax
          </button>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'gst' ? 'k-btn-primary' : ''}`} onClick={() => setTab('gst')}>
            GSTR-1 &amp; Day Closes ({gstr1?.slabs.length ?? 0})
          </button>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'items' ? 'k-btn-primary' : ''}`} onClick={() => setTab('items')}>
            Item-wise Sales ({itemSales.length})
          </button>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'payments' ? 'k-btn-primary' : ''}`} onClick={() => setTab('payments')}>
            Payments &amp; Cash Shifts ({fShifts.length})
          </button>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'expenses' ? 'k-btn-primary' : ''}`} onClick={() => setTab('expenses')}>
            Expenses ({fExpenses.length})
          </button>
          <button type="button" className={`k-btn k-btn-sm ${tab === 'inventory' ? 'k-btn-primary' : ''}`} onClick={() => setTab('inventory')}>
            Inventory &amp; Wastage ({ingredients.length})
          </button>
        </div>

        {tab === 'sales' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <h3 className="k-card-title">Channel Breakdown</h3>
              {channelSummary.length === 0 ? (
                <EmptyState title="No sales data in selected period" description="Valid dine-in, takeaway, delivery, and pickup orders appear here." />
              ) : (
                <div className="k-table-wrap">
                  <table className="k-table">
                    <thead>
                      <tr><th>Channel</th><th>Orders</th><th>Net Sales (Excl. Tax)</th><th>GST Collected</th><th>Total Value</th><th>Avg Ticket</th></tr>
                    </thead>
                    <tbody>
                      {channelSummary.map(([ch, st]) => (
                        <tr key={ch}>
                          <td><strong>{ch.replace(/_/g, ' ')}</strong></td>
                          <td>{st.orders}</td>
                          <td>{formatMoneyMinor(st.netMinor)}</td>
                          <td>{formatMoneyMinor(st.taxMinor)}</td>
                          <td><strong>{formatMoneyMinor(st.totalMinor)}</strong></td>
                          <td>{formatMoneyMinor(st.orders > 0 ? Math.round(st.totalMinor / st.orders) : 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'items' && (
          itemSales.length === 0 ? (
            <EmptyState title="No items sold in selected period" description="Item quantities and revenues from valid orders appear here." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Menu Item</th><th>Qty Sold</th><th>Gross Revenue</th><th>Share</th></tr>
                </thead>
                <tbody>
                  {itemSales.map((it) => {
                    const pct = grossSalesMinor > 0 ? Math.round((it.revenueMinor / grossSalesMinor) * 100) : 0;
                    return (
                      <tr key={it.name}>
                        <td><strong>{it.name}</strong></td>
                        <td><strong>{it.qty}</strong></td>
                        <td><strong>{formatMoneyMinor(it.revenueMinor)}</strong></td>
                        <td>{pct}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'payments' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <h3 className="k-card-title">Payment Methods</h3>
              {paymentSummary.length === 0 ? (
                <div className="k-muted">No payments captured in this range.</div>
              ) : (
                <div className="k-row" style={{ gap: 10 }}>
                  {paymentSummary.map(([method, st]) => (
                    <span key={method} className="k-badge k-badge-neutral" style={{ padding: '6px 12px', fontSize: 13 }}>
                      <strong>{method}</strong> · {st.count} txns · {formatMoneyMinor(st.amountMinor)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="k-card-title">Cashier Shift Drawer Audit ({fShifts.length})</h3>
              {fShifts.length === 0 ? (
                <EmptyState title="No cash shifts in range" description="Opened and closed cashier drawer shifts appear here." />
              ) : (
                <div className="k-table-wrap">
                  <table className="k-table">
                    <thead>
                      <tr><th>Cashier</th><th>Opened</th><th>Opening Float</th><th>Cash Sales</th><th>Expected</th><th>Counted</th><th>Variance</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {fShifts.map((sh) => (
                        <tr key={sh.id}>
                          <td><strong>{sh.cashierName}</strong></td>
                          <td className="k-muted">{new Date(sh.openedAt).toLocaleString()}</td>
                          <td>{formatMoneyMinor(sh.openingFloatMinor, sh.currency)}</td>
                          <td>{formatMoneyMinor(sh.cashSalesMinor, sh.currency)}</td>
                          <td>{formatMoneyMinor(sh.expectedCashMinor, sh.currency)}</td>
                          <td>{sh.countedCashMinor !== undefined ? formatMoneyMinor(sh.countedCashMinor, sh.currency) : '-'}</td>
                          <td style={{ color: (sh.varianceMinor ?? 0) < 0 ? 'var(--danger)' : 'inherit', fontWeight: 600 }}>
                            {sh.varianceMinor !== undefined ? formatMoneyMinor(sh.varianceMinor, sh.currency) : '-'}
                          </td>
                          <td><StatusBadge status={sh.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'expenses' && (
          fExpenses.length === 0 ? (
            <EmptyState title="No expenses in range" description="Recorded branch expenses and PO receipt costs appear here." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Date</th><th>Category</th><th>Description</th><th>Reference</th><th>Recorded By</th><th>Amount</th></tr>
                </thead>
                <tbody>
                  {fExpenses.map((e) => (
                    <tr key={e.id}>
                      <td className="k-muted">{new Date(e.incurredAt).toLocaleString()}</td>
                      <td><StatusBadge status={e.category} /></td>
                      <td><strong>{e.description}</strong></td>
                      <td className="k-mono">{e.referenceId || '-'}</td>
                      <td className="k-muted">{e.recordedBy || '-'}</td>
                      <td><strong>{formatMoneyMinor(e.amountMinor, e.currency)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'gst' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="k-between">
              <div>
                <h3 className="k-card-title" style={{ margin: 0 }}>GSTR-1 Slab Summary ({gstr1?.legalName || 'Hotel Business'})</h3>
                <div className="k-muted">GSTIN: <span className="k-mono">{gstr1?.gstin || 'Not Set in Settings'}</span> · {gstr1?.orderCount ?? 0} tax-eligible orders</div>
              </div>
              <span className="k-badge k-badge-info">Total GST: {formatMoneyMinor(gstr1?.totalTaxMinor ?? 0, gstr1?.currency)}</span>
            </div>

            {!gstr1 || gstr1.slabs.length === 0 ? (
              <EmptyState title="No GST slab transactions yet" description="Orders billed under configured GST rates appear grouped by 5%/12%/18% slabs here." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr><th>Tax Slab</th><th>Orders</th><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>Total GST</th><th>Invoice Gross</th></tr>
                  </thead>
                  <tbody>
                    {gstr1.slabs.map((s) => (
                      <tr key={s.rateBps}>
                        <td><strong>{s.ratePercent.toFixed(2)}% GST</strong></td>
                        <td>{s.orderCount}</td>
                        <td>{formatMoneyMinor(s.taxableMinor, gstr1.currency)}</td>
                        <td>{formatMoneyMinor(s.cgstMinor, gstr1.currency)}</td>
                        <td>{formatMoneyMinor(s.sgstMinor, gstr1.currency)}</td>
                        <td><strong>{formatMoneyMinor(s.totalTaxMinor, gstr1.currency)}</strong></td>
                        <td><strong>{formatMoneyMinor(s.grossInclusiveMinor, gstr1.currency)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div>
              <h3 className="k-card-title">Archived Daily Day Closes (Z-Reports) ({dayCloses.length})</h3>
              {dayCloses.length === 0 ? (
                <div className="k-muted">No day closes archived yet. Lock a day end from Accounting → Daily Z-Report.</div>
              ) : (
                <div className="k-table-wrap">
                  <table className="k-table">
                    <thead>
                      <tr><th>Business Date</th><th>Net Sales</th><th>Cash</th><th>UPI</th><th>Card</th><th>GST</th><th>Expenses</th><th>Closed By</th></tr>
                    </thead>
                    <tbody>
                      {dayCloses.map((dc) => (
                        <tr key={dc.id}>
                          <td className="k-mono"><strong>{dc.businessDate}</strong></td>
                          <td>{formatMoneyMinor(dc.netSalesMinor)}</td>
                          <td>{formatMoneyMinor(dc.cashCollectedMinor)}</td>
                          <td>{formatMoneyMinor(dc.upiCollectedMinor)}</td>
                          <td>{formatMoneyMinor(dc.cardCollectedMinor)}</td>
                          <td>{formatMoneyMinor(dc.taxMinor)}</td>
                          <td>{formatMoneyMinor(dc.expensesMinor)}</td>
                          <td className="k-muted">{dc.closedByEmail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'inventory' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="k-row" style={{ gap: 8 }}>
              {movementStats.map(([mt, st]) => (
                <span key={mt} className="k-badge k-badge-neutral" style={{ padding: '5px 11px', fontSize: 12.5 }}>
                  <strong>{mt.replace(/_/g, ' ')}:</strong> {st.count} logs ({st.sumQty >= 0 ? '+' : ''}{st.sumQty.toFixed(2)})
                </span>
              ))}
            </div>
            {ingredients.length === 0 ? (
              <EmptyState title="No inventory items" description="Add raw ingredients in Inventory to view stock valuation and alerts." />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr><th>Ingredient</th><th>Stock</th><th>Reorder</th><th>Unit Cost</th><th>Valuation</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {ingredients.map((i) => (
                      <tr key={i.id}>
                        <td><strong>{i.name}</strong></td>
                        <td>{i.currentQuantity.toFixed(2)} {i.unit}</td>
                        <td className="k-muted">{i.reorderThreshold} {i.unit}</td>
                        <td>{formatMoneyMinor(i.unitCostMinor, i.currency)}</td>
                        <td><strong>{formatMoneyMinor(Math.round(i.currentQuantity * (i.unitCostMinor || 0)), i.currency)}</strong></td>
                        <td><StatusBadge status={i.lowStock ? 'PAST_DUE' : 'AVAILABLE'} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
