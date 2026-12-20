import { useMemo, useState } from 'react';
import { ArrowRight, Check, RefreshCw, X } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatElapsedSeconds, formatMoneyMinor } from '../../../core/permissions';
import type {
  ApprovalRequestDto,
  FeedbackDto,
  IngredientDto,
  KitchenTicketDto,
  OrderDto,
  StaffMemberDto,
} from '../../../core/contracts';

export function DashboardPage({
  api,
  dashboard,
  orders,
  tickets,
  staff,
  approvals,
  ingredients,
  feedbacks,
  dataLoading,
  loadError,
  onReload,
  onNavigate,
  pushToast,
}: {
  api: KalasApiClient;
  dashboard: Record<string, unknown> | null;
  orders: OrderDto[];
  tickets: KitchenTicketDto[];
  staff: StaffMemberDto[];
  approvals: ApprovalRequestDto[];
  ingredients: IngredientDto[];
  feedbacks: FeedbackDto[];
  dataLoading: boolean;
  loadError: string | null;
  onReload: () => Promise<void>;
  onNavigate: (section: string) => void;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quickResolution, setQuickResolution] = useState<Record<string, string>>({});

  const pendingApprovals = useMemo(() => approvals.filter((a) => a.status === 'PENDING'), [approvals]);
  const lowStockItems = useMemo(() => ingredients.filter((i) => i.lowStock), [ingredients]);
  const openIssues = useMemo(() => feedbacks.filter((f) => f.status === 'OPEN'), [feedbacks]);
  const readyOrders = useMemo(() => orders.filter((o) => o.status === 'READY' || o.status === 'BILL_REQUESTED'), [orders]);
  const onDutyCount = useMemo(() => staff.filter((s) => s.onDuty).length, [staff]);
  const delayedTicketsCount = useMemo(
    () =>
      tickets.filter((kt) => {
        if (kt.status === 'COMPLETED' || kt.status === 'READY') return false;
        return formatElapsedSeconds(kt.createdAt).seconds > kt.targetPrepMinutes * 60;
      }).length,
    [tickets]
  );

  if (dataLoading && !dashboard) {
    return (
      <>
        <PageHeader title="Operations Dashboard" subtitle="Loading live branch operations..." />
        <div className="k-card">Fetching floor, kitchen, inventory, and approval queues...</div>
      </>
    );
  }

  if (!dashboard && loadError) {
    return (
      <>
        <PageHeader title="Operations Dashboard" subtitle="Live floor, kitchen workload, stock alerts, and pending approvals." />
        <EmptyState
          title="Unable to load operations dashboard"
          description={loadError}
          action={<button type="button" className="k-btn k-btn-primary" onClick={() => void onReload()}>Retry</button>}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Operations Dashboard"
        subtitle="Branch floor occupancy, service queue, kitchen SLAs, staff on duty, stock alerts, and approvals."
        actions={
          <button type="button" className="k-btn" onClick={() => void onReload()}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {/* Row 1: Primary Operational Stats */}
      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="Active Orders"
          value={Number(dashboard?.activeOrders ?? orders.length)}
          tone="info"
          hint={`${readyOrders.length} Ready / Bill Req`}
        />
        <StatCard
          label="Tables Occupied"
          value={`${Number(dashboard?.occupiedTables ?? 0)} / ${Number(dashboard?.totalTables ?? 0)}`}
          hint="Live branch floor status"
        />
        <StatCard
          label="Kitchen Backlog"
          value={Number(dashboard?.kitchenBacklog ?? 0)}
          tone={delayedTicketsCount > 0 ? 'danger' : 'warning'}
          hint={delayedTicketsCount > 0 ? `${delayedTicketsCount} ticket(s) delayed` : 'Within prep SLA'}
        />
        <StatCard
          label="Pending Approvals"
          value={pendingApprovals.length}
          tone={pendingApprovals.length > 0 ? 'danger' : 'success'}
          hint={pendingApprovals.length > 0 ? 'Requires Manager / Owner decision' : 'All caught up'}
        />
      </div>

      {/* Row 2: Shift & Financial Snapshot */}
      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="Branch Net Sales"
          value={formatMoneyMinor(Number(dashboard?.netSalesMinor ?? 0))}
          tone="success"
          hint={`GST ${formatMoneyMinor(Number(dashboard?.taxCollectedMinor ?? 0))}`}
        />
        <StatCard
          label="Staff On Duty"
          value={`${onDutyCount} / ${staff.length}`}
          hint={`${staff.filter((s) => s.role === 'WAITER' && s.onDuty).length} Waiters · ${staff.filter((s) => s.role === 'CASHIER' && s.onDuty).length} Cashiers`}
        />
        <StatCard
          label="Low-Stock Alerts"
          value={lowStockItems.length}
          tone={lowStockItems.length > 0 ? 'danger' : 'success'}
          hint={`${ingredients.length} Total tracked SKUs`}
        />
        <StatCard
          label="Open Guest Issues"
          value={openIssues.length}
          tone={openIssues.length > 0 ? 'warning' : 'neutral'}
          hint="Customer complaints / feedback"
        />
      </div>

      {/* Row 3: Interactive Service Queue & Pending Approvals */}
      <div className="k-grid k-grid-2" style={{ marginBottom: 16 }}>
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Service Attention Queue ({readyOrders.length})</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate('orders')}>
              All Live Orders <ArrowRight size={13} />
            </button>
          </div>
          {readyOrders.length === 0 ? (
            <div className="k-muted">No orders waiting for service or billing right now.</div>
          ) : (
            readyOrders.map((o) => (
              <div key={o.id} className="k-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <strong className="k-mono">{o.orderNumber}</strong>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="k-muted" style={{ marginTop: 3 }}>
                    {o.tableNumber ? `Table ${o.tableNumber}` : o.orderType} · {o.items.length} items · {formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}
                  </div>
                </div>
                {o.status === 'READY' && (
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-success"
                    disabled={busyId === o.id}
                    onClick={async () => {
                      setBusyId(o.id);
                      try {
                        await api.patch(`/api/v1/orders/${o.id}/status`, { status: 'SERVED', reason: 'Manager marked served' });
                        pushToast(`${o.orderNumber} marked served`, 'success');
                        await onReload();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Unable to update order', 'error');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    Mark Served
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Pending Approvals ({pendingApprovals.length})</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate('approvals')}>
              Approvals Queue <ArrowRight size={13} />
            </button>
          </div>
          {pendingApprovals.length === 0 ? (
            <div className="k-muted">No pending discount, void, or refund requests.</div>
          ) : (
            pendingApprovals.map((ap) => (
              <div key={ap.id} className="k-between" style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <span className="k-badge k-badge-info">{ap.type.replace(/_/g, ' ')}</span>
                    <strong>{ap.targetLabel}</strong>
                    <strong>{formatMoneyMinor(ap.amountMinor)}</strong>
                  </div>
                  <div className="k-muted" style={{ marginTop: 3 }}>
                    By {ap.requestedByName} · {ap.reason}
                  </div>
                </div>
                <div className="k-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-success"
                    disabled={busyId === ap.id}
                    onClick={async () => {
                      setBusyId(ap.id);
                      try {
                        await api.post(`/api/v1/approvals/${ap.id}/decision`, { approve: true, note: 'Approved by Manager' });
                        pushToast('Approval granted', 'success');
                        await onReload();
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Exceeds manager limit', 'error');
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <Check size={13} />
                  </button>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-danger"
                    disabled={busyId === ap.id}
                    onClick={async () => {
                      setBusyId(ap.id);
                      try {
                        await api.post(`/api/v1/approvals/${ap.id}/decision`, { approve: false, note: 'Rejected by Manager' });
                        pushToast('Request rejected', 'info');
                        await onReload();
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Row 4: Low Stock & Open Customer Issues */}
      <div className="k-grid k-grid-2">
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Low-Stock Alerts ({lowStockItems.length})</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate('purchases')}>
              Raise PO <ArrowRight size={13} />
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <div className="k-muted">All ingredients above reorder threshold.</div>
          ) : (
            lowStockItems.map((ing) => (
              <div key={ing.id} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <strong>{ing.name}</strong>
                  <div className="k-muted">Stock: {ing.currentQuantity.toFixed(2)} {ing.unit} · Min: {ing.reorderThreshold} {ing.unit}</div>
                </div>
                <StatusBadge status="PAST_DUE" />
              </div>
            ))
          )}
        </div>

        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Open Customer Issues ({openIssues.length})</h3>
            <button type="button" className="k-btn k-btn-sm" onClick={() => onNavigate('issues')}>
              All Feedback <ArrowRight size={13} />
            </button>
          </div>
          {openIssues.length === 0 ? (
            <div className="k-muted">No open customer issues.</div>
          ) : (
            openIssues.map((f) => (
              <div key={f.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="k-between">
                  <strong>{f.customerName} ({f.rating}/5 ★)</strong>
                  <StatusBadge status="OPEN" />
                </div>
                <div className="k-muted" style={{ margin: '4px 0 8px' }}>{f.comment}</div>
                <div className="k-row" style={{ gap: 6 }}>
                  <input
                    className="k-input"
                    style={{ flex: 1, padding: '5px 9px', fontSize: 12.5 }}
                    placeholder="Quick resolution note..."
                    value={quickResolution[f.id] ?? ''}
                    onChange={(e) => setQuickResolution((p) => ({ ...p, [f.id]: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-primary"
                    disabled={busyId === f.id}
                    onClick={async () => {
                      setBusyId(f.id);
                      try {
                        await api.post(`/api/v1/feedback/${f.id}/resolve`, {
                          resolutionNote: quickResolution[f.id]?.trim() || 'Resolved by Manager',
                        });
                        pushToast('Customer issue resolved', 'success');
                        await onReload();
                      } finally {
                        setBusyId(null);
                      }
                    }}
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
