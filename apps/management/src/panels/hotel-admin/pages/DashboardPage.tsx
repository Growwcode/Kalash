import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Star,
  Users,
  Wallet,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { DashboardLiveTwin3DScene } from '../components/Enterprise3DScenes';
import type { KalasApiClient } from '../../../core/api';
import { formatElapsedSeconds, formatMoneyMinor } from '../../../core/permissions';
import type {
  ApprovalRequestDto,
  BranchDto,
  CashShiftDto,
  DiningTableDto,
  ExpenseDto,
  FeedbackDto,
  HotelSettingsDto,
  IngredientDto,
  KitchenTicketDto,
  MenuItemDto,
  OrderDto,
  PaymentDto,
  PurchaseOrderDto,
  StaffMemberDto,
  SyncStatusDto,
  WaiterCallDto,
} from '../../../core/contracts';

type RangeKey = 'TODAY' | '7D' | '30D' | 'ALL';

function inDateRange(isoDate: string | undefined, range: RangeKey): boolean {
  if (range === 'ALL' || !isoDate) return true;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return true;
  const now = new Date();
  if (range === 'TODAY') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return ts >= start;
  }
  const days = range === '7D' ? 7 : 30;
  return ts >= Date.now() - days * 24 * 60 * 60 * 1000;
}

const CHANNEL_LABELS: { key: OrderDto['orderType']; label: string; color: string }[] = [
  { key: 'DINE_IN', label: 'Dine In', color: '#d92b2b' },
  { key: 'DELIVERY', label: 'Delivery', color: '#2563eb' },
  { key: 'TAKEAWAY', label: 'Takeaway / Pick Up', color: '#059669' },
  { key: 'ONLINE_PICKUP', label: 'Online Ordering', color: '#d97706' },
];

const MEAL_SLOTS = [
  { id: 'morning', label: 'Morning (5am–12pm)', color: '#d97706', match: (h: number) => h >= 5 && h < 12 },
  { id: 'lunch', label: 'Lunch Rush (12–4pm)', color: '#ea580c', match: (h: number) => h >= 12 && h < 16 },
  { id: 'evening', label: 'Evening Tea (4–7pm)', color: '#2563eb', match: (h: number) => h >= 16 && h < 19 },
  { id: 'dinner', label: 'Dinner Peak (7pm+)', color: '#d92b2b', match: (h: number) => h >= 19 || h < 5 },
] as const;

