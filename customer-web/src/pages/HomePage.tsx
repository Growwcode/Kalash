import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Clock,
  MapPin,
  Moon,
  QrCode,
  Receipt,
  ShoppingBag,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import type { CustomerTheme } from '../core/theme';
import type { DietFilter } from './MenuPage';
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
  qrMinutesLeft,
  popularItems = [],
  totalDishCount = 0,
  categoryCount = 0,
  specialsCount = 0,
  heroImageUrl,
  menuBannerImageUrl,
  secondaryBannerImageUrl,
  cartCount = 0,
  hasTrackedOrder = false,
  dietFilter = 'VEG',
  onChangeDietFilter,
  theme = 'dark',
  onToggleTheme,
  onOpenMenu,
  onOpenSpecials,
  onOpenCart,
  onOpenTracking,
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
  qrMinutesLeft?: number | null;
  popularItems?: MenuItemDto[];
  totalDishCount?: number;
  categoryCount?: number;
  specialsCount?: number;
  heroImageUrl?: string;
  menuBannerImageUrl?: string;
  secondaryBannerImageUrl?: string;
  cartCount?: number;
  hasTrackedOrder?: boolean;
  dietFilter?: DietFilter;
  onChangeDietFilter?: (next: DietFilter) => void;
  theme?: CustomerTheme;
  onToggleTheme?: () => void;
  onOpenMenu: () => void;
  onOpenSpecials?: () => void;
  onOpenCart: () => void;
  onOpenTracking?: () => void;
  onOpenItem?: (item: MenuItemDto) => void;
  onCallWaiter: () => void | Promise<void>;
  onRequestBill?: () => void | Promise<void>;
}) {
  const [calling, setCalling] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [requestingBill, setRequestingBill] = useState(false);
  const [billCooldownLeft, setBillCooldownLeft] = useState(0);

  const brand = restaurantName?.trim() || '';
  const branchEyebrow = branchName?.trim() || '';
  const onCooldown = cooldownLeft > 0;
  const onBillCooldown = billCooldownLeft > 0;
  const filteredPopular = popularItems.filter((item) => {
    if (dietFilter === 'ALL') return true;
    const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
    return dietFilter === 'VEG' ? diet === 'VEG' : diet !== 'VEG';
  });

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
    <div className="cust-lux-page">
      <div className="cust-lux-container">
        {/* Hero Banner */}
        <header className="cust-lux-hero">
          <div
            className="cust-lux-hero-backdrop"
            style={heroImageUrl ? { backgroundImage: `url("${heroImageUrl}")` } : undefined}
            aria-hidden="true"
          />
          <div className="cust-lux-hero-scrim" aria-hidden="true" />

          <div className="cust-lux-hero-top">
            {branchEyebrow ? (
              <div className="cust-lux-hero-eyebrow">
                <Sparkles size={13} strokeWidth={2.2} />
                <span>{branchEyebrow}</span>
              </div>
            ) : (
              <div />
            )}

            <button
              type="button"
              className="cust-lux-orb-toggle"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
            </button>
          </div>

          <div className="cust-lux-hero-brand">
            <h1 className="cust-lux-hero-title">{brand}</h1>
            {seatLabel && (
              <div className="cust-lux-seat-chip" role="status" aria-live="polite">
                <QrCode size={13} strokeWidth={2.2} />
                <span>
                  {seatLabel}
                  {sectionName ? ` · ${sectionName}` : ''}
                  {tableCapacity ? ` · ${tableCapacity} seats` : ''}
                  {typeof qrMinutesLeft === 'number' && qrMinutesLeft > 0
                    ? ` · ${qrMinutesLeft >= 60
                        ? `${Math.floor(qrMinutesLeft / 60)}h${qrMinutesLeft % 60 ? ` ${qrMinutesLeft % 60}m` : ''}`
                        : `${qrMinutesLeft}m`} left`
                    : ''}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Floating Quick-Action Dock */}
        <section className="cust-lux-dock" aria-label="Quick dining actions">
          <button
            type="button"
            className={`cust-lux-dock-item ${calling ? 'is-active' : ''} ${onCooldown ? 'is-done' : ''}`}
            onClick={() => void handleCallWaiter()}
            disabled={calling || onCooldown}
            aria-label={onCooldown ? `Call waiter available in ${cooldownLeft}s` : 'Call waiter'}
          >
            <span className="cust-lux-dock-circle">
              <BellRing size={19} strokeWidth={1.9} />
            </span>
            <span className="cust-lux-dock-label">
              {calling ? 'CALLING…' : onCooldown ? `WAIT ${cooldownLeft}S` : 'CALL WAITER'}
            </span>
          </button>

          <span className="cust-lux-dock-sep" aria-hidden="true" />

          <button type="button" className="cust-lux-dock-item" onClick={onOpenMenu}>
            <span className="cust-lux-dock-circle">
              <UtensilsCrossed size={19} strokeWidth={1.9} />
            </span>
            <span className="cust-lux-dock-label">MENU</span>
          </button>

          <span className="cust-lux-dock-sep" aria-hidden="true" />

          <button
            type="button"
            className="cust-lux-dock-item"
            onClick={onOpenSpecials ?? onOpenMenu}
          >
            <span className="cust-lux-dock-circle">
              <Sparkles size={19} strokeWidth={1.9} />
            </span>
            <span className="cust-lux-dock-label">SPECIALS</span>
          </button>

          <span className="cust-lux-dock-sep" aria-hidden="true" />

          <button type="button" className="cust-lux-dock-item" onClick={onOpenCart}>
            <span className="cust-lux-dock-circle">
              <ShoppingBag size={19} strokeWidth={1.9} />
              {cartCount > 0 && <span className="cust-lux-dock-badge">{cartCount}</span>}
            </span>
            <span className="cust-lux-dock-label">CART</span>
          </button>
        </section>

        {/* Veg / Non-Veg Menu Filter Switcher */}
        <section className="cust-lux-mode-wrap" aria-label="Dietary preference">
          <div className="cust-lux-mode-kicker">VIEW MENU IN</div>
          <div className="cust-lux-mode-track" role="group" aria-label="Veg or Non-Veg filter">
            <button
              type="button"
              className={`cust-lux-mode-btn ${dietFilter === 'VEG' ? 'is-active' : ''}`}
              onClick={() => onChangeDietFilter?.('VEG')}
              aria-pressed={dietFilter === 'VEG'}
            >
              <span className="cust-menu-diet cust-menu-diet-veg" aria-hidden="true">
                <span />
              </span>
              <span>VEG</span>
            </button>
            <button
              type="button"
              className={`cust-lux-mode-btn ${dietFilter === 'NON_VEG' ? 'is-active' : ''}`}
              onClick={() => onChangeDietFilter?.('NON_VEG')}
              aria-pressed={dietFilter === 'NON_VEG'}
            >
              <span className="cust-menu-diet cust-menu-diet-nonveg" aria-hidden="true">
                <span />
              </span>
              <span>NON-VEG</span>
            </button>
          </div>
        </section>

        {/* Active Table Bill & Tracking Quick Bar */}
        {(seatLabel || hasTrackedOrder) && (
          <section className="cust-lux-status-row">
            {onRequestBill && seatLabel && (
              <button
                type="button"
                className="cust-lux-gold-pill"
                disabled={requestingBill || onBillCooldown}
                onClick={() => void handleRequestBill()}
              >
                <Receipt size={15} />
                <span>
                  {requestingBill
                    ? 'Requesting Bill…'
                    : onBillCooldown
                      ? `Bill Requested (${billCooldownLeft}s)`
                      : 'Request Bill at Table'}
                </span>
              </button>
            )}
            {hasTrackedOrder && onOpenTracking && (
              <button type="button" className="cust-lux-ghost-pill" onClick={onOpenTracking}>
                <span>Live Order Status</span>
                <ArrowRight size={14} />
              </button>
            )}
          </section>
        )}

        {/* Feature Banners */}
        <section className="cust-lux-cards" aria-label="Highlights">
          <div
            role="button"
            tabIndex={0}
            className="cust-lux-banner cust-lux-banner-menu"
            onClick={onOpenMenu}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenMenu();
              }
            }}
          >
            <div
              className="cust-lux-banner-bg"
              style={menuBannerImageUrl ? { backgroundImage: `url("${menuBannerImageUrl}")` } : undefined}
              aria-hidden="true"
            />
            <div className="cust-lux-banner-overlay" aria-hidden="true" />
            <div className="cust-lux-banner-content">
              <span className="cust-lux-pill-tag">MENU</span>
              <h2 className="cust-lux-banner-title">{brand ? `${brand} Menu` : 'Menu'}</h2>
              <p className="cust-lux-banner-sub">
                {totalDishCount > 0
                  ? `${totalDishCount} dish${totalDishCount === 1 ? '' : 'es'}${categoryCount > 0 ? ` across ${categoryCount} categories` : ''}`
                  : 'Browse available dishes'}
              </p>
            </div>
            <span className="cust-lux-banner-arrow" aria-hidden="true">
              <ArrowRight size={18} strokeWidth={2.2} />
            </span>
          </div>

          <div
            role="button"
            tabIndex={0}
            className="cust-lux-banner cust-lux-banner-offers"
            onClick={cartCount > 0 ? onOpenCart : (onOpenSpecials ?? onOpenMenu)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (cartCount > 0) onOpenCart();
                else (onOpenSpecials ?? onOpenMenu)();
              }
            }}
          >
            <div
              className="cust-lux-banner-bg"
              style={secondaryBannerImageUrl ? { backgroundImage: `url("${secondaryBannerImageUrl}")` } : undefined}
              aria-hidden="true"
            />
            <div className="cust-lux-banner-overlay" aria-hidden="true" />
            <div className="cust-lux-banner-content">
              <span className="cust-lux-pill-tag">{cartCount > 0 ? 'CART' : 'SPECIALS'}</span>
              <h2 className="cust-lux-banner-title">{cartCount > 0 ? 'Your Order' : 'Featured Dishes'}</h2>
              <p className="cust-lux-banner-sub">
                {cartCount > 0
                  ? `${cartCount} item${cartCount === 1 ? '' : 's'} ready for checkout`
                  : specialsCount > 0
                    ? `${specialsCount} featured dish${specialsCount === 1 ? '' : 'es'} available`
                    : 'View chef-highlighted dishes'}
              </p>
            </div>
            <span className="cust-lux-banner-arrow" aria-hidden="true">
              <ArrowRight size={18} strokeWidth={2.2} />
            </span>
          </div>
        </section>

        {/* Chef's Signatures (Popular Items) */}
        {filteredPopular.length > 0 && (
          <section className="cust-lux-popular" aria-label="Chef signatures">
            <div className="cust-lux-popular-head">
              <h3>Chef&apos;s Signatures</h3>
              <button type="button" onClick={onOpenMenu}>
                View full menu <ArrowRight size={13} />
              </button>
            </div>
            <div className="cust-lux-popular-grid">
              {filteredPopular.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="cust-lux-dish-card"
                  onClick={() => (onOpenItem ? onOpenItem(item) : onOpenMenu())}
                >
                  <div className="cust-lux-dish-thumb">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} loading="lazy" />
                    ) : (
                      <div className="cust-lux-dish-placeholder">
                        <UtensilsCrossed size={20} />
                      </div>
                    )}
                  </div>
                  <div className="cust-lux-dish-info">
                    <strong>{item.name}</strong>
                    <span>{formatMoneyMinor(item.basePriceMinor, item.currency)}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Venue Footer Info */}
        {(address || businessHours) && (
          <footer className="cust-lux-footer">
            {address && (
              <div className="cust-lux-footer-row">
                <MapPin size={14} strokeWidth={2} />
                <span>{address}</span>
              </div>
            )}
            {businessHours && (
              <div className="cust-lux-footer-row">
                <Clock size={14} strokeWidth={2} />
                <span>Open {businessHours}</span>
              </div>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
