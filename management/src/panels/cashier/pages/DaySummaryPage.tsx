import { useMemo } from 'react';
import { Printer } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CashShiftDto, InvoiceDto, OrderDto, PaymentDto } from '../../../core/contracts';

export function DaySummaryPage({
  branchName,
  cashierName,
  orders,
  invoices,
  payments,
  activeShift,
}: {
  branchName: string;
  cashierName: string;
  orders: OrderDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  activeShift: CashShiftDto | null;
}) {
  const validOrders = useMemo(
    () => orders.filter((o) => !['CANCELLED', 'DRAFT', 'HOLD'].includes(o.status)),
    [orders]
  );
  const cancelledCount = useMemo(() => orders.filter((o) => o.status === 'CANCELLED').length, [orders]);
  const holdCount = useMemo(() => orders.filter((o) => o.status === 'HOLD' || o.status === 'DRAFT').length, [orders]);

  const grossSales = validOrders.reduce((s, o) => s + o.totals.subtotalMinor, 0);
  const discounts = validOrders.reduce((s, o) => s + o.totals.discountMinor, 0);
  const netSales = grossSales - discounts;
  const gstTax = validOrders.reduce((s, o) => s + o.totals.taxMinor, 0);
  const svcCharge = validOrders.reduce((s, o) => s + o.totals.serviceChargeMinor, 0);

  const billedTotal = invoices.reduce((s, i) => s + i.totalMinor, 0);
  const pendingDue = invoices
    .filter((i) => !['REFUNDED', 'CREDITED'].includes(i.status))
    .reduce((s, i) => s + Math.max(0, i.totalMinor - i.paidMinor), 0);

  const capturedPayments = payments.filter((p) => p.status === 'CAPTURED');
  const totalCollected = capturedPayments.reduce((s, p) => s + p.amountMinor, 0);

  const byChannel = useMemo(() => {
    const map = new Map<string, { count: number; totalMinor: number }>();
    for (const o of validOrders) {
      const cur = map.get(o.orderType) ?? { count: 0, totalMinor: 0 };
      cur.count += 1;
      cur.totalMinor += o.totals.totalMinor;
      map.set(o.orderType, cur);
    }
    return Array.from(map.entries());
  }, [validOrders]);

  const byMethod = useMemo(() => {
    const map = new Map<string, { count: number; amountMinor: number }>();
    for (const p of capturedPayments) {
      const cur = map.get(p.method) ?? { count: 0, amountMinor: 0 };
      cur.count += 1;
      cur.amountMinor += p.amountMinor;
      map.set(p.method, cur);
    }
    return Array.from(map.entries());
  }, [capturedPayments]);

  return (
    <div style={{ padding: 20 }}>
      <PageHeader
        title="Day Summary & Z-Report"
        subtitle={`${branchName} · Cashier: ${cashierName} · Generated ${new Date().toLocaleString()}`}
        actions={
          <button type="button" className="pp-btn-red no-print" onClick={() => window.print()}>
            <Printer size={14} /> Print Z-Report
          </button>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Valid Orders" value={validOrders.length} hint={`${holdCount} Hold · ${cancelledCount} Cancelled`} />
        <StatCard label="Net Sales" value={formatMoneyMinor(netSales)} tone="info" hint={`GST: ${formatMoneyMinor(gstTax)} · Svc: ${formatMoneyMinor(svcCharge)}`} />
        <StatCard label="Collected Total" value={formatMoneyMinor(totalCollected)} tone="success" hint={`Billed: ${formatMoneyMinor(billedTotal)}`} />
        <StatCard label="Pending Dues" value={formatMoneyMinor(pendingDue)} tone={pendingDue > 0 ? 'warning' : 'neutral'} />
      </div>

      <div className="k-grid k-grid-2" style={{ marginBottom: 16 }}>
        <div className="k-card">
          <h3 className="k-card-title">Sales by Order Channel</h3>
          {byChannel.length === 0 ? (
            <div className="k-muted">No valid orders recorded yet.</div>
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Channel</th><th>Orders</th><th>Order Total</th></tr></thead>
                <tbody>
                  {byChannel.map(([ch, st]) => (
                    <tr key={ch}>
                      <td><strong>{ch.replace(/_/g, ' ')}</strong></td>
                      <td>{st.count}</td>
                      <td><strong>{formatMoneyMinor(st.totalMinor)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="k-card">
          <h3 className="k-card-title">Collections by Payment Mode</h3>
          {byMethod.length === 0 ? (
            <div className="k-muted">No captured payments yet.</div>
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead><tr><th>Mode</th><th>Transactions</th><th>Collected</th></tr></thead>
                <tbody>
                  {byMethod.map(([method, st]) => (
                    <tr key={method}>
                      <td><StatusBadge status={method} /></td>
                      <td>{st.count}</td>
                      <td><strong>{formatMoneyMinor(st.amountMinor)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="k-card">
        <h3 className="k-card-title">Active Cash Shift Drawer Snapshot</h3>
        {!activeShift ? (
          <div className="k-muted">No open cash shift currently running.</div>
        ) : (
          <div className="k-grid k-grid-4">
            <div><div className="k-stat-label">Opening Float</div><div style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{formatMoneyMinor(activeShift.openingFloatMinor, activeShift.currency)}</div></div>
            <div><div className="k-stat-label">Cash Sales</div><div style={{ fontWeight: 700, fontSize: 18, marginTop: 4, color: 'var(--success)' }}>{formatMoneyMinor(activeShift.cashSalesMinor, activeShift.currency)}</div></div>
            <div><div className="k-stat-label">Movements</div><div style={{ fontWeight: 700, fontSize: 18, marginTop: 4 }}>{activeShift.movements.length}</div></div>
            <div><div className="k-stat-label">Expected Drawer Cash</div><div style={{ fontWeight: 700, fontSize: 18, marginTop: 4, color: 'var(--info)' }}>{formatMoneyMinor(activeShift.expectedCashMinor, activeShift.currency)}</div></div>
          </div>
        )}
      </div>
    </div>
  );
}
