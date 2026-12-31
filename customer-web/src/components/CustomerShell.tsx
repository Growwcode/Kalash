import type { ReactNode } from 'react';
import { ArrowLeft, ShoppingBag, UtensilsCrossed } from 'lucide-react';

export function CustomerShell({
  title,
  restaurantName,
  cartCount = 0,
  onHome,
  onMenu,
  onCart,
  children,
}: {
  title?: string;
  restaurantName?: string;
  cartCount?: number;
  onHome: () => void;
  onMenu: () => void;
  onCart: () => void;
  children: ReactNode;
}) {
  return (
    <div className="cust-shell">
      <header className="cust-shell-header">
        <button type="button" className="cust-menu-icon-btn" onClick={onHome} aria-label="Back to home">
          <ArrowLeft size={21} strokeWidth={2.2} />
        </button>

        <div className="cust-shell-heading">
          <div className="cust-shell-title">{title || restaurantName || 'Order'}</div>
          {restaurantName && title && (
            <div className="cust-shell-sub">{restaurantName}</div>
          )}
        </div>

        <nav className="cust-shell-actions" aria-label="Quick links">
          <button type="button" className="cust-menu-icon-btn" onClick={onMenu} aria-label="Menu" title="Menu">
            <UtensilsCrossed size={19} strokeWidth={2.1} />
          </button>
          {title !== 'My Plate' && (
            <button type="button" className="cust-menu-icon-btn cust-menu-bag" onClick={onCart} aria-label="My Plate" title="My Plate">
              <ShoppingBag size={19} strokeWidth={2.1} />
              {cartCount > 0 && <span className="cust-menu-bag-count">{cartCount}</span>}
            </button>
          )}
        </nav>
      </header>
      <main className="cust-shell-content">{children}</main>
    </div>
  );
}
