import { PageHeader } from '../core/ui';
import type { AuditLogDto } from '../core/contracts';

export function AuditLogsPage({ auditLogs }: { auditLogs: AuditLogDto[] }) {
  return (
    <>
      <PageHeader title="Platform Audit Logs" subtitle="Immutable trail of tenant lifecycle, plans, feature flags, and support consent events." />
      <div className="k-table-wrap">
        <table className="k-table">
          <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Resource</th><th>Reason</th></tr></thead>
          <tbody>
            {auditLogs.map((log) => (
              <tr key={log.id}>
                <td className="k-muted">{new Date(log.createdAt).toLocaleString()}</td>
                <td><strong>{log.action}</strong></td>
                <td>{log.actorEmail} ({log.actorRole})</td>
                <td className="k-mono">{log.resourceType}:{log.resourceId.slice(0, 8)}</td>
                <td>{log.reason ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
