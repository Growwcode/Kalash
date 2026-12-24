import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Heart, QrCode, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import { getChannelBasePriceMinor } from '../VariationAddonModal';
import type { MenuCategoryDto, MenuItemDto, OrderType, PublicRestaurantDto } from '../core/contracts';

export type MenuTab = 'all' | 'specials';
export type DietFilter = 'ALL' | 'VEG' | 'NON_VEG';

function itemMatchesDiet(item: MenuItemDto, dietFilter: DietFilter): boolean {
  if (dietFilter === 'ALL') return true;
  const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
  if (dietFilter === 'VEG') return diet === 'VEG';
  return diet !== 'VEG';
}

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
  initialTab = 'all',
  dietFilter = 'ALL',
  onChangeDietFilter,
  onBack,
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
  initialTab?: MenuTab;
  dietFilter?: DietFilter;
  onChangeDietFilter?: (next: DietFilter) => void;
  onBack: () => void;
  onViewCart: () => void;
  onAddToCart: (item: MenuItemDto) => void;
}) {
  const [activeFilter, setActiveFilter] = useState<string>(initialTab);
  useEffect(() => {
    setActiveFilter(initialTab);
  }, [initialTab]);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [fabCompact, setFabCompact] = useState(false);
  const lastScrollYRef = useRef(0);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
    searchInputRef.current?.blur();
    return undefined;
  }, [searchOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastScrollYRef.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollYRef.current;
      if (y <= 32) {
        setFabCompact(false);
      } else if (delta > 6) {
        setFabCompact(true);
      } else if (delta < -6) {
        setFabCompact(false);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!filterOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [filterOpen]);
  const [favorites, setFavorites] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of menuItems) {
      if (item.favorite) init[item.id] = true;
    }
    return init;
  });

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active !== false && menuItems.some((m) => m.categoryId === c.id)),
    [categories, menuItems]
  );

  const categoryTagline = useMemo(() => {
    const names = activeCategories.map((c) => c.name.replace(/&.*$/, '').trim()).slice(0, 3);
    if (names.length > 0) return names.join(' • ');
    const channels = ['Dine-in'];
    if (selectedRestaurant?.pickupEnabled) channels.push('Pickup');
    if (selectedRestaurant?.deliveryEnabled) channels.push('Delivery');
    return channels.join(' • ');
  }, [activeCategories, selectedRestaurant?.deliveryEnabled, selectedRestaurant?.pickupEnabled]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (!itemMatchesDiet(item, dietFilter)) return false;
      if (activeFilter === 'specials' && !(item.favorite || favorites[item.id])) return false;
      if (activeFilter !== 'all' && activeFilter !== 'specials' && item.categoryId !== activeFilter) return false;
      if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeFilter, dietFilter, favorites, menuItems, query]);

  const sections = useMemo(() => {
    const activeCats = categories.filter((c) => c.active !== false);
    const catIds = new Set(activeCats.map((c) => c.id));
    const grouped = activeCats
      .map((cat) => ({
        cat,
        items: visibleItems.filter((m) => m.categoryId === cat.id),
      }))
      .filter((s) => s.items.length > 0);
    const uncategorized = visibleItems.filter((m) => !catIds.has(m.categoryId));
    if (uncategorized.length > 0) {
      grouped.push({
        cat: { id: '__other', tenantId: '', name: 'Menu', sortOrder: 999, active: true },
        items: uncategorized,
      });
    }
    return grouped;
  }, [categories, visibleItems]);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="cust-menu">
      <header className={`cust-menu-top ${searchOpen ? 'is-searching' : ''}`}>
        <div className="cust-menu-nav-row" aria-hidden={searchOpen}>
          <button
            type="button"
            className="cust-menu-icon-btn"
            onClick={onBack}
            aria-label="Back"
            tabIndex={searchOpen ? -1 : 0}
          >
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
              <div className="cust-menu-name">{selectedRestaurant?.tenantName ?? ''}</div>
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
              tabIndex={searchOpen ? -1 : 0}
              onClick={() => setSearchOpen(true)}
            >
              <Search size={20} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              className="cust-menu-icon-btn cust-menu-bag"
              aria-label="Cart"
              tabIndex={searchOpen ? -1 : 0}
              onClick={onViewCart}
            >
              <ShoppingBag size={20} strokeWidth={2.2} />
              {cartCount > 0 && <span className="cust-menu-bag-count">{cartCount}</span>}
            </button>
          </div>
        </div>

        <div className="cust-menu-search-layer" aria-hidden={!searchOpen}>
          <div className="cust-menu-search">
            <Search size={17} strokeWidth={2.1} />
            <input
              ref={searchInputRef}
              value={query}
              tabIndex={searchOpen ? 0 : -1}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuery('');
                  setSearchOpen(false);
                }
              }}
              placeholder="Search dishes…"
              aria-label="Search dishes"
            />
            <button
              type="button"
              className="cust-menu-search-close"
              aria-label="Close search"
              tabIndex={searchOpen ? 0 : -1}
              onClick={() => {
                setQuery('');
                setSearchOpen(false);
              }}
            >
              <X size={17} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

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

      <div className="cust-menu-body">
        {sections.length === 0 && (() => {
          const hasQuery = Boolean(query.trim());
          const dietLabel = dietFilter === 'NON_VEG' ? 'Non-Veg' : dietFilter === 'VEG' ? 'Veg' : '';
          const canResetDiet = dietFilter !== 'ALL' && Boolean(onChangeDietFilter);
          const canResetFilter = activeFilter !== 'all';
          const showResetButton =
            Boolean(selectedRestaurant) &&
            menuItems.length > 0 &&
            (hasQuery || canResetFilter || canResetDiet);

          let message = 'No menu items available yet.';
          if (!selectedRestaurant) {
            message = 'Unable to load restaurant menu. Check that your backend is running and VITE_API_BASE_URL is configured.';
          } else if (menuItems.length > 0) {
            if (hasQuery) {
              message = `No${dietLabel ? ` ${dietLabel}` : ''} dishes match your search.`;
            } else if (activeFilter === 'specials') {
              message = dietLabel
                ? `No ${dietLabel} special dishes found.`
                : 'No special dishes marked yet.';
            } else if (dietLabel) {
              message = `No ${dietLabel} dishes found.`;
            } else if (canResetFilter) {
              message = 'No dishes found in this category.';
            }
          }

          return (
            <div
              className="cust-menu-panel"
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}
            >
              <p className="cust-menu-muted">{message}</p>
              {showResetButton && (
                <button
                  type="button"
                  className="cust-menu-add"
                  onClick={() => {
                    if (hasQuery) setQuery('');
                    if (canResetFilter) setActiveFilter('all');
                    if (canResetDiet) onChangeDietFilter?.('ALL');
                  }}
                >
                  Show All Dishes
                </button>
              )}
            </div>
          );
        })()}

        {sections.map(({ cat, items }) => (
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
                          <div className="cust-menu-includes">
                            <strong>Includes: </strong>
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

      <div className="cust-menu-filter-dock" ref={filterWrapRef}>
        <div
          className={`cust-menu-filter-tray ${filterOpen ? 'is-open' : ''}`}
          aria-hidden={!filterOpen}
        >
          {onChangeDietFilter && (
            <div className="cust-menu-tray-row" role="group" aria-label="Dietary preference">
              <button
                type="button"
                className={`cust-menu-tab ${dietFilter === 'ALL' ? 'is-active' : ''}`}
                onClick={() => onChangeDietFilter('ALL')}
              >
                All
              </button>
              <button
                type="button"
                className={`cust-menu-tab cust-menu-diet-pill ${dietFilter === 'VEG' ? 'is-veg-active' : ''}`}
                onClick={() => onChangeDietFilter(dietFilter === 'VEG' ? 'ALL' : 'VEG')}
              >
                <span className="cust-menu-diet cust-menu-diet-veg" aria-hidden="true"><span /></span>
                <span>Veg</span>
              </button>
              <button
                type="button"
                className={`cust-menu-tab cust-menu-diet-pill ${dietFilter === 'NON_VEG' ? 'is-nonveg-active' : ''}`}
                onClick={() => onChangeDietFilter(dietFilter === 'NON_VEG' ? 'ALL' : 'NON_VEG')}
              >
                <span className="cust-menu-diet cust-menu-diet-nonveg" aria-hidden="true"><span /></span>
                <span>Non-Veg</span>
              </button>
              {(activeFilter !== 'all' || dietFilter !== 'ALL') && (
                <button
                  type="button"
                  className="cust-menu-tab"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => {
                    setActiveFilter('all');
                    onChangeDietFilter('ALL');
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          )}

          <div className="cust-menu-tray-scroll" role="tablist" aria-label="Menu categories">
            <button
              type="button"
              role="tab"
              aria-selected={activeFilter === 'all'}
              className={`cust-menu-tab ${activeFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setActiveFilter('all')}
            >
              All Menu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeFilter === 'specials'}
              className={`cust-menu-tab ${activeFilter === 'specials' ? 'is-active' : ''}`}
              onClick={() => setActiveFilter('specials')}
            >
              Specials
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={activeFilter === cat.id}
                className={`cust-menu-tab ${activeFilter === cat.id ? 'is-active' : ''}`}
                onClick={() => setActiveFilter(cat.id)}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {(() => {
          const activeFilterCount = (activeFilter !== 'all' ? 1 : 0) + (dietFilter !== 'ALL' ? 1 : 0);
          const collapsed = fabCompact && !filterOpen;
          return (
            <button
              type="button"
              className={`cust-menu-fab ${collapsed ? 'is-compact' : ''}`}
              onClick={() => setFilterOpen((v) => !v)}
              aria-label={filterOpen ? 'Close filter tray' : 'Filter menu'}
              aria-expanded={filterOpen}
            >
              {filterOpen ? (
                <X size={17} strokeWidth={2.3} />
              ) : (
                <SlidersHorizontal size={17} strokeWidth={2.2} />
              )}
              <span className="cust-menu-fab-label">{filterOpen ? 'Close' : 'Filter'}</span>
              {activeFilterCount > 0 && <span className="cust-menu-fab-count">{activeFilterCount}</span>}
            </button>
          );
        })()}
      </div>
    </div>
  );
}
