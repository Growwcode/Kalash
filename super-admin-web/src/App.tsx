import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  CreditCard,
  Flag,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Receipt,
  ScrollText,
  Settings,
  Users,
} from 'lucide-react';
import { AppShell, LoginView, useAuth, usePanelRoute, useToast } from './core/ui';
import { hasPermission, PERMISSIONS } from './core/permissions';
import type {
  AnnouncementDto,
  AuditLogDto,
  FeatureFlagDto,
  PlatformInvoiceDto,
  PlatformOverviewDto,
  SubscriptionDto,
  SubscriptionPlanDto,
  SupportTicketDto,
  TenantDto,
} from './core/contracts';
import { OverviewPage } from './pages/OverviewPage';
import { TenantsPage } from './pages/TenantsPage';
import { PlansPage } from './pages/PlansPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { PlatformUsersPage, type PlatformUserSummary } from './pages/PlatformUsersPage';
import { FeatureFlagsPage } from './pages/FeatureFlagsPage';
import { SupportTicketsPage } from './pages/SupportTicketsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SystemHealthPage } from './pages/SystemHealthPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { PlatformSettingsPage } from './pages/PlatformSettingsPage';

const ROUTES = [
  'overview',
  'tenants',
  'plans',
  'invoices',
  'users',
  'flags',
  'support',
  'announcements',
  'analytics',
  'health',
  'audit',
  'settings',
] as const;

type SuperAdminRoute = (typeof ROUTES)[number];

const NAV: { id: SuperAdminRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard size={16} /> },
  { id: 'tenants', label: 'Tenants / Businesses', icon: <Building2 size={16} /> },
  { id: 'plans', label: 'Plans & Subscriptions', icon: <CreditCard size={16} /> },
  { id: 'invoices', label: 'Payments & Invoices', icon: <Receipt size={16} /> },
  { id: 'users', label: 'Platform Users', icon: <Users size={16} /> },
  { id: 'flags', label: 'Feature Flags', icon: <Flag size={16} /> },
  { id: 'support', label: 'Support Tickets', icon: <LifeBuoy size={16} /> },
  { id: 'announcements', label: 'Announcements', icon: <Megaphone size={16} /> },
  { id: 'analytics', label: 'Platform Analytics', icon: <BarChart3 size={16} /> },
  { id: 'health', label: 'System Health', icon: <Activity size={16} /> },
  { id: 'audit', label: 'Audit Logs', icon: <ScrollText size={16} /> },
  { id: 'settings', label: 'Platform Settings', icon: <Settings size={16} /> },
];

