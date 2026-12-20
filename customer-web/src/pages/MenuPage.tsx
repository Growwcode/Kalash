import { useMemo, useState } from 'react';
import { ArrowLeft, Heart, QrCode, Search, ShoppingBag } from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import { getChannelBasePriceMinor } from '../VariationAddonModal';
import type { MenuCategoryDto, MenuItemDto, OrderType, PublicRestaurantDto } from '../core/contracts';

type MenuTab = 'menu' | 'deals' | 'bestsellers' | 'about' | 'reviews';

const TABS: { id: MenuTab; label: string }[] = [
  { id: 'menu', label: 'Menu' },
  { id: 'deals', label: 'Deals' },
  { id: 'bestsellers', label: 'Bestsellers' },
  { id: 'about', label: 'About' },
  { id: 'reviews', label: 'Reviews' },
];

function DietMark({ item }: { item: MenuItemDto }) {
  const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
  const tone = diet === 'VEG' ? 'veg' : diet === 'EGG' ? 'egg' : 'nonveg';
  return (
    <span className={`cust-menu-diet cust-menu-diet-${tone}`} title={diet.replace('_', ' ')} aria-label={diet}>
      <span />
    </span>
  );
}

export function MenuPage({
  selectedRestaurant,
  categories,
  menuItems,
  orderType,
  selectedSeatLabel,
  tableSectionName,
  cartCount,
  onBack,
  onChangeOrderType,
  onOpenTablePicker,
  onViewCart,
  onAddToCart,
}: {
  selectedRestaurant: PublicRestaurantDto | null;
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  orderType: OrderType;
  selectedSeatLabel?: string;
  tableSectionName?: string;
  cartCount: number;
  onBack: () => void;
  onChangeOrderType: (t: OrderType) => void;
  onOpenTablePicker: () => void;
  onViewCart: () => void;
  onAddToCart: (item: MenuItemDto) => void;
}) {
  const [tab, setTab] = useState<MenuTab>('menu');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of menuItems) {
      if (item.favorite) init[item.id] = true;
    }
    return init;
  });

  const categoryTagline = useMemo(() => {
    const names = categories.filter((c) => c.active).map((c) => c.name.replace(/&.*$/, '').trim()).slice(0, 3);
    return names.length > 0 ? names.join(' • ') : 'Dine-in • Pickup • Delivery';
  }, [categories]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (!item.available && tab === 'menu') {
        // still show unavailable but disabled
      }
      if (tab === 'bestsellers' && !(item.favorite || favorites[item.id])) return false;
      if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [favorites, menuItems, query, tab]);

  const sections = useMemo(() => {
    return categories
      .filter((c) => c.active)
      .map((cat) => ({
        cat,
        items: visibleItems.filter((m) => m.categoryId === cat.id),
      }))
      .filter((s) => s.items.length > 0);
  }, [categories, visibleItems]);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="cust-menu">
      <header className="cust-menu-top">
        <button type="button" className="cust-menu-icon-btn" onClick={onBack} aria-label="Back">
          <ArrowLeft size={22} strokeWidth={2.2} />
        </button>

        <div className="cust-menu-brand">
          <div className="cust-menu-logo" aria-hidden="true">
            <svg viewBox="0 0 40 40" width="34" height="34">
              <path
                d="M12 28c0-8 4-14 8-14s8 6 8 14M10 28h20M20 8c2.5 0 4 2 4 4.5S22 17 20 17s-4-2-4-4.5S17.5 8 20 8z"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="cust-menu-brand-text">
            <div className="cust-menu-name">{selectedRestaurant?.tenantName ?? 'Restaurant'}</div>
            <div className="cust-menu-tags">
              {selectedRestaurant?.branchName ? `${selectedRestaurant.branchName} • ${categoryTagline}` : categoryTagline}
            </div>
          </div>
        </div>

        <div className="cust-menu-top-actions">
          <button
            type="button"
            className="cust-menu-icon-btn"
            aria-label="Search"
            onClick={() => setSearchOpen((v) => !v)}
          >
            <Search size={20} strokeWidth={2.2} />
          </button>
          <button type="button" className="cust-menu-icon-btn cust-menu-bag" aria-label="Cart" onClick={onViewCart}>
            <ShoppingBag size={20} strokeWidth={2.2} />
            {cartCount > 0 && <span className="cust-menu-bag-count">{cartCount}</span>}
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="cust-menu-search">
          <Search size={16} />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dishes…"
            aria-label="Search dishes"
          />
        </div>
      )}

      <div className="cust-menu-tabs" role="tablist" aria-label="Menu sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`cust-menu-tab ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {selectedRestaurant && selectedSeatLabel && (
        <div className="cust-menu-seat-banner" role="status">
          <QrCode size={15} strokeWidth={2.3} />
          <span>
            <strong>{selectedRestaurant.tenantName}</strong>
            {selectedRestaurant.branchName ? ` (${selectedRestaurant.branchName})` : ''}
            {' · '}
            <strong>{selectedSeatLabel}</strong>
            {tableSectionName ? ` · ${tableSectionName}` : ''}
          </span>
        </div>
      )}

      {tab === 'menu' && (
        <div className="cust-menu-order-row">
          {(['DINE_IN', 'ONLINE_PICKUP', 'DELIVERY'] as OrderType[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`cust-menu-chip ${orderType === t ? 'is-active' : ''}`}
              onClick={() => onChangeOrderType(t)}
            >
              {t === 'DINE_IN' ? 'Dine In' : t === 'ONLINE_PICKUP' ? 'Pickup' : 'Delivery'}
            </button>
          ))}
          {orderType === 'DINE_IN' && (
            <button type="button" className="cust-menu-chip" onClick={onOpenTablePicker}>
              {selectedSeatLabel || 'Pick table'}
            </button>
          )}
        </div>
      )}

      <div className="cust-menu-body">
        {tab === 'about' && (
          <div className="cust-menu-panel">
            <h2>{selectedRestaurant?.tenantName}</h2>
            <p>{selectedRestaurant?.branchName}</p>
            <p className="cust-menu-muted">{selectedRestaurant?.address}</p>
            <p className="cust-menu-muted">Hours: {selectedRestaurant?.businessHours}</p>
          </div>
        )}

        {tab === 'reviews' && (
          <div className="cust-menu-panel">
            <h2>Guest favourites</h2>
            <p className="cust-menu-muted">Reviews will appear here after diners leave feedback.</p>
          </div>
        )}

        {tab === 'deals' && (
          <div className="cust-menu-panel">
            <h2>Deals</h2>
            <p className="cust-menu-muted">Apply coupons like WELCOME10 or FEAST100 at checkout.</p>
          </div>
        )}

        {(tab === 'menu' || tab === 'bestsellers') && sections.length === 0 && (
          <div className="cust-menu-panel">
            <p className="cust-menu-muted">{query ? 'No dishes match your search.' : 'No menu items available yet.'}</p>
          </div>
        )}

        {(tab === 'menu' || tab === 'bestsellers') &&
          sections.map(({ cat, items }) => (
            <section key={cat.id} className="cust-menu-section">
              <div className="cust-menu-section-head">
                <h2>{cat.name}</h2>
                <span>{items.length} item{items.length === 1 ? '' : 's'}</span>
              </div>
              <div className="cust-menu-list">
                {items.map((item) => {
                  const price = getChannelBasePriceMinor(item, orderType);
                  const liked = Boolean(favorites[item.id]);
                  return (
                    <article key={item.id} className="cust-menu-item">
                      <div className="cust-menu-thumb-wrap">
                        {item.imageUrl ? (
                          <img className="cust-menu-thumb" src={item.imageUrl} alt="" loading="lazy" />
                        ) : (
                          <div className="cust-menu-thumb cust-menu-thumb-empty" aria-hidden="true" />
                        )}
                      </div>
                      <div className="cust-menu-item-main">
                        <div className="cust-menu-item-top">
                          <div className="cust-menu-item-title">
                            <h3>{item.name}</h3>
                            <DietMark item={item} />
                          </div>
                          <button
                            type="button"
                            className={`cust-menu-heart ${liked ? 'is-on' : ''}`}
                            aria-label={liked ? 'Remove favourite' : 'Save favourite'}
                            onClick={() => toggleFavorite(item.id)}
                          >
                            <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                        <p className="cust-menu-desc">{item.description}</p>
                        {item.includedItems && item.includedItems.length > 0 && (
                          <div style={{ marginTop: 4, marginBottom: 6, fontSize: 11.5, color: '#4b5563', lineHeight: 1.4 }}>
                            <span style={{ fontWeight: 700, color: '#1f2937' }}>Includes: </span>
                            {item.includedItems.join(' · ')}
                          </div>
                        )}
                        <div className="cust-menu-item-bottom">
                          <div>
                            <div className="cust-menu-price">{formatMoneyMinor(price, item.currency)}</div>
                          </div>
                          <button
                            type="button"
                            className="cust-menu-add"
                            disabled={!item.available}
                            onClick={() => onAddToCart(item)}
                          >
                            {item.available ? 'Add +' : 'Sold out'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}
