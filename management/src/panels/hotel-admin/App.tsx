import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  FileBarChart,
  Flame,
  Globe,
  Grid,
  HeartHandshake,
  IndianRupee,
  LayoutDashboard,
  Package,
  Receipt,
  ScrollText,
  Settings,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { AppShell, LoginView, type NavSectionItem, PanelLoader, capList, readPanelCache, useAuth, usePanelRoute, useRealtimeBranch, useToast, writePanelCache } from '../../core/ui';
import type {
  ApprovalRequestDto,
  AuditLogDto,
  CampaignRecordDto,
  CashShiftDto,
  CustomerProfileDto,
  DayCloseRecordDto,
  DiningTableDto,
  ExpenseDto,
  FeedbackDto,
  FloorSectionDto,
  Gstr1SummaryDto,
  HotelSettingsDto,
  IngredientDto,
  InvoiceDto,
  KitchenStationDto,
  KitchenTicketDto,
  MenuCategoryDto,
  MenuItemDto,
  OrderDto,
  PaymentDto,
  PromoCouponDto,
  StaffMemberDto,
  StaffShiftLogDto,
  StockMovementDto,
  WaiterCallDto,
  ZReportDto,
} from '../../core/contracts';
import { DashboardPage } from './pages/DashboardPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { TablesFloorsPage } from './pages/TablesFloorsPage';
import { OrdersFeedPage } from './pages/OrdersFeedPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { BillingPage } from './pages/BillingPage';
import { InventoryPage } from './pages/InventoryPage';
import { FinancePage } from './pages/FinancePage';
import { CustomersCrmPage } from './pages/CustomersCrmPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { WebsiteSettingsPage } from './pages/WebsiteSettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';

const ROUTES = [
  'dashboard',
  'orders',
  'kitchen',
  'tables',
  'billing',
  'menu',
  'inventory',
  'staff',
  'finance',
  'reports',
  'customers',
  'website',
  'settings',
  'audit',
] as const;

type HotelAdminRoute = (typeof ROUTES)[number];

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

function isWaiterCallPayload(payload: Record<string, unknown> | undefined): payload is Record<string, unknown> & WaiterCallDto {
  return Boolean(payload && typeof payload.id === 'string' && typeof payload.reason === 'string');
}

function isApprovalPayload(payload: Record<string, unknown> | undefined): payload is Record<string, unknown> & ApprovalRequestDto {
  return Boolean(payload && typeof payload.id === 'string' && typeof payload.orderId === 'string' && typeof payload.status === 'string');
}

const NAV: (NavSectionItem & { id: HotelAdminRoute })[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview', icon: <LayoutDashboard size={16} /> },

  { id: 'orders', label: 'Live Order Feed', group: 'Live Operations', icon: <ClipboardList size={16} /> },
  { id: 'kitchen', label: 'Kitchen Queue', group: 'Live Operations', icon: <Flame size={16} /> },
  { id: 'tables', label: 'Tables & Reservations', group: 'Live Operations', icon: <Grid size={16} /> },
  { id: 'billing', label: 'Billing & Approvals', group: 'Live Operations', icon: <Receipt size={16} /> },

  { id: 'menu', label: 'Menu & Pricing', group: 'Menu, Stock & Team', icon: <UtensilsCrossed size={16} /> },
  { id: 'inventory', label: 'Stock Register', group: 'Menu, Stock & Team', icon: <Package size={16} /> },
  { id: 'staff', label: 'Staff & Duty', group: 'Menu, Stock & Team', icon: <Users size={16} /> },

  { id: 'finance', label: 'Accounting', group: 'Money, Guests & Setup', icon: <IndianRupee size={16} /> },
  { id: 'reports', label: 'Reports', group: 'Money, Guests & Setup', icon: <FileBarChart size={16} /> },
  { id: 'customers', label: 'Guests & Feedback', group: 'Money, Guests & Setup', icon: <HeartHandshake size={16} /> },
  { id: 'website', label: 'Hotel Website', group: 'Money, Guests & Setup', icon: <Globe size={16} /> },
  { id: 'settings', label: 'Tax & Receipt Setup', group: 'Money, Guests & Setup', icon: <Settings size={16} /> },
  { id: 'audit', label: 'Audit Logs', group: 'Money, Guests & Setup', icon: <ScrollText size={16} /> },
];

