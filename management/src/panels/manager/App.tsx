import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Flame,
  Grid,
  LayoutDashboard,
  MessageSquareWarning,
  Package,
  Users,
} from 'lucide-react';
import { AppShell, LoginView, PanelLoader, capList, readPanelCache, useAuth, usePanelRoute, useRealtimeBranch, useToast, writePanelCache } from '../../core/ui';
import type {
  ApprovalRequestDto,
  CashShiftDto,
  DiningTableDto,
  ExpenseDto,
  FeedbackDto,
  FloorSectionDto,
  IngredientDto,
  KitchenTicketDto,
  OrderDto,
  StaffMemberDto,
} from '../../core/contracts';
import { DashboardPage } from './pages/DashboardPage';
import { LiveOrdersPage } from './pages/LiveOrdersPage';
import { TablesFloorPage } from './pages/TablesFloorPage';
import { StaffShiftsPage } from './pages/StaffShiftsPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { InventoryPage as StockRegisterPage } from '../hotel-admin/pages/InventoryPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { CustomerIssuesPage } from './pages/CustomerIssuesPage';
import { ShiftReportsPage } from './pages/ShiftReportsPage';

const ROUTES = [
  'dashboard',
  'orders',
  'tables',
  'staff',
  'kitchen',
  'inventory',
  'approvals',
  'issues',
  'shifts',
] as const;

type ManagerRoute = (typeof ROUTES)[number];

function upsertById<T extends { id: string }>(prev: T[], nextItem: T, prepend = false): T[] {
  const idx = prev.findIndex((x) => x.id === nextItem.id);
  if (idx >= 0) {
    const copy = [...prev];
    copy[idx] = nextItem;
    return copy;
  }
  return prepend ? [nextItem, ...prev] : [...prev, nextItem];
}

function isOrderPayload(payload: Record<string, unknown> | undefined): payload is Record<string, unknown> & OrderDto {
  return Boolean(
    payload &&
      typeof payload.id === 'string' &&
      typeof payload.orderNumber === 'string' &&
      typeof payload.orderType === 'string' &&
      !('ticketNumber' in payload && payload.ticketNumber) &&
      payload.totals &&
      typeof payload.totals === 'object' &&
      Array.isArray(payload.items) &&
      typeof payload.status === 'string'
  );
}

function isTablePayload(payload: Record<string, unknown> | undefined): payload is Record<string, unknown> & DiningTableDto {
  return Boolean(payload && typeof payload.id === 'string' && typeof payload.tableNumber === 'string' && typeof payload.capacity === 'number');
}

function isApprovalPayload(payload: Record<string, unknown> | undefined): payload is Record<string, unknown> & ApprovalRequestDto {
  return Boolean(payload && typeof payload.id === 'string' && typeof payload.orderId === 'string' && typeof payload.status === 'string');
}

const NAV: { id: ManagerRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Operations Dashboard', icon: <LayoutDashboard size={16} /> },
  { id: 'orders', label: 'Live Orders', icon: <ClipboardList size={16} /> },
  { id: 'tables', label: 'Tables & Areas', icon: <Grid size={16} /> },
  { id: 'staff', label: 'Staff & Shifts', icon: <Users size={16} /> },
  { id: 'kitchen', label: 'Kitchen Status', icon: <Flame size={16} /> },
  { id: 'inventory', label: 'Stock Register', icon: <Package size={16} /> },
  { id: 'approvals', label: 'Order Approvals', icon: <CheckCircle2 size={16} /> },
  { id: 'issues', label: 'Customer Issues', icon: <MessageSquareWarning size={16} /> },
  { id: 'shifts', label: 'Shift Reports', icon: <Clock size={16} /> },
];

