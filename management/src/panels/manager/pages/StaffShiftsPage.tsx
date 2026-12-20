import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import type { StaffMemberDto } from '../../../core/contracts';

export function StaffShiftsPage({
  api,
  staff,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  staff: StaffMemberDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const onDutyCount = useMemo(() => staff.filter((s) => s.onDuty).length, [staff]);
  const waitersOnDuty = useMemo(() => staff.filter((s) => s.role === 'WAITER' && s.onDuty).length, [staff]);
  const cashiersKitchenOnDuty = useMemo(
    () => staff.filter((s) => ['CASHIER', 'KITCHEN_STAFF'].includes(s.role) && s.onDuty).length,
    [staff]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q)
      );
    });
  }, [staff, roleFilter, search]);

  return (
    <>
      <PageHeader title="Staff Attendance & Shifts" subtitle="Monitor live shift duty roster and toggle floor/kitchen availability." />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Branch Staff" value={staff.length} />
        <StatCard label="On Duty Now" value={onDutyCount} tone="success" hint={`${staff.length - onDutyCount} Off Duty`} />
        <StatCard label="Waiters On Duty" value={waitersOnDuty} tone="info" />
        <StatCard label="Cashiers & Kitchen" value={cashiersKitchenOnDuty} />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            {['ALL', 'WAITER', 'CASHIER', 'KITCHEN_STAFF', 'HOTEL_MANAGER'].map((r) => (
              <button
                key={r}
                type="button"
                className={`k-btn k-btn-sm ${roleFilter === r ? 'k-btn-primary' : ''}`}
                onClick={() => setRoleFilter(r)}
              >
                {r === 'ALL' ? 'All Roles' : r.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', width: 220 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search staff name/email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No matching staff" description="Staff assigned to this branch by Hotel Admin appear here." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Staff Member</th><th>Role</th><th>Contact</th><th>Discount Limit</th><th>On Duty</th><th>Status</th><th>Shift Control</th></tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr key={s.id}>
                    <td><strong>{s.fullName}</strong><div className="k-muted">{s.email}</div></td>
                    <td><span className="k-badge k-badge-neutral">{s.role.replace(/_/g, ' ')}</span></td>
                    <td className="k-muted">{s.phone || '-'}</td>
                    <td>{s.maxDiscountPercent ?? 0}%</td>
                    <td><StatusBadge status={s.onDuty ? 'OPEN' : 'CLOSED'} /></td>
                    <td><StatusBadge status={s.status} /></td>
                    <td>
                      {s.role !== 'HOTEL_ADMIN' && (
                        <button
                          type="button"
                          className={`k-btn k-btn-sm ${s.onDuty ? '' : 'k-btn-primary'}`}
                          disabled={busyId === s.id}
                          onClick={async () => {
                            setBusyId(s.id);
                            try {
                              await api.patch(`/api/v1/staff/${s.id}/duty`, { onDuty: !s.onDuty });
                              pushToast(`${s.fullName} marked ${!s.onDuty ? 'On Duty' : 'Off Duty'}`, 'success');
                              await onReload();
                            } catch (err) {
                              pushToast(err instanceof Error ? err.message : 'Unable to update duty status', 'error');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                        >
                          {s.onDuty ? 'Mark Off Duty' : 'Mark On Duty'}
                        </button>
                      )}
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
