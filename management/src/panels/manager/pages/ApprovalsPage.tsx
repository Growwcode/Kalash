import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { ApprovalRequestDto } from '../../../core/contracts';

export function ApprovalsPage({
  api,
  approvals,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  approvals: ApprovalRequestDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [search, setSearch] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pendingCount = useMemo(() => approvals.filter((a) => a.status === 'PENDING').length, [approvals]);
  const approvedCount = useMemo(() => approvals.filter((a) => a.status === 'APPROVED').length, [approvals]);
  const rejectedCount = useMemo(() => approvals.filter((a) => a.status === 'REJECTED').length, [approvals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvals.filter((ap) => {
      if (statusFilter !== 'ALL' && ap.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ap.targetLabel.toLowerCase().includes(q) ||
        ap.type.toLowerCase().includes(q) ||
        ap.requestedByName.toLowerCase().includes(q) ||
        ap.reason.toLowerCase().includes(q)
      );
    });
  }, [approvals, statusFilter, search]);

  const decide = async (ap: ApprovalRequestDto, approve: boolean) => {
    setBusyId(ap.id);
    try {
      await api.post(`/api/v1/approvals/${ap.id}/decision`, {
        approve,
        note: notes[ap.id]?.trim() || (approve ? 'Approved by Manager' : 'Rejected by Manager'),
      });
      pushToast(`${ap.type.replace(/_/g, ' ')} ${approve ? 'approved' : 'rejected'}`, approve ? 'success' : 'info');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Exceeds manager limit — requires Owner approval', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Discounts, Voids & Refund Approvals"
        subtitle="Review cashier/waiter escalation requests. High-value approvals above manager thresholds escalate to Owner."
      />

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Pending Queue" value={pendingCount} tone={pendingCount > 0 ? 'warning' : 'success'} />
        <StatCard label="Approved" value={approvedCount} tone="success" />
        <StatCard label="Rejected" value={rejectedCount} />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`k-btn k-btn-sm ${statusFilter === st ? 'k-btn-primary' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', width: 240 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search order, staff, reason..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No approval requests" description="Escalated discount, void order, and refund requests appear here." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Type</th><th>Target</th><th>Amount</th><th>Reason</th><th>Requested By</th><th>Status</th><th>Decision</th></tr>
              </thead>
              <tbody>
                {filtered.map((ap) => (
                  <tr key={ap.id}>
                    <td><span className="k-badge k-badge-info">{ap.type.replace(/_/g, ' ')}</span></td>
                    <td><strong>{ap.targetLabel}</strong></td>
                    <td><strong>{formatMoneyMinor(ap.amountMinor)}</strong></td>
                    <td className="k-muted">{ap.reason}</td>
                    <td>{ap.requestedByName}</td>
                    <td><StatusBadge status={ap.status} /></td>
                    <td>
                      {ap.status === 'PENDING' ? (
                        <div className="k-row" style={{ gap: 6 }}>
                          <input
                            className="k-input"
                            style={{ width: 150, padding: '4px 8px', fontSize: 12 }}
                            placeholder="Optional note..."
                            value={notes[ap.id] ?? ''}
                            onChange={(e) => setNotes((p) => ({ ...p, [ap.id]: e.target.value }))}
                          />
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-success"
                            disabled={busyId === ap.id}
                            onClick={() => void decide(ap, true)}
                          >
                            <Check size={13} /> Approve
                          </button>
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            disabled={busyId === ap.id}
                            onClick={() => void decide(ap, false)}
                          >
                            <X size={13} /> Reject
                          </button>
                        </div>
                      ) : (
                        <span className="k-muted">{ap.decisionNote || 'Processed'}</span>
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
