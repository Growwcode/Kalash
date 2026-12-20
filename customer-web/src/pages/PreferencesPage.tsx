import { EmptyState, PageHeader } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { CustomerProfileDto, UserProfileDto } from '../core/contracts';

export function PreferencesPage({
  api,
  user,
  loyalty,
  onLoyaltyUpdate,
  onOpenLogin,
  pushToast,
}: {
  api: KalasApiClient;
  user: UserProfileDto | null;
  loyalty: CustomerProfileDto | null;
  onLoyaltyUpdate: (next: CustomerProfileDto) => void;
  onOpenLogin: () => void;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  return (
    <>
      <PageHeader title="Profile & Marketing Consent" subtitle="Manage your communication preferences." />
      {user && loyalty ? (
        <div className="k-card" style={{ maxWidth: 480 }}>
          <div><strong>{user.fullName}</strong> ({user.email})</div>
          <label className="k-row" style={{ marginTop: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={loyalty.marketingOptIn}
              onChange={async (e) => {
                const updated = await api.patch<CustomerProfileDto>('/api/v1/customer/preferences', { marketingOptIn: e.target.checked });
                onLoyaltyUpdate(updated);
                pushToast('Consent preferences updated', 'success');
              }}
            />
            <span>Receive promotional offers and loyalty updates</span>
          </label>
        </div>
      ) : (
        <EmptyState title="Sign in to manage preferences" action={<button type="button" className="k-btn k-btn-primary" onClick={onOpenLogin}>Sign In</button>} />
      )}
    </>
  );
}
