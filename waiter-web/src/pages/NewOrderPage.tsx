import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Minus,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Utensils,
  X,
} from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, MenuCategoryDto, MenuItemDto, OrderDto } from '../core/contracts';
import { WaiterTablesBoard } from '../components/WaiterTablesBoard';

export interface WaiterDraftLine {
  id: string;
  menuItem: MenuItemDto;
  variantId?: string;
  variantName?: string;
  modifierIds?: string[];
  addonNames?: string[];
  notes?: string;
  unitPriceMinor: number;
  quantity: number;
}

type DietFilter = 'ALL' | 'VEG' | 'NON_VEG';

function DietMark({ item }: { item: MenuItemDto }) {
  const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
  const tone = diet === 'VEG' ? 'veg' : diet === 'EGG' ? 'egg' : 'nonveg';
  return (
    <span className={`w-menu-diet w-menu-diet-${tone}`} title={diet.replace('_', ' ')} aria-label={diet}>
      <span />
    </span>
  );
}

export function NewOrderPage({
  step,
  categories,
  menuItems,
  tables,
  orders,
  currency,
  selectedTableId,
  selectedChairNumbers = [],
  noTableMode,
  addToOrderTarget,
  onPickTable,
  onChooseNoTable,
  onBackToTables,
  onClearAddToOrder,
  draftLines,
  orderNote,
  onChangeOrderNote,
  onUpdateQty,
  onPickItem,
  onSubmitOrder,
  searchQuery = '',
}: {
  step: 'table' | 'menu';
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  tables: DiningTableDto[];
  orders: OrderDto[];
  currency: string;
  selectedTableId: string;
  selectedChairNumbers?: number[];
  noTableMode: boolean;
  addToOrderTarget: OrderDto | null;
  onPickTable: (tableId: string, existingOrder: OrderDto | null, chairNumbers?: number[]) => void;
  onChooseNoTable: () => void;
  onBackToTables: () => void;
  onClearAddToOrder: () => void;
  draftLines: WaiterDraftLine[];
  orderNote: string;
  onChangeOrderNote: (note: string) => void;
  onUpdateQty: (idx: number, delta: number) => void;
  onPickItem: (item: MenuItemDto) => void;
  onSubmitOrder: () => Promise<void>;
  searchQuery?: string;
}) {
  const [localSearch, setLocalSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState('ALL');
  const [catDrawerOpen, setCatDrawerOpen] = useState(false);
  const [dietFilter, setDietFilter] = useState<DietFilter>('ALL');
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const effectiveSearch = (localSearch || searchQuery).trim().toLowerCase();

  const visibleTables = useMemo(() => {
    if (!effectiveSearch) return tables;
    return tables.filter(
      (t) =>
        t.tableNumber.toLowerCase().includes(effectiveSearch) ||
        (t.sectionName ?? '').toLowerCase().includes(effectiveSearch)
    );
  }, [effectiveSearch, tables]);

  const hasFavorites = useMemo(() => menuItems.some((m) => m.favorite), [menuItems]);

  const dietMatchedItems = useMemo(() => {
    return menuItems.filter((m) => {
      if (dietFilter === 'ALL') return true;
      const diet = m.dietaryType ?? (m.vegetarian ? 'VEG' : 'NON_VEG');
      if (dietFilter === 'VEG') return diet === 'VEG';
      return diet !== 'VEG';
    });
  }, [dietFilter, menuItems]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of dietMatchedItems) {
      map.set(m.categoryId, (map.get(m.categoryId) ?? 0) + 1);
    }
    return map;
  }, [dietMatchedItems]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active && (categoryCounts.get(c.id) ?? 0) > 0),
    [categories, categoryCounts]
  );

  const filteredItems = useMemo(() => {
    return dietMatchedItems.filter((m) => {
      if (effectiveSearch) {
        return (
          m.name.toLowerCase().includes(effectiveSearch) ||
          (m.shortCode ?? '').toLowerCase().includes(effectiveSearch)
        );
      }
      if (selectedCatId === 'FAVORITES') return hasFavorites ? Boolean(m.favorite) : true;
      if (selectedCatId && selectedCatId !== 'ALL') return m.categoryId === selectedCatId;
      return true;
    });
  }, [dietMatchedItems, effectiveSearch, hasFavorites, selectedCatId]);

  const sections = useMemo(() => {
    if (selectedCatId !== 'ALL' && selectedCatId !== 'FAVORITES' && !effectiveSearch) {
      const cat = categories.find((c) => c.id === selectedCatId);
      return filteredItems.length > 0
        ? [{ id: selectedCatId, name: cat?.name ?? 'Menu', items: filteredItems }]
        : [];
    }
    const grouped = activeCategories
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        items: filteredItems.filter((m) => m.categoryId === cat.id),
      }))
      .filter((s) => s.items.length > 0);

    const groupedIds = new Set(grouped.flatMap((g) => g.items.map((i) => i.id)));
    const uncategorized = filteredItems.filter((m) => !groupedIds.has(m.id));
    if (uncategorized.length > 0) {
      grouped.push({ id: 'other', name: 'Other Items', items: uncategorized });
    }
    return grouped;
  }, [activeCategories, categories, effectiveSearch, filteredItems, selectedCatId]);

  const draftTotal = draftLines.reduce((sum, l) => sum + l.unitPriceMinor * l.quantity, 0);
  const totalQty = draftLines.reduce((sum, l) => sum + l.quantity, 0);
  const canConfirm = draftLines.length > 0 && !submitting && (Boolean(selectedTableId) || noTableMode || Boolean(addToOrderTarget));

  const currentTable = tables.find((t) => t.id === selectedTableId) ?? null;
  const resolvedTableNum = addToOrderTarget?.tableNumber || currentTable?.tableNumber || '';
  const formattedTable = resolvedTableNum
    ? (/^table\b/i.test(resolvedTableNum.trim()) ? resolvedTableNum.trim() : `Table ${resolvedTableNum.trim()}`)
    : '';
  const chairLabel = selectedChairNumbers.length > 0
    ? ` (${selectedChairNumbers.map((c) => `C${c}`).join(', ')})`
    : '';
  const tableLabel = addToOrderTarget
    ? `${formattedTable || 'No Table'}${chairLabel} · Adding to ${addToOrderTarget.orderNumber}`
    : noTableMode
      ? 'No Table (Counter)'
      : formattedTable
        ? `${formattedTable}${chairLabel}`
        : 'Select a Table';

  const handleConfirm = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    try {
      setCartSheetOpen(false);
      await onSubmitOrder();
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 'table') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" className="w-no-table-btn" onClick={onChooseNoTable}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span className="w-app-icon tone-red" style={{ width: 32, height: 32, borderRadius: 8, flexShrink: 0 }}>
              <ShoppingBag size={16} />
            </span>
            <div style={{ textAlign: 'left', minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)' }}>No Table Number</div>
              <div className="k-muted" style={{ fontSize: 11.5 }}>
                Order without a table
              </div>
            </div>
          </div>
          <ArrowRight size={16} color="var(--primary)" style={{ flexShrink: 0 }} />
        </button>

        <WaiterTablesBoard
          tables={visibleTables}
          orders={orders}
          currency={currency}
          searchActive={Boolean(effectiveSearch)}
          onSelectTable={onPickTable}
        />
      </div>
    );
  }

  const renderCartContent = () => (
    <>
      <div className="w-kot-lines">
        {draftLines.map((d, idx) => (
          <div key={d.id} className="w-kot-line">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {d.menuItem.name}
                {d.variantName ? <span className="k-muted" style={{ fontWeight: 500 }}> ({d.variantName})</span> : null}
              </div>
              {d.addonNames && d.addonNames.length > 0 && (
                <div className="k-muted" style={{ fontSize: 11.5 }}>+ {d.addonNames.join(', ')}</div>
              )}
              {d.notes && (
                <div className="k-muted" style={{ fontSize: 11.5 }}>Note: {d.notes}</div>
              )}
              <div className="k-muted" style={{ marginTop: 2 }}>
                {formatMoneyMinor(d.unitPriceMinor * d.quantity, d.menuItem.currency)}
              </div>
            </div>
            <div className="w-qty-stepper">
              <button type="button" aria-label="Decrease quantity" onClick={() => onUpdateQty(idx, -1)}>
                <Minus size={14} />
              </button>
              <span>{d.quantity}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => onUpdateQty(idx, 1)}>
                <Plus size={14} />
              </button>
            </div>
          </div>
        ))}
        {draftLines.length === 0 && (
          <div className="k-muted" style={{ padding: '22px 0', textAlign: 'center' }}>
            Tap <strong>Add +</strong> on any dish to add it here.
          </div>
        )}
      </div>

      {!addToOrderTarget && (
        <div className="k-field" style={{ marginTop: 10, marginBottom: 0 }}>
          <input
            className="k-input"
            placeholder="Kitchen / Cashier note (optional)"
            value={orderNote}
            onChange={(e) => onChangeOrderNote(e.target.value)}
            style={{ fontSize: 13 }}
          />
        </div>
      )}

      <div className="k-between" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', fontWeight: 700, fontSize: 16 }}>
        <span>Total</span>
        <span>{formatMoneyMinor(draftTotal, currency)}</span>
      </div>

      <button
        type="button"
        className="k-btn k-btn-primary"
        style={{ width: '100%', marginTop: 12, padding: '12px 14px', justifyContent: 'center', fontSize: 14.5 }}
        disabled={!canConfirm}
        onClick={() => void handleConfirm()}
      >
        <Send size={15} />
        {submitting ? 'Confirming...' : addToOrderTarget ? 'Add & Confirm → Cashier' : 'Confirm → Cashier'}
      </button>
    </>
  );

  return (
    <>
      {/* Step 2 Bar: Back to Table Selection + Active Target */}
      <div className="w-step-bar">
        <div className="k-row" style={{ gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="k-btn k-btn-sm"
            onClick={() => {
              if (addToOrderTarget) onClearAddToOrder();
              onBackToTables();
            }}
          >
            <ArrowLeft size={14} /> Change Table
          </button>
          <span className="k-badge k-badge-info" style={{ fontSize: 12.5, padding: '5px 10px' }}>
            {tableLabel}
          </span>
        </div>
        {addToOrderTarget && (
          <button type="button" className="k-btn k-btn-sm" onClick={onClearAddToOrder}>
            New Order
          </button>
        )}
      </div>

      <div className="w-order-layout">
        <div className="w-menu-pane">
          {/* Handy Menu Search + Quick Category Browser */}
          <div className="k-card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="w-menu-search-box">
              <Search size={16} color="var(--text-muted)" />
              <input
                type="search"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Search dish name or short code..."
                aria-label="Search food items"
              />
              {localSearch && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setLocalSearch('')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)', display: 'inline-flex', padding: 2 }}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="k-between" style={{ gap: 8, flexWrap: 'wrap' }}>
              <div className="w-menu-diet-row">
                {(['ALL', 'VEG', 'NON_VEG'] as DietFilter[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`w-menu-chip ${dietFilter === d ? 'is-active' : ''}`}
                    onClick={() => setDietFilter(d)}
                  >
                    {d === 'ALL' ? 'All Food' : d === 'VEG' ? 'Veg' : 'Non-Veg'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`w-menu-chip ${catDrawerOpen ? 'is-active' : ''}`}
                onClick={() => setCatDrawerOpen((v) => !v)}
              >
                <LayoutGrid size={13} style={{ marginRight: 4, verticalAlign: 'text-bottom' }} />
                Categories ({activeCategories.length}){' '}
                {catDrawerOpen ? (
                  <ChevronUp size={13} style={{ marginLeft: 2, verticalAlign: 'text-bottom' }} />
                ) : (
                  <ChevronDown size={13} style={{ marginLeft: 2, verticalAlign: 'text-bottom' }} />
                )}
              </button>
            </div>

            {catDrawerOpen && (
              <div className="w-cat-drawer">
                <button
                  type="button"
                  className={`w-menu-chip ${selectedCatId === 'ALL' ? 'is-active' : ''}`}
                  style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 10 }}
                  onClick={() => {
                    setSelectedCatId('ALL');
                    setCatDrawerOpen(false);
                  }}
                >
                  All Items ({dietMatchedItems.length})
                </button>
                {hasFavorites && (
                  <button
                    type="button"
                    className={`w-menu-chip ${selectedCatId === 'FAVORITES' ? 'is-active' : ''}`}
                    style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 10 }}
                    onClick={() => {
                      setSelectedCatId('FAVORITES');
                      setCatDrawerOpen(false);
                    }}
                  >
                    Popular Dishes
                  </button>
                )}
                {activeCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`w-menu-chip ${selectedCatId === c.id ? 'is-active' : ''}`}
                    style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 10 }}
                    onClick={() => {
                      setSelectedCatId(c.id);
                      setCatDrawerOpen(false);
                    }}
                  >
                    {c.name} ({categoryCounts.get(c.id) ?? 0})
                  </button>
                ))}
              </div>
            )}

            <div className="w-menu-tabs" role="tablist" aria-label="Menu categories">
              <button
                type="button"
                className={`w-menu-tab ${selectedCatId === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setSelectedCatId('ALL')}
              >
                All ({dietMatchedItems.length})
              </button>
              {hasFavorites && (
                <button
                  type="button"
                  className={`w-menu-tab ${selectedCatId === 'FAVORITES' ? 'is-active' : ''}`}
                  onClick={() => setSelectedCatId('FAVORITES')}
                >
                  Popular
                </button>
              )}
              {activeCategories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`w-menu-tab ${selectedCatId === c.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedCatId(c.id)}
                >
                  {c.name} ({categoryCounts.get(c.id) ?? 0})
                </button>
              ))}
            </div>
          </div>

          <div className="w-menu-sections">
            {sections.length === 0 && (
              <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
                <div className="k-muted">
                  {effectiveSearch ? 'No food matches your search.' : 'No dishes available.'}
                </div>
              </div>
            )}

            {sections.map((sec) => (
              <section key={sec.id} className="w-menu-section">
                <div className="w-menu-section-head">
                  <h2>{sec.name}</h2>
                  <span>{sec.items.length}</span>
                </div>
                <div className="w-menu-list">
                  {sec.items.map((item) => {
                    const matchingIndices = draftLines
                      .map((l, idx) => (l.menuItem.id === item.id ? idx : -1))
                      .filter((idx) => idx >= 0);
                    const totalItemQty = matchingIndices.reduce((s, idx) => s + draftLines[idx].quantity, 0);
                    const lastIdx = matchingIndices[matchingIndices.length - 1] ?? -1;
                    const hasCustom = Boolean(
                      (item.variants && item.variants.length > 0) ||
                      (item.addonGroups && item.addonGroups.length > 0) ||
                      (item.modifiers && item.modifiers.length > 0)
                    );

                    return (
                      <article key={item.id} className={`w-menu-item w-menu-item-simple ${!item.available ? 'is-unavailable' : ''}`}>
                        <div className="w-menu-thumb-wrap w-menu-thumb-sm">
                          {item.imageUrl ? (
                            <img className="w-menu-thumb" src={item.imageUrl} alt="" loading="lazy" />
                          ) : (
                            <div className="w-menu-thumb w-menu-thumb-empty" aria-hidden="true">
                              <Utensils size={16} />
                            </div>
                          )}
                        </div>
                        <div className="w-menu-item-main">
                          <div className="w-menu-item-title">
                            <DietMark item={item} />
                            <h3>{item.name}</h3>
                          </div>
                          <div className="k-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            <span className="w-menu-price">
                              {formatMoneyMinor(item.basePriceMinor, item.currency)}
                            </span>
                            {item.shortCode && (
                              <span className="k-badge k-badge-neutral" style={{ fontSize: 10.5 }}>
                                #{item.shortCode}
                              </span>
                            )}
                            {hasCustom && (
                              <span className="k-muted" style={{ fontSize: 11 }}>
                                Customizable
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="w-menu-item-action">
                          {totalItemQty > 0 ? (
                            <div className="w-qty-stepper w-qty-stepper-red">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => lastIdx >= 0 && onUpdateQty(lastIdx, -1)}
                              >
                                <Minus size={13} />
                              </button>
                              <span>{totalItemQty}</span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() => onPickItem(item)}
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="w-menu-add"
                              disabled={!item.available}
                              onClick={() => onPickItem(item)}
                            >
                              {item.available ? 'Add +' : 'Out'}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>

        {/* Desktop Summary Card */}
        <aside className="k-card w-desktop-kot-card">
          <div className="k-between" style={{ marginBottom: 10 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>{tableLabel}</h3>
          </div>
          {renderCartContent()}
        </aside>
      </div>

      {draftLines.length > 0 && (
        <div className="w-mobile-kot-bar">
          <button type="button" className="w-mobile-kot-summary" onClick={() => setCartSheetOpen(true)}>
            <span className="w-mobile-kot-icon">
              <ShoppingBag size={18} />
              <span className="w-mobile-kot-count">{totalQty}</span>
            </span>
            <span style={{ textAlign: 'left', minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.2 }}>
                {totalQty} item{totalQty === 1 ? '' : 's'} · {formatMoneyMinor(draftTotal, currency)}
              </div>
              <div className="k-muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {tableLabel}
              </div>
            </span>
            <ChevronUp size={16} style={{ marginLeft: 'auto', flexShrink: 0 }} />
          </button>
          <button
            type="button"
            className="k-btn k-btn-primary"
            disabled={!canConfirm}
            onClick={() => void handleConfirm()}
          >
            {submitting ? 'Confirming...' : 'Confirm → Cashier'}
          </button>
        </div>
      )}

      {cartSheetOpen && (
        <div className="k-mobile-sheet-backdrop" onClick={() => setCartSheetOpen(false)}>
          <div className="k-mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="k-mobile-sheet-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{tableLabel}</div>
              </div>
              <button type="button" className="k-btn k-btn-sm" aria-label="Close order" onClick={() => setCartSheetOpen(false)}>
                <X size={16} />
              </button>
            </div>
            {renderCartContent()}
          </div>
        </div>
      )}
    </>
  );
}
