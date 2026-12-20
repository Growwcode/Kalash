import { PageHeader, StatusBadge } from '../core/ui';
import type { PublicRestaurantDto } from '../core/contracts';

export function DiscoverPage({
  restaurants,
  onBrowseMenu,
}: {
  restaurants: PublicRestaurantDto[];
  onBrowseMenu: (rest: PublicRestaurantDto) => void;
}) {
  return (
    <>
      <PageHeader title="Discover Restaurants" subtitle="Choose a restaurant and branch to view live menus and availability." />
      <div className="k-grid k-grid-2">
        {restaurants.map((r) => (
          <div key={r.branchId} className="k-card">
            <div className="k-between">
              <div>
                <h3 style={{ margin: 0 }}>{r.tenantName}</h3>
                <div className="k-muted">{r.branchName} · {r.address}</div>
              </div>
              <StatusBadge status="OPEN" />
            </div>
            <div className="k-muted" style={{ marginTop: 8 }}>Hours: {r.businessHours}</div>
            <div className="k-row" style={{ marginTop: 12 }}>
              {r.pickupEnabled && <span className="k-badge k-badge-success">Pickup</span>}
              {r.deliveryEnabled && <span className="k-badge k-badge-info">Delivery</span>}
              <button
                type="button"
                className="k-btn k-btn-primary k-btn-sm"
                style={{ marginLeft: 'auto' }}
                onClick={() => onBrowseMenu(r)}
              >
                Browse Menu
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
