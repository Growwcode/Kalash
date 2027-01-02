import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronUp, Minus, Plus, ShoppingBag, Utensils, X } from 'lucide-react';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, MenuCategoryDto, MenuItemDto, OrderDto } from '../core/contracts';

export interface WaiterDraftLine {
  id: string;
  menuItem: MenuItemDto;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  addonNames: string[];
  unitPriceMinor: number;
  quantity: number;
  notes: string;
}

type DietFilter = 'ALL' | 'VEG' | 'NON_VEG' | 'EGG';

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
  categories,
  menuItems,
  tables,
  orders,
  selectedTableId,
  selectedChairNumbers,
  onSelectTableId,
  onSelectChairs,
  addToOrderTarget,
  onClearAddToOrder,
  draftLines,
  onUpdateQty,
  onPickItem,
  onSubmitOrder,
  onBackToTables,
  searchQuery = '',
}: {
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  tables: DiningTableDto[];
  orders: OrderDto[];
  selectedTableId: string;
  selectedChairNumbers: number[];
  onSelectTableId: (id: string) => void;
  onSelectChairs: (chairs: number[]) => void;
  addToOrderTarget: OrderDto | null;
  onClearAddToOrder: () => void;
  draftLines: WaiterDraftLine[];
  onUpdateQty: (idx: number, delta: number) => void;
  onPickItem: (item: MenuItemDto) => void;
  onSubmitOrder: (saveAsDraft: boolean) => Promise<void>;
  onBackToTables?: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}) {
  const [selectedCatId, setSelectedCatId] = useState('ALL');
  const [dietFilter, setDietFilter] = useState<DietFilter>('ALL');
  const [cartSheetOpen, setCartSheetOpen] = useState(false);

  const hasFavorites = useMemo(() => menuItems.some((m) => m.favorite), [menuItems]);

  const filteredWaiterItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((m) => {
      if (dietFilter !== 'ALL') {
        const diet = m.dietaryType ?? (m.vegetarian ? 'VEG' : 'NON_VEG');
        if (diet !== dietFilter) return false;
      }
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          (m.description ?? '').toLowerCase().includes(q) ||
          (m.shortCode ?? '').toLowerCase().includes(q)
        );
      }
      if (selectedCatId === 'FAVORITES') return hasFavorites ? Boolean(m.favorite) : true;
      if (selectedCatId && selectedCatId !== 'ALL') return m.categoryId === selectedCatId;
      return true;
    });
  }, [dietFilter, hasFavorites, menuItems, searchQuery, selectedCatId]);

  const sections = useMemo(() => {
    if (selectedCatId !== 'ALL' && selectedCatId !== 'FAVORITES' && !searchQuery.trim()) {
      const cat = categories.find((c) => c.id === selectedCatId);
      return filteredWaiterItems.length > 0
        ? [{ id: selectedCatId, name: cat?.name ?? 'Menu', items: filteredWaiterItems }]
        : [];
    }
    const grouped = categories
      .filter((c) => c.active)
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        items: filteredWaiterItems.filter((m) => m.categoryId === cat.id),
      }))
      .filter((s) => s.items.length > 0);

    const groupedIds = new Set(grouped.flatMap((g) => g.items.map((i) => i.id)));
    const uncategorized = filteredWaiterItems.filter((m) => !groupedIds.has(m.id));
    if (uncategorized.length > 0) {
      grouped.push({ id: 'other', name: 'Other Items', items: uncategorized });
    }
    return grouped;
  }, [categories, filteredWaiterItems, searchQuery, selectedCatId]);

  const draftTotal = draftLines.reduce(
    (sum, l) => sum + (l.unitPriceMinor ?? l.menuItem.basePriceMinor) * l.quantity,
    0
  );
  const totalQty = draftLines.reduce((sum, l) => sum + l.quantity, 0);

  const currentTable = tables.find((t) => t.id === selectedTableId) ?? null;
  const tableLabel = addToOrderTarget
    ? `Add KOT · ${addToOrderTarget.orderNumber}`
    : currentTable
      ? `Table ${currentTable.tableNumber}${selectedChairNumbers.length > 0 ? ` · ${selectedChairNumbers.map((c) => `C${c}`).join(', ')}` : ' · Full'}`
      : 'No Table (NA)';

  const renderCartContent = () => {
    const activeOnTable = currentTable
      ? orders.filter((o) => o.tableId === currentTable.id && !['PAID', 'CANCELLED', 'HOLD'].includes(o.status))
      : [];
    const hasFullOrder = activeOnTable.some((o) => !o.chairNumbers || o.chairNumbers.length === 0);
    const occupiedSet = new Set<number>();
    if (currentTable) {
      for (const o of activeOnTable) {
        if (!o.chairNumbers || o.chairNumbers.length === 0) {
          for (let c = 1; c <= currentTable.capacity; c++) occupiedSet.add(c);
        } else {
          for (const c of o.chairNumbers) occupiedSet.add(c);
        }
      }
    }

    return (
      <>
        {!addToOrderTarget && (
          <>
            <div className="k-field">
              <label className="k-label">Table</label>
              <select
                className="k-select"
                value={selectedTableId}
                onChange={(e) => {
                  onSelectTableId(e.target.value);
                  onSelectChairs([]);
                }}
              >
                <option value="">No Table (NA / Extra)</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    Table {t.tableNumber} ({t.capacity} Chairs · {t.status})
                  </option>
                ))}
              </select>
            </div>
            {currentTable && (
              <div className="k-field">
                <label className="k-label">
                  Seat / Chair ({selectedChairNumbers.length > 0 ? selectedChairNumbers.map((c) => `C${c}`).join(', ') : 'Full Table'})
                </label>
                <div className="k-row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    disabled={activeOnTable.length > 0}
                    className={`k-btn k-btn-sm ${selectedChairNumbers.length === 0 && activeOnTable.length === 0 ? 'k-btn-primary' : ''}`}
                    onClick={() => onSelectChairs([])}
                  >
                    Full Table
                  </button>
                  {!hasFullOrder &&
                    Array.from({ length: Math.max(1, currentTable.capacity) }, (_, i) => i + 1).map((c) => {
                      const busy = occupiedSet.has(c);
                      const selected = selectedChairNumbers.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={busy}
                          className={`k-btn k-btn-sm ${selected ? 'k-btn-primary' : ''}`}
                          style={busy ? { background: '#fef9c3', borderColor: '#eab308', color: '#713f12' } : undefined}
                          onClick={() =>
                            onSelectChairs(
                              selected
                                ? selectedChairNumbers.filter((x) => x !== c)
                                : [...selectedChairNumbers, c].sort((a, b) => a - b)
                            )
                          }
                        >
                          {busy ? `C${c} Busy` : `C${c}`}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </>
        )}

        <div className="w-kot-lines">
          {draftLines.map((d, idx) => (
            <div key={d.id ?? idx} className="w-kot-line">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                  {d.menuItem.name}
                  {d.variantName ? ` (${d.variantName})` : ''}
                </div>
                {d.addonNames && d.addonNames.length > 0 && (
                  <div className="k-muted">+ {d.addonNames.join(', ')}</div>
                )}
                {d.notes && <div className="k-muted">Note: {d.notes}</div>}
                <div className="k-muted" style={{ marginTop: 2 }}>
                  {formatMoneyMinor((d.unitPriceMinor ?? d.menuItem.basePriceMinor) * d.quantity, d.menuItem.currency)}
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
              Tap dishes from the menu to build your KOT.
            </div>
          )}
        </div>

        <div className="k-between" style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', fontWeight: 700, fontSize: 15 }}>
          <span>Estimated Total</span>
          <span>{formatMoneyMinor(draftTotal)}</span>
        </div>

        <div className="k-row" style={{ marginTop: 12 }}>
          {!addToOrderTarget && (
            <button
              type="button"
              className="k-btn"
              style={{ flex: 1 }}
              disabled={draftLines.length === 0}
              onClick={() => {
                setCartSheetOpen(false);
                void onSubmitOrder(true);
              }}
            >
              Hold / Draft
            </button>
          )}
          <button
            type="button"
            className="k-btn k-btn-primary"
            style={{ flex: 2 }}
            disabled={draftLines.length === 0}
            onClick={() => {
              setCartSheetOpen(false);
              void onSubmitOrder(false);
            }}
          >
            {addToOrderTarget ? 'Send Added KOT' : 'Send KOT to Kitchen'}
          </button>
        </div>
      </>
    );
  };

  if (!selectedTableId && !addToOrderTarget) {
    return (
      <div className="k-card" style={{ textAlign: 'center', padding: 32 }}>
        <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Select a Table First</div>
        <div className="k-muted" style={{ marginBottom: 16 }}>
          Choose a table from My Tables or Areas &amp; Tables to take or add an order.
        </div>
        {onBackToTables && (
          <button type="button" className="k-btn k-btn-primary" onClick={onBackToTables}>
            <Utensils size={15} /> Go to My Tables
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="k-between" style={{ marginBottom: 10 }}>
        <div className="k-row" style={{ gap: 8 }}>
          {onBackToTables && (
            <button type="button" className="k-btn k-btn-sm" onClick={onBackToTables}>
              <ArrowLeft size={14} /> Tables
            </button>
          )}
          <button
            type="button"
            className="k-btn k-btn-sm w-table-pill-btn"
            onClick={() => setCartSheetOpen(true)}
          >
            <Utensils size={14} />
            <span>{tableLabel}</span>
          </button>
        </div>
      </div>

      <div className="w-order-layout">
        <div className="w-menu-pane">

          <div className="w-menu-tabs" role="tablist" aria-label="Menu categories">
            <button
              type="button"
              className={`w-menu-tab ${selectedCatId === 'ALL' ? 'is-active' : ''}`}
              onClick={() => setSelectedCatId('ALL')}
            >
              All
            </button>
            {hasFavorites && (
              <button
                type="button"
                className={`w-menu-tab ${selectedCatId === 'FAVORITES' ? 'is-active' : ''}`}
                onClick={() => setSelectedCatId('FAVORITES')}
              >
                Bestsellers
              </button>
            )}
            {categories
              .filter((c) => c.active)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`w-menu-tab ${selectedCatId === c.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedCatId(c.id)}
                >
                  {c.name}
                </button>
              ))}
          </div>

          <div className="w-menu-diet-row">
            {(['ALL', 'VEG', 'NON_VEG', 'EGG'] as DietFilter[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`w-menu-chip ${dietFilter === d ? 'is-active' : ''}`}
                onClick={() => setDietFilter(d)}
              >
                {d === 'ALL' ? 'All Diet' : d === 'VEG' ? 'Veg' : d === 'NON_VEG' ? 'Non-Veg' : 'Egg'}
              </button>
            ))}
          </div>

          <div className="w-menu-sections">
            {sections.length === 0 && (
              <div className="k-card" style={{ textAlign: 'center', padding: 28 }}>
                <div className="k-muted">
                  {searchQuery ? 'No dishes match your search.' : 'No menu items available.'}
                </div>
              </div>
            )}

            {sections.map((sec) => (
              <section key={sec.id} className="w-menu-section">
                <div className="w-menu-section-head">
                  <h2>{sec.name}</h2>
                  <span>
                    {sec.items.length} item{sec.items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="w-menu-list">
                  {sec.items.map((item) => {
                    const hasCustom =
                      (item.variants && item.variants.length > 0) ||
                      (item.addonGroups && item.addonGroups.length > 0) ||
                      (item.modifiers && item.modifiers.length > 0);
                    const simpleLineIdx = !hasCustom
                      ? draftLines.findIndex(
                          (l) => l.menuItem.id === item.id && !l.variantId && l.modifierIds.length === 0 && !l.notes
                        )
                      : -1;
                    const customCount = hasCustom
                      ? draftLines.filter((l) => l.menuItem.id === item.id).reduce((s, l) => s + l.quantity, 0)
                      : 0;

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
                            {item.shortCode && <span className="k-mono w-shortcode-pill">{item.shortCode}</span>}
                          </div>
                          <div className="w-menu-price">
                            {formatMoneyMinor(item.basePriceMinor, item.currency)}
                          </div>
                        </div>

                        <div className="w-menu-item-action">
                          {simpleLineIdx >= 0 ? (
                            <div className="w-qty-stepper w-qty-stepper-red">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => onUpdateQty(simpleLineIdx, -1)}
                              >
                                <Minus size={13} />
                              </button>
                              <span>{draftLines[simpleLineIdx].quantity}</span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                onClick={() => onUpdateQty(simpleLineIdx, 1)}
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
                              {item.available ? (customCount > 0 ? `Add + (${customCount})` : 'Add +') : 'Sold out'}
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

        <aside className="k-card w-desktop-kot-card">
          <div className="k-between" style={{ marginBottom: 10 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>
              {addToOrderTarget ? `Add KOT (${addToOrderTarget.orderNumber})` : 'Table Order'}
            </h3>
            {addToOrderTarget && (
              <button type="button" className="k-btn k-btn-sm" onClick={onClearAddToOrder}>
                New
              </button>
            )}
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
                {totalQty} item{totalQty === 1 ? '' : 's'} · {formatMoneyMinor(draftTotal)}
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
            onClick={() => void onSubmitOrder(false)}
          >
            {addToOrderTarget ? 'Add KOT' : 'Send KOT'}
          </button>
        </div>
      )}

      {cartSheetOpen && (
        <div className="k-mobile-sheet-backdrop" onClick={() => setCartSheetOpen(false)}>
          <div className="k-mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="k-mobile-sheet-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>
                  {addToOrderTarget ? `Add KOT (${addToOrderTarget.orderNumber})` : 'Table Order KOT'}
                </div>
                <div className="k-muted">{tableLabel}</div>
              </div>
              <div className="k-row" style={{ gap: 6 }}>
                {addToOrderTarget && (
                  <button type="button" className="k-btn k-btn-sm" onClick={onClearAddToOrder}>
                    New
                  </button>
                )}
                <button type="button" className="k-btn k-btn-sm" aria-label="Close KOT" onClick={() => setCartSheetOpen(false)}>
                  <X size={16} />
                </button>
              </div>
            </div>
            {renderCartContent()}
          </div>
        </div>
      )}
    </>
  );
}