interface HotelAdminCacheSnapshot {
  dashboard: Record<string, unknown> | null;
  settings: HotelSettingsDto | null;
  staff: StaffMemberDto[];
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  orders: OrderDto[];
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  approvals: ApprovalRequestDto[];
  ingredients: IngredientDto[];
  stockMovements: StockMovementDto[];
  expenses: ExpenseDto[];
  cashShifts: CashShiftDto[];
  finance: Record<string, unknown> | null;
  customers: CustomerProfileDto[];
  feedbacks: FeedbackDto[];
  waiterCalls: WaiterCallDto[];
  auditLogs: AuditLogDto[];
  coupons: PromoCouponDto[];
  campaigns: CampaignRecordDto[];
  staffShifts: StaffShiftLogDto[];
  zReport: ZReportDto | null;
  dayCloses: DayCloseRecordDto[];
  gstr1: Gstr1SummaryDto | null;
  reportsLoaded?: boolean;
}

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'dashboard');

  const initialCacheScope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
  const initialBootCacheRef = useRef<{ scope: string; data: HotelAdminCacheSnapshot | null } | null>(null);
  if (initialBootCacheRef.current === null) {
    initialBootCacheRef.current = {
      scope: initialCacheScope,
      data: initialCacheScope ? readPanelCache<HotelAdminCacheSnapshot>('hotel-admin', user?.id, activeBranchId) : null,
    };
  }
  const bootCache = initialBootCacheRef.current.data;

  const [dashboard, setDashboard] = useState<Record<string, unknown> | null>(() => bootCache?.dashboard ?? null);
  const [settings, setSettings] = useState<HotelSettingsDto | null>(() => bootCache?.settings ?? null);
  const [staff, setStaff] = useState<StaffMemberDto[]>(() => bootCache?.staff ?? []);
  const [categories, setCategories] = useState<MenuCategoryDto[]>(() => bootCache?.categories ?? []);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>(() => bootCache?.menuItems ?? []);
  const [sections, setSections] = useState<FloorSectionDto[]>(() => bootCache?.sections ?? []);
  const [tables, setTables] = useState<DiningTableDto[]>(() => bootCache?.tables ?? []);
  const [orders, setOrders] = useState<OrderDto[]>(() => bootCache?.orders ?? []);
  const [tickets, setTickets] = useState<KitchenTicketDto[]>(() => bootCache?.tickets ?? []);
  const [stations, setStations] = useState<KitchenStationDto[]>(() => bootCache?.stations ?? []);
  const [invoices, setInvoices] = useState<InvoiceDto[]>(() => bootCache?.invoices ?? []);
  const [payments, setPayments] = useState<PaymentDto[]>(() => bootCache?.payments ?? []);
  const [approvals, setApprovals] = useState<ApprovalRequestDto[]>(() => bootCache?.approvals ?? []);
  const [ingredients, setIngredients] = useState<IngredientDto[]>(() => bootCache?.ingredients ?? []);
  const [stockMovements, setStockMovements] = useState<StockMovementDto[]>(() => bootCache?.stockMovements ?? []);
  const [expenses, setExpenses] = useState<ExpenseDto[]>(() => bootCache?.expenses ?? []);
  const [cashShifts, setCashShifts] = useState<CashShiftDto[]>(() => bootCache?.cashShifts ?? []);
  const [finance, setFinance] = useState<Record<string, unknown> | null>(() => bootCache?.finance ?? null);
  const [customers, setCustomers] = useState<CustomerProfileDto[]>(() => bootCache?.customers ?? []);
  const [feedbacks, setFeedbacks] = useState<FeedbackDto[]>(() => bootCache?.feedbacks ?? []);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>(() => bootCache?.waiterCalls ?? []);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>(() => bootCache?.auditLogs ?? []);
  const [coupons, setCoupons] = useState<PromoCouponDto[]>(() => bootCache?.coupons ?? []);
  const [campaigns, setCampaigns] = useState<CampaignRecordDto[]>(() => bootCache?.campaigns ?? []);
  const [staffShifts, setStaffShifts] = useState<StaffShiftLogDto[]>(() => bootCache?.staffShifts ?? []);
  const [zReport, setZReport] = useState<ZReportDto | null>(() => bootCache?.zReport ?? null);
  const [dayCloses, setDayCloses] = useState<DayCloseRecordDto[]>(() => bootCache?.dayCloses ?? []);
  const [gstr1, setGstr1] = useState<Gstr1SummaryDto | null>(() => bootCache?.gstr1 ?? null);
  const [dataLoading, setDataLoading] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(() => Boolean(bootCache));
  const [loadError, setLoadError] = useState<string | null>(null);
  const reportsLoadedRef = useRef(false);
  const hydratedScopeRef = useRef(initialCacheScope);
  const pendingScopesRef = useRef<Set<'live' | 'tickets' | 'billing' | 'dashboard'>>(new Set());
  const debounceTimerRef = useRef<number | null>(null);
  const prevConnectedRef = useRef(false);

  useEffect(() => {
    const scope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
    if (hydratedScopeRef.current === scope) return;
    hydratedScopeRef.current = scope;
    pendingScopesRef.current.clear();
    const cached = scope ? readPanelCache<HotelAdminCacheSnapshot>('hotel-admin', user?.id, activeBranchId) : null;
    if (cached) {
      setDashboard(cached.dashboard ?? null);
      setSettings(cached.settings ?? null);
      setStaff(cached.staff ?? []);
      setCategories(cached.categories ?? []);
      setMenuItems(cached.menuItems ?? []);
      setSections(cached.sections ?? []);
      setTables(cached.tables ?? []);
      setOrders((cached.orders ?? []).filter((o) => isOrderPayload(o as unknown as Record<string, unknown>)));
      setTickets(cached.tickets ?? []);
      setStations(cached.stations ?? []);
      setInvoices(cached.invoices ?? []);
      setPayments(cached.payments ?? []);
      setApprovals(cached.approvals ?? []);
      setIngredients(cached.ingredients ?? []);
      setStockMovements(cached.stockMovements ?? []);
      setExpenses(cached.expenses ?? []);
      setCashShifts(cached.cashShifts ?? []);
      setFinance(cached.finance ?? null);
      setCustomers(cached.customers ?? []);
      setFeedbacks(cached.feedbacks ?? []);
      setWaiterCalls(cached.waiterCalls ?? []);
      setAuditLogs(cached.auditLogs ?? []);
      setCoupons(cached.coupons ?? []);
      setCampaigns(cached.campaigns ?? []);
      setStaffShifts(cached.staffShifts ?? []);
      setZReport(cached.zReport ?? null);
      setDayCloses(cached.dayCloses ?? []);
      setGstr1(cached.gstr1 ?? null);
      reportsLoadedRef.current = false;
      setInitialLoaded(true);
    } else {
      reportsLoadedRef.current = false;
      setInitialLoaded(false);
    }
  }, [activeBranchId, user?.id]);

  useEffect(() => {
    if (!initialLoaded || !user?.id || !activeBranchId) return;
    const timer = window.setTimeout(() => {
      const snapshot: HotelAdminCacheSnapshot = {
        dashboard,
        settings,
        staff,
        categories,
        menuItems,
        sections,
        tables,
        orders: capList(orders, 150),
        tickets: capList(tickets, 150),
        stations,
        invoices: capList(invoices, 150),
        payments: capList(payments, 150),
        approvals: capList(approvals, 100),
        ingredients,
        stockMovements: capList(stockMovements, 100),
        expenses: capList(expenses, 150),
        cashShifts: capList(cashShifts, 60),
        finance,
        customers: capList(customers, 200),
        feedbacks: capList(feedbacks, 100),
        waiterCalls: capList(waiterCalls, 100),
        auditLogs: capList(auditLogs, 100),
        coupons,
        campaigns,
        staffShifts: capList(staffShifts, 100),
        zReport,
        dayCloses: capList(dayCloses, 60),
        gstr1,
        reportsLoaded: reportsLoadedRef.current,
      };
      writePanelCache('hotel-admin', user.id, activeBranchId, snapshot, () => ({
        ...snapshot,
        auditLogs: [],
        stockMovements: [],
        customers: capList(customers, 50),
        orders: capList(orders, 60),
        invoices: capList(invoices, 60),
        payments: capList(payments, 60),
      }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    activeBranchId,
    approvals,
    auditLogs,
    campaigns,
    cashShifts,
    categories,
    coupons,
    customers,
    dashboard,
    dayCloses,
    expenses,
    feedbacks,
    finance,
    gstr1,
    ingredients,
    initialLoaded,
    invoices,
    menuItems,
    orders,
    payments,
    sections,
    settings,
    staff,
    staffShifts,
    stations,
    stockMovements,
    tables,
    tickets,
    user?.id,
    waiterCalls,
    zReport,
  ]);

  const bQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
  const scopedQuery = bQuery;

  const loadStaticCatalog = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const results = await Promise.allSettled([
      api.get<HotelSettingsDto>('/api/v1/business/settings'),
      api.get<StaffMemberDto[]>(`/api/v1/staff${bQuery}`),
      api.get<MenuItemDto[]>('/api/v1/menu/items'),
      api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
      api.get<FloorSectionDto[]>(`/api/v1/tables/sections${scopedQuery}`),
      api.get<IngredientDto[]>(`/api/v1/inventory/summary${scopedQuery}`),
      api.get<FeedbackDto[]>(`/api/v1/feedback${scopedQuery}`),
      api.get<CustomerProfileDto[]>('/api/v1/customers'),
      api.get<KitchenStationDto[]>(`/api/v1/kitchen/stations?branchId=${encodeURIComponent(activeBranchId)}`),
      api.get<PromoCouponDto[]>('/api/v1/business/coupons'),
      api.get<CampaignRecordDto[]>('/api/v1/business/campaigns'),
      api.get<StaffShiftLogDto[]>(`/api/v1/staff/shifts${bQuery}`),
      api.get<ExpenseDto[]>(`/api/v1/expenses${scopedQuery}`),
    ]);
    const pick = <T,>(res: PromiseSettledResult<unknown>, apply: (val: T) => void) => {
      if (res.status === 'fulfilled') apply(res.value as T);
    };
    pick<HotelSettingsDto>(results[0], setSettings);
    pick<StaffMemberDto[]>(results[1], setStaff);
    pick<MenuItemDto[]>(results[2], setMenuItems);
    pick<MenuCategoryDto[]>(results[3], setCategories);
    pick<FloorSectionDto[]>(results[4], setSections);
    pick<IngredientDto[]>(results[5], setIngredients);
    pick<FeedbackDto[]>(results[6], setFeedbacks);
    pick<CustomerProfileDto[]>(results[7], setCustomers);
    pick<KitchenStationDto[]>(results[8], setStations);
    pick<PromoCouponDto[]>(results[9], setCoupons);
    pick<CampaignRecordDto[]>(results[10], setCampaigns);
    pick<StaffShiftLogDto[]>(results[11], setStaffShifts);
    pick<ExpenseDto[]>(results[12], setExpenses);
  }, [activeBranchId, api, bQuery, scopedQuery, user]);

  const loadReportsSnapshot = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const results = await Promise.allSettled([
      api.get<Record<string, unknown>>(`/api/v1/finance/summary${bQuery}`),
      api.get<AuditLogDto[]>(`/api/v1/business/audit-logs${bQuery}`),
      api.get<StockMovementDto[]>(`/api/v1/inventory/movements${scopedQuery}`),
      api.get<ZReportDto>(`/api/v1/reports/z-report${bQuery}`),
      api.get<DayCloseRecordDto[]>(`/api/v1/reports/day-closes${bQuery}`),
      api.get<Gstr1SummaryDto>(`/api/v1/reports/gstr1${bQuery}`),
    ]);
    const pick = <T,>(res: PromiseSettledResult<unknown>, apply: (val: T) => void) => {
      if (res.status === 'fulfilled') apply(res.value as T);
    };
    pick<Record<string, unknown>>(results[0], setFinance);
    pick<AuditLogDto[]>(results[1], setAuditLogs);
    pick<StockMovementDto[]>(results[2], setStockMovements);
    pick<ZReportDto>(results[3], setZReport);
    pick<DayCloseRecordDto[]>(results[4], setDayCloses);
    pick<Gstr1SummaryDto>(results[5], setGstr1);
    reportsLoadedRef.current = true;
  }, [activeBranchId, api, bQuery, scopedQuery, user]);

  const loadLiveSnapshot = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const errors: string[] = [];
    const results = await Promise.allSettled([
      api.get<Record<string, unknown>>(`/api/v1/business/dashboard${bQuery}`),
      api.get<DiningTableDto[]>(`/api/v1/tables${scopedQuery}`),
      api.get<OrderDto[]>(`/api/v1/orders${scopedQuery}`),
      api.get<ApprovalRequestDto[]>(`/api/v1/approvals${scopedQuery}`),
      api.get<CashShiftDto[]>(`/api/v1/cash-shifts${scopedQuery}`),
      api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets${scopedQuery}`),
      api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${encodeURIComponent(activeBranchId)}`),
      api.get<InvoiceDto[]>(`/api/v1/bills${scopedQuery}`),
      api.get<PaymentDto[]>(`/api/v1/payments${scopedQuery}`),
    ]);
    const pick = <T,>(res: PromiseSettledResult<unknown>, apply: (val: T) => void) => {
      if (res.status === 'fulfilled') {
        apply(res.value as T);
      } else {
        const msg = res.reason instanceof Error ? res.reason.message : 'Request failed';
        errors.push(msg);
      }
    };
    pick<Record<string, unknown>>(results[0], setDashboard);
    pick<DiningTableDto[]>(results[1], setTables);
    pick<OrderDto[]>(results[2], setOrders);
    pick<ApprovalRequestDto[]>(results[3], setApprovals);
    pick<CashShiftDto[]>(results[4], setCashShifts);
    pick<KitchenTicketDto[]>(results[5], setTickets);
    pick<WaiterCallDto[]>(results[6], setWaiterCalls);
    pick<InvoiceDto[]>(results[7], setInvoices);
    pick<PaymentDto[]>(results[8], setPayments);
    if (errors.length > 0) {
      setLoadError(`${errors.length} data feed(s) failed (${errors[0]})`);
    } else {
      setLoadError(null);
    }
  }, [activeBranchId, api, bQuery, scopedQuery, user]);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    setDataLoading(true);
    setLoadError(null);
    try {
      await Promise.all([loadLiveSnapshot(), loadStaticCatalog(), loadReportsSnapshot()]);
    } finally {
      setInitialLoaded(true);
      setDataLoading(false);
    }
  }, [activeBranchId, loadLiveSnapshot, loadReportsSnapshot, loadStaticCatalog, user]);

  useEffect(() => {
    if (!user || !activeBranchId) return;
    setDataLoading(true);
    void Promise.all([loadLiveSnapshot(), loadStaticCatalog()]).finally(() => {
      setInitialLoaded(true);
      setDataLoading(false);
    });
  }, [activeBranchId, loadLiveSnapshot, loadStaticCatalog, user]);

  useEffect(() => {
    if (!user || !activeBranchId || reportsLoadedRef.current) return;
    if (section === 'finance' || section === 'reports' || section === 'audit') {
      void loadReportsSnapshot();
    }
  }, [activeBranchId, loadReportsSnapshot, section, user]);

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
      jobs.push(api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets${scopedQuery}`).then(setTickets).catch(() => undefined));
    }
    if (scopes.includes('billing')) {
      jobs.push(
        Promise.allSettled([
          api.get<InvoiceDto[]>(`/api/v1/bills${scopedQuery}`),
          api.get<PaymentDto[]>(`/api/v1/payments${scopedQuery}`),
          api.get<CashShiftDto[]>(`/api/v1/cash-shifts${scopedQuery}`),
        ]).then(([b, p, c]) => {
          if (b.status === 'fulfilled') setInvoices(b.value);
          if (p.status === 'fulfilled') setPayments(p.value);
          if (c.status === 'fulfilled') setCashShifts(c.value);
        })
      );
    }
    if (scopes.includes('dashboard') || scopes.includes('billing')) {
      jobs.push(api.get<Record<string, unknown>>(`/api/v1/business/dashboard${bQuery}`).then(setDashboard).catch(() => undefined));
    }
    await Promise.all(jobs);
  }, [activeBranchId, api, bQuery, loadLiveSnapshot, scopedQuery, user]);

  const scheduleScopedSync = useCallback(
    (scope: 'live' | 'tickets' | 'billing' | 'dashboard', delayMs = 1200) => {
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
        setOrders((prev) => upsertById(prev, payload, evt === 'OrderCreated'));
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
      if (isWaiterCallPayload(payload)) {
        setWaiterCalls((prev) => upsertById(prev, payload, evt === 'WaiterCallCreated' || evt === 'BillRequested'));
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
    return <PanelLoader title="Hotel Admin" subtitle="Loading owner console..." />;
  }
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Hotel Admin"
        panelDescription="Business Owner Management Console (/owner)"
      />
    );
  }

  const pendingApprovalCount = approvals.filter((a) => a.status === 'PENDING').length;
  const awaitingOrderCount = orders.filter((o) => o.status === 'PENDING_WAITER').length;
  const openWaiterCallCount = waiterCalls.filter((w) => w.status === 'OPEN').length;
  const openFeedbackCount = feedbacks.filter((f) => f.status === 'OPEN').length;

  return (
    <AppShell
      brandTitle={settings?.businessName ?? 'Kalas Business'}
      brandSubtitle="Hotel Admin Console"
      navItems={NAV.map((n) => ({
        ...n,
        badge:
          n.id === 'billing'
            ? pendingApprovalCount
            : n.id === 'orders'
              ? awaitingOrderCount + openWaiterCallCount
              : n.id === 'customers'
                ? openFeedbackCount
                : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as HotelAdminRoute)}
      wsConnected={connected}
      showBranchSelector={false}
      allowPasswordChange={true}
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
          finance={finance}
          settings={settings}
          orders={orders}
          payments={payments}
          expenses={expenses}
          tables={tables}
          menuItems={menuItems}
          staff={staff}
          feedbacks={feedbacks}
          waiterCalls={waiterCalls}
          approvals={approvals}
          ingredients={ingredients}
          tickets={tickets}
          cashShifts={cashShifts}
          dataLoading={dataLoading}
          loadError={loadError}
          onNavigate={(r) => setSection(r as HotelAdminRoute)}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'staff' && (
        <StaffManagementPage
          api={api}
          staff={staff}
          staffShifts={staffShifts}
          activeBranchId={activeBranchId}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'menu' && (
        <MenuManagementPage
          api={api}
          categories={categories}
          menuItems={menuItems}
          onReload={loadData}
        />
      )}
      {section === 'tables' && (
        <TablesFloorsPage
          api={api}
          activeBranchId={activeBranchId}
          sections={sections}
          tables={tables}
          waiterCalls={waiterCalls}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'orders' && (
        <OrdersFeedPage
          api={api}
          orders={orders}
          waiterCalls={waiterCalls}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'kitchen' && (
        <KitchenStatusPage
          api={api}
          tickets={tickets}
          stations={stations}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'billing' && (
        <BillingPage
          api={api}
          orders={orders}
          invoices={invoices}
          payments={payments}
          approvals={approvals}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'inventory' && (
        <InventoryPage
          api={api}
          activeBranchId={activeBranchId}
          ingredients={ingredients}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'finance' && (
        <FinancePage
          api={api}
          activeBranchId={activeBranchId}
          finance={finance}
          orders={orders}
          invoices={invoices}
          expenses={expenses}
          payments={payments}
          cashShifts={cashShifts}
          zReport={zReport}
          dayCloses={dayCloses}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'customers' && (
        <CustomersCrmPage
          api={api}
          customers={customers}
          feedbacks={feedbacks}
          orders={orders}
          coupons={coupons}
          campaigns={campaigns}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'reports' && (
        <ReportsPage
          activeBranchId={activeBranchId}
          orders={orders}
          invoices={invoices}
          payments={payments}
          expenses={expenses}
          ingredients={ingredients}
          movements={stockMovements}
          cashShifts={cashShifts}
          gstr1={gstr1}
          dayCloses={dayCloses}
        />
      )}
      {section === 'website' && (
        <WebsiteSettingsPage
          api={api}
          settings={settings}
          categories={categories}
          menuItems={menuItems}
          onSettingsChange={setSettings}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'settings' && (
        <SettingsPage
          api={api}
          settings={settings}
          onSettingsChange={setSettings}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'audit' && <AuditLogsPage auditLogs={auditLogs} />}
    </AppShell>
  );
}
