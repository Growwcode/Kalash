import { EmptyState, PageHeader, StatCard } from '../core/ui';

export function SystemHealthPage({ health }: { health: Record<string, unknown> | null }) {
  return (
    <>
      <PageHeader title="System Health & Sync Lag" subtitle="Real-time API availability, database connectivity, and outbox telemetry." />
      {health ? (
        <div className="k-grid k-grid-4">
          <StatCard label="API Status" value={String(health.status)} tone="success" />
          <StatCard label="Availability" value={`${String(health.apiAvailabilityPercent)}%`} tone="info" />
          <StatCard label="Database" value={String(health.databaseStatus)} tone="success" />
          <StatCard label="Pending Outbox" value={Number(health.pendingOutboxEvents ?? 0)} />
          <StatCard label="Failed Outbox" value={Number(health.failedOutboxEvents ?? 0)} tone={Number(health.failedOutboxEvents ?? 0) > 0 ? 'danger' : 'success'} />
          <StatCard label="Sync Cursors" value={Number(health.activeSyncCursors ?? 0)} />
          <StatCard label="Error Rate" value={`${String(health.errorRatePercent)}%`} />
        </div>
      ) : (
        <EmptyState title="Health metrics unavailable" />
      )}
    </>
  );
}
