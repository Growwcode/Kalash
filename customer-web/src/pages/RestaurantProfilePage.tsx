import { EmptyState, PageHeader, StatusBadge } from '../core/ui';
import type { BranchDto, PublicRestaurantDto } from '../core/contracts';

export function RestaurantProfilePage({
  selectedRestaurant,
  branches,
  onSelectBranch,
  onGoDiscover,
}: {
  selectedRestaurant: PublicRestaurantDto | null;
  branches: BranchDto[];
  onSelectBranch: (branch: BranchDto) => void;
  onGoDiscover: () => void;
}) {
  if (!selectedRestaurant) {
    return (
      <EmptyState
        title="No restaurant selected"
        description="Choose a restaurant first to inspect its branches and timings."
        action={<button type="button" className="k-btn k-btn-primary" onClick={onGoDiscover}>Discover Restaurants</button>}
      />
    );
  }

  return (
    <>
      <PageHeader title={selectedRestaurant.tenantName} subtitle="Select branch & verify ordering capabilities." />
      <div className="k-grid k-grid-2">
        {branches.map((b) => (
          <div key={b.id} className="k-card">
            <div className="k-between"><strong>{b.name}</strong><StatusBadge status={b.status} /></div>
            <div className="k-muted" style={{ marginTop: 4 }}>{b.address} · {b.businessHours}</div>
            <button
              type="button"
              className="k-btn k-btn-sm k-btn-primary"
              style={{ marginTop: 10 }}
              onClick={() => onSelectBranch(b)}
            >
              Select Branch
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
