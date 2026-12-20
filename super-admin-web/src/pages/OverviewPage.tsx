import { EmptyState, PageHeader, StatCard, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { AuditLogDto, PlatformOverviewDto, TenantDto } from '../core/contracts';

export function OverviewPage({
  overview,
  tenants,
  auditLogs,
  onRefresh,
}: {
  overview: PlatformOverviewDto | null;
  tenants: TenantDto[];
  auditLogs: AuditLogDto[];
  onRefresh: () => Promise<void>;
}) {
  if (!overview) {
    return (
      <>
        <PageHeader title="Platform Overview" subtitle="Cross-tenant health, SaaS subscriptions, and support backlog." />
        <EmptyState
          title="Loading or unable to fetch platform metrics"
          description="Verify platform backend connectivity and click Refresh."
          action={<button type="button" className="k-btn k-btn-primary" onClick={() => void onRefresh()}>Refresh</button>}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Platform Overview"
        subtitle="Cross-tenant health, SaaS subscriptions, and support backlog. Estimated MRR and finalized gateway revenue are tracked separately."
        actions={
          <button type="button" className="k-btn k-btn-primary" onClick={() => void onRefresh()}>
            Refresh Metrics
          </button>
        }
      />
      <div className="k-grid k-grid-4" style={{ marginBottom: 20 }}>
        <StatCard label="Total Tenants" value={overview.totalTenants} hint={`${overview.activeTenants} active · ${overview.trialTenants} trial`} />
        <StatCard label="Suspended Tenants" value={overview.suspendedTenants} tone={overview.suspendedTenants > 0 ? 'danger' : 'neutral'} hint="Operational data preserved" />
        <StatCard label="Estimated MRR" value={formatMoneyMinor(overview.estimatedMrrMinor, overview.currency)} tone="info" hint="Estimated from active plan schedules" />
        <StatCard label="Finalized Revenue" value={formatMoneyMinor(overview.finalizedRevenueMinor, overview.currency)} tone="success" hint="Finalized settled platform invoices" />
        <StatCard label="Active Subscriptions" value={overview.activeSubscriptions} hint={`${overview.renewalsDueSoon} renewals due in 14d`} />
        <StatCard label="Failed Payments" value={overview.failedPaymentsCount} tone={overview.failedPaymentsCount > 0 ? 'danger' : 'neutral'} />
        <StatCard label="Open Support Backlog" value={overview.openSupportTickets} tone={overview.openSupportTickets > 0 ? 'warning' : 'success'} />
        <StatCard label="Service Health" value={overview.serviceHealthStatus} tone="success" />
      </div>

      <div className="k-grid k-grid-2">
        <div className="k-card">
          <h3 className="k-card-title">Recent Tenants</h3>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th>Business</th><th>Plan</th><th>Region</th><th>Status</th></tr></thead>
              <tbody>
                {tenants.slice(0, 6).map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.name}</strong><div className="k-muted">{t.ownerEmail}</div></td>
                    <td>{t.planName}</td>
                    <td>{t.region}</td>
                    <td><StatusBadge status={t.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="k-card">
          <h3 className="k-card-title">Latest Governance Audit Trail</h3>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th>Action</th><th>Actor</th><th>Resource</th></tr></thead>
              <tbody>
                {auditLogs.slice(0, 6).map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.action}</strong><div className="k-muted">{a.reason}</div></td>
                    <td>{a.actorEmail}</td>
                    <td className="k-mono">{a.resourceType}</td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr><td colSpan={3} className="k-muted">No audit events recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
