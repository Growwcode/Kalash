import { useMemo } from 'react';
import { PageHeader, StatCard } from '../core/ui';
import type { TenantDto } from '../core/contracts';

export function AnalyticsPage({ tenants }: { tenants: TenantDto[] }) {
  const tenantCategories = useMemo(() => {
    const counts: Record<string, number> = {};
    tenants.forEach((t) => { counts[t.category] = (counts[t.category] ?? 0) + 1; });
    return Object.entries(counts);
  }, [tenants]);

  return (
    <>
      <PageHeader title="Platform Analytics" subtitle="Tenant distribution and subscription posture." />
      <div className="k-grid k-grid-3">
        {tenantCategories.map(([cat, count]) => (
          <StatCard key={cat} label={cat} value={count} hint="Registered tenant accounts" />
        ))}
      </div>
    </>
  );
}
