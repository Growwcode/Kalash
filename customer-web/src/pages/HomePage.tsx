import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Clock,
  MapPin,
  Moon,
  QrCode,
  ShoppingBag,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import type { CustomerTheme } from '../core/theme';
import type { DietFilter } from './MenuPage';
import type { MenuItemDto, OrderDto, WaiterCallDto } from '../core/contracts';

const CALL_WAITER_COOLDOWN_SECONDS = 60;

function formatOrderStatusMeta(status: string): { label: string; badgeClass: string } {
  switch ((status || '').toUpperCase()) {
    case 'PENDING_WAITER':
      return { label: 'Waiting Confirmation', badgeClass: 'k-badge-warning' };
    case 'CONFIRMED':
      return { label: 'Confirmed', badgeClass: 'k-badge-warning' };
    case 'IN_KITCHEN':
      return { label: 'Cooking in Kitchen', badgeClass: 'k-badge-warning' };
    case 'READY':
      return { label: 'Ready to Serve', badgeClass: 'k-badge-success' };
    case 'SERVED':
      return { label: 'Served', badgeClass: 'k-badge-info' };
    case 'BILL_REQUESTED':
      return { label: 'Bill Requested', badgeClass: 'k-badge-warning' };
    case 'BILLED':
      return { label: 'Billed', badgeClass: 'k-badge-info' };
    case 'PAID':
      return { label: 'Paid', badgeClass: 'k-badge-success' };
    case 'CANCELLED':
      return { label: 'Cancelled', badgeClass: 'k-badge-danger' };
    default:
      return { label: (status || 'ACTIVE').replace(/_/g, ' '), badgeClass: 'k-badge-neutral' };
  }
}