interface ManagerCacheSnapshot {
  dashboard: Record<string, unknown> | null;
  orders: OrderDto[];
  allOrders: OrderDto[];
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  staff: StaffMemberDto[];
  tickets: KitchenTicketDto[];
  ingredients: IngredientDto[];
  approvals: ApprovalRequestDto[];
  feedbacks: FeedbackDto[];
  shifts: CashShiftDto[];
  expenses: ExpenseDto[];
}

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'dashboard');

  const initialCacheScope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
  const initialBootCacheRef = useRef<{ scope: string; data: ManagerCacheSnapshot | null } | null>(null);
  if (initialBootCacheRef.current === null) {
    initialBootCacheRef.current = {
      scope: initialCacheScope,
      data: initialCacheScope ? readPanelCache<ManagerCacheSnapshot>('manager', user?.id, activeBranchId) : null,
    };
  }
  const bootCache = initialBootCacheRef.current.data;

  const [dashboard, setDashboard] = useState<Record<string, unknown> | null>(() => bootCache?.dashboard ?? null);
  const [orders, setOrders] = useState<OrderDto[]>(() => bootCache?.orders ?? []);
  const [allOrders, setAllOrders] = useState<OrderDto[]>(() => bootCache?.allOrders ?? []);
  const [sections, setSections] = useState<FloorSectionDto[]>(() => bootCache?.sections ?? []);
  const [tables, setTables] = useState<DiningTableDto[]>(() => bootCache?.tables ?? []);
  const [staff, setStaff] = useState<StaffMemberDto[]>(() => bootCache?.staff ?? []);
  const [tickets, setTickets] = useState<KitchenTicketDto[]>(() => bootCache?.tickets ?? []);
  const [ingredients, setIngredients] = useState<IngredientDto[]>(() => bootCache?.ingredients ?? []);
  const [approvals, setApprovals] = useState<ApprovalRequestDto[]>(() => bootCache?.approvals ?? []);
  const [feedbacks, setFeedbacks] = useState<FeedbackDto[]>(() => bootCache?.feedbacks ?? []);
  const [shifts, setShifts] = useState<CashShiftDto[]>(() => bootCache?.shifts ?? []);
  const [expenses, setExpenses] = useState<ExpenseDto[]>(() => bootCache?.expenses ?? []);
  const [dataLoading, setDataLoading] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(() => Boolean(bootCache));
  const [loadError, setLoadError] = useState<string | null>(null);
  const hydratedScopeRef = useRef(initialCacheScope);
  const pendingScopesRef = useRef<Set<'live' | 'tickets' | 'billing' | 'dashboard'>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);
  const prevConnectedRef = useRef(false);

  useEffect(() => {
    const scope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
    if (hydratedScopeRef.current === scope) return;
    hydratedScopeRef.current = scope;
    pendingScopesRef.current.clear();
    const cached = scope ? readPanelCache<ManagerCacheSnapshot>('manager', user?.id, activeBranchId) : null;
    if (cached) {
      setDashboard(cached.dashboard ?? null);
      setOrders((cached.orders ?? []).filter((o) => isOrderPayload(o as unknown as Record<string, unknown>)));
      setAllOrders((cached.allOrders ?? []).filter((o) => isOrderPayload(o as unknown as Record<string, unknown>)));
      setSections(cached.sections ?? []);
      setTables(cached.tables ?? []);
      setStaff(cached.staff ?? []);
      setTickets(cached.tickets ?? []);
      setIngredients(cached.ingredients ?? []);
      setApprovals(cached.approvals ?? []);
      setFeedbacks(cached.feedbacks ?? []);
      setShifts(cached.shifts ?? []);
      setExpenses(cached.expenses ?? []);
      setInitialLoaded(true);
    } else {
      setInitialLoaded(false);
    }
  }, [activeBranchId, user?.id]);

  useEffect(() => {
    if (!initialLoaded || !user?.id || !activeBranchId) return;
    const timer = window.setTimeout(() => {
      const snapshot: ManagerCacheSnapshot = {
        dashboard,
        orders: capList(orders, 150),
        allOrders: capList(allOrders, 150),
        sections,
        tables,
        staff,
        tickets: capList(tickets, 150),
        ingredients,
        approvals: capList(approvals, 100),
        feedbacks: capList(feedbacks, 100),
        shifts: capList(shifts, 60),
        expenses: capList(expenses, 150),
      };
      writePanelCache('manager', user.id, activeBranchId, snapshot, () => ({
        ...snapshot,
        allOrders: capList(allOrders, 60),
        orders: capList(orders, 60),
      }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    activeBranchId,
    allOrders,
    approvals,
    dashboard,
    expenses,
    feedbacks,
    ingredients,
    initialLoaded,
    orders,
    sections,
    shifts,
    staff,
    tables,
    tickets,
    user?.id,
  ]);

  const loadStaticData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const results = await Promise.allSettled([
      api.get<StaffMemberDto[]>(`/api/v1/staff?branchId=${activeBranchId}`),
      api.get<IngredientDto[]>(`/api/v1/inventory/summary?branchId=${activeBranchId}`),
      api.get<FeedbackDto[]>(`/api/v1/feedback?branchId=${activeBranchId}`),
      api.get<ExpenseDto[]>(`/api/v1/expenses?branchId=${activeBranchId}`),
      api.get<FloorSectionDto[]>(`/api/v1/tables/sections?branchId=${activeBranchId}`),
    ]);
    if (results[0].status === 'fulfilled') setStaff(results[0].value);
    if (results[1].status === 'fulfilled') setIngredients(results[1].value);
    if (results[2].status === 'fulfilled') setFeedbacks(results[2].value);
    if (results[3].status === 'fulfilled') setExpenses(results[3].value);
    if (results[4].status === 'fulfilled') setSections(results[4].value);
  }, [activeBranchId, api, user]);

  const loadLiveSnapshot = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const results = await Promise.allSettled([
      api.get<Record<string, unknown>>(`/api/v1/manager/dashboard?branchId=${activeBranchId}`),
      api.get<OrderDto[]>(`/api/v1/orders/live?branchId=${activeBranchId}`),
      api.get<DiningTableDto[]>(`/api/v1/tables?branchId=${activeBranchId}`),
      api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`),
      api.get<ApprovalRequestDto[]>(`/api/v1/approvals?branchId=${activeBranchId}`),
      api.get<CashShiftDto[]>(`/api/v1/cash-shifts?branchId=${activeBranchId}`),
      api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`),
    ]);

    const errors: string[] = [];
    const pick = <T,>(idx: number, apply: (val: T) => void) => {
      const r = results[idx];
      if (r.status === 'fulfilled') {
        apply(r.value as T);
      } else {
        errors.push(r.reason instanceof Error ? r.reason.message : 'Request failed');
      }
    };

    pick<Record<string, unknown>>(0, setDashboard);
    pick<OrderDto[]>(1, setOrders);
    pick<DiningTableDto[]>(2, setTables);
    pick<KitchenTicketDto[]>(3, setTickets);
    pick<ApprovalRequestDto[]>(4, setApprovals);
    pick<CashShiftDto[]>(5, setShifts);
    pick<OrderDto[]>(6, setAllOrders);

    if (errors.length > 0) {
      setLoadError(`${errors.length} endpoint(s) failed (${errors[0]})`);
    } else {
      setLoadError(null);
    }
  }, [activeBranchId, api, user]);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    setDataLoading(true);
    setLoadError(null);
    try {
      await Promise.all([loadLiveSnapshot(), loadStaticData()]);
    } finally {
      setInitialLoaded(true);
      setDataLoading(false);
    }
  }, [activeBranchId, loadLiveSnapshot, loadStaticData, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const flushPendingScopes = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const scopes = Array.from(pendingScopesRef.current);
    pendingScopesRef.current.clear();
    if (scopes.length === 0) return;
    if (scopes.includes('live')) {
      await loadLiveSnapshot();
      return;
    }
    const jobs: Promise<void>[] = [];
    if (scopes.includes('tickets')) {
      jobs.push(api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`).then(setTickets).catch(() => undefined));
    }
    if (scopes.includes('billing')) {
      jobs.push(
        Promise.allSettled([
          api.get<OrderDto[]>(`/api/v1/orders/live?branchId=${activeBranchId}`),
          api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`),
          api.get<CashShiftDto[]>(`/api/v1/cash-shifts?branchId=${activeBranchId}`),
        ]).then(([l, a, s]) => {
          if (l.status === 'fulfilled') setOrders(l.value);
          if (a.status === 'fulfilled') setAllOrders(a.value);
          if (s.status === 'fulfilled') setShifts(s.value);
        })
      );
    }
    if (scopes.includes('dashboard') || scopes.includes('billing')) {
      jobs.push(api.get<Record<string, unknown>>(`/api/v1/manager/dashboard?branchId=${activeBranchId}`).then(setDashboard).catch(() => undefined));
    }
    await Promise.all(jobs);
  }, [activeBranchId, api, loadLiveSnapshot, user]);

  const scheduleScopedSync = useCallback(
    (scope: 'live' | 'tickets' | 'billing' | 'dashboard', delayMs = 1000) => {
      pendingScopesRef.current.add(scope);
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void flushPendingScopes();
      }, delayMs);
    },
    [flushPendingScopes]
  );

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden && pendingScopesRef.current.size > 0) {
        void flushPendingScopes();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [flushPendingScopes]);

  const { connected } = useRealtimeBranch({
    accessToken,
    branchId: activeBranchId || null,
    topics: ['orders', 'kitchen'],
    onEvent: (msg) => {
      const evt = msg.eventType;
      const payload = msg.payload as Record<string, unknown> | undefined;

      if (evt === 'KitchenTicketStarted' || evt === 'KitchenItemReady' || evt === 'KitchenTicketCompleted' || evt === 'KitchenTicketRecalled') {
        scheduleScopedSync('tickets', 1000);
        return;
      }
      if (
        (evt === 'OrderCreated' || evt === 'OrderUpdated' || evt === 'OrderStatusUpdated' || evt === 'BillRequested' || evt === 'OrderPaid') &&
        isOrderPayload(payload)
      ) {
        setAllOrders((prev) => upsertById(prev, payload, evt === 'OrderCreated'));
        setOrders((prev) => {
          if (['PAID', 'CANCELLED'].includes(payload.status)) {
            return prev.filter((o) => o.id !== payload.id);
          }
          return upsertById(prev, payload, evt === 'OrderCreated');
        });
        if (section === 'dashboard') scheduleScopedSync('dashboard', 2000);
        return;
      }
      if (evt === 'ReservationCreated' || evt === 'ReservationUpdated') {
        scheduleScopedSync('live', 400);
        if (evt === 'ReservationCreated' && payload?.customerName) {
          pushToast(`New reservation: ${String(payload.customerName)} (${String(payload.tableNumber ?? '')})`, 'info');
        }
        return;
      }
      if (evt === 'TableDeleted' && typeof payload?.id === 'string') {
        setTables((prev) => prev.filter((t) => t.id !== payload.id));
        return;
      }
      if (isTablePayload(payload)) {
        setTables((prev) => upsertById(prev, payload));
        return;
      }
      if (isApprovalPayload(payload)) {
        setApprovals((prev) => upsertById(prev, payload, evt === 'ApprovalRequested'));
        return;
      }
      if (evt === 'InvoiceIssued' || evt === 'OrderPaid' || evt === 'CashShiftUpdated') {
        scheduleScopedSync('billing', 1000);
        return;
      }
      if (evt === 'WaiterCallCreated' || evt === 'WaiterCallUpdated' || evt === 'BillRequested') {
        return;
      }
      scheduleScopedSync('live', 1500);
    },
  });

  useEffect(() => {
    if (connected && !prevConnectedRef.current && user && activeBranchId && initialLoaded) {
      scheduleScopedSync('live', 250);
    }
    prevConnectedRef.current = connected;
  }, [activeBranchId, connected, initialLoaded, scheduleScopedSync, user]);

  if (loading || (user && activeBranchId && !initialLoaded)) {
    return <PanelLoader title="Manager Console" subtitle="Loading branch operations..." />;
  }
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Hotel Manager"
        panelDescription="Day-to-Day Branch Operations (/manager)"
      />
    );
  }

  const waiters = staff.filter((s) => s.role === 'WAITER');

  return (
    <AppShell
      brandTitle="Kalas Branch Ops"
      brandSubtitle="Hotel Manager (/manager)"
      navItems={NAV.map((n) => ({
        ...n,
        badge: n.id === 'approvals' ? approvals.filter((a) => a.status === 'PENDING').length : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as ManagerRoute)}
      wsConnected={connected}
      showBranchSelector={false}
      topbarExtra={panelSwitcher}
    >
      {loadError && (
        <div className="k-banner k-banner-warning">
          <span><strong>Warning:</strong> {loadError}</span>
          <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={() => void loadData()}>
            Retry
          </button>
        </div>
      )}
      {section === 'dashboard' && (
        <DashboardPage
          api={api}
          dashboard={dashboard}
          orders={orders}
          tickets={tickets}
          staff={staff}
          approvals={approvals}
          ingredients={ingredients}
          feedbacks={feedbacks}
          dataLoading={dataLoading}
          loadError={loadError}
          onReload={loadData}
          onNavigate={(next) => setSection(next as ManagerRoute)}
          pushToast={pushToast}
        />
      )}
      {section === 'orders' && (
        <LiveOrdersPage
          api={api}
          orders={orders}
          allOrders={allOrders}
          tables={tables}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'tables' && (
        <TablesFloorPage
          api={api}
          activeBranchId={activeBranchId}
          sections={sections}
          tables={tables}
          waiters={waiters}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'staff' && <StaffShiftsPage api={api} staff={staff} onReload={loadData} pushToast={pushToast} />}
      {section === 'kitchen' && <KitchenStatusPage api={api} tickets={tickets} onReload={loadData} pushToast={pushToast} />}
      {section === 'inventory' && (
        <StockRegisterPage
          api={api}
          activeBranchId={activeBranchId}
          ingredients={ingredients}
          canDelete={false}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'approvals' && (
        <ApprovalsPage api={api} approvals={approvals} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'issues' && (
        <CustomerIssuesPage api={api} feedbacks={feedbacks} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'shifts' && (
        <ShiftReportsPage
          api={api}
          activeBranchId={activeBranchId}
          shifts={shifts}
          expenses={expenses}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
    </AppShell>
  );
}
