import { EmptyState, PageHeader, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { OrderDto, UserProfileDto } from '../core/contracts';

export function OrderHistoryPage({
  user,
  myOrders,
  onOpenLogin,
  onTrackOrder,
}: {
  user: UserProfileDto | null;
  myOrders: OrderDto[];
  onOpenLogin: () => void;
  onTrackOrder: (order: OrderDto) => void;
}) {
  return (
    <>
      <PageHeader title="My Order History" subtitle="Strict privacy isolation: shows only your own orders." />
      {!user ? (
        <EmptyState title="Sign in to view your order history" action={<button type="button" className="k-btn k-btn-primary" onClick={onOpenLogin}>Sign In</button>} />
      ) : (
        <div className="k-table-wrap">
          <table className="k-table">
            <thead><tr><th>Order #</th><th>Type</th><th>Total</th><th>Status</th><th>Date</th><th>Track</th></tr></thead>
            <tbody>
              {myOrders.map((o) => (
                <tr key={o.id}>
                  <td className="k-mono">{o.orderNumber}</td>
                  <td>{o.orderType}{o.tableNumber ? ` · ${o.tableNumber}` : ''}</td>
                  <td>{formatMoneyMinor(o.totals.totalMinor)}</td>
                  <td><StatusBadge status={o.status} /></td>
                  <td className="k-muted">{new Date(o.createdAt).toLocaleString()}</td>
                  <td><button type="button" className="k-btn k-btn-sm" onClick={() => onTrackOrder(o)}>Track</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
