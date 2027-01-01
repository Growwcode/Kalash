import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  BellRing,
  Calendar,
  Clock,
  Leaf,
  Mail,
  MapPin,
  Menu,
  Phone,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { MenuCategoryDto, MenuItemDto, OrderDto, PublicWebsiteDto, WaiterCallDto } from '../core/contracts';
import { formatMoneyMinor } from '../core/permissions';
import type { CartEntry } from './CartPage';
import type { DietFilter } from './MenuPage';
import './hotelWebsite.css';

interface HotelWebsitePageProps {
  websiteData: PublicWebsiteDto | null;
  loading: boolean;
  errorMessage: string | null;
  apiBaseUrl: string;
  cart: CartEntry[];
  cartCount: number;
  cartSubtotalMinor: number;
  dietFilter: DietFilter;
  onChangeDietFilter: (filter: DietFilter) => void;
  onOpenFullMenu: () => void;
  onOpenSpecials: () => void;
  onOpenPlate: () => void;
  onOpenTables: (initialDate?: string, initialGuests?: number) => void;
  onOpenCheckout: () => void;
  onCallWaiter: () => void | Promise<void>;
  onAddToPlate: (item: MenuItemDto) => void;
  onDecrementItem: (menuItemId: string) => void;
  onScanTableQr: () => void;
  onChooseTakeAway: () => void;
  qrBound?: boolean;
  seatLabel?: string;
  tableSectionName?: string;
  activeWaiterCall?: WaiterCallDto | null;
  waiterCalledAt?: number | null;
  sessionOrders?: OrderDto[];
  trackedKitchenStatus?: string | null;
  onOpenTracking?: () => void;
  onRetry: () => void;
}

function resolveAssetUrl(apiBaseUrl: string, rawUrl: string | undefined | null): string | null {
  const value = (rawUrl || '').trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value) || value.startsWith('data:')) return value;
  const base = apiBaseUrl.replace(/\/+$/, '');
  return `${base}${value.startsWith('/') ? value : `/${value}`}`;
}

function parseHighlights(raw?: string | string[] | null): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => item.trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return raw
      .split(/[•|\n,]/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return ['Scenic Ambience', 'Fresh Daily Kitchen', 'Warm Hospitality'];
}