export function HomePage({
  restaurantName,
  branchName,
  address,
  businessHours,
  seatLabel,
  sectionName,
  tableCapacity,
  popularItems = [],
  totalDishCount = 0,
  categoryCount = 0,
  specialsCount = 0,
  heroImageUrl,
  menuBannerImageUrl,
  secondaryBannerImageUrl,
  cartCount = 0,
  hasTrackedOrder = false,
  sessionOrders = [],
  sessionOrdersCount = 0,
  sessionTotalMinor = 0,
  trackedKitchenStatus = null,
  currency = 'INR',
  activeWaiterCall = null,
  waiterCalledAt = null,
  dietFilter = 'VEG',
  onChangeDietFilter,
  theme = 'light',
  onToggleTheme,
  onOpenMenu,
  onOpenSpecials,
  onOpenCart,
  onOpenTracking,
  onOpenItem,
  onCallWaiter,
}: {
  restaurantName?: string;
  branchName?: string;
  address?: string;
  businessHours?: string;
  seatLabel?: string;
  sectionName?: string;
  tableCapacity?: number;
  popularItems?: MenuItemDto[];
  totalDishCount?: number;
  categoryCount?: number;
  specialsCount?: number;
  heroImageUrl?: string;
  menuBannerImageUrl?: string;
  secondaryBannerImageUrl?: string;
  cartCount?: number;
  hasTrackedOrder?: boolean;
  sessionOrders?: OrderDto[];
  sessionOrdersCount?: number;
  sessionTotalMinor?: number;
  trackedKitchenStatus?: string | null;
  currency?: string;
  activeWaiterCall?: WaiterCallDto | null;
  waiterCalledAt?: number | null;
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
}) {
  const calcSecondsLeft = (startedAt: number | null) =>
    startedAt
      ? Math.max(0, Math.ceil((startedAt + CALL_WAITER_COOLDOWN_SECONDS * 1000 - Date.now()) / 1000))
      : 0;

  const [calling, setCalling] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(() => calcSecondsLeft(waiterCalledAt));

  useEffect(() => {
    setCooldownLeft(calcSecondsLeft(waiterCalledAt));
  }, [waiterCalledAt]);

  const brand = restaurantName?.trim() || '';
  const branchEyebrow = branchName?.trim() || '';
  const onCooldown = cooldownLeft > 0;
  const filteredPopular = popularItems.filter((item) => {
    if (dietFilter === 'ALL') return true;
    const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
    return dietFilter === 'VEG' ? diet === 'VEG' : diet !== 'VEG';
  });

  const unreceivedOrders = sessionOrders.filter((ord) =>
    ord.orderType === 'TAKEAWAY'
      ? !['SERVED', 'CANCELLED'].includes(ord.status) && trackedKitchenStatus !== 'SERVED'
      : ['PENDING_WAITER', 'CONFIRMED', 'IN_KITCHEN', 'READY'].includes(ord.status)
  );
  const latestPendingOrder = unreceivedOrders[unreceivedOrders.length - 1] ?? null;
  const pendingStatusMeta = latestPendingOrder
    ? formatOrderStatusMeta(
        latestPendingOrder.orderType === 'TAKEAWAY' &&
          ['PAID', 'BILLED'].includes(latestPendingOrder.status) &&
          trackedKitchenStatus
          ? trackedKitchenStatus
          : latestPendingOrder.status
      )
    : null;

  useEffect(() => {
    if (!waiterCalledAt) return;
    const update = () => setCooldownLeft(calcSecondsLeft(waiterCalledAt));
    update();
    if (calcSecondsLeft(waiterCalledAt) <= 0) return;
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [waiterCalledAt]);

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

  return (
    <div className="cust-lux-page" style={{ paddingBottom: latestPendingOrder && onOpenTracking ? 92 : undefined }}>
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

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {latestPendingOrder && onOpenTracking && (
                <button
                  type="button"
                  className="cust-lux-top-track-btn"
                  onClick={onOpenTracking}
                >
                  <Clock size={14} strokeWidth={2.2} />
                  <span>Track Order</span>
                </button>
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
            <span className="cust-lux-dock-label">MY PLATE</span>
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

        {/* Active Waiter & Tracking Quick Bar */}
        {(activeWaiterCall || (hasTrackedOrder && onOpenTracking)) && (
          <section className="cust-lux-status-row">
            {activeWaiterCall && (
              <span className="cust-lux-ghost-pill" style={{ cursor: 'default' }}>
                <BellRing size={14} />
                <span>
                  {activeWaiterCall.status === 'ACKNOWLEDGED'
                    ? 'Waiter Coming to Table'
                    : 'Waiter Called · Waiting'}
                </span>
              </span>
            )}
            {hasTrackedOrder && onOpenTracking && (
              <button type="button" className="cust-lux-ghost-pill" onClick={onOpenTracking}>
                <span>
                  {sessionOrdersCount > 0
                    ? `My Orders (${sessionOrdersCount} · ${formatMoneyMinor(sessionTotalMinor, currency)})`
                    : 'Live Order Status'}
                </span>
                <ArrowRight size={14} />
              </button>
            )}
          </section>
        )}

        {/* My Orders & Live Status (QR Dining Session) */}
        {(seatLabel || sessionOrders.length > 0) && (
          <section className="cust-lux-orders" aria-label="My orders and live status">
            <div className="cust-lux-orders-head">
              <div>
                <h3>My Orders</h3>
                <span className="cust-lux-orders-sub">
                  {sessionOrders.length > 0
                    ? `${sessionOrders.length} active order${sessionOrders.length === 1 ? '' : 's'} · Total ${formatMoneyMinor(sessionTotalMinor, currency)}`
                    : 'Orders placed at this table appear here'}
                </span>
              </div>
              {sessionOrders.length > 0 && onOpenTracking && (
                <button type="button" className="cust-lux-orders-link" onClick={onOpenTracking}>
                  Full details <ArrowRight size={13} />
                </button>
              )}
            </div>

            {sessionOrders.length > 0 ? (
              <div className="cust-lux-orders-list">
                {sessionOrders.map((ord, idx) => {
                  const statusMeta = formatOrderStatusMeta(ord.status);
                  const itemCount = ord.items.reduce((sum, it) => sum + Number(it.quantity ?? 0), 0);
                  return (
                    <div key={ord.id} className="cust-lux-order-card">
                      <div className="cust-lux-order-top">
                        <div className="cust-lux-order-id">
                          <strong className="k-mono">{ord.orderNumber}</strong>
                          {sessionOrders.length > 1 && (
                            <span className="cust-lux-order-round">Round {idx + 1}</span>
                          )}
                        </div>
                        <span className={`k-badge ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
                      </div>

                      <div className="cust-lux-order-foot">
                        <span>
                          {itemCount} {itemCount === 1 ? 'item' : 'items'} · Order Total
                        </span>
                        <strong>{formatMoneyMinor(ord.totals?.totalMinor ?? 0, ord.totals?.currency || currency)}</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="cust-lux-orders-empty">
                <span>No orders placed yet.</span>
                <button type="button" className="cust-lux-orders-link" onClick={onOpenMenu}>
                  Order from menu <ArrowRight size={13} />
                </button>
              </div>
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
              <span className="cust-lux-pill-tag">{cartCount > 0 ? 'MY PLATE' : 'SPECIALS'}</span>
              <h2 className="cust-lux-banner-title">{cartCount > 0 ? 'Your Plate' : 'Featured Dishes'}</h2>
              <p className="cust-lux-banner-sub">
                {cartCount > 0
                  ? `${cartCount} item${cartCount === 1 ? '' : 's'} ready to order`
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

      {/* Sticky Bottom Track Order Bar */}
      {latestPendingOrder && pendingStatusMeta && onOpenTracking && (
        <div className="cust-track-sticky-bar">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, opacity: 0.82 }}>
              <span className="k-mono" style={{ fontWeight: 700 }}>{latestPendingOrder.orderNumber}</span>
              {' · '}
              {pendingStatusMeta.label}
            </div>
            <strong style={{ fontSize: 14, display: 'block' }}>
              Your order is not received yet
            </strong>
          </div>
          <button type="button" className="cust-track-sticky-cta" onClick={onOpenTracking}>
            Track Order <ArrowRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
