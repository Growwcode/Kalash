import type { ReactNode } from 'react';

export function CustomerShell({
  title,
  cartCount = 0,
  onHome,
  onMenu,
  onCart,
  children,
}: {
  title?: string;
  cartCount?: number;
  onHome: () => void;
  onMenu: () => void;
  onCart: () => void;
  children: ReactNode;
}) {
  return (
    <div className="cust-shell">
      <header className="cust-shell-header">
        <button type="button" className="cust-shell-brand" onClick={onHome} aria-label="Home">
          Kalas
        </button>
        {title ? <div className="cust-shell-title">{title}</div> : <div className="cust-shell-title" />}
        <nav className="cust-shell-actions" aria-label="Quick links">
          <button type="button" className="cust-shell-link" onClick={onMenu}>
            MENU
          </button>
          <button type="button" className="cust-shell-link" onClick={onCart}>
            CART
            {cartCount > 0 && <span className="cust-shell-badge">{cartCount}</span>}
          </button>
        </nav>
      </header>
      <main className="cust-shell-content">{children}</main>
    </div>
  );
}
