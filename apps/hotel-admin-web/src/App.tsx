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
import { AppShell, LoginView, useAuth, usePanelRoute, useRealtimeBranch, useToast } from './core/ui';
import type {
  ApprovalRequestDto,
  AuditLogDto,
  CashShiftDto,
  CustomerProfileDto,
  DiningTableDto,
  ExpenseDto,
  FloorSectionDto,
  HotelSettingsDto,
  IngredientDto,
  InvoiceDto,
  KitchenTicketDto,
  MenuCategoryDto,
  MenuItemDto,
  OrderDto,
  PaymentDto,
  PurchaseOrderDto,
  RecipeDto,
  StaffMemberDto,
  StockMovementDto,
  SupplierDto,
  SyncStatusDto,
} from './core/contracts';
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
  'billing',
  'tables',
  'menu',
  'inventory',
  'customers',
  'finance',
  'reports',
  'settings',
  'staff',
  'suppliers',
  'branches',
  'orders',
  'kitchen',
  'integrations',
  'audit',
] as const;

type HotelAdminRoute = (typeof ROUTES)[number];

const NAV: { id: HotelAdminRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={16} /> },
  { id: 'billing', label: 'Orders & Billing', icon: <Receipt size={16} /> },
  { id: 'tables', label: 'Tables & Areas', icon: <Grid size={16} /> },
  { id: 'menu', label: 'Menu Management', icon: <UtensilsCrossed size={16} /> },
  { id: 'inventory', label: 'Inventory', icon: <Package size={16} /> },
  { id: 'customers', label: 'CRM & Loyalty', icon: <HeartHandshake size={16} /> },
  { id: 'finance', label: 'Accounting', icon: <IndianRupee size={16} /> },
  { id: 'reports', label: 'Reports', icon: <FileBarChart size={16} /> },
  { id: 'settings', label: 'Configuration', icon: <Settings size={16} /> },
  { id: 'staff', label: 'User Management', icon: <Users size={16} /> },
  { id: 'suppliers', label: 'Suppliers & PO', icon: <Truck size={16} /> },
  { id: 'branches', label: 'Outlets / Branches', icon: <Building size={16} /> },
  { id: 'orders', label: 'Live Order Feed', icon: <ClipboardList size={16} /> },
  { id: 'kitchen', label: 'Kitchen Status', icon: <Flame size={16} /> },
  { id: 'integrations', label: 'Marketplace & Sync', icon: <Plug size={16} /> },
  { id: 'audit', label: 'Audit Logs', icon: <ScrollText size={16} /> },
];

export default function App() {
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
  const [invoices, setInvoices] = useState<InvoiceDto[]>([]);
  const [payments, setPayments] = useState<PaymentDto[]>([]);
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
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatusDto | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const bQuery = activeBranchId && !branchScopeAll ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
  const scopedQuery = activeBranchId && !branchScopeAll ? `?branchId=${encodeURIComponent(activeBranchId)}` : '?allBranches=true';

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
      api.get<FloorSectionDto[]>(`/api/v1/tables/sections?branchId=${activeBranchId}`),
      api.get<DiningTableDto[]>(`/api/v1/tables?branchId=${activeBranchId}`),
      api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`),
      api.get<InvoiceDto[]>(`/api/v1/bills?branchId=${activeBranchId}`),
      api.get<PaymentDto[]>(`/api/v1/payments?branchId=${activeBranchId}`),
      api.get<ApprovalRequestDto[]>(`/api/v1/approvals?branchId=${activeBranchId}`),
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
      api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`),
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

  return (
    <AppShell
      brandTitle={settings?.businessName ?? 'Kalas Business'}
      brandSubtitle="Hotel Admin (/owner)"
      navItems={NAV.map((n) => ({
        ...n,
        badge: n.id === 'billing' ? approvals.filter((a) => a.status === 'PENDING').length : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as HotelAdminRoute)}
      wsConnected={connected}
      topbarExtra={
        <label className="k-row" style={{ fontSize: 12.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={branchScopeAll} onChange={(e) => setBranchScopeAll(e.target.checked)} />
          All Branches
        </label>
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
          orders={orders}
          payments={payments}
          expenses={expenses}
          tables={tables}
          branchScopeAll={branchScopeAll}
          approvals={approvals}
          branches={branches}
          ingredients={ingredients}
          dataLoading={dataLoading}
          loadError={loadError}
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
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'orders' && (
        <OrdersFeedPage api={api} orders={orders} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'kitchen' && (
        <KitchenStatusPage api={api} tickets={tickets} onReload={loadData} pushToast={pushToast} />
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
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'customers' && <CustomersCrmPage customers={customers} />}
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
        />
      )}
      {section === 'integrations' && <IntegrationsSyncPage syncStatus={syncStatus} />}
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
