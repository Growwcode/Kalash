import { useEffect, useState } from 'react';
import { Clock, MapPin, QrCode, Receipt, ShoppingCart, UtensilsCrossed } from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import type { MenuItemDto } from '../core/contracts';

const CALL_WAITER_COOLDOWN_SECONDS = 60;

export function HomePage({
  restaurantName,
  branchName,
  address,
  businessHours,
  seatLabel,
  sectionName,
  tableCapacity,
  popularItems = [],
  cartCount = 0,
  onOpenMenu,
  onOpenCart,
  onOpenItem,
  onCallWaiter,
  onRequestBill,
}: {
  restaurantName?: string;
  branchName?: string;
  address?: string;
  businessHours?: string;
  seatLabel?: string;
  sectionName?: string;
  tableCapacity?: number;
  popularItems?: MenuItemDto[];
  cartCount?: number;
  onOpenMenu: () => void;
  onOpenCart: () => void;
  onOpenItem?: (item: MenuItemDto) => void;
  onCallWaiter: () => void | Promise<void>;
  onRequestBill?: () => void | Promise<void>;
}) {
  const [calling, setCalling] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [requestingBill, setRequestingBill] = useState(false);
  const [billCooldownLeft, setBillCooldownLeft] = useState(0);
  const brand = restaurantName?.trim() || 'Restaurant';
  const onCooldown = cooldownLeft > 0;
  const onBillCooldown = billCooldownLeft > 0;

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownLeft]);

  useEffect(() => {
    if (billCooldownLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setBillCooldownLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [billCooldownLeft]);

  const handleCallWaiter = async () => {
    if (calling || onCooldown) return;
    setCalling(true);
    try {
      await onCallWaiter();
      setCooldownLeft(CALL_WAITER_COOLDOWN_SECONDS);
    } finally {
      setCalling(false);
    }
  };

  const handleRequestBill = async () => {
    if (!onRequestBill || requestingBill || onBillCooldown) return;
    setRequestingBill(true);
    try {
      await onRequestBill();
      setBillCooldownLeft(CALL_WAITER_COOLDOWN_SECONDS);
    } finally {
      setRequestingBill(false);
    }
  };

  return (
    <div className="cust-home">
      <header className="cust-home-header">
        <div className="cust-home-brand">
          <div className="cust-home-cloche" aria-hidden="true">
            <svg viewBox="0 0 64 64" width="28" height="28" fill="none">
              <path
                d="M12 40h40M16 40c0-14 7-24 16-24s16 10 16 24M20 40v4h24v-4"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="32" cy="14" r="2.4" fill="currentColor" />
            </svg>
          </div>
          <div className="cust-home-brand-text">
            <h1 className="cust-home-title">{brand}</h1>
            <p className="cust-home-eyebrow">{branchName?.trim() || 'Restaurant'}</p>
          </div>
        </div>
      </header>

      {(seatLabel || address || businessHours) && (
        <div className="cust-home-meta">
          {seatLabel && (
            <div className="cust-home-qr-card" role="status" aria-live="polite">
              <div className="cust-home-qr-icon" aria-hidden="true">
                <QrCode size={18} strokeWidth={2.3} />
              </div>
              <div className="cust-home-qr-copy">
                <div className="cust-home-qr-title">
                  Seated at <strong>{seatLabel}</strong>
                  {sectionName ? ` · ${sectionName}` : ''}
                </div>
                <div className="cust-home-qr-sub">
                  {brand}
                  {branchName ? ` — ${branchName}` : ''}
                  {tableCapacity ? ` · ${tableCapacity} seats` : ''}
                </div>
              </div>
              <span className="cust-home-qr-pill">Dine-In</span>
            </div>
          )}
          {address && (
            <div className="cust-home-meta-row">
              <MapPin size={14} strokeWidth={2.2} />
              <span>{address}</span>
            </div>
          )}
          {businessHours && (
            <div className="cust-home-meta-row">
              <Clock size={14} strokeWidth={2.2} />
              <span>Open {businessHours}</span>
            </div>
          )}
        </div>
      )}

      <nav className="cust-home-nav" aria-label="Customer home">
        <button type="button" className="cust-home-cta cust-home-cta-primary" onClick={onOpenMenu} aria-label="Hotel menu">
          <span className="cust-home-cta-icon" aria-hidden="true">
            <UtensilsCrossed size={20} strokeWidth={2.3} />
          </span>
          <span className="cust-home-cta-copy">
            <strong>Menu</strong>
            <em>Browse dishes</em>
          </span>
        </button>
        <button type="button" className="cust-home-cta cust-home-cta-secondary" onClick={onOpenCart} aria-label="Cart">
          <span className="cust-home-cta-icon" aria-hidden="true">
            <ShoppingCart size={20} strokeWidth={2.3} />
          </span>
          <span className="cust-home-cta-copy">
            <strong>Cart</strong>
            <em>{cartCount > 0 ? `${cartCount} item${cartCount === 1 ? '' : 's'}` : 'Empty'}</em>
          </span>
          {cartCount > 0 && <span className="cust-home-cart-badge">{cartCount}</span>}
        </button>
      </nav>

      <div className="cust-home-stage">
        <div className={`cust-home-halo ${calling ? 'is-calling' : ''} ${onCooldown ? 'is-called' : ''}`}>
          <span className="cust-home-ring r1" aria-hidden="true" />
          <span className="cust-home-ring r2" aria-hidden="true" />
          <span className="cust-home-ring r3" aria-hidden="true" />
          <span className="cust-home-ring r4" aria-hidden="true" />
          <button
            type="button"
            className="cust-home-call"
            onClick={() => void handleCallWaiter()}
            disabled={calling || onCooldown}
            aria-label={onCooldown ? `Call waiter available in ${cooldownLeft} seconds` : 'Call waiter'}
          >
            <span className="cust-home-call-icon" aria-hidden="true">
              <svg viewBox="0 0 80 64" width="58" height="46" fill="none">
                <path d="M48 10l4-6M54 14l6-3M46 16l7 1" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                <path
                  d="M18 38c0-12 8-20 18-20s18 8 18 20"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path d="M14 38h44" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <path d="M36 16v-3" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <circle cx="36" cy="11" r="2.2" fill="currentColor" />
                <path
                  d="M50 34c5 2 10 7 12 14"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d="M58 42c3 1 6 4 7 8"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="cust-home-call-text">
              {calling ? (
                <>
                  CALLING
                  <br />
                  WAITER…
                </>
              ) : onCooldown ? (
                <>
                  PLEASE
                  <br />
                  WAIT {cooldownLeft}s
                </>
              ) : (
                <>
                  CALL
                  <br />
                  WAITER
                </>
              )}
            </span>
          </button>
        </div>
        <p className="cust-home-hint">
          {calling
            ? 'Notifying your waiter now…'
            : onCooldown
              ? `Waiter notified. You can call again in ${cooldownLeft}s.`
              : 'Tap once — waiter is notified with your table number.'}
        </p>
        {onRequestBill && seatLabel && (
          <button
            type="button"
            className="k-btn k-btn-primary"
            style={{
              marginTop: 14,
              padding: '10px 20px',
              borderRadius: 999,
              fontWeight: 700,
              fontSize: 14,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
            disabled={requestingBill || onBillCooldown}
            onClick={() => void handleRequestBill()}
          >
            <Receipt size={16} />
            {requestingBill
              ? 'Requesting Bill…'
              : onBillCooldown
                ? `Bill Requested (${billCooldownLeft}s)`
                : 'Request Bill'}
          </button>
        )}
      </div>

      {popularItems.length > 0 && (
        <section className="cust-home-popular" aria-label="Popular dishes">
          <div className="cust-home-popular-head">
            <h2>Popular today</h2>
            <button type="button" onClick={onOpenMenu}>
              See all
            </button>
          </div>
          <div className="cust-home-popular-row">
            {popularItems.slice(0, 3).map((item) => (
              <button
                key={item.id}
                type="button"
                className="cust-home-popular-card"
                onClick={() => (onOpenItem ? onOpenItem(item) : onOpenMenu())}
              >
                <div className="cust-home-popular-thumb">
                  {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : <span />}
                </div>
                <div className="cust-home-popular-copy">
                  <strong>{item.name}</strong>
                  <em>{formatMoneyMinor(item.basePriceMinor, item.currency)}</em>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