function computeRushPeriods(validOrders: OrderDto[]) {
  const buckets = MEAL_SLOTS.map((slot) => ({
    ...slot,
    orders: 0,
    amountMinor: 0,
  }));
  for (const o of validOrders) {
    const dt = new Date(o.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    const hr = dt.getHours();
    const target = buckets.find((b) => b.match(hr));
    if (target) {
      target.orders += 1;
      target.amountMinor += o.totals?.totalMinor ?? 0;
    }
  }
  const maxAmt = Math.max(1, ...buckets.map((b) => b.amountMinor));
  return buckets.map((b) => ({
    ...b,
    pct: b.orders > 0 ? Math.max(8, Math.round((b.amountMinor / maxAmt) * 100)) : 0,
  }));
}

function computeTopDishes(validOrders: OrderDto[]) {
  const map = new Map<string, { name: string; qty: number; revenueMinor: number }>();
  for (const o of validOrders) {
    for (const item of o.items) {
      const key = item.nameSnapshot || item.menuItemId;
      const cur = map.get(key) ?? { name: key, qty: 0, revenueMinor: 0 };
      const lineTotal = ((item.unitPriceMinor || 0) + (item.modifierTotalMinor || 0)) * (item.quantity || 1);
      cur.qty += item.quantity || 1;
      cur.revenueMinor += lineTotal;
      map.set(key, cur);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.revenueMinor - a.revenueMinor || b.qty - a.qty)
    .slice(0, 5);
}

export function DashboardPage({
  api,
  dashboard,
  finance,
  settings,
  orders,
  payments,
  expenses,
  tables,
  menuItems = [],
  staff = [],
  feedbacks = [],
  waiterCalls = [],
  branchScopeAll,
  approvals,
  branches,
  ingredients,
  tickets = [],
  cashShifts = [],
  pos = [],
  syncStatus = null,
  dataLoading,
  loadError,
  onNavigate,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  dashboard: Record<string, unknown> | null;
  finance: Record<string, unknown> | null;
  settings?: HotelSettingsDto | null;
  orders: OrderDto[];
  payments: PaymentDto[];
  expenses: ExpenseDto[];
  tables: DiningTableDto[];
  menuItems?: MenuItemDto[];
  staff?: StaffMemberDto[];
  feedbacks?: FeedbackDto[];
  waiterCalls?: WaiterCallDto[];
  branchScopeAll: boolean;
  approvals: ApprovalRequestDto[];
  branches: BranchDto[];
  ingredients: IngredientDto[];
  tickets?: KitchenTicketDto[];
  cashShifts?: CashShiftDto[];
  pos?: PurchaseOrderDto[];
  syncStatus?: SyncStatusDto | null;
  dataLoading: boolean;
  loadError: string | null;
  onNavigate?: (route: string) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [dateRange, setDateRange] = useState<RangeKey>('ALL');
  const [hideChecklist, setHideChecklist] = useState(false);

  const scopedOrders = useMemo(
    () => orders.filter((o) => inDateRange(o.createdAt, dateRange)),
    [dateRange, orders]
  );
  const validOrders = useMemo(
    () => scopedOrders.filter((o) => o.status !== 'CANCELLED' && o.status !== 'DRAFT'),
    [scopedOrders]
  );
  const cancelledOrders = useMemo(
    () => scopedOrders.filter((o) => o.status === 'CANCELLED'),
    [scopedOrders]
  );
  const scopedPayments = useMemo(
    () => payments.filter((p) => p.status === 'CAPTURED' && inDateRange(p.capturedAt, dateRange)),
    [dateRange, payments]
  );
  const scopedExpenses = useMemo(
    () => expenses.filter((ex) => inDateRange(ex.incurredAt, dateRange)),
    [dateRange, expenses]
  );

  const metrics = useMemo(() => {
    const gross =
      dateRange === 'ALL' && dashboard
        ? Number(dashboard.grossSalesMinor ?? 0)
        : validOrders.reduce((sum, o) => sum + (o.totals?.subtotalMinor ?? 0), 0);
    const discounts =
      dateRange === 'ALL' && finance
        ? Number(finance.discountsMinor ?? 0)
        : validOrders.reduce((sum, o) => sum + (o.totals?.discountMinor ?? 0), 0);
    const net =
      dateRange === 'ALL' && dashboard
        ? Number(dashboard.netSalesMinor ?? Math.max(0, gross - discounts))
        : Math.max(0, gross - discounts);
    const tax =
      dateRange === 'ALL' && dashboard
        ? Number(dashboard.taxCollectedMinor ?? 0)
        : validOrders.reduce((sum, o) => sum + (o.totals?.taxMinor ?? 0), 0);
    const collected =
      dateRange === 'ALL' && finance
        ? Number(finance.collectedPaymentsMinor ?? 0)
        : scopedPayments.reduce((sum, p) => sum + p.amountMinor, 0);
    const expenseTotal =
      dateRange === 'ALL' && finance
        ? Number(finance.recordedExpensesMinor ?? 0)
        : scopedExpenses.reduce((sum, ex) => sum + ex.amountMinor, 0);
    const cancelledValue = cancelledOrders.reduce((sum, o) => sum + (o.totals?.totalMinor ?? 0), 0);

    return { gross, discounts, net, tax, collected, expenseTotal, cancelledValue };
  }, [cancelledOrders, dashboard, dateRange, finance, scopedExpenses, scopedPayments, validOrders]);

  const dailyTrend = useMemo(() => {
    const map = new Map<string, { label: string; amountMinor: number; orders: number }>();
    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      const cur = map.get(key) ?? { label, amountMinor: 0, orders: 0 };
      cur.amountMinor += o.totals?.totalMinor ?? 0;
      cur.orders += 1;
      map.set(key, cur);
    }
    const entries = Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-7)
      .map(([, v]) => v);
    const maxVal = Math.max(1, ...entries.map((e) => e.amountMinor));
    return entries.map((e) => ({ ...e, pct: Math.max(8, Math.round((e.amountMinor / maxVal) * 100)) }));
  }, [validOrders]);

  const channelBreakdown = useMemo(() => {
    const totalSales = Math.max(1, validOrders.reduce((s, o) => s + (o.totals?.totalMinor ?? 0), 0));
    return CHANNEL_LABELS.map((ch) => {
      const chOrders = validOrders.filter((o) => o.orderType === ch.key);
      const amountMinor = chOrders.reduce((s, o) => s + (o.totals?.totalMinor ?? 0), 0);
      return {
        ...ch,
        count: chOrders.length,
        amountMinor,
        percent: Math.round((amountMinor / totalSales) * 100),
      };
    });
  }, [validOrders]);

  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, { method: string; count: number; amountMinor: number }>();
    for (const p of scopedPayments) {
      const existing = map.get(p.method) ?? { method: p.method, count: 0, amountMinor: 0 };
      existing.count += 1;
      existing.amountMinor += p.amountMinor;
      map.set(p.method, existing);
    }
    const list = Array.from(map.values()).sort((a, b) => b.amountMinor - a.amountMinor);
    const total = Math.max(1, list.reduce((s, r) => s + r.amountMinor, 0));
    return list.map((r) => ({ ...r, percent: Math.round((r.amountMinor / total) * 100) }));
  }, [scopedPayments]);

  const occupiedTables = dashboard
    ? Number(dashboard.occupiedTables ?? 0)
    : tables.filter((t) => t.status !== 'AVAILABLE').length;
  const totalTables = dashboard ? Number(dashboard.totalTables ?? tables.length) : tables.length;
  const activeOrdersCount = dashboard
    ? Number(dashboard.activeOrders ?? 0)
    : orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status)).length;
  const kitchenBacklog = dashboard ? Number(dashboard.kitchenBacklog ?? 0) : 0;
  const branchCount = dashboard ? Number(dashboard.branchCount ?? branches.length) : branches.length;
  const pendingApprovals = approvals.filter((a) => a.status === 'PENDING');
  const lowStockItems = ingredients.filter((i) => i.lowStock);
  const openIssues = feedbacks.filter((f) => f.status === 'OPEN');
  const openWaiterCalls = waiterCalls.filter((w) => w.status === 'OPEN');

  const avgBillMinor = useMemo(
    () => (validOrders.length > 0 ? Math.round(metrics.net / validOrders.length) : 0),
    [metrics.net, validOrders.length]
  );
  const operatingSurplusMinor = metrics.collected - metrics.expenseTotal;

  const rushPeriods = useMemo(() => computeRushPeriods(validOrders), [validOrders]);
  const topDishes = useMemo(() => computeTopDishes(validOrders), [validOrders]);
  const unavailableMenuCount = useMemo(() => menuItems.filter((m) => !m.available).length, [menuItems]);

  const lateTickets = useMemo(
    () =>
      tickets.filter(
        (t) =>
          t.status !== 'COMPLETED' &&
          t.status !== 'READY' &&
          formatElapsedSeconds(t.createdAt).seconds > (t.targetPrepMinutes || 15) * 60
      ),
    [tickets]
  );

  const openShifts = useMemo(() => cashShifts.filter((s) => s.status === 'OPEN'), [cashShifts]);
  const openDrawerCashMinor = useMemo(
    () => openShifts.reduce((s, sh) => s + (sh.expectedCashMinor || 0), 0),
    [openShifts]
  );

  const activeStaff = useMemo(() => staff.filter((s) => s.status === 'ACTIVE'), [staff]);
  const onDutyStaff = useMemo(() => activeStaff.filter((s) => s.onDuty), [activeStaff]);
  const dutyByRole = useMemo(
    () =>
      ['WAITER', 'KITCHEN_STAFF', 'CASHIER', 'HOTEL_MANAGER'].map((role) => {
        const list = activeStaff.filter((s) => s.role === role);
        const on = list.filter((s) => s.onDuty).length;
        return { role: role.replace(/_/g, ' '), on, total: list.length };
      }),
    [activeStaff]
  );

  const incomingPos = useMemo(
    () => pos.filter((p) => p.status === 'REQUESTED' || p.status === 'APPROVED'),
    [pos]
  );

  const ratingStats = useMemo(() => {
    if (feedbacks.length === 0) return { avg: 0, count: 0 };
    const sum = feedbacks.reduce((s, f) => s + (f.rating || 0), 0);
    return { avg: sum / feedbacks.length, count: feedbacks.length };
  }, [feedbacks]);

  const discountedOrders = useMemo(
    () => validOrders.filter((o) => (o.totals?.discountMinor ?? 0) > 0),
    [validOrders]
  );

  const setupChecklist = useMemo(
    () => [
      { label: 'Tax, GSTIN & Receipt', done: Boolean(settings?.businessName && settings?.taxId), route: 'settings' },
      { label: 'Dining Areas & Tables', done: tables.length > 0, route: 'tables' },
      { label: 'Menu & Pricing', done: menuItems.length > 0, route: 'menu' },
      { label: 'Staff Logins', done: staff.length > 1, route: 'staff' },
    ],
    [settings, tables.length, menuItems.length, staff.length]
  );
  const setupCompleted = setupChecklist.filter((c) => c.done).length;

  if (dataLoading && !dashboard && orders.length === 0) {
    return (
      <>
        <PageHeader title="Business Dashboard" subtitle="Loading outlet analytics and financial metrics..." />
        <div className="k-card">Fetching live sales, orders, tables, and outlet metrics...</div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Business Dashboard"
        subtitle={
          branchScopeAll
            ? 'Consolidated live overview across all your outlets'
            : 'Click any metric card to jump directly into its operations screen'
        }
        actions={
          <div className="k-row">
            {syncStatus && (
              <span
                className={`k-badge ${syncStatus.failedEventsCount > 0 ? 'k-badge-danger' : syncStatus.pendingEventsCount > 0 ? 'k-badge-warning' : 'k-badge-success'}`}
                title={syncStatus.lastSuccessfulSyncAt ? `Last sync: ${new Date(syncStatus.lastSuccessfulSyncAt).toLocaleTimeString()}` : 'Sync state'}
              >
                {syncStatus.nodeMode === 'CLOUD' ? 'Cloud Live' : 'Local Edge'}
                {syncStatus.pendingEventsCount > 0 ? ` · ${syncStatus.pendingEventsCount} queued` : ''}
              </span>
            )}
            {(['TODAY', '7D', '30D', 'ALL'] as RangeKey[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`k-btn k-btn-sm ${dateRange === key ? 'k-btn-primary' : ''}`}
                onClick={() => setDateRange(key)}
              >
                {key === 'TODAY' ? 'Today' : key === '7D' ? '7 Days' : key === '30D' ? '30 Days' : 'All Time'}
              </button>
            ))}
            <button type="button" className="k-btn k-btn-sm" onClick={() => void onReload()}>
              <RefreshCw size={13} />
              {dataLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        }
      />

      {loadError && !dashboard && orders.length === 0 && (
        <EmptyState
          title="Unable to load live dashboard metrics"
          description={loadError}
          action={
            <button type="button" className="k-btn k-btn-primary" onClick={() => void onReload()}>
              Retry Loading
            </button>
          }
        />
      )}

      {/* Quick Guided Setup Checklist */}
      {!hideChecklist && (
        <div className="k-card" style={{ marginBottom: 16, background: 'linear-gradient(135deg, #fff 0%, #fff8f6 100%)' }}>
          <div className="k-between" style={{ marginBottom: 10 }}>
            <div className="k-row" style={{ gap: 8 }}>
              <Sparkles size={16} color="var(--primary)" />
              <strong>Hotel Setup Progress ({setupCompleted} / {setupChecklist.length} Ready)</strong>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => setHideChecklist(true)}>
              Hide
            </button>
          </div>
          <div className="k-grid k-grid-4" style={{ gap: 10 }}>
            {setupChecklist.map((step) => (
              <button
                key={step.route}
                type="button"
                className="k-btn"
                style={{
                  justifyContent: 'space-between',
                  padding: '10px 12px',
                  background: step.done ? '#ecfdf5' : '#fff',
                  borderColor: step.done ? '#a7f3d0' : 'var(--border)',
                  color: step.done ? '#065f46' : 'var(--text)',
                }}
                onClick={() => onNavigate?.(step.route)}
              >
                <span className="k-row" style={{ gap: 7 }}>
                  {step.done ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  <span>{step.label}</span>
                </span>
                <ArrowRight size={13} />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Live Attention Banner if Waiter Calls, Late KOTs, or Guest Issues need attention */}
      {(openWaiterCalls.length > 0 || openIssues.length > 0 || lateTickets.length > 0) && (
        <div className="k-banner k-banner-warning">
          <span>
            <strong>Needs Attention:</strong>{' '}
            {[
              openWaiterCalls.length > 0 ? `${openWaiterCalls.length} active waiter call(s)` : '',
              lateTickets.length > 0 ? `${lateTickets.length} overdue kitchen KOT(s)` : '',
              openIssues.length > 0 ? `${openIssues.length} open guest issue(s)` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <div className="k-row" style={{ gap: 8 }}>
            {openWaiterCalls.length > 0 && (
              <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={() => onNavigate?.('orders')}>
                View Calls
              </button>
            )}
            {lateTickets.length > 0 && (
              <button type="button" className="k-btn k-btn-sm k-btn-danger" onClick={() => onNavigate?.('kitchen')}>
                Kitchen Queue
              </button>
            )}
            {openIssues.length > 0 && (
              <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('customers')}>
                View Feedback
              </button>
            )}
          </div>
        </div>
      )}

      {/* 3D Live Hotel Command Twin */}
      <DashboardLiveTwin3DScene
        grossSalesMinor={metrics.gross}
        collectedMinor={metrics.collected}
        expenseMinor={metrics.expenseTotal}
        occupiedTables={occupiedTables}
        totalTables={totalTables}
        activeOrdersCount={activeOrdersCount}
        kitchenBacklog={kitchenBacklog}
        lateKotCount={lateTickets.length}
        lowStockCount={lowStockItems.length}
        incomingPoCount={incomingPos.length}
        pendingApprovalsCount={pendingApprovals.length}
        openWaiterCallsCount={openWaiterCalls.length}
        openShiftCount={openShifts.length}
        openDrawerCashMinor={openDrawerCashMinor}
        onDutyStaffCount={onDutyStaff.length}
        totalActiveStaffCount={activeStaff.length}
        avgRating={ratingStats.avg}
        feedbackCount={ratingStats.count}
        branches={branches}
        orders={orders}
        approvals={approvals}
        ingredients={ingredients}
        tables={tables}
        onNavigate={onNavigate}
      />

      {/* Clickable Top KPI Grid */}
      <div className="k-grid k-grid-4" style={{ marginBottom: 18 }}>
        <StatCard
          label="Total Sales (Gross)"
          value={formatMoneyMinor(metrics.gross)}
          hint={`${validOrders.length} orders · Avg Bill ${formatMoneyMinor(avgBillMinor)}`}
          onClick={() => onNavigate?.('reports')}
        />
        <StatCard
          label="Net Sales & Operating Surplus"
          value={formatMoneyMinor(metrics.net)}
          tone="success"
          hint={`Collected ${formatMoneyMinor(metrics.collected)} · Margin ${formatMoneyMinor(operatingSurplusMinor)}`}
          onClick={() => onNavigate?.('finance')}
        />
        <StatCard
          label="Taxes Collected"
          value={formatMoneyMinor(metrics.tax)}
          tone="info"
          hint={`Discounts given: ${formatMoneyMinor(metrics.discounts)}`}
          onClick={() => onNavigate?.('billing')}
        />
        <StatCard
          label="Expenses & Leakage"
          value={formatMoneyMinor(metrics.expenseTotal)}
          tone={metrics.expenseTotal > 0 ? 'warning' : 'neutral'}
          hint={`${cancelledOrders.length} cancelled (${formatMoneyMinor(metrics.cancelledValue)})`}
          onClick={() => onNavigate?.('finance')}
        />
        <StatCard
          label="Active Orders"
          value={activeOrdersCount}
          tone={activeOrdersCount > 0 ? 'warning' : 'neutral'}
          hint={`${kitchenBacklog} kitchen tickets queued`}
          onClick={() => onNavigate?.('orders')}
        />
        <StatCard
          label="Table Occupancy"
          value={`${occupiedTables} / ${totalTables}`}
          hint="Live floor table utilization"
          onClick={() => onNavigate?.('tables')}
        />
        <StatCard
          label="Authorized Outlets"
          value={branchCount}
          hint="View branches & hours"
          onClick={() => onNavigate?.('branches')}
        />
        <StatCard
          label="Low-Stock Alerts"
          value={lowStockItems.length}
          tone={lowStockItems.length > 0 ? 'danger' : 'success'}
          hint={lowStockItems.length > 0 ? 'Click to restock or raise PO' : 'Inventory healthy'}
          onClick={() => onNavigate?.('inventory')}
        />
      </div>

      {/* Sales Trend & Meal-Time Rush Split */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 18 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>Sales Trend (Last {Math.max(1, dailyTrend.length)} Days)</h3>
              <div className="k-muted">Daily revenue across valid orders</div>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('reports')}>
              Reports →
            </button>
          </div>
          {dailyTrend.length === 0 ? (
            <div className="k-muted">No daily sales recorded in this date window.</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${dailyTrend.length}, minmax(44px, 1fr))`, gap: 10, alignItems: 'end', height: 140, paddingTop: 12 }}>
              {dailyTrend.map((day, idx) => (
                <div key={day.label + idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text)' }}>
                    {formatMoneyMinor(day.amountMinor).replace(/\.00$/, '')}
                  </div>
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.max(12, Math.round(day.pct * 0.72))}px` }}
                    transition={{ duration: 0.45, delay: idx * 0.05, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      width: '100%',
                      maxWidth: 42,
                      borderRadius: '6px 6px 2px 2px',
                      background: 'linear-gradient(180deg, var(--primary) 0%, #f87171 100%)',
                    }}
                    title={`${day.label}: ${day.orders} orders`}
                  />
                  <div className="k-muted" style={{ fontSize: 11 }}>{day.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <Clock size={15} color="#ea580c" /> Peak Rush Hours
                </span>
              </h3>
              <div className="k-muted">When most guests order (Morning to Dinner)</div>
            </div>
            <span className="k-muted">{validOrders.length} orders</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            {rushPeriods.map((slot) => (
              <div key={slot.id}>
                <div className="k-between" style={{ fontSize: 12.5, marginBottom: 4 }}>
                  <span><strong>{slot.label}</strong> ({slot.orders})</span>
                  <span>{formatMoneyMinor(slot.amountMinor)}</span>
                </div>
                <div style={{ height: 8, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${slot.pct}%` }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                    style={{ height: '100%', background: slot.color, borderRadius: 999 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Selling Dishes & Team On-Duty / Cash Counter */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 18 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <Flame size={15} color="var(--primary)" /> Top Selling Dishes
                </span>
              </h3>
              <div className="k-muted">
                {menuItems.length} menu items ·{' '}
                {unavailableMenuCount > 0 ? `${unavailableMenuCount} marked Sold Out` : 'All dishes available'}
              </div>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('menu')}>
              Menu →
            </button>
          </div>
          {topDishes.length === 0 ? (
            <div className="k-muted">No sold dishes in the selected window yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {topDishes.map((dish, idx) => (
                <div key={dish.name} className="k-between" style={{ paddingBottom: 7, borderBottom: '1px solid var(--border)' }}>
                  <span className="k-row" style={{ gap: 8 }}>
                    <span className="k-badge k-badge-neutral" style={{ minWidth: 24, justifyContent: 'center' }}>#{idx + 1}</span>
                    <strong>{dish.name}</strong>
                  </span>
                  <span className="k-row" style={{ gap: 10 }}>
                    <span className="k-muted">{dish.qty} sold</span>
                    <strong>{formatMoneyMinor(dish.revenueMinor)}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <Users size={15} color="#059669" /> Staff On Duty &amp; Cash Tills
                </span>
              </h3>
              <div className="k-muted">{onDutyStaff.length} of {activeStaff.length} active staff on shift</div>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('staff')}>
              Duty Roster →
            </button>
          </div>
          <div className="k-grid k-grid-2" style={{ gap: 8, marginBottom: 12 }}>
            {dutyByRole.map((r) => (
              <div key={r.role} style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--surface-muted)', border: '1px solid var(--border)' }}>
                <div className="k-muted" style={{ fontSize: 11 }}>{r.role}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: r.on > 0 ? '#059669' : 'var(--text)' }}>
                  {r.on} / {r.total} on duty
                </div>
              </div>
            ))}
          </div>
          <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div className="k-between" style={{ marginBottom: 6 }}>
              <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                <Wallet size={14} color="#2563eb" /> Open Cash Counters ({openShifts.length})
              </span>
              <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('finance')}>
                Accounting →
              </button>
            </div>
            {openShifts.length === 0 ? (
              <div className="k-muted" style={{ fontSize: 12 }}>No cashier drawer currently open.</div>
            ) : (
              openShifts.slice(0, 2).map((sh) => (
                <div key={sh.id} className="k-between" style={{ fontSize: 12.5, padding: '4px 0' }}>
                  <span><strong>{sh.cashierName}</strong> (Float {formatMoneyMinor(sh.openingFloatMinor, sh.currency)})</span>
                  <strong style={{ color: '#059669' }}>Till: {formatMoneyMinor(sh.expectedCashMinor, sh.currency)}</strong>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Order Statistics & Payment Type Breakdown */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 18 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Order Statistics (Channel Split)</h3>
            <span className="k-muted">{validOrders.length} orders</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {channelBreakdown.map((ch) => (
              <div key={ch.key}>
                <div className="k-between" style={{ fontSize: 13, marginBottom: 4 }}>
                  <span><strong>{ch.label}</strong> ({ch.count})</span>
                  <span>{formatMoneyMinor(ch.amountMinor)} · {ch.percent}%</span>
                </div>
                <div style={{ height: 8, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${ch.percent}%` }}
                    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    style={{ height: '100%', background: ch.color, borderRadius: 999 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Payment Bifurcation</h3>
            <span className="k-muted">{formatMoneyMinor(metrics.collected)} settled</span>
          </div>
          {paymentBreakdown.length === 0 ? (
            <div className="k-muted">No captured payments in the selected date window.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {paymentBreakdown.map((pm) => (
                <div key={pm.method}>
                  <div className="k-between" style={{ fontSize: 13, marginBottom: 4 }}>
                    <span><strong>{pm.method}</strong> ({pm.count} txns)</span>
                    <span>{formatMoneyMinor(pm.amountMinor)} · {pm.percent}%</span>
                  </div>
                  <div style={{ height: 8, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pm.percent}%` }}
                      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                      style={{ height: '100%', background: '#0f766e', borderRadius: 999 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Low-Stock Watch & Guest Satisfaction / Leakage Guard */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 18 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <Package size={15} color={lowStockItems.length > 0 ? '#d92b2b' : '#059669'} />
                  Low-Stock Action Watch ({lowStockItems.length})
                </span>
              </h3>
              <div className="k-muted">
                {incomingPos.length > 0
                  ? `${incomingPos.length} Purchase Order(s) requested / arriving`
                  : 'Ingredients below minimum reorder threshold'}
              </div>
            </div>
            <div className="k-row" style={{ gap: 6 }}>
              {incomingPos.length > 0 && (
                <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('suppliers')}>
                  PO Dock →
                </button>
              )}
              <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('inventory')}>
                Inventory →
              </button>
            </div>
          </div>
          {lowStockItems.length === 0 ? (
            <div style={{ color: '#059669', fontSize: 13, fontWeight: 600 }}>
              All {ingredients.length} pantry ingredients are above reorder levels.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {lowStockItems.slice(0, 4).map((ing) => {
                const ratio = Math.min(100, Math.max(8, Math.round((ing.currentQuantity / Math.max(0.1, ing.reorderThreshold)) * 100)));
                return (
                  <div key={ing.id}>
                    <div className="k-between" style={{ fontSize: 12.5, marginBottom: 4 }}>
                      <strong>{ing.name}</strong>
                      <span style={{ color: '#d92b2b', fontWeight: 700 }}>
                        {ing.currentQuantity.toFixed(1)} / {ing.reorderThreshold} {ing.unit}
                      </span>
                    </div>
                    <div style={{ height: 7, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${ratio}%`, height: '100%', background: '#d92b2b', borderRadius: 999 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="k-card-title" style={{ margin: 0 }}>
                <span className="k-row" style={{ gap: 6 }}>
                  <Star size={15} color="#f59e0b" fill="#f59e0b" />
                  Guest Rating &amp; Leakage Guard
                </span>
              </h3>
              <div className="k-muted">
                {ratingStats.count > 0
                  ? `${ratingStats.avg.toFixed(1)} ★ average across ${ratingStats.count} review(s)`
                  : 'Customer ratings & discount/void watch'}
              </div>
            </div>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('customers')}>
              Feedback →
            </button>
          </div>
          {feedbacks.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {feedbacks.slice(0, 2).map((fb) => (
                <div key={fb.id} style={{ padding: '7px 10px', borderRadius: 8, background: 'var(--surface-muted)', fontSize: 12 }}>
                  <div className="k-between">
                    <strong>{fb.customerName || 'Guest'} · {fb.rating} ★</strong>
                    <StatusBadge status={fb.status} />
                  </div>
                  <div className="k-muted" style={{ marginTop: 2 }}>{fb.comment || 'No comment'}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }} className="k-between">
            <span className="k-row" style={{ gap: 6, fontSize: 12.5 }}>
              <ShieldAlert size={14} color={cancelledOrders.length > 0 ? '#d92b2b' : '#6b7280'} />
              <span>
                <strong>Discounts:</strong> {discountedOrders.length} ({formatMoneyMinor(metrics.discounts)}) ·{' '}
                <strong>Voided:</strong> {cancelledOrders.length} ({formatMoneyMinor(metrics.cancelledValue)})
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Pending Approvals + Outlet Roster */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 18 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 10 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Pending Owner Approvals ({pendingApprovals.length})</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('billing')}>
              Open Billing →
            </button>
          </div>
          {pendingApprovals.length === 0 ? (
            <div className="k-muted">No pending approvals.</div>
          ) : (
            pendingApprovals.map((ap) => (
              <div key={ap.id} style={{ padding: 10, borderBottom: '1px solid var(--border)' }} className="k-between">
                <div>
                  <strong>{ap.targetLabel}</strong>
                  <div className="k-muted">{ap.reason} · By {ap.requestedByName}</div>
                </div>
                <div className="k-row">
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-success"
                    onClick={async () => {
                      await api.post(`/api/v1/approvals/${ap.id}/decision`, { approve: true, note: 'Approved by Owner' });
                      pushToast('Approved', 'success');
                      await onReload();
                    }}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-danger"
                    onClick={async () => {
                      await api.post(`/api/v1/approvals/${ap.id}/decision`, { approve: false, note: 'Declined by Owner' });
                      pushToast('Rejected', 'info');
                      await onReload();
                    }}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 10 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Outlet Roster</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('branches')}>
              Manage →
            </button>
          </div>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th>Branch</th><th>Code</th><th>Online</th><th>Status</th></tr></thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.id}>
                    <td><strong>{b.name}</strong><div className="k-muted">{b.address}</div></td>
                    <td className="k-mono">{b.code}</td>
                    <td><StatusBadge status={b.onlineOrderingEnabled ? 'ACTIVE' : 'PAUSED'} /></td>
                    <td><StatusBadge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Orders Feed */}
      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 12 }}>
          <h3 className="k-card-title" style={{ margin: 0 }}>Recent Outlet Orders</h3>
          <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate?.('orders')}>
            View All Orders →
          </button>
        </div>
        <div className="k-table-wrap">
          <table className="k-table">
            <thead><tr><th>Order #</th><th>Channel</th><th>Table / Guest</th><th>Items</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {scopedOrders.slice(0, 6).map((o) => (
                <tr key={o.id}>
                  <td className="k-mono"><strong>{o.orderNumber}</strong></td>
                  <td>{o.orderType.replace(/_/g, ' ')}</td>
                  <td>{o.tableNumber ? `Table ${o.tableNumber}` : o.customerName ?? '-'}</td>
                  <td>{o.items.length}</td>
                  <td>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</td>
                  <td><StatusBadge status={o.status} /></td>
                </tr>
              ))}
              {scopedOrders.length === 0 && (
                <tr><td colSpan={6} className="k-muted">No orders recorded in this window.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
