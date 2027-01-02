import type { UserProfileDto } from '../core/contracts';

export function ShiftProfilePage({
  user,
  queueLength,
  onFlushSync,
}: {
  user: UserProfileDto;
  queueLength: number;
  onFlushSync: () => void;
}) {
  return (
    <>
      <div className="k-card">
        <div><strong>{user.fullName}</strong> ({user.email})</div>
        <div className="k-muted" style={{ marginTop: 4 }}>Role: {user.activeRole} · Pending Offline Commands: {queueLength}</div>
        {queueLength > 0 && (
          <button type="button" className="k-btn k-btn-primary" style={{ marginTop: 12 }} onClick={onFlushSync}>
            Sync {queueLength} Queued Commands
          </button>
        )}
      </div>
    </>
  );
}
