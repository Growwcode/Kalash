import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import type { FeedbackDto } from '../../../core/contracts';

export function CustomerIssuesPage({
  api,
  feedbacks,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  feedbacks: FeedbackDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'RESOLVED'>('ALL');
  const [search, setSearch] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCount = useMemo(() => feedbacks.filter((f) => f.status === 'OPEN').length, [feedbacks]);
  const resolvedCount = useMemo(() => feedbacks.filter((f) => f.status === 'RESOLVED').length, [feedbacks]);
  const avgRating = useMemo(() => {
    if (feedbacks.length === 0) return '-';
    const total = feedbacks.reduce((s, f) => s + (f.rating || 0), 0);
    return `${(total / feedbacks.length).toFixed(1)} / 5`;
  }, [feedbacks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbacks.filter((f) => {
      if (filter !== 'ALL' && f.status !== filter) return false;
      if (!q) return true;
      return f.customerName.toLowerCase().includes(q) || f.comment.toLowerCase().includes(q);
    });
  }, [feedbacks, filter, search]);

  return (
    <>
      <PageHeader title="Customer Complaints & Feedback" subtitle="Resolve guest service issues and track branch satisfaction ratings." />

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Average Rating" value={avgRating} tone="info" hint={`${feedbacks.length} total reviews`} />
        <StatCard label="Open Issues" value={openCount} tone={openCount > 0 ? 'warning' : 'success'} />
        <StatCard label="Resolved" value={resolvedCount} tone="success" />
      </div>

      <div className="k-card" style={{ marginBottom: 16 }}>
        <div className="k-between" style={{ gap: 12 }}>
          <div className="k-row" style={{ gap: 6 }}>
            {(['ALL', 'OPEN', 'RESOLVED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`k-btn k-btn-sm ${filter === st ? 'k-btn-primary' : ''}`}
                onClick={() => setFilter(st)}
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
              placeholder="Search guest or comment..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No customer feedback found" description="Guest feedback from Customer Portal or dining tables appears here." />
      ) : (
        <div className="k-grid k-grid-2">
          {filtered.map((fb) => (
            <div key={fb.id} className="k-card">
              <div className="k-between">
                <strong>{fb.customerName} · {fb.rating}/5 ★</strong>
                <StatusBadge status={fb.status} />
              </div>
              <p style={{ margin: '8px 0 12px', lineHeight: 1.5 }}>{fb.comment}</p>
              <div className="k-muted" style={{ fontSize: 12, marginBottom: 8 }}>
                {new Date(fb.createdAt).toLocaleString()}
              </div>
              {fb.status === 'OPEN' ? (
                <div className="k-row">
                  <input
                    className="k-input"
                    style={{ flex: 1 }}
                    placeholder="Resolution outcome..."
                    value={resolutionNotes[fb.id] ?? ''}
                    onChange={(e) => setResolutionNotes({ ...resolutionNotes, [fb.id]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="k-btn k-btn-primary k-btn-sm"
                    disabled={busyId === fb.id}
                    onClick={async () => {
                      setBusyId(fb.id);
                      try {
                        await api.post(`/api/v1/feedback/${fb.id}/resolve`, {
                          resolutionNote: resolutionNotes[fb.id]?.trim() || 'Resolved with guest',
                        });
                        pushToast('Issue resolved', 'success');
                        await onReload();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Unable to resolve issue', 'error');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    Resolve
                  </button>
                </div>
              ) : (
                <div className="k-badge k-badge-success">Outcome: {fb.resolutionNote}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
