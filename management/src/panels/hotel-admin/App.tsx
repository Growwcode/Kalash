import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  FileBarChart,
  Flame,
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
import { AppShell, LoginView, type NavSectionItem, PanelLoader, useAuth, usePanelRoute, useRealtimeBranch, useToast } from '../../core/ui';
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
  'settings',
  'audit',
] as const;

type HotelAdminRoute = (typeof ROUTES)[number];

const NAV: (NavSectionItem & { id: HotelAdminRoute })[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview', icon: <LayoutDashboard size={16} /> },

  { id: 'orders', label: 'Live Order Feed', group: 'Live Operations', icon: <ClipboardList size={16} /> },
  { id: 'kitchen', label: 'Kitchen & Stations', group: 'Live Operations', icon: <Flame size={16} /> },
  { id: 'tables', label: 'Tables & Reservations', group: 'Live Operations', icon: <Grid size={16} /> },
  { id: 'billing', label: 'Billing & Approvals', group: 'Live Operations', icon: <Receipt size={16} /> },

  { id: 'menu', label: 'Menu & Pricing', group: 'Menu, Stock & Team', icon: <UtensilsCrossed size={16} /> },
  { id: 'inventory', label: 'Stock Register', group: 'Menu, Stock & Team', icon: <Package size={16} /> },
  { id: 'staff', label: 'Staff & Duty', group: 'Menu, Stock & Team', icon: <Users size={16} /> },

  { id: 'finance', label: 'Accounting', group: 'Money, Guests & Setup', icon: <IndianRupee size={16} /> },
  { id: 'reports', label: 'Reports', group: 'Money, Guests & Setup', icon: <FileBarChart size={16} /> },
  { id: 'customers', label: 'Guests & Feedback', group: 'Money, Guests & Setup', icon: <HeartHandshake size={16} /> },
  { id: 'settings', label: 'Tax & Receipt Setup', group: 'Money, Guests & Setup', icon: <Settings size={16} /> },
  { id: 'audit', label: 'Audit Logs', group: 'Money, Guests & Setup', icon: <ScrollText size={16} /> },
];

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'dashboard');

  const [dashboard, setDashboard] = useState<Record<string, unknown> | null>(null);
  const [settings, setSettings] = useState<HotelSettingsDto | null>(null);
  const [staff, setStaff] = useState<StaffMemberDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [sections, setSections] = useState<FloorSectionDto[]>([]);
  const [tables, setTables] = useState<DiningTableDto[]>([]);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [tickets, setTickets] = useState<KitchenTicketDto[]>([]);
  const [stations, setStations] = useState<KitchenStationDto[]>([]);
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestDto[]>([]);
  const [ingredients, setIngredients] = useState<IngredientDto[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovementDto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [cashShifts, setCashShifts] = useState<CashShiftDto[]>([]);
  const [finance, setFinance] = useState<Record<string, unknown> | null>(null);
  const [customers, setCustomers] = useState<CustomerProfileDto[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackDto[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [coupons, setCoupons] = useState<PromoCouponDto[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecordDto[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffShiftLogDto[]>([]);
  const [zReport, setZReport] = useState<ZReportDto | null>(null);
  const [dayCloses, setDayCloses] = useState<DayCloseRecordDto[]>([]);
  const [gstr1, setGstr1] = useState<Gstr1SummaryDto | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    setInitialLoaded(false);
  }, [activeBranchId, user?.id]);

  const bQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
  const scopedQuery = bQuery;

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    setDataLoading(true);
    setLoadError(null);
    const errors: string[] = [];
    const pick = <T,>(res: PromiseSettledResult<unknown>, apply: (val: T) => void) => {
      if (res.status === 'fulfilled') {
        apply(res.value as T);
      } else {
        const msg = res.reason instanceof Error ? res.reason.message : 'Request failed';
        errors.push(msg);
      }
    };

    // Phase 1: Critical operational data needed for immediate Dashboard / Floor / Order render
    const primary = await Promise.allSettled([
      api.get<Record<string, unknown>>(`/api/v1/business/dashboard${bQuery}`),
      api.get<HotelSettingsDto>('/api/v1/business/settings'),
      api.get<StaffMemberDto[]>(`/api/v1/staff${bQuery}`),
      api.get<MenuItemDto[]>('/api/v1/menu/items'),
      api.get<DiningTableDto[]>(`/api/v1/tables${scopedQuery}`),
      api.get<OrderDto[]>(`/api/v1/orders${scopedQuery}`),
      api.get<ApprovalRequestDto[]>(`/api/v1/approvals${scopedQuery}`),
      api.get<IngredientDto[]>(`/api/v1/inventory/summary${scopedQuery}`),
      api.get<ExpenseDto[]>(`/api/v1/expenses${scopedQuery}`),
      api.get<CashShiftDto[]>(`/api/v1/cash-shifts${scopedQuery}`),
      api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets${scopedQuery}`),
      api.get<FeedbackDto[]>(`/api/v1/feedback${scopedQuery}`),
      api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${encodeURIComponent(activeBranchId)}`),
    ]);

    pick<Record<string, unknown>>(primary[0], setDashboard);
    pick<HotelSettingsDto>(primary[1], setSettings);
    pick<StaffMemberDto[]>(primary[2], setStaff);
    pick<MenuItemDto[]>(primary[3], setMenuItems);
    pick<DiningTableDto[]>(primary[4], setTables);
    pick<OrderDto[]>(primary[5], setOrders);
    pick<ApprovalRequestDto[]>(primary[6], setApprovals);
    pick<IngredientDto[]>(primary[7], setIngredients);
    pick<ExpenseDto[]>(primary[8], setExpenses);
    pick<CashShiftDto[]>(primary[9], setCashShifts);
    pick<KitchenTicketDto[]>(primary[10], setTickets);
    pick<FeedbackDto[]>(primary[11], setFeedbacks);
    pick<WaiterCallDto[]>(primary[12], setWaiterCalls);
    setInitialLoaded(true);
    setDataLoading(false);

    // Phase 2: Secondary tabs & heavy reports in parallel without blocking initial screen
    const secondary = await Promise.allSettled([
      api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
      api.get<FloorSectionDto[]>(`/api/v1/tables/sections${scopedQuery}`),
      api.get<InvoiceDto[]>(`/api/v1/bills${scopedQuery}`),
      api.get<PaymentDto[]>(`/api/v1/payments${scopedQuery}`),
      api.get<Record<string, unknown>>(`/api/v1/finance/summary${bQuery}`),
      api.get<CustomerProfileDto[]>('/api/v1/customers'),
      api.get<AuditLogDto[]>(`/api/v1/business/audit-logs${bQuery}`),
      api.get<StockMovementDto[]>(`/api/v1/inventory/movements${scopedQuery}`),
      api.get<KitchenStationDto[]>(`/api/v1/kitchen/stations?branchId=${encodeURIComponent(activeBranchId)}`),
      api.get<PromoCouponDto[]>('/api/v1/business/coupons'),
      api.get<CampaignRecordDto[]>('/api/v1/business/campaigns'),
      api.get<StaffShiftLogDto[]>(`/api/v1/staff/shifts${bQuery}`),
      api.get<ZReportDto>(`/api/v1/reports/z-report${bQuery}`),
      api.get<DayCloseRecordDto[]>(`/api/v1/reports/day-closes${bQuery}`),
      api.get<Gstr1SummaryDto>(`/api/v1/reports/gstr1${bQuery}`),
    ]);

    pick<MenuCategoryDto[]>(secondary[0], setCategories);
    pick<FloorSectionDto[]>(secondary[1], setSections);
    pick<InvoiceDto[]>(secondary[2], setInvoices);
    pick<PaymentDto[]>(secondary[3], setPayments);
    pick<Record<string, unknown>>(secondary[4], setFinance);
    pick<CustomerProfileDto[]>(secondary[5], setCustomers);
    pick<AuditLogDto[]>(secondary[6], setAuditLogs);
    pick<StockMovementDto[]>(secondary[7], setStockMovements);
    pick<KitchenStationDto[]>(secondary[8], setStations);
    pick<PromoCouponDto[]>(secondary[9], setCoupons);
    pick<CampaignRecordDto[]>(secondary[10], setCampaigns);
    pick<StaffShiftLogDto[]>(secondary[11], setStaffShifts);
    pick<ZReportDto>(secondary[12], setZReport);
    pick<DayCloseRecordDto[]>(secondary[13], setDayCloses);
    pick<Gstr1SummaryDto>(secondary[14], setGstr1);

    if (errors.length > 0) {
      setLoadError(`${errors.length} data feed(s) failed (${errors[0]})`);
    }
  }, [activeBranchId, api, bQuery, scopedQuery, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const { connected } = useRealtimeBranch({
    accessToken,
    branchId: activeBranchId || null,
    topics: ['orders', 'kitchen'],
    onEvent: () => void loadData(),
  });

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
