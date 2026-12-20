import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '../../../core/ui';
import type { AuditLogDto } from '../../../core/contracts';

export function ActivityLogPage({ audits }: { audits: AuditLogDto[] }) {
  const [search, setSearch] = useState('');
  const [resourceFilter, setResourceFilter] = useState('ALL');

  const resourceTypes = useMemo(() => {
    const set = new Set<string>();
    for (const a of audits) if (a.resourceType) set.add(a.resourceType);
    return ['ALL', ...Array.from(set)];
  }, [audits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audits.filter((a) => {
      if (resourceFilter !== 'ALL' && a.resourceType !== resourceFilter) return false;
      if (!q) return true;
      return (
        a.action.toLowerCase().includes(q) ||
        a.actorEmail.toLowerCase().includes(q) ||
        (a.reason ?? '').toLowerCase().includes(q) ||
        a.resourceType.toLowerCase().includes(q)
      );
    });
  }, [audits, resourceFilter, search]);

  return (
    <>
      <PageHeader title="Branch Activity & Audit Log" subtitle="Immutable operational trail of orders, tables, stock adjustments, expenses, and approvals." />

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            {resourceTypes.map((rt) => (
              <button
                key={rt}
                type="button"
                className={`k-btn k-btn-sm ${resourceFilter === rt ? 'k-btn-primary' : ''}`}
                onClick={() => setResourceFilter(rt)}
              >
                {rt === 'ALL' ? `All (${audits.length})` : rt}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', width: 250 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search actor, action, reason..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No matching activity logs" description="Actions performed across branch operations appear here chronologically." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Time</th><th>Action</th><th>Entity</th><th>Actor</th><th>Reason</th><th>Change</th></tr>
              </thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.id}>
                    <td className="k-muted">{new Date(a.createdAt).toLocaleString()}</td>
                    <td><strong>{a.action.replace(/_/g, ' ')}</strong></td>
                    <td><StatusBadge status={a.resourceType} /></td>
                    <td>
                      <div>{a.actorEmail}</div>
                      <div className="k-muted" style={{ fontSize: 11 }}>{a.actorRole}</div>
                    </td>
                    <td className="k-muted">{a.reason ?? '-'}</td>
                    <td className="k-mono" style={{ fontSize: 11.5 }}>
                      {a.oldValue !== undefined && a.oldValue !== null ? `${String(a.oldValue)} → ` : ''}
                      {a.newValue !== undefined && a.newValue !== null ? String(a.newValue) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
