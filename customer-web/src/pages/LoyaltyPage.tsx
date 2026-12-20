import { EmptyState, PageHeader, StatCard } from '../core/ui';
import type { CustomerProfileDto } from '../core/contracts';

export function LoyaltyPage({
  loyalty,
  onOpenLogin,
}: {
  loyalty: CustomerProfileDto | null;
  onOpenLogin: () => void;
}) {
  return (
    <>
      <PageHeader title="Loyalty & Offers" subtitle="Points verified and redeemed server-side." />
      {loyalty ? (
        <div className="k-grid k-grid-3">
          <StatCard label="Available Points" value={loyalty.loyaltyPoints} tone="success" hint="1 pt = ₹1.00 at checkout" />
          <StatCard label="Loyalty Tier" value={loyalty.tier} tone="info" />
          <StatCard label="Promo Offers" value="WELCOME10" hint="10% off online orders · FEAST100 above ₹500" />
        </div>
      ) : (
        <EmptyState title="Sign in to view your loyalty balance" action={<button type="button" className="k-btn k-btn-primary" onClick={onOpenLogin}>Sign In</button>} />
      )}
    </>
  );
}