export default function App() {
  const { api, user, loading } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'overview');

  const [overview, setOverview] = useState<PlatformOverviewDto | null>(null);
  const [tenants, setTenants] = useState<TenantDto[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionDto[]>([]);
  const [invoices, setInvoices] = useState<PlatformInvoiceDto[]>([]);
  const [platformUsers, setPlatformUsers] = useState<PlatformUserSummary[]>([]);
  const [flags, setFlags] = useState<FeatureFlagDto[]>([]);
  const [tickets, setTickets] = useState<SupportTicketDto[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoadError(null);
    const core = await Promise.allSettled([
      api.get<PlatformOverviewDto>('/api/v1/platform/overview'),
      api.get<TenantDto[]>(`/api/v1/platform/tenants?status=${encodeURIComponent(statusFilter)}&region=${encodeURIComponent(regionFilter)}`),
      api.get<SubscriptionPlanDto[]>('/api/v1/platform/plans'),
      api.get<FeatureFlagDto[]>('/api/v1/platform/feature-flags'),
      api.get<AnnouncementDto[]>('/api/v1/platform/announcements'),
      api.get<Record<string, unknown>>('/api/v1/platform/health'),
      api.get<PlatformUserSummary[]>('/api/v1/platform/users'),
    ]);

    const errors: string[] = [];
    const pick = <T,>(r: PromiseSettledResult<unknown>, apply: (v: T) => void) => {
      if (r.status === 'fulfilled') apply(r.value as T);
      else errors.push(r.reason instanceof Error ? r.reason.message : 'Request failed');
    };

    pick<PlatformOverviewDto>(core[0], setOverview);
    pick<TenantDto[]>(core[1], setTenants);
    pick<SubscriptionPlanDto[]>(core[2], setPlans);
    pick<FeatureFlagDto[]>(core[3], setFlags);
    pick<AnnouncementDto[]>(core[4], setAnnouncements);
    pick<Record<string, unknown>>(core[5], setHealth);
    pick<PlatformUserSummary[]>(core[6], setPlatformUsers);

    const optionalCalls: Promise<void>[] = [];
    if (hasPermission(user.permissions, PERMISSIONS.PLATFORM_SUBSCRIPTIONS_READ)) {
      optionalCalls.push(
        api.get<SubscriptionDto[]>('/api/v1/platform/subscriptions').then(setSubscriptions),
        api.get<PlatformInvoiceDto[]>('/api/v1/platform/invoices').then(setInvoices),
      );
    }
    if (hasPermission(user.permissions, PERMISSIONS.PLATFORM_SUPPORT_MANAGE)) {
      optionalCalls.push(api.get<SupportTicketDto[]>('/api/v1/platform/support-tickets').then(setTickets));
    }
    if (hasPermission(user.permissions, PERMISSIONS.PLATFORM_AUDIT_READ)) {
      optionalCalls.push(api.get<AuditLogDto[]>('/api/v1/platform/audit-logs').then(setAuditLogs));
    }
    const extra = await Promise.allSettled(optionalCalls);
    for (const e of extra) {
      if (e.status === 'rejected') {
        errors.push(e.reason instanceof Error ? e.reason.message : 'Request failed');
      }
    }
    if (errors.length > 0) {
      setLoadError(`${errors.length} platform endpoint(s) failed (${errors[0]})`);
    }
  }, [api, regionFilter, statusFilter, user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (loading) return <div style={{ padding: 40 }}>Loading Super Admin console...</div>;
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Super Admin"
        panelDescription="Platform Owner Governance & SaaS Operations (/platform)"
        demoAccounts={[
          { label: 'Platform Owner', email: 'superadmin@kalas.io', password: 'Password123!' },
          { label: 'Platform Support', email: 'support@kalas.io', password: 'Password123!' },
        ]}
      />
    );
  }

  return (
    <AppShell
      brandTitle="Kalas Platform"
      brandSubtitle="Super Admin Console"
      navItems={NAV.map((n) => ({
        ...n,
        badge: n.id === 'support' ? tickets.filter((t) => t.status === 'OPEN').length : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as SuperAdminRoute)}
      showBranchSelector={false}
    >
      {loadError && (
        <div className="k-banner k-banner-warning">
          <span><strong>Warning:</strong> {loadError}</span>
          <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={() => void loadAll()}>
            Retry
          </button>
        </div>
      )}
      {section === 'overview' && (
        <OverviewPage overview={overview} tenants={tenants} auditLogs={auditLogs} onRefresh={loadAll} />
      )}
      {section === 'tenants' && (
        <TenantsPage
          api={api}
          permissions={user.permissions}
          tenants={tenants}
          plans={plans}
          statusFilter={statusFilter}
          regionFilter={regionFilter}
          onStatusFilterChange={setStatusFilter}
          onRegionFilterChange={setRegionFilter}
          onReload={loadAll}
          pushToast={pushToast}
        />
      )}
      {section === 'plans' && (
        <PlansPage
          api={api}
          permissions={user.permissions}
          plans={plans}
          subscriptions={subscriptions}
          onReload={loadAll}
          pushToast={pushToast}
        />
      )}
      {section === 'invoices' && <InvoicesPage invoices={invoices} />}
      {section === 'users' && (
        <PlatformUsersPage
          api={api}
          platformUsers={platformUsers}
          onReload={loadAll}
          pushToast={pushToast}
        />
      )}
      {section === 'flags' && (
        <FeatureFlagsPage api={api} flags={flags} onReload={loadAll} pushToast={pushToast} />
      )}
      {section === 'support' && (
        <SupportTicketsPage
          api={api}
          tickets={tickets}
          tenants={tenants}
          onReload={loadAll}
          pushToast={pushToast}
        />
      )}
      {section === 'announcements' && (
        <AnnouncementsPage
          api={api}
          announcements={announcements}
          onReload={loadAll}
          pushToast={pushToast}
        />
      )}
      {section === 'analytics' && <AnalyticsPage tenants={tenants} />}
      {section === 'health' && <SystemHealthPage health={health} />}
      {section === 'audit' && <AuditLogsPage auditLogs={auditLogs} />}
      {section === 'settings' && <PlatformSettingsPage />}
    </AppShell>
  );
}
