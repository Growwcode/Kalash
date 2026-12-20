import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { EmptyState, PageHeader, StatusBadge } from '../../../core/ui';
import type { AuditLogDto } from '../../../core/contracts';

const PAGE_SIZE = 25;

export function AuditLogsPage({ auditLogs }: { auditLogs: AuditLogDto[] }) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const actions = useMemo(() => Array.from(new Set(auditLogs.map((a) => a.action).filter(Boolean))).sort(), [auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((a) => {
      if (actionFilter !== 'ALL' && a.action !== actionFilter) return false;
      if (!q) return true;
      return (
        a.action.toLowerCase().includes(q) ||
        a.actorEmail.toLowerCase().includes(q) ||
        (a.reason ?? '').toLowerCase().includes(q) ||
        (a.resourceType ?? '').toLowerCase().includes(q)
      );
    });
  }, [auditLogs, actionFilter, search]);

  const visible = filtered.slice(0, limit);

  const exportCsv = () => {
    const headers = ['Timestamp,Action,ActorEmail,Role,ResourceType,ResourceId,Reason'];
    const rows = filtered.map((a) =>
      [
        a.createdAt,
        a.action,
        a.actorEmail,
        a.actorRole,
        a.resourceType,
        a.resourceId,
        `"${(a.reason ?? '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kalas-audit-logs.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        title="Audit & Activity Trail"
        subtitle="Immutable compliance log of all tax, menu, table, staff, stock, and financial updates."
        actions={
          <button type="button" className="k-btn" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download size={14} /> Export CSV
          </button>
        }
      />

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div className="k-between" style={{ gap: 10 }}>
          <div className="k-row" style={{ flex: 1, gap: 8 }}>
            <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 340 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
              <input
                className="k-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search action, staff email, reason..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setLimit(PAGE_SIZE);
                }}
              />
            </div>
            <select
              className="k-select"
              style={{ width: 'auto', minWidth: 190 }}
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setLimit(PAGE_SIZE);
              }}
            >
              <option value="ALL">All Actions ({auditLogs.length})</option>
              {actions.map((act) => (
                <option key={act} value={act}>{act.replace(/_/g, ' ')}</option>
              ))}
            </select>
          </div>
          <span className="k-muted">Showing {visible.length} of {filtered.length}</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No audit events match filter" description="Changes made across the hotel console are logged here automatically." />
      ) : (
        <>
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Action</th>
                  <th>Actor</th>
                  <th>Resource</th>
                  <th>Reason / Details</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((a) => (
                  <tr key={a.id}>
                    <td className="k-muted">{new Date(a.createdAt).toLocaleString()}</td>
                    <td><StatusBadge status="INFO" label={a.action.replace(/_/g, ' ')} /></td>
                    <td>
                      <strong>{a.actorEmail}</strong>
                      <div className="k-muted">{a.actorRole}</div>
                    </td>
                    <td>
                      <span>{a.resourceType}</span>
                      <div className="k-mono k-muted">{a.resourceId.slice(0, 10)}</div>
                    </td>
                    <td>{a.reason ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length < filtered.length && (
            <div style={{ textAlign: 'center', marginTop: 14 }}>
              <button type="button" className="k-btn" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                Load More ({filtered.length - visible.length} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}