export function HotelWebsitePage({
  websiteData,
  loading,
  errorMessage,
  apiBaseUrl,
  cart,
  cartCount,
  cartSubtotalMinor,
  dietFilter,
  onChangeDietFilter,
  onOpenFullMenu,
  onOpenSpecials,
  onOpenPlate,
  onOpenTables,
  onOpenCheckout,
  onCallWaiter,
  onAddToPlate,
  onDecrementItem,
  onScanTableQr,
  onChooseTakeAway,
  qrBound = false,
  seatLabel,
  tableSectionName,
  activeWaiterCall = null,
  waiterCalledAt = null,
  sessionOrders = [],
  trackedKitchenStatus = null,
  onOpenTracking,
  onRetry,
}: HotelWebsitePageProps) {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [reserveDate, setReserveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reserveGuests, setReserveGuests] = useState('2');
  const [callingWaiter, setCallingWaiter] = useState(false);

  const calcCooldown = (startedAt: number | null | undefined) =>
    startedAt ? Math.max(0, Math.ceil((startedAt + 60_000 - Date.now()) / 1000)) : 0;
  const [waiterCooldownLeft, setWaiterCooldownLeft] = useState(() => calcCooldown(waiterCalledAt));

  useEffect(() => {
    setWaiterCooldownLeft(calcCooldown(waiterCalledAt));
    if (!waiterCalledAt || calcCooldown(waiterCalledAt) <= 0) return;
    const t = window.setInterval(() => setWaiterCooldownLeft(calcCooldown(waiterCalledAt)), 500);
    return () => window.clearInterval(t);
  }, [waiterCalledAt]);

  const handleDockCallWaiter = async () => {
    if (callingWaiter || (qrBound && waiterCooldownLeft > 0)) return;
    setCallingWaiter(true);
    try {
      await onCallWaiter();
    } finally {
      setCallingWaiter(false);
    }
  };

  const website = websiteData?.website;
  const categories: MenuCategoryDto[] = websiteData?.categories ?? [];
  const menuItems: MenuItemDto[] = websiteData?.items ?? [];

  const hotelName = websiteData?.tenantName || 'Restaurant';
  const branchSubtitle = websiteData?.branchName || website?.address || websiteData?.address || 'Kitchen & Dining';
  const templateStyle = website?.templateStyle || 'forest';

  const logoSrc = resolveAssetUrl(apiBaseUrl, website?.logoImageUrl);
  const heroPhotoSrc =
    resolveAssetUrl(apiBaseUrl, website?.heroImageUrl) ||
    resolveAssetUrl(apiBaseUrl, website?.galleryImageUrls?.[0]) ||
    resolveAssetUrl(apiBaseUrl, menuItems.find((m) => m.imageUrl)?.imageUrl);

  const expMainPhoto =
    resolveAssetUrl(apiBaseUrl, website?.experienceImageUrl) ||
    resolveAssetUrl(apiBaseUrl, website?.galleryImageUrls?.[0]) ||
    heroPhotoSrc;

  const expInsetPhoto =
    resolveAssetUrl(apiBaseUrl, website?.experienceSecondaryImageUrl) ||
    resolveAssetUrl(apiBaseUrl, website?.galleryImageUrls?.[1]) ||
    resolveAssetUrl(apiBaseUrl, menuItems.find((m) => m.imageUrl)?.imageUrl);

  const galleryUrls = useMemo(() => {
    const adminUrls = (website?.galleryImageUrls ?? [])
      .map((u) => resolveAssetUrl(apiBaseUrl, u))
      .filter((u): u is string => Boolean(u));
    if (adminUrls.length > 0) return adminUrls;
    return menuItems
      .map((m) => resolveAssetUrl(apiBaseUrl, m.imageUrl))
      .filter((u): u is string => Boolean(u))
      .slice(0, 4);
  }, [website?.galleryImageUrls, apiBaseUrl, menuItems]);

  const signatureDishes = useMemo(() => {
    const available = menuItems.filter((item) => item.available !== false);
    const favorites = available.filter((item) => Boolean(item.favorite));
    const list = favorites.length > 0 ? favorites : available;
    return list.slice(0, 3);
  }, [menuItems]);

  const qtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      map.set(line.item.id, (map.get(line.item.id) ?? 0) + line.quantity);
    }
    return map;
  }, [cart]);

  const filteredMenuItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (item.available === false) return false;
      if (activeCategoryId !== 'ALL' && item.categoryId !== activeCategoryId) return false;
      const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
      if (dietFilter === 'VEG' && diet !== 'VEG') return false;
      if (dietFilter === 'NON_VEG' && diet === 'VEG') return false;
      if (q) {
        const hay = `${item.name} ${item.description ?? ''} ${item.categoryName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [menuItems, activeCategoryId, dietFilter, searchQuery]);

  const visibleMenuItems = filteredMenuItems.slice(0, 48);

  const scrollToSection = (sectionId: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading && !websiteData) {
    return (
      <div className="vw-site is-forest">
        <div className="vw-hero-wrap" style={{ minHeight: '100dvh', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ textAlign: 'center', color: '#f7f3ea', padding: 24 }}>
            <Sparkles size={26} />
            <p className="vw-serif" style={{ fontSize: 28, margin: '10px 0 4px' }}>
              Preparing Table Experience
            </p>
            <p style={{ fontSize: 13.5, opacity: 0.78, margin: 0 }}>Loading menu, signature dishes &amp; ambience…</p>
          </div>
        </div>
      </div>
    );
  }

  if (errorMessage && !websiteData) {
    return (
      <div className="vw-site is-forest">
        <div className="vw-hero-wrap" style={{ minHeight: '100dvh', justifyContent: 'center', alignItems: 'center' }}>
          <div style={{ textAlign: 'center', color: '#f7f3ea', padding: 24, maxWidth: 420 }}>
            <h2 className="vw-serif" style={{ fontSize: 32, margin: '0 0 8px' }}>
              Unable to load restaurant site
            </h2>
            <p style={{ fontSize: 14, opacity: 0.8, margin: '0 0 20px' }}>{errorMessage}</p>
            <button type="button" className="vw-btn-olive" onClick={onRetry}>
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const highlights = parseHighlights(website?.highlights).slice(0, 3);
  const displayAddress = website?.address || websiteData?.address || '';
  const displayPhone = website?.phone || websiteData?.phone || '';
  const displayHours = website?.businessHours || websiteData?.businessHours || '';
  const displayEmail = website?.email || '';

  const customThemeVars: CSSProperties = {};
  const vars = customThemeVars as Record<string, string>;
  if (website?.primaryBgColor) {
    vars['--vw-forest'] = website.primaryBgColor;
    vars['--vw-forest-deep'] = website.primaryBgColor;
  }
  if (website?.surfaceBgColor) {
    vars['--vw-cream'] = website.surfaceBgColor;
    vars['--vw-cream-soft'] = website.surfaceBgColor;
  }
  if (website?.accentColor) {
    vars['--vw-accent'] = website.accentColor;
    vars['--vw-accent-hover'] = website.accentColor;
    vars['--vw-accent-dark'] = website.accentColor;
  }
  if (website?.textColor) {
    vars['--vw-ink'] = website.textColor;
  }

  const unreceivedOrders = sessionOrders.filter((ord) =>
    ord.orderType === 'TAKEAWAY'
      ? !['SERVED', 'CANCELLED'].includes(ord.status) && trackedKitchenStatus !== 'SERVED'
      : ['PENDING_WAITER', 'CONFIRMED', 'IN_KITCHEN', 'READY'].includes(ord.status)
  );
  const latestPendingOrder = unreceivedOrders[unreceivedOrders.length - 1] ?? null;
  const pendingOrderLabel = latestPendingOrder
    ? (() => {
        const eff =
          latestPendingOrder.orderType === 'TAKEAWAY' &&
          ['PAID', 'BILLED'].includes(latestPendingOrder.status) &&
          trackedKitchenStatus
            ? trackedKitchenStatus
            : latestPendingOrder.status;
        if (eff === 'PENDING_WAITER') return 'Waiting Confirmation';
        if (eff === 'CONFIRMED') return 'Confirmed';
        if (eff === 'IN_KITCHEN') return 'Cooking in Kitchen';
        if (eff === 'READY') return 'Ready';
        return eff.replace(/_/g, ' ');
      })()
    : '';

  return (
    <div className={`vw-site is-${templateStyle}`} style={customThemeVars}>
      {/* ── Hero + Overlaid Navbar ─────────────────────────────────────────── */}
      <header id="top" className="vw-hero-wrap">
        {heroPhotoSrc && (
          <img className="vw-hero-bg" src={heroPhotoSrc} alt={hotelName} decoding="async" fetchPriority="high" />
        )}
        <div className="vw-hero-scrim" aria-hidden="true" />

        <nav className="vw-nav" aria-label="Main navigation">
          <div className="vw-container vw-nav-inner">
            <a
              href="#top"
              className="vw-brand"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('top');
              }}
            >
              {logoSrc ? (
                <img className="vw-brand-logo" src={logoSrc} alt={hotelName} />
              ) : (
                <span className="vw-brand-mark" aria-hidden="true">
                  <Leaf size={20} />
                </span>
              )}
              <span className="vw-brand-text">
                <span className="vw-brand-name">{hotelName}</span>
                <span className="vw-brand-sub">{branchSubtitle}</span>
              </span>
            </a>

            <div className="vw-nav-links">
              <button type="button" className="vw-nav-link is-active" onClick={() => scrollToSection('top')}>
                Home
              </button>
              <button type="button" className="vw-nav-link" onClick={() => scrollToSection('menu')}>
                Menu
              </button>
              <button type="button" className="vw-nav-link" onClick={() => scrollToSection('experience')}>
                Experience
              </button>
              {galleryUrls.length > 0 && (
                <button type="button" className="vw-nav-link" onClick={() => scrollToSection('gallery')}>
                  Gallery
                </button>
              )}
              <button type="button" className="vw-nav-link" onClick={onOpenPlate}>
                My Plate
                {cartCount > 0 && <span className="vw-plate-badge">{cartCount}</span>}
              </button>
              <button type="button" className="vw-nav-link" onClick={() => scrollToSection('contact')}>
                Contact
              </button>
            </div>

            <div className="vw-nav-actions">
              {latestPendingOrder && onOpenTracking && (
                <button type="button" className="vw-btn-glass" onClick={onOpenTracking}>
                  <Clock size={15} /> Track Order
                </button>
              )}
              <button type="button" className="vw-btn-olive" onClick={() => onOpenTables(reserveDate, Number(reserveGuests) || 2)}>
                <Calendar size={15} /> {website?.ctaLabel || 'Reserve a Table'}
              </button>
            </div>

            <div className="vw-mobile-nav-group">
              {latestPendingOrder && onOpenTracking && (
                <button
                  type="button"
                  className="vw-icon-btn-dark"
                  style={{ width: 'auto', padding: '0 10px', fontSize: 12, fontWeight: 700, background: 'var(--vw-accent)' }}
                  onClick={onOpenTracking}
                >
                  <Clock size={14} /> Track Order
                </button>
              )}
              <button type="button" className="vw-icon-btn-dark" onClick={onOpenPlate} aria-label="Open My Plate">
                <ShoppingBag size={16} />
                {cartCount > 0 && <span className="vw-plate-badge">{cartCount}</span>}
              </button>
              <button
                type="button"
                className="vw-icon-btn-dark"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                aria-label="Toggle menu"
              >
                {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
              </button>
            </div>
          </div>
        </nav>

        {/* Smooth Right-Side Slide-In Hamburger Drawer */}
        <div
          className={`vw-drawer-backdrop ${mobileNavOpen ? 'is-open' : ''}`}
          onClick={() => setMobileNavOpen(false)}
          aria-hidden={!mobileNavOpen}
        />
        <aside
          className={`vw-mobile-drawer ${mobileNavOpen ? 'is-open' : ''}`}
          aria-label="Mobile menu"
          aria-hidden={!mobileNavOpen}
        >
          <div className="vw-drawer-head">
            <span className="vw-brand-name" style={{ fontSize: 22 }}>
              {hotelName}
            </span>
            <button
              type="button"
              className="vw-icon-btn-dark"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          </div>

          <button type="button" className="vw-drawer-item" onClick={() => scrollToSection('top')}>
            <span>Home</span>
            <ArrowRight size={15} />
          </button>
          <button type="button" className="vw-drawer-item" onClick={() => scrollToSection('menu')}>
            <span>Menu Section</span>
            <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="vw-drawer-item"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenFullMenu();
            }}
          >
            <span>Full Menu Page</span>
            <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="vw-drawer-item"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenPlate();
            }}
          >
            <span>My Plate {cartCount > 0 ? `(${cartCount})` : ''}</span>
            <ShoppingBag size={15} />
          </button>
          <button type="button" className="vw-drawer-item" onClick={() => scrollToSection('experience')}>
            <span>The Experience</span>
            <ArrowRight size={15} />
          </button>
          {galleryUrls.length > 0 && (
            <button type="button" className="vw-drawer-item" onClick={() => scrollToSection('gallery')}>
              <span>Gallery</span>
              <ArrowRight size={15} />
            </button>
          )}
          <button type="button" className="vw-drawer-item" onClick={() => scrollToSection('contact')}>
            <span>Contact</span>
            <ArrowRight size={15} />
          </button>

          <div className="vw-drawer-cta">
            <button
              type="button"
              className="vw-btn-olive"
              style={{ width: '100%' }}
              onClick={() => {
                setMobileNavOpen(false);
                onOpenTables(reserveDate, Number(reserveGuests) || 2);
              }}
            >
              <Calendar size={15} /> {website?.ctaLabel || 'Reserve a Table'}
            </button>
            <button
              type="button"
              className="vw-btn-glass"
              style={{ width: '100%' }}
              onClick={() => {
                setMobileNavOpen(false);
                onScanTableQr();
              }}
            >
              <QrCode size={15} /> Scan Table QR
            </button>
          </div>
        </aside>

        <div className="vw-hero-body">
          <div className="vw-container">
            <div className="vw-hero-copy">
              <div className="vw-kicker vw-hero-kicker">
                {website?.badgeText || 'DINE • UNWIND • CELEBRATE'}
              </div>
              {qrBound && seatLabel && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    marginBottom: 12,
                    borderRadius: 999,
                    background: 'rgba(255, 255, 255, 0.16)',
                    border: '1px solid rgba(255, 255, 255, 0.28)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  <QrCode size={13} />
                  <span>
                    {seatLabel}
                    {tableSectionName ? ` · ${tableSectionName}` : ''}
                  </span>
                </div>
              )}
              <h1 className="vw-hero-title vw-serif">
                {website?.headline || 'Food, Vibes and Good Company'}
              </h1>
              <p className="vw-hero-sub">
                {website?.tagline ||
                  'A modern dining space where great food meets a relaxed atmosphere.'}
              </p>

              <div className="vw-hero-cta">
                <button type="button" className="vw-btn-olive" onClick={() => onOpenTables(reserveDate, Number(reserveGuests) || 2)}>
                  <Calendar size={16} /> Reserve a Table
                </button>
                <button type="button" className="vw-btn-glass" onClick={() => scrollToSection('menu')}>
                  Explore Menu <ArrowRight size={16} />
                </button>
              </div>

              <div className="vw-hero-utility">
                {!qrBound && (
                  <button type="button" className="vw-ghost-link" onClick={onScanTableQr}>
                    <QrCode size={14} /> Already seated? Scan Table QR
                  </button>
                )}
                {websiteData?.pickupEnabled !== false && (
                  <button type="button" className="vw-ghost-link" onClick={onChooseTakeAway}>
                    <ShoppingBag size={14} /> Order Take Away
                  </button>
                )}
                {activeWaiterCall && (
                  <span style={{ fontSize: 12.5, color: '#d7e5b4', fontWeight: 600 }}>
                    <BellRing size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                    {activeWaiterCall.status === 'ACKNOWLEDGED' ? 'Waiter is on the way' : 'Waiter called · waiting'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ── 4 Quick-Action Options Directly Under Hero ─────────────────────── */}
      <section className="vw-quick-dock-wrap" aria-label="Quick dining actions">
        <div className="vw-container">
          <div className="vw-quick-dock">
            <button
              type="button"
              className="vw-dock-btn"
              onClick={() => void handleDockCallWaiter()}
              disabled={callingWaiter || (qrBound && waiterCooldownLeft > 0)}
            >
              <span className="vw-dock-circle">
                <BellRing size={19} strokeWidth={1.9} />
              </span>
              <span className="vw-dock-label">
                {callingWaiter ? 'Calling…' : qrBound && waiterCooldownLeft > 0 ? `Wait ${waiterCooldownLeft}s` : 'Call Waiter'}
              </span>
            </button>

            <button type="button" className="vw-dock-btn" onClick={onOpenFullMenu}>
              <span className="vw-dock-circle">
                <UtensilsCrossed size={19} strokeWidth={1.9} />
              </span>
              <span className="vw-dock-label">Menu</span>
            </button>

            <button type="button" className="vw-dock-btn" onClick={onOpenSpecials}>
              <span className="vw-dock-circle">
                <Sparkles size={19} strokeWidth={1.9} />
              </span>
              <span className="vw-dock-label">Specials</span>
            </button>

            <button type="button" className="vw-dock-btn" onClick={onOpenPlate}>
              <span className="vw-dock-circle">
                <ShoppingBag size={19} strokeWidth={1.9} />
                {cartCount > 0 && <span className="vw-dock-badge">{cartCount}</span>}
              </span>
              <span className="vw-dock-label">My Plate</span>
            </button>
          </div>
        </div>
      </section>

      {/* ── Chef's Picks / Signature Selections ────────────────────────────── */}
      {signatureDishes.length > 0 && website?.showPopularMenu !== false && (
        <section className="vw-signature-band" aria-label="Chef Picks">
          <div className="vw-container vw-signature-grid">
            <div>
              <div className="vw-kicker">CHEF&apos;S PICKS</div>
              <h2 className="vw-section-title vw-serif">Our Signature Selections</h2>
              <p className="vw-section-sub">
                A curated range of our most loved dishes, crafted with fresh ingredients and bold flavours.
              </p>
              <button type="button" className="vw-text-arrow-btn" onClick={onOpenFullMenu}>
                View Full Menu <ArrowRight size={15} />
              </button>
            </div>

            <div className="vw-sig-cards">
              {signatureDishes.map((dish, idx) => {
                const thumb = resolveAssetUrl(apiBaseUrl, dish.imageUrl);
                const qty = qtyByItemId.get(dish.id) ?? 0;
                return (
                  <article key={dish.id} className="vw-sig-card">
                    <div className="vw-sig-media">
                      {thumb ? (
                        <img src={thumb} alt={dish.name} loading="lazy" decoding="async" />
                      ) : (
                        <div className="vw-sig-fallback">
                          <Utensils size={26} />
                        </div>
                      )}
                      {idx === 0 && <span className="vw-bestseller-pill">Bestseller</span>}
                    </div>
                    <div className="vw-sig-meta">
                      <div>
                        <h3 className="vw-sig-name">{dish.name}</h3>
                        <div className="vw-sig-price">{formatMoneyMinor(dish.basePriceMinor)}</div>
                      </div>
                      {qty > 0 ? (
                        <div className="vw-mini-stepper" aria-label={`${dish.name} quantity`}>
                          <button type="button" onClick={() => onDecrementItem(dish.id)} aria-label="Decrease">
                            -
                          </button>
                          <span>{qty}</span>
                          <button type="button" onClick={() => onAddToPlate(dish)} aria-label="Increase">
                            +
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="vw-circle-add"
                          onClick={() => onAddToPlate(dish)}
                          aria-label={`Add ${dish.name} to Plate`}
                          title="Add to Plate"
                        >
                          <Plus size={16} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ── On-Page Menu & Live My Plate Section ───────────────────────────── */}
      <section id="menu" className="vw-menu-band" aria-label="Restaurant Menu">
        <div className="vw-container">
          <div className="vw-menu-header">
            <div>
              <div className="vw-kicker">FRESH FROM THE KITCHEN</div>
              <h2 className="vw-section-title vw-serif">Explore Our Menu</h2>
            </div>

            <div className="vw-menu-controls">
              <div className="vw-diet-group" role="group" aria-label="Dietary filter">
                {(['ALL', 'VEG', 'NON_VEG'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={`vw-diet-pill ${dietFilter === filter ? 'is-active' : ''}`}
                    onClick={() => onChangeDietFilter(filter)}
                  >
                    {filter === 'ALL' ? 'All' : filter === 'VEG' ? 'Veg' : 'Non-Veg'}
                  </button>
                ))}
              </div>

              <label className="vw-search-box">
                <Search size={14} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dishes…"
                  aria-label="Search dishes"
                />
              </label>

              <button type="button" className="vw-btn-outline-dark" onClick={onOpenFullMenu}>
                Full Menu Page <ArrowRight size={14} />
              </button>
            </div>
          </div>

          <div className="vw-cat-strip" role="tablist" aria-label="Menu categories">
            <button
              type="button"
              className={`vw-cat-tab ${activeCategoryId === 'ALL' ? 'is-active' : ''}`}
              onClick={() => setActiveCategoryId('ALL')}
            >
              All Dishes
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`vw-cat-tab ${activeCategoryId === cat.id ? 'is-active' : ''}`}
                onClick={() => setActiveCategoryId(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {visibleMenuItems.length === 0 ? (
            <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--vw-muted)' }}>
              No dishes match your filter right now. Try switching category or clearing search.
            </div>
          ) : (
            <div className="vw-menu-grid">
              {visibleMenuItems.map((item) => {
                const thumb = resolveAssetUrl(apiBaseUrl, item.imageUrl);
                const qty = qtyByItemId.get(item.id) ?? 0;
                return (
                  <article key={item.id} className="vw-dish-card">
                    <div className="vw-dish-thumb">
                      {thumb ? <img src={thumb} alt={item.name} loading="lazy" decoding="async" /> : <Utensils size={22} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div className="vw-dish-top">
                        <div className="vw-dish-title-row">
                          <span
                            className={`vw-veg-dot ${item.vegetarian ? '' : 'is-nonveg'}`}
                            title={item.vegetarian ? 'Vegetarian' : 'Non-Vegetarian'}
                          />
                          <h3 className="vw-dish-name">{item.name}</h3>
                        </div>
                      </div>
                      {item.description && <p className="vw-dish-desc">{item.description}</p>}
                      <div className="vw-dish-foot">
                        <span className="vw-dish-price">{formatMoneyMinor(item.basePriceMinor)}</span>
                        {qty > 0 ? (
                          <div className="vw-mini-stepper">
                            <button type="button" onClick={() => onDecrementItem(item.id)} aria-label="Decrease">
                              -
                            </button>
                            <span>{qty}</span>
                            <button type="button" onClick={() => onAddToPlate(item)} aria-label="Increase">
                              +
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="vw-add-btn" onClick={() => onAddToPlate(item)}>
                            + Add to Plate
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredMenuItems.length > visibleMenuItems.length && (
            <div className="vw-menu-more-bar">
              <button type="button" className="vw-btn-dark" onClick={onOpenFullMenu}>
                View All {filteredMenuItems.length} Dishes <ArrowRight size={15} />
              </button>
            </div>
          )}

          {/* ── On-Page My Plate (Cart) Summary ────────────────────────────── */}
          <div id="plate" className="vw-plate-band">
            <div className="vw-plate-head">
              <div className="vw-plate-title-group">
                <div className="vw-kicker">YOUR ORDER SELECTION</div>
                <h3 className="vw-serif">
                  My Plate {cartCount > 0 ? `(${cartCount} ${cartCount === 1 ? 'item' : 'items'})` : ''}
                </h3>
              </div>
              <button type="button" className="vw-btn-outline-dark" onClick={onOpenPlate}>
                <ShoppingBag size={15} /> Open My Plate Page
              </button>
            </div>

            {cart.length === 0 ? (
              <div
                style={{
                  padding: '20px 0 6px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  color: 'var(--vw-muted)',
                  fontSize: 14,
                }}
              >
                <span>Your plate is empty. Add dishes above, then scan your table QR at checkout.</span>
                <button type="button" className="vw-btn-outline-dark" onClick={onScanTableQr}>
                  <QrCode size={15} /> Scan Table QR
                </button>
              </div>
            ) : (
              <>
                <div className="vw-plate-list">
                  {cart.map((line) => (
                    <div key={line.key} className="vw-plate-row">
                      <div className="vw-plate-item-info">
                        <div className="vw-plate-item-name">{line.item.name}</div>
                        {(line.variantName || (line.addonNames && line.addonNames.length > 0)) && (
                          <div className="vw-plate-item-sub">
                            {[line.variantName, ...(line.addonNames ?? [])].filter(Boolean).join(' • ')}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div className="vw-mini-stepper">
                          <button type="button" onClick={() => onDecrementItem(line.item.id)} aria-label="Decrease">
                            -
                          </button>
                          <span>{line.quantity}</span>
                          <button type="button" onClick={() => onAddToPlate(line.item)} aria-label="Increase">
                            +
                          </button>
                        </div>
                        <strong style={{ minWidth: 70, textAlign: 'right', fontSize: 14 }}>
                          {formatMoneyMinor(line.unitPriceMinor * line.quantity)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="vw-plate-foot">
                  <div className="vw-plate-total">
                    <span className="vw-kicker" style={{ display: 'block' }}>
                      Subtotal (Scan table QR on next step)
                    </span>
                    <strong>{formatMoneyMinor(cartSubtotalMinor)}</strong>
                  </div>
                  <div className="vw-plate-actions">
                    <button type="button" className="vw-btn-outline-dark" onClick={onOpenPlate}>
                      Edit Plate
                    </button>
                    <button type="button" className="vw-btn-dark" onClick={onOpenCheckout}>
                      Proceed to Checkout (Scan Table QR) <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Deep Forest Band: The Experience ───────────────────────────────── */}
      <section id="experience" className="vw-experience-band" aria-label="The Experience">
        <svg className="vw-leaf-watermark-left" viewBox="0 0 200 260" fill="none" aria-hidden="true">
          <path d="M20 240C40 150 110 80 185 20C140 110 115 170 20 240Z" stroke="currentColor" strokeWidth="2" />
          <path d="M35 225C65 160 115 110 175 40" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <svg className="vw-leaf-watermark-right" viewBox="0 0 220 220" fill="none" aria-hidden="true">
          <path d="M200 20C140 70 70 110 20 200C100 180 165 120 200 20Z" stroke="currentColor" strokeWidth="2" />
        </svg>

        <div className="vw-container vw-exp-grid">
          <div className="vw-collage">
            <div className="vw-photo-tilted-main">
              {expMainPhoto ? (
                <img src={expMainPhoto} alt={`${hotelName} dining interior`} loading="lazy" decoding="async" />
              ) : (
                <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Utensils size={38} />
                </div>
              )}
            </div>
            {expInsetPhoto && (
              <div className="vw-photo-tilted-inset">
                <img src={expInsetPhoto} alt={`${hotelName} signature hospitality`} loading="lazy" decoding="async" />
              </div>
            )}
          </div>

          <div className="vw-exp-copy">
            <div className="vw-kicker">THE EXPERIENCE</div>
            <h2 className="vw-exp-title vw-serif">
              {website?.experienceTitle || 'More Than Just a Meal'}
            </h2>
            <p className="vw-exp-text">
              {website?.experienceText ||
                website?.aboutText ||
                'A space for every mood — family dinners, casual meetups, or special celebrations.'}
            </p>

            <div className="vw-highlights-row">
              {highlights.map((label, idx) => (
                <div key={`${label}-${idx}`} className="vw-highlight-item">
                  <span className="vw-highlight-icon" aria-hidden="true">
                    {idx === 0 ? <Leaf size={17} /> : idx === 1 ? <Utensils size={17} /> : <Sparkles size={17} />}
                  </span>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Gallery Grid ───────────────────────────────────────────────────── */}
      {galleryUrls.length > 0 && (
        <section id="gallery" className="vw-gallery-band" aria-label="Gallery">
          <div className="vw-container">
            <div className="vw-kicker">INSIDE {hotelName.toUpperCase()}</div>
            <h2 className="vw-section-title vw-serif" style={{ fontSize: 'clamp(28px, 3vw, 38px)' }}>
              Ambience &amp; Moments
            </h2>
            <div className="vw-gallery-grid">
              {galleryUrls.slice(0, 4).map((src, i) => (
                <div key={`${src}-${i}`} className="vw-gallery-tile">
                  <img src={src} alt={`${hotelName} gallery ${i + 1}`} loading="lazy" decoding="async" />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Reserve Your Table Cream Band ──────────────────────────────────── */}
      <section className="vw-reserve-band" aria-label="Reserve Your Table">
        <div className="vw-container vw-reserve-grid">
          <svg className="vw-sketch-art" viewBox="0 0 360 160" fill="none" aria-hidden="true">
            <path d="M18 145H342M36 145V62L180 24L324 62V145" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M74 145V88C74 75 98 75 98 88V145M132 145V88C132 75 156 75 156 88V145M190 145V88C190 75 214 75 214 88V145M248 145V88C248 75 272 75 272 88V145"
              stroke="currentColor"
              strokeWidth="1.3"
            />
          </svg>

          <div>
            <div className="vw-kicker">PLAN YOUR VISIT</div>
            <h2 className="vw-section-title vw-serif">Reserve Your Table</h2>
            <p className="vw-section-sub">Book in advance and enjoy a seamless dining experience.</p>
            <div className="vw-reserve-bar">
              <label className="vw-reserve-field">
                <Calendar size={15} />
                <input
                  type="date"
                  value={reserveDate}
                  onChange={(e) => setReserveDate(e.target.value)}
                  aria-label="Reservation Date"
                />
              </label>

              <label className="vw-reserve-field">
                <Users size={15} />
                <select
                  value={reserveGuests}
                  onChange={(e) => setReserveGuests(e.target.value)}
                  aria-label="Number of Guests"
                >
                  <option value="2">2 Guests</option>
                  <option value="4">4 Guests</option>
                  <option value="6">6 Guests</option>
                  <option value="8">8+ Guests</option>
                </select>
              </label>

              <button
                type="button"
                className="vw-btn-dark"
                onClick={() => onOpenTables(reserveDate, Number(reserveGuests) || 2)}
              >
                Check Availability
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Forest Footer ──────────────────────────────────────────────────── */}
      <footer id="contact" className="vw-footer">
        <div className="vw-container vw-footer-inner">
          <div className="vw-brand">
            {logoSrc ? (
              <img className="vw-brand-logo" src={logoSrc} alt={hotelName} />
            ) : (
              <span className="vw-brand-mark" aria-hidden="true">
                <Leaf size={19} />
              </span>
            )}
            <span className="vw-brand-text">
              <span className="vw-brand-name" style={{ fontSize: 22 }}>
                {hotelName}
              </span>
              <span className="vw-brand-sub">{branchSubtitle}</span>
            </span>
          </div>

          <div className="vw-footer-meta">
            {displayAddress && (
              <span className="vw-footer-item">
                <MapPin size={14} /> {displayAddress}
              </span>
            )}
            {displayPhone && (
              <a href={`tel:${displayPhone}`} className="vw-footer-item">
                <Phone size={14} /> {displayPhone}
              </a>
            )}
            {displayHours && (
              <span className="vw-footer-item">
                <Clock size={14} /> {displayHours}
              </span>
            )}
            {displayEmail && (
              <a href={`mailto:${displayEmail}`} className="vw-footer-item">
                <Mail size={14} /> {displayEmail}
              </a>
            )}
          </div>
        </div>
      </footer>

      {/* ── Sticky Bottom Plate / Track Order Bar ──────────────────────────── */}
      {(cartCount > 0 || (latestPendingOrder && onOpenTracking)) && (
        <div className="vw-floating-plate-bar">
          {cartCount > 0 ? (
            <>
              <div>
                <div style={{ fontSize: 12, opacity: 0.78 }}>
                  My Plate • {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </div>
                <strong style={{ fontSize: 15 }}>{formatMoneyMinor(cartSubtotalMinor)}</strong>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {latestPendingOrder && onOpenTracking && (
                  <button type="button" className="vw-btn-glass" style={{ padding: '8px 12px' }} onClick={onOpenTracking}>
                    Track Order
                  </button>
                )}
                <button type="button" className="vw-btn-glass" style={{ padding: '8px 13px' }} onClick={onOpenPlate}>
                  View Plate
                </button>
                <button type="button" className="vw-btn-olive" style={{ padding: '8px 14px' }} onClick={onOpenCheckout}>
                  Checkout <ArrowRight size={14} />
                </button>
              </div>
            </>
          ) : (
            latestPendingOrder &&
            onOpenTracking && (
              <>
                <div>
                  <div style={{ fontSize: 12, opacity: 0.82 }}>
                    <strong>{latestPendingOrder.orderNumber}</strong> · {pendingOrderLabel}
                  </div>
                  <strong style={{ fontSize: 14.5 }}>Your order is in progress</strong>
                </div>
                <button type="button" className="vw-btn-olive" style={{ padding: '9px 15px' }} onClick={onOpenTracking}>
                  Track Order <ArrowRight size={14} />
                </button>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
