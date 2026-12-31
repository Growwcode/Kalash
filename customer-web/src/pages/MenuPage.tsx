import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, Heart, QrCode, Search, ShoppingBag, SlidersHorizontal, X } from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import { getChannelBasePriceMinor } from '../VariationAddonModal';
import type { CartEntry } from './CartPage';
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
  loading = false,
  orderType,
  selectedSeatLabel,
  tableSectionName,
  cart = [],
  cartCount,
  cartSubtotalMinor = 0,
  initialTab = 'all',
  dietFilter = 'ALL',
  onChangeDietFilter,
  onBack,
  onViewCart,
  onAddToCart,
  onDecrementItem,
}: {
  selectedRestaurant: PublicRestaurantDto | null;
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  loading?: boolean;
  orderType: OrderType;
  selectedSeatLabel?: string;
  tableSectionName?: string;
  cart?: CartEntry[];
  cartCount: number;
  cartSubtotalMinor?: number;
  initialTab?: MenuTab;
  dietFilter?: DietFilter;
  onChangeDietFilter?: (next: DietFilter) => void;
  onBack: () => void;
  onViewCart: () => void;
  onAddToCart: (item: MenuItemDto) => void;
  onDecrementItem?: (itemId: string) => void;
}) {
  const [activeFilter, setActiveFilter] = useState<string>(initialTab);
  useEffect(() => {
    setActiveFilter(initialTab);
  }, [initialTab]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterWrapRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!filtersOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltersOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [filtersOpen]);

  useEffect(() => {
    if (searchOpen) {
      const id = window.setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
    searchInputRef.current?.blur();
    return undefined;
  }, [searchOpen]);

  const [favorites, setFavorites] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const item of menuItems) {
      if (item.favorite) init[item.id] = true;
    }
    return init;
  });

  const qtyByItemId = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cart) {
      map.set(entry.item.id, (map.get(entry.item.id) ?? 0) + entry.quantity);
    }
    return map;
  }, [cart]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active !== false && menuItems.some((m) => m.categoryId === c.id)),
    [categories, menuItems]
  );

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

  const currency = cart[0]?.item.currency || menuItems[0]?.currency || selectedRestaurant?.currency || 'INR';

  const activeCategoryName =
    activeFilter === 'specials'
      ? 'Popular'
      : activeFilter !== 'all'
        ? activeCategories.find((c) => c.id === activeFilter)?.name ?? ''
        : '';
  const activeDietLabel = dietFilter === 'VEG' ? 'Veg' : dietFilter === 'NON_VEG' ? 'Non-Veg' : '';
  const activeFilterParts = [activeDietLabel, activeCategoryName].filter(Boolean);
  const activeFilterCount = activeFilterParts.length;
  const activeFilterSummary = activeFilterParts.join(' · ');

  return (
    <div className="cust-menu" style={{ paddingBottom: cartCount > 0 ? 84 : 24 }}>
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
            <div className="cust-menu-brand-text" style={{ textAlign: 'center' }}>
              <div className="cust-menu-name">{selectedRestaurant?.tenantName ?? 'Menu'}</div>
              <div className="cust-menu-tags">
                {orderType === 'TAKEAWAY'
                  ? `${selectedRestaurant?.branchName ? `${selectedRestaurant.branchName} · ` : ''}Take Away`
                  : selectedSeatLabel
                    ? `${selectedRestaurant?.branchName ? `${selectedRestaurant.branchName} · ` : ''}${selectedSeatLabel}`
                    : selectedRestaurant?.branchName || 'Dine In'}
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
              aria-label="My Plate"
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

      {/* Compact Filters Bar Under Navbar */}
      <div className="cust-menu-filter-bar" ref={filterWrapRef}>
        <div className="cust-menu-filter-bar-row">
          <button
            type="button"
            className={`cust-menu-filter-btn ${filtersOpen ? 'is-open' : ''} ${activeFilterCount > 0 ? 'has-active' : ''}`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={15} strokeWidth={2.2} />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="cust-menu-filter-badge">{activeFilterCount}</span>
            )}
            <ChevronDown size={15} className="cust-menu-filter-chevron" />
          </button>

          {activeFilterSummary && (
            <div className="cust-menu-filter-summary">
              <span>{activeFilterSummary}</span>
              <button
                type="button"
                className="cust-menu-filter-clear"
                onClick={() => {
                  setActiveFilter('all');
                  onChangeDietFilter?.('ALL');
                }}
                aria-label="Clear filters"
              >
                <X size={13} />
              </button>
            </div>
          )}
        </div>

        {filtersOpen && (
          <div className="cust-menu-filter-panel" role="region" aria-label="Menu filters">
            {onChangeDietFilter && (
              <div className="cust-menu-filter-group">
                <div className="cust-menu-filter-group-head">
                  <span className="cust-menu-filter-group-label">Dietary</span>
                  <button
                    type="button"
                    className="cust-menu-filter-done"
                    onClick={() => setFiltersOpen(false)}
                  >
                    Done
                  </button>
                </div>
                <div className="cust-menu-filter-chips" role="group" aria-label="Dietary filter">
                  <button
                    type="button"
                    className={`cust-menu-tab ${dietFilter === 'ALL' ? 'is-active' : ''}`}
                    onClick={() => onChangeDietFilter('ALL')}
                  >
                    All Food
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
                </div>
              </div>
            )}

            <div className="cust-menu-filter-group">
              <div className="cust-menu-filter-group-head">
                <span className="cust-menu-filter-group-label">Categories</span>
                {!onChangeDietFilter && (
                  <button
                    type="button"
                    className="cust-menu-filter-done"
                    onClick={() => setFiltersOpen(false)}
                  >
                    Done
                  </button>
                )}
              </div>
              <div className="cust-menu-filter-chips" role="tablist" aria-label="Menu categories">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === 'all'}
                  className={`cust-menu-tab ${activeFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setActiveFilter('all')}
                >
                  All Categories
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === 'specials'}
                  className={`cust-menu-tab ${activeFilter === 'specials' ? 'is-active' : ''}`}
                  onClick={() => setActiveFilter('specials')}
                >
                  Popular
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
          </div>
        )}
      </div>

      {selectedRestaurant && (selectedSeatLabel || orderType === 'TAKEAWAY') && (
        <div className="cust-menu-seat-banner" role="status">
          {orderType === 'TAKEAWAY' ? <ShoppingBag size={15} strokeWidth={2.3} /> : <QrCode size={15} strokeWidth={2.3} />}
          <span>
            {orderType === 'TAKEAWAY' ? (
              <>
                <strong>Take Away</strong> · Order now &amp; pay at counter to confirm
              </>
            ) : (
              <>
                <strong>{selectedSeatLabel}</strong>
                {tableSectionName ? ` · ${tableSectionName}` : ''}
              </>
            )}
          </span>
        </div>
      )}

      <div className="cust-menu-body">
        {sections.length === 0 && (() => {
          if (loading && menuItems.length === 0) {
            return (
              <div className="cust-menu-panel">
                <div style={{ display: 'grid', placeItems: 'center', gap: 10, padding: '18px 0' }} role="status">
                  <div className="k-loader-ring" aria-hidden="true" />
                  <p className="cust-menu-muted" style={{ margin: 0 }}>Loading menu...</p>
                </div>
              </div>
            );
          }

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
                : 'No popular dishes marked yet — tap All Categories to browse.';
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
                const qtyInCart = qtyByItemId.get(item.id) ?? 0;
                const hasCustom = Boolean(
                  (item.variants && item.variants.length > 0) ||
                  (item.addonGroups && item.addonGroups.length > 0) ||
                  (item.modifiers && item.modifiers.length > 0)
                );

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
                          <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      {item.description && <p className="cust-menu-desc">{item.description}</p>}
                      {item.includedItems && item.includedItems.length > 0 && (
                        <div className="cust-menu-includes">
                          <strong>Includes: </strong>
                          {item.includedItems.join(' · ')}
                        </div>
                      )}
                      <div className="cust-menu-item-bottom">
                        <div>
                          <div className="cust-menu-price">{formatMoneyMinor(price, item.currency)}</div>
                          {hasCustom && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Customizable</span>
                          )}
                        </div>
                        {qtyInCart > 0 && onDecrementItem ? (
                          <div className="cust-qty-pill cust-qty-pill-primary">
                            <button
                              type="button"
                              aria-label={`Remove ${item.name}`}
                              onClick={() => onDecrementItem(item.id)}
                            >
                              −
                            </button>
                            <span>{qtyInCart}</span>
                            <button
                              type="button"
                              aria-label={`Add another ${item.name}`}
                              disabled={!item.available}
                              onClick={() => onAddToCart(item)}
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="cust-menu-add"
                            disabled={!item.available}
                            onClick={() => onAddToCart(item)}
                          >
                            {item.available ? 'Add +' : 'Sold out'}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {cartCount > 0 && (
        <div className="cust-menu-bottom-bar">
          <button type="button" className="cust-menu-bottom-btn" onClick={onViewCart}>
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontSize: 12, opacity: 0.9 }}>
                {cartCount} item{cartCount === 1 ? '' : 's'} added
              </div>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>
                {formatMoneyMinor(cartSubtotalMinor, currency)}
              </div>
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14.5 }}>
              View Plate <ArrowRight size={17} />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
