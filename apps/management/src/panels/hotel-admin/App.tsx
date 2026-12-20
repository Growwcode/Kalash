import { useCallback, useEffect, useState } from 'react';
import {
  Building,
  ClipboardList,
  FileBarChart,
  Flame,
  Grid,
  HeartHandshake,
  IndianRupee,
  LayoutDashboard,
  Package,
  Plug,
  Receipt,
  ScrollText,
  Settings,
  Truck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { AppShell, LoginView, type NavSectionItem, useAuth, usePanelRoute, useRealtimeBranch, useToast } from '../../core/ui';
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
  PurchaseOrderDto,
  RecipeDto,
  RefundRecordDto,
  StaffMemberDto,
  StaffShiftLogDto,
  StockMovementDto,
  SupplierDto,
  SyncEventDto,
  SyncStatusDto,
  WaiterCallDto,
  ZReportDto,
} from '../../core/contracts';
import { DashboardPage } from './pages/DashboardPage';
import { BranchesPage } from './pages/BranchesPage';
import { StaffManagementPage } from './pages/StaffManagementPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { TablesFloorsPage } from './pages/TablesFloorsPage';
import { OrdersFeedPage } from './pages/OrdersFeedPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { BillingPage } from './pages/BillingPage';
import { InventoryPage } from './pages/InventoryPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { FinancePage } from './pages/FinancePage';
import { CustomersCrmPage } from './pages/CustomersCrmPage';
import { ReportsPage } from './pages/ReportsPage';
import { IntegrationsSyncPage } from './pages/IntegrationsSyncPage';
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
  'suppliers',
  'staff',
  'finance',
  'reports',
  'customers',
  'branches',
  'settings',
  'integrations',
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
  { id: 'inventory', label: 'Inventory & Recipes', group: 'Menu, Stock & Team', icon: <Package size={16} /> },
  { id: 'suppliers', label: 'Suppliers & PO', group: 'Menu, Stock & Team', icon: <Truck size={16} /> },
  { id: 'staff', label: 'Staff & Duty', group: 'Menu, Stock & Team', icon: <Users size={16} /> },

  { id: 'finance', label: 'Accounting', group: 'Money, Guests & Setup', icon: <IndianRupee size={16} /> },
  { id: 'reports', label: 'Reports', group: 'Money, Guests & Setup', icon: <FileBarChart size={16} /> },
  { id: 'customers', label: 'Guests & Feedback', group: 'Money, Guests & Setup', icon: <HeartHandshake size={16} /> },
  { id: 'branches', label: 'Outlets / Branches', group: 'Money, Guests & Setup', icon: <Building size={16} /> },
  { id: 'settings', label: 'Tax & Receipt Setup', group: 'Money, Guests & Setup', icon: <Settings size={16} /> },
  { id: 'integrations', label: 'Sync & API', group: 'Money, Guests & Setup', icon: <Plug size={16} /> },
  { id: 'audit', label: 'Audit Logs', group: 'Money, Guests & Setup', icon: <ScrollText size={16} /> },
];

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, branches, activeBranchId, accessToken, refreshProfile } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'dashboard');
  const [branchScopeAll, setBranchScopeAll] = useState(false);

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
  const [refunds, setRefunds] = useState<RefundRecordDto[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestDto[]>([]);
  const [ingredients, setIngredients] = useState<IngredientDto[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovementDto[]>([]);
  const [recipes, setRecipes] = useState<RecipeDto[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [pos, setPos] = useState<PurchaseOrderDto[]>([]);
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [cashShifts, setCashShifts] = useState<CashShiftDto[]>([]);
  const [finance, setFinance] = useState<Record<string, unknown> | null>(null);
  const [customers, setCustomers] = useState<CustomerProfileDto[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackDto[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatusDto | null>(null);
  const [syncEvents, setSyncEvents] = useState<SyncEventDto[]>([]);
  const [coupons, setCoupons] = useState<PromoCouponDto[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRecordDto[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffShiftLogDto[]>([]);
  const [zReport, setZReport] = useState<ZReportDto | null>(null);
  const [dayCloses, setDayCloses] = useState<DayCloseRecordDto[]>([]);
  const [gstr1, setGstr1] = useState<Gstr1SummaryDto | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const bQuery = activeBranchId && !branchScopeAll ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
  const scopedQuery =
    activeBranchId && !branchScopeAll
      ? `?branchId=${encodeURIComponent(activeBranchId)}`
      : '?allBranches=true';

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    setDataLoading(true);
    setLoadError(null);
    const results = await Promise.allSettled([
      api.get<Record<string, unknown>>(`/api/v1/business/dashboard${bQuery}`),
      api.get<HotelSettingsDto>('/api/v1/business/settings'),
      api.get<StaffMemberDto[]>(`/api/v1/staff${bQuery}`),
      api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
      api.get<MenuItemDto[]>('/api/v1/menu/items'),
      api.get<FloorSectionDto[]>(`/api/v1/tables/sections${scopedQuery}`),
      api.get<DiningTableDto[]>(`/api/v1/tables${scopedQuery}`),
      api.get<OrderDto[]>(`/api/v1/orders${scopedQuery}`),
      api.get<InvoiceDto[]>(`/api/v1/bills${scopedQuery}`),
      api.get<PaymentDto[]>(`/api/v1/payments${scopedQuery}`),
      api.get<ApprovalRequestDto[]>(`/api/v1/approvals${scopedQuery}`),
      api.get<IngredientDto[]>(`/api/v1/inventory/summary${scopedQuery}`),
      api.get<SupplierDto[]>('/api/v1/suppliers'),
      api.get<PurchaseOrderDto[]>(`/api/v1/purchases${scopedQuery}`),
      api.get<ExpenseDto[]>(`/api/v1/expenses${scopedQuery}`),
      api.get<Record<string, unknown>>(`/api/v1/finance/summary${bQuery}`),
      api.get<CustomerProfileDto[]>('/api/v1/customers'),
      api.get<AuditLogDto[]>(`/api/v1/business/audit-logs${bQuery}`),
      api.get<SyncStatusDto>('/api/v1/sync/status'),
      api.get<StockMovementDto[]>(`/api/v1/inventory/movements${scopedQuery}`),
      api.get<RecipeDto[]>('/api/v1/inventory/recipes'),
      api.get<CashShiftDto[]>(`/api/v1/cash-shifts${scopedQuery}`),
      api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets${scopedQuery}`),
      api.get<RefundRecordDto[]>(`/api/v1/refunds${scopedQuery}`),
      api.get<KitchenStationDto[]>(`/api/v1/kitchen/stations?branchId=${encodeURIComponent(activeBranchId)}`),
      api.get<FeedbackDto[]>(`/api/v1/feedback${scopedQuery}`),
      api.get<SyncEventDto[]>('/api/v1/sync/events'),
      api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${encodeURIComponent(activeBranchId)}`),
      api.get<PromoCouponDto[]>('/api/v1/business/coupons'),
      api.get<CampaignRecordDto[]>('/api/v1/business/campaigns'),
      api.get<StaffShiftLogDto[]>(`/api/v1/staff/shifts${bQuery}`),
      api.get<ZReportDto>(`/api/v1/reports/z-report${bQuery}`),
      api.get<DayCloseRecordDto[]>(`/api/v1/reports/day-closes${bQuery}`),
      api.get<Gstr1SummaryDto>(`/api/v1/reports/gstr1${bQuery}`),
    ]);

    const errors: string[] = [];
    const pick = <T,>(idx: number, apply: (val: T) => void) => {
      const r = results[idx];
      if (r.status === 'fulfilled') {
        apply(r.value as T);
      } else {
        const msg = r.reason instanceof Error ? r.reason.message : 'Request failed';
        errors.push(msg);
      }
    };

    pick<Record<string, unknown>>(0, setDashboard);
    pick<HotelSettingsDto>(1, setSettings);
    pick<StaffMemberDto[]>(2, setStaff);
    pick<MenuCategoryDto[]>(3, setCategories);
    pick<MenuItemDto[]>(4, setMenuItems);
    pick<FloorSectionDto[]>(5, setSections);
    pick<DiningTableDto[]>(6, setTables);
    pick<OrderDto[]>(7, setOrders);
    pick<InvoiceDto[]>(8, setInvoices);
    pick<PaymentDto[]>(9, setPayments);
    pick<ApprovalRequestDto[]>(10, setApprovals);
    pick<IngredientDto[]>(11, setIngredients);
    pick<SupplierDto[]>(12, setSuppliers);
    pick<PurchaseOrderDto[]>(13, setPos);
    pick<ExpenseDto[]>(14, setExpenses);
    pick<Record<string, unknown>>(15, setFinance);
    pick<CustomerProfileDto[]>(16, setCustomers);
    pick<AuditLogDto[]>(17, setAuditLogs);
    pick<SyncStatusDto>(18, setSyncStatus);
    pick<StockMovementDto[]>(19, setStockMovements);
    pick<RecipeDto[]>(20, setRecipes);
    pick<CashShiftDto[]>(21, setCashShifts);
    pick<KitchenTicketDto[]>(22, setTickets);
    pick<RefundRecordDto[]>(23, setRefunds);
    pick<KitchenStationDto[]>(24, setStations);
    pick<FeedbackDto[]>(25, setFeedbacks);
    pick<SyncEventDto[]>(26, setSyncEvents);
    pick<WaiterCallDto[]>(27, setWaiterCalls);
    pick<PromoCouponDto[]>(28, setCoupons);
    pick<CampaignRecordDto[]>(29, setCampaigns);
    pick<StaffShiftLogDto[]>(30, setStaffShifts);
    pick<ZReportDto>(31, setZReport);
    pick<DayCloseRecordDto[]>(32, setDayCloses);
    pick<Gstr1SummaryDto>(33, setGstr1);

    if (errors.length > 0) {
      setLoadError(`${errors.length} data feed(s) failed (${errors[0]})`);
    }
    setDataLoading(false);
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

  if (loading) return <div style={{ padding: 40 }}>Loading Owner Console...</div>;
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Hotel Admin"
        panelDescription="Business Owner Management Console (/owner)"
        demoAccounts={[
          { label: 'Saffron Heritage Owner', email: 'owner@saffron.io', password: 'Password123!' },
          { label: 'Coastal Spice Owner (Tenant 2)', email: 'owner@coastal.io', password: 'Password123!' },
        ]}
      />
    );
  }

  const pendingApprovalCount = approvals.filter((a) => a.status === 'PENDING').length;
  const awaitingOrderCount = orders.filter((o) => o.status === 'PENDING_WAITER').length;
  const openWaiterCallCount = waiterCalls.filter((w) => w.status === 'OPEN').length;
  const openFeedbackCount = feedbacks.filter((f) => f.status === 'OPEN').length;
  const lowStockCount = ingredients.filter((i) => i.lowStock).length;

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
              : n.id === 'inventory'
                ? lowStockCount
                : n.id === 'customers'
                  ? openFeedbackCount
                  : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as HotelAdminRoute)}
      wsConnected={connected}
      topbarExtra={
        <div className="k-row" style={{ gap: 10 }}>
          {panelSwitcher}
          <label className="k-row" style={{ fontSize: 12.5, cursor: 'pointer', gap: 6 }}>
            <input type="checkbox" checked={branchScopeAll} onChange={(e) => setBranchScopeAll(e.target.checked)} />
            All Branches
          </label>
        </div>
      }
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
          branchScopeAll={branchScopeAll}
          approvals={approvals}
          branches={branches}
          ingredients={ingredients}
          tickets={tickets}
          cashShifts={cashShifts}
          pos={pos}
          syncStatus={syncStatus}
          dataLoading={dataLoading}
          loadError={loadError}
          onNavigate={(r) => setSection(r as HotelAdminRoute)}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'branches' && (
        <BranchesPage
          api={api}
          branches={branches}
          refreshProfile={refreshProfile}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'staff' && (
        <StaffManagementPage
          api={api}
          staff={staff}
          staffShifts={staffShifts}
          branches={branches}
          activeBranchId={activeBranchId}
          settings={settings}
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
          refunds={refunds}
          approvals={approvals}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'inventory' && (
        <InventoryPage
          api={api}
          activeBranchId={activeBranchId}
          branches={branches}
          ingredients={ingredients}
          movements={stockMovements}
          recipes={recipes}
          menuItems={menuItems}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'suppliers' && (
        <SuppliersPage
          api={api}
          activeBranchId={activeBranchId}
          pos={pos}
          suppliers={suppliers}
          ingredients={ingredients}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'finance' && (
        <FinancePage
          api={api}
          activeBranchId={activeBranchId}
          branchScopeAll={branchScopeAll}
          finance={finance}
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
      {section === 'integrations' && (
        <IntegrationsSyncPage
          api={api}
          syncStatus={syncStatus}
          syncEvents={syncEvents}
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
