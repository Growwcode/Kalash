import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Edit3,
  Search,
  User,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import type {
  DiningTableDto,
  MenuCategoryDto,
  MenuItemDto,
  OrderDto,
  OrderItemSnapshotDto,
  OrderType,
  StaffMemberDto,
} from './core/contracts';
import { formatMoneyMinor } from './core/permissions';
import { Modal } from './core/ui';

export interface PosCartLine {
  id: string;
  menuItem: MenuItemDto;
  addonOnly?: boolean;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  addonNames: string[];
  quantity: number;
  unitPriceMinor: number;
  notes: string;
}

export type PosSettlementPayMode = 'CASH' | 'UPI' | 'CARD' | 'DUE' | 'OTHER' | 'PART';
export type PosSubmitAction =
  | 'SAVE'
  | 'SAVE_PRINT'
  | 'SAVE_EBILL'
  | 'KOT'
  | 'HOLD';

export interface PosOrderMetaState {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  paxCount: number;
  orderNote: string;
  assignedWaiterId: string;
  assignedWaiterName: string;
  complimentary: boolean;
  discountPercent: number;
  discountReason: string;
  payMode: PosSettlementPayMode;
  itsPaid: boolean;
  loyaltyApplied: boolean;
  sendFeedbackSms: boolean;
}

export function PosBillingScreen({
  categories,
  menuItems,
  tables,
  staff,
  selectedTableId,
  selectedChairNumbers = [],
  orderType,
  editingOrder,
  cart,
  meta,
  onSelectOrderType,
  onOpenTableView,
  onPickItem,
  onPickVariant,
  onOpenCustomize,
  onUpdateQty,
  onRemoveLine,
  onUpdateMeta,
  onSubmitAction,
  onRemoveKotItem,
  onRepeatSavedLine,
  onStartNewOrder,
}: {
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  tables: DiningTableDto[];
  staff: StaffMemberDto[];
  selectedTableId: string;
  selectedChairNumbers?: number[];
  orderType: OrderType;
  editingOrder: OrderDto | null;
  cart: PosCartLine[];
  meta: PosOrderMetaState;
  onSelectOrderType: (ot: OrderType) => void;
  onOpenTableView: () => void;
  onPickItem: (item: MenuItemDto) => void;
  onPickVariant?: (item: MenuItemDto, variant: { id: string; name: string; priceDeltaMinor: number }) => void;
  onOpenCustomize?: (item: MenuItemDto) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onRemoveLine: (lineId: string) => void;
  onUpdateMeta: (patch: Partial<PosOrderMetaState>) => void;
  onSubmitAction: (action: PosSubmitAction) => Promise<void>;
  onRemoveKotItem?: (orderId: string, lineId: string, quantity?: number) => Promise<void>;
  onRepeatSavedLine?: (snap: OrderItemSnapshotDto) => void;
  onStartNewOrder?: () => void;
}) {
  const [selectedCat, setSelectedCat] = useState<string>('FAVORITES');
  const [searchText, setSearchText] = useState('');
  const [shortCodeText, setShortCodeText] = useState('');
  const [submittingAction, setSubmittingAction] = useState<PosSubmitAction | null>(null);
  const submitting = submittingAction !== null;

  const [customerModal, setCustomerModal] = useState(false);
  const [paxModal, setPaxModal] = useState(false);
  const [noteModal, setNoteModal] = useState(false);
  const [waiterModal, setWaiterModal] = useState(false);
  const [discountModal, setDiscountModal] = useState(false);
  const [removingLineId, setRemovingLineId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const cartLinesRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevCartSnapshotRef = useRef<Map<string, number>>(new Map(cart.map((c) => [c.id, c.quantity])));
  const internalQtyChangeRef = useRef<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [flashLineId, setFlashLineId] = useState<string | null>(null);

  useEffect(() => {
    const prevMap = prevCartSnapshotRef.current;
    const nextMap = new Map(cart.map((c) => [c.id, c.quantity]));
    const addedLine = cart.find((c) => !prevMap.has(c.id));
    const incrementedFromMenu = !addedLine
      ? cart.find((c) => {
          const prevQty = prevMap.get(c.id);
          return prevQty !== undefined && c.quantity > prevQty && internalQtyChangeRef.current !== c.id;
        })
      : undefined;

    internalQtyChangeRef.current = null;
    prevCartSnapshotRef.current = nextMap;

    if (!addedLine && !incrementedFromMenu) return;

    const raf = window.requestAnimationFrame(() => {
      const targetId = addedLine ? (cart[cart.length - 1]?.id ?? addedLine.id) : incrementedFromMenu!.id;
      if (addedLine && cartLinesRef.current) {
        cartLinesRef.current.scrollTo({ top: cartLinesRef.current.scrollHeight, behavior: 'smooth' });
      } else if (incrementedFromMenu) {
        rowRefs.current[incrementedFromMenu.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      setFlashLineId(targetId);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlashLineId(null);
        flashTimerRef.current = null;
      }, 750);
    });

    return () => window.cancelAnimationFrame(raf);
  }, [cart]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? null;

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const sc = shortCodeText.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (sc) {
        return (item.shortCode ?? '').toLowerCase().includes(sc);
      }
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          (item.shortCode ?? '').toLowerCase().includes(q)
        );
      }
      if (selectedCat === 'FAVORITES') {
        const hasFav = menuItems.some((m) => m.favorite);
        return hasFav ? Boolean(item.favorite) : true;
      }
      if (selectedCat === 'ALL') return true;
      return item.categoryId === selectedCat;
    });
  }, [menuItems, searchText, selectedCat, shortCodeText]);

  const handleShortCodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = shortCodeText.trim().toLowerCase();
    if (!code) return;
    const exact =
      menuItems.find((m) => (m.shortCode ?? '').toLowerCase() === code) ??
      filteredItems[0];
    if (exact) {
      onPickItem(exact);
      setShortCodeText('');
    }
  };

  const getChannelPriceMinor = (item: MenuItemDto) => {
    if (orderType === 'DELIVERY') return item.deliveryPriceMinor ?? item.basePriceMinor;
    if (orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP') {
      return item.takeawayPriceMinor ?? item.basePriceMinor;
    }
    return item.basePriceMinor;
  };

  const cartEstimateMinor = useMemo(() => {
    if (meta.complimentary) return 0;
    const draftMinor = cart.reduce((sum, l) => sum + l.unitPriceMinor * l.quantity, 0);
    if (editingOrder && cart.length === 0 && meta.discountPercent === 0) {
      return editingOrder.totals.totalMinor;
    }
    const existingMinor = editingOrder ? editingOrder.totals.subtotalMinor : 0;
    const gross = existingMinor + draftMinor;
    if (gross === 0) return 0;
    const discountPctMinor = Math.round((gross * Math.max(0, meta.discountPercent)) / 100);
    return Math.max(0, gross - discountPctMinor);
  }, [cart, editingOrder, meta.complimentary, meta.discountPercent]);

  const triggerAction = async (action: PosSubmitAction) => {
    setSubmittingAction(action);
    try {
      await onSubmitAction(action);
    } finally {
      setSubmittingAction(null);
    }
  };

  const waiters = staff.filter((s) => ['WAITER', 'HOTEL_MANAGER', 'HOTEL_ADMIN'].includes(s.role));

  return (
    <div className="pp-billing-grid">
      {/* Left Category Sidebar */}
      <aside className="pp-cat-rail">
        <button
          type="button"
          className={`pp-cat-btn ${selectedCat === 'FAVORITES' && !searchText && !shortCodeText ? 'favorite-active' : ''}`}
          onClick={() => {
            setSelectedCat('FAVORITES');
            setSearchText('');
            setShortCodeText('');
          }}
        >
          Favorite Items
        </button>
        <button
          type="button"
          className={`pp-cat-btn ${selectedCat === 'ALL' && !searchText && !shortCodeText ? 'active' : ''}`}
          onClick={() => {
            setSelectedCat('ALL');
            setSearchText('');
            setShortCodeText('');
          }}
        >
          All Categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`pp-cat-btn ${selectedCat === c.id && !searchText && !shortCodeText ? 'active' : ''}`}
            onClick={() => {
              setSelectedCat(c.id);
              setSearchText('');
              setShortCodeText('');
            }}
          >
            {c.name}
          </button>
        ))}
      </aside>

      {/* Center Search & Item Tiles */}
      <section className="pp-menu-pane">
        <div className="pp-search-strip">
          <div className="pp-search-box">
            <Search size={15} color="#9ca3af" />
            <input
              ref={searchRef}
              placeholder="Search Item (e.g. Sandwich, Pizza, Paneer)"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            {searchText && (
              <button
                type="button"
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280', fontWeight: 700 }}
                onClick={() => setSearchText('')}
              >
                ×
              </button>
            )}
          </div>
          <div className="pp-search-box">
            <input
              placeholder="Short Code (Enter)"
              value={shortCodeText}
              onChange={(e) => setShortCodeText(e.target.value)}
              onKeyDown={handleShortCodeEnter}
            />
            {shortCodeText && (
              <button
                type="button"
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#6b7280', fontWeight: 700 }}
                onClick={() => setShortCodeText('')}
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="pp-items-grid">
          {filteredItems.map((item) => {
            const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
            const dietClass = diet === 'NON_VEG' ? 'non-veg' : diet === 'EGG' ? 'egg' : '';
            const hasVariants = Boolean(item.variants && item.variants.length > 0);
            const hasAddons = Boolean((item.addonGroups && item.addonGroups.length > 0) || (item.modifiers && item.modifiers.length > 0));

            if ((hasVariants && onPickVariant) || (hasAddons && onOpenCustomize)) {
              return (
                <div
                  key={item.id}
                  className={`pp-item-tile ${dietClass} ${!item.available ? 'unavailable' : ''}`}
                  style={{ cursor: 'default', gap: 6, width: '100%' }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'nowrap', gap: 6, width: '100%' }}>
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontWeight: 600,
                        fontSize: 13,
                        color: '#1f2937',
                        lineHeight: 1.25,
                        cursor: !hasVariants && item.available ? 'pointer' : 'default',
                      }}
                      onClick={() => {
                        if (!hasVariants && item.available) onPickItem(item);
                      }}
                    >
                      {item.name}
                      {!hasVariants && (
                        <span style={{ marginLeft: 6, fontSize: 11, color: '#6b7280', fontWeight: 500 }}>
                          ({formatMoneyMinor(getChannelPriceMinor(item), item.currency)})
                        </span>
                      )}
                    </div>
                    {!hasVariants && (
                      <button
                        type="button"
                        disabled={!item.available}
                        title={`Add ${item.name}`}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 4,
                          border: 'none',
                          background: 'transparent',
                          color: '#d92b2b',
                          fontWeight: 800,
                          fontSize: 18,
                          lineHeight: 1,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: item.available ? 'pointer' : 'not-allowed',
                          flexShrink: 0,
                        }}
                        onClick={() => onPickItem(item)}
                      >
                        +
                      </button>
                    )}
                  </div>
                  {hasVariants && onPickVariant && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, width: '100%' }}>
                      {item.variants.map((v) => {
                        const vPrice = Math.max(0, getChannelPriceMinor(item) + v.priceDeltaMinor);
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={!item.available}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                              border: 'none',
                              background: '#d92b2b',
                              color: '#ffffff',
                              borderRadius: 4,
                              padding: '5px 8px',
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: item.available ? 'pointer' : 'not-allowed',
                              lineHeight: 1.2,
                              textAlign: 'left',
                            }}
                            onClick={() => onPickVariant(item, v)}
                          >
                            <span>+ {v.name}</span>
                            <span style={{ flexShrink: 0 }}>{formatMoneyMinor(vPrice, item.currency)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {hasAddons && onOpenCustomize && item.available && (
                    <button
                      type="button"
                      title="Customize Addons / Note"
                      style={{
                        width: '100%',
                        border: 'none',
                        background: '#111827',
                        color: '#ffffff',
                        borderRadius: 4,
                        padding: '5px 8px',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                        textAlign: 'center',
                      }}
                      onClick={() => onOpenCustomize(item)}
                    >
                      + Addons
                    </button>
                  )}
                </div>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.available}
                className={`pp-item-tile ${dietClass} ${!item.available ? 'unavailable' : ''}`}
                onClick={() => onPickItem(item)}
              >
                <div style={{ fontWeight: 600, fontSize: 13, color: '#1f2937', lineHeight: 1.3 }}>
                  {item.name}
                </div>
                <div className="k-between" style={{ marginTop: 6, fontSize: 11, color: '#6b7280' }}>
                  <span>{formatMoneyMinor(getChannelPriceMinor(item), item.currency)}</span>
                  {item.shortCode && <span className="k-mono">{item.shortCode}</span>}
                </div>
              </button>
            );
          })}
          {filteredItems.length === 0 && (
            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, color: '#6b7280' }}>
              No matching menu items found.
            </div>
          )}
        </div>
      </section>

      {/* Right Order & Settlement Panel */}
      <aside className="pp-cart-pane">
        <div className="pp-mode-tabs">
          <button
            type="button"
            className={`pp-mode-tab ${orderType === 'DINE_IN' ? 'active' : ''}`}
            onClick={() => onSelectOrderType('DINE_IN')}
          >
            Dine In
          </button>
          <button
            type="button"
            className={`pp-mode-tab ${orderType === 'DELIVERY' ? 'active' : ''}`}
            onClick={() => onSelectOrderType('DELIVERY')}
          >
            Delivery
          </button>
          <button
            type="button"
            className={`pp-mode-tab ${orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP' ? 'active' : ''}`}
            onClick={() => onSelectOrderType('TAKEAWAY')}
          >
            Pick Up
          </button>
        </div>

        <div className="pp-meta-strip">
          <button
            type="button"
            className="pp-meta-btn"
            onClick={onOpenTableView}
            title={
              selectedTable && selectedChairNumbers.length > 0
                ? `Table ${selectedTable.tableNumber} · Chairs: ${selectedChairNumbers.map((c) => `C${c}`).join(', ')} (Click to switch)`
                : 'Switch Table'
            }
          >
            <Utensils size={14} />
            <strong style={{ color: '#d92b2b' }}>
              {orderType === 'DINE_IN'
                ? (selectedTable
                    ? selectedTable.tableNumber
                    : (editingOrder?.tableNumber || 'NA'))
                : (orderType === 'TAKEAWAY' ? 'Pick Up' : 'Delivery')}
            </strong>
            {orderType === 'DINE_IN' && selectedTable && selectedChairNumbers.length > 0 && (
              <span style={{ fontSize: 10, fontWeight: 700, color: '#d92b2b', lineHeight: 1 }}>
                {selectedChairNumbers.length === 1
                  ? `(C${selectedChairNumbers[0]})`
                  : `(C${selectedChairNumbers[0]}...)`}
              </span>
            )}
          </button>
          <button type="button" className="pp-meta-btn" onClick={() => setCustomerModal(true)} title="Guest Details">
            <User size={15} />
            <span>{meta.customerName ? meta.customerName.slice(0, 8) : 'Guest'}</span>
          </button>
          <button type="button" className="pp-meta-btn" onClick={() => setPaxModal(true)} title="Pax Count">
            <Users size={15} />
            <span>{meta.paxCount} Pax</span>
          </button>
          <button type="button" className="pp-meta-btn" onClick={() => setNoteModal(true)} title="Order Note">
            <Edit3 size={15} />
            <span>{meta.orderNote ? 'Note ✓' : 'Note'}</span>
          </button>
          <button type="button" className="pp-meta-btn" onClick={() => setWaiterModal(true)} title="Assign Waiter">
            <UserCheck size={15} />
            <span>{meta.assignedWaiterName ? meta.assignedWaiterName.split(' ')[0] : 'Waiter'}</span>
          </button>
          <div className="pp-floor-pill">
            {selectedTable ? selectedTable.sectionName : (orderType === 'DINE_IN' ? 'No Table' : orderType === 'DELIVERY' ? 'Delivery' : 'Pick Up')}
          </div>
        </div>

        {editingOrder && editingOrder.orderNumber && (
          <div
            className="k-between"
            style={{
              padding: '6px 10px',
              background: editingOrder.status === 'PAID' ? '#ecfdf5' : '#f8fafc',
              borderBottom: '1px solid #e5e7eb',
              fontSize: 12,
              flexShrink: 0,
            }}
          >
            <div className="k-row" style={{ gap: 6 }}>
              <strong className="k-mono" style={{ color: '#111827' }}>#{editingOrder.orderNumber}</strong>
              <span
                className={`k-badge ${
                  editingOrder.status === 'PAID'
                    ? 'k-badge-success'
                    : editingOrder.status === 'BILLED'
                      ? 'k-badge-info'
                      : 'k-badge-warning'
                }`}
                style={{ fontSize: 10, padding: '1px 7px' }}
              >
                {editingOrder.status.replace(/_/g, ' ')}
              </span>
            </div>
            {onStartNewOrder && (
              <button
                type="button"
                className="pp-btn-outline"
                style={{ padding: '2px 8px', fontSize: 11 }}
                onClick={onStartNewOrder}
              >
                + New Order
              </button>
            )}
          </div>
        )}

        <div className="pp-cart-header-row">
          <span>Items</span>
          <span style={{ textAlign: 'center' }}>Qty.</span>
          <span style={{ textAlign: 'right' }}>Price</span>
        </div>

        <div className="pp-cart-lines" ref={cartLinesRef}>
          {editingOrder && editingOrder.items.length > 0 && (
            <div
              style={{
                padding: '4px 10px',
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: '#15803d',
                background: '#f0fdf4',
                borderBottom: '1px solid #bbf7d0',
              }}
            >
              Saved in DB · #{editingOrder.orderNumber} ({editingOrder.items.length})
            </div>
          )}
          {editingOrder && editingOrder.items.map((snap) => {
            const isAddonSnap = snap.unitPriceMinor === 0 && Boolean(snap.variantName?.startsWith('Extra · '));
            const canCancelKotLine = Boolean(
              onRemoveKotItem && !['BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status)
            );
            return (
              <div key={snap.lineId} className="pp-cart-row" style={{ background: '#fafafa', opacity: removingLineId === snap.lineId ? 0.55 : 0.95 }}>
                {canCancelKotLine ? (
                  <button
                    type="button"
                    className="pp-remove-x"
                    disabled={removingLineId === snap.lineId}
                    title={`Discard / cancel ${snap.nameSnapshot}`}
                    onClick={async () => {
                      if (!onRemoveKotItem || removingLineId) return;
                      setRemovingLineId(snap.lineId);
                      try {
                        await onRemoveKotItem(editingOrder.id, snap.lineId, snap.quantity);
                      } finally {
                        setRemovingLineId(null);
                      }
                    }}
                  >
                    ×
                  </button>
                ) : (
                  <span
                    title={editingOrder.status}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 999,
                      background: editingOrder.status === 'PAID' ? '#d1fae5' : '#dbeafe',
                      color: editingOrder.status === 'PAID' ? '#047857' : '#1d4ed8',
                      fontSize: 11,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    ✓
                  </span>
                )}
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {isAddonSnap
                      ? snap.nameSnapshot
                      : `${snap.nameSnapshot}${snap.variantName ? ` (${snap.variantName})` : ''}`}
                    {(editingOrder.kotCount ?? 0) > 0 && (
                      <span
                        className="k-badge k-badge-info"
                        style={{ padding: '1px 5px', fontSize: 9, marginLeft: 6, verticalAlign: 'middle' }}
                      >
                        KOT
                      </span>
                    )}
                  </div>
                  {isAddonSnap ? (
                    <div style={{ fontSize: 11, color: '#6b7280' }}>
                      Extra Addon · {snap.variantName?.replace(/^Extra · /, '')}
                    </div>
                  ) : (
                    snap.modifiers && snap.modifiers.length > 0 && (
                      <div style={{ fontSize: 11, color: '#6b7280' }}>+ {snap.modifiers.map((m) => m.name).join(', ')}</div>
                    )
                  )}
                </div>
                {canCancelKotLine ? (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <div className="pp-qty-step">
                      <button
                        type="button"
                        disabled={removingLineId === snap.lineId}
                        title={`Cancel 1 × ${snap.nameSnapshot}`}
                        onClick={async () => {
                          if (!onRemoveKotItem || removingLineId) return;
                          setRemovingLineId(snap.lineId);
                          try {
                            await onRemoveKotItem(editingOrder.id, snap.lineId, 1);
                          } finally {
                            setRemovingLineId(null);
                          }
                        }}
                      >
                        −
                      </button>
                      <span>{snap.quantity}</span>
                      {onRepeatSavedLine && (
                        <button
                          type="button"
                          title={`Add 1 more × ${snap.nameSnapshot}`}
                          onClick={() => onRepeatSavedLine(snap)}
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', fontWeight: 700 }}>{snap.quantity}</div>
                )}
                <div style={{ textAlign: 'right' }}>
                  <strong>{formatMoneyMinor((snap.unitPriceMinor + snap.modifierTotalMinor) * snap.quantity)}</strong>
                </div>
              </div>
            );
          })}

          {cart.length > 0 && (
            <div
              style={{
                padding: '4px 10px',
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: '#b45309',
                background: '#fffbeb',
                borderTop: editingOrder && editingOrder.items.length > 0 ? '1px solid #fde68a' : undefined,
                borderBottom: '1px solid #fde68a',
              }}
            >
              {editingOrder && editingOrder.items.length > 0
                ? 'New Items (In Cache · Click Save to update order)'
                : 'In Cache (Unsaved · Click Save to save in DB)'}
            </div>
          )}
          {cart.map((line) => (
            <div
              key={line.id}
              ref={(el) => {
                rowRefs.current[line.id] = el;
              }}
              className="pp-cart-row"
              style={{
                background: flashLineId === line.id ? '#fff1f2' : undefined,
                transition: 'background-color 0.35s ease',
              }}
            >
              <button
                type="button"
                className="pp-remove-x"
                title="Remove item"
                onClick={() => onRemoveLine(line.id)}
              >
                ×
              </button>
              <div>
                <div style={{ fontWeight: 600, color: '#111827' }}>
                  {line.addonOnly
                    ? line.addonNames.join(', ')
                    : `${line.menuItem.name}${line.variantName ? ` (${line.variantName})` : ''}`}
                </div>
                {line.addonOnly ? (
                  <div style={{ fontSize: 11, color: '#6b7280' }}>Extra Addon · {line.menuItem.name}</div>
                ) : (
                  line.addonNames.length > 0 && (
                    <div style={{ fontSize: 11, color: '#4b5563' }}>+ {line.addonNames.join(', ')}</div>
                  )
                )}
                {line.notes && (
                  <div style={{ fontSize: 11, color: '#b45309' }}>Note: {line.notes}</div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <div className="pp-qty-step">
                  <button
                    type="button"
                    onClick={() => {
                      internalQtyChangeRef.current = line.id;
                      onUpdateQty(line.id, -1);
                    }}
                  >
                    −
                  </button>
                  <span>{line.quantity}</span>
                  <button
                    type="button"
                    onClick={() => {
                      internalQtyChangeRef.current = line.id;
                      onUpdateQty(line.id, 1);
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 700 }}>{formatMoneyMinor(line.unitPriceMinor * line.quantity)}</div>
                <div style={{ fontSize: 10.5, color: '#6b7280' }}>{formatMoneyMinor(line.unitPriceMinor)}</div>
              </div>
            </div>
          ))}

          {cart.length === 0 && !editingOrder && (
            <div style={{ textAlign: 'center', padding: '56px 16px', color: '#9ca3af' }}>
              <Utensils size={38} style={{ opacity: 0.4, marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: '#6b7280' }}>No Item Selected</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>Please select items from left menu</div>
            </div>
          )}
        </div>

        {/* Settlement Footer matching Screenshot 2 & 3 */}
        <div className="pp-settlement-footer">
          <div className="k-between">
            <div className="k-row" style={{ gap: 6 }}>
              <button
                type="button"
                className="pp-btn-red"
                style={{ padding: '4px 9px', fontSize: 11.5 }}
                onClick={() => setDiscountModal(true)}
              >
                {meta.discountPercent > 0 ? `Disc ${meta.discountPercent}%` : 'Discount / Split'}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={meta.complimentary}
                  onChange={(e) => onUpdateMeta({ complimentary: e.target.checked })}
                />
                Complimentary
              </label>
            </div>
            <div style={{ fontSize: 15, fontWeight: 800 }}>
              Total <span style={{ color: '#fbbf24', marginLeft: 4 }}>{formatMoneyMinor(cartEstimateMinor)}</span>
            </div>
          </div>

          <div className="k-row" style={{ justifyContent: 'space-between', fontSize: 12, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 6 }}>
            {(['CASH', 'UPI', 'CARD', 'DUE', 'OTHER', 'PART'] as PosSettlementPayMode[]).map((mode) => (
              <label key={mode} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="posPayMode"
                  checked={meta.payMode === mode}
                  onChange={() => onUpdateMeta({ payMode: mode })}
                />
                {mode === 'CASH'
                  ? 'Cash'
                  : mode === 'UPI'
                  ? 'UPI'
                  : mode === 'CARD'
                  ? 'Card'
                  : mode === 'DUE'
                  ? 'Due'
                  : mode === 'OTHER'
                  ? 'Other'
                  : 'Part'}
              </label>
            ))}
          </div>

          <div className="k-row" style={{ justifyContent: 'space-between', fontSize: 11.5 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={meta.itsPaid} onChange={(e) => onUpdateMeta({ itsPaid: e.target.checked })} />
              It&apos;s Paid
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={meta.loyaltyApplied} onChange={(e) => onUpdateMeta({ loyaltyApplied: e.target.checked })} />
              Loyalty
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input type="checkbox" checked={meta.sendFeedbackSms} onChange={(e) => onUpdateMeta({ sendFeedbackSms: e.target.checked })} />
              Send Feedback SMS
            </label>
          </div>

          <div className="pp-action-buttons-row">
            <button
              type="button"
              disabled={submitting || (cart.length === 0 && !editingOrder) || editingOrder?.status === 'PAID'}
              style={{ background: '#d92b2b', color: '#fff' }}
              onClick={() => void triggerAction('SAVE')}
            >
              {submittingAction === 'SAVE' ? 'Saving...' : editingOrder?.status === 'PAID' ? 'Saved ✓' : 'Save'}
            </button>
            <button
              type="button"
              disabled={submitting || (cart.length === 0 && !editingOrder)}
              style={{ background: '#d92b2b', color: '#fff' }}
              onClick={() => void triggerAction('SAVE_PRINT')}
            >
              {submittingAction === 'SAVE_PRINT' ? 'Printing...' : 'Paid & Print'}
            </button>
            <button
              type="button"
              disabled={submitting || (cart.length === 0 && !editingOrder)}
              style={{ background: '#d92b2b', color: '#fff' }}
              onClick={() => void triggerAction('SAVE_EBILL')}
            >
              {submittingAction === 'SAVE_EBILL' ? 'Saving...' : 'Save & eBill'}
            </button>
            <button
              type="button"
              disabled={
                submitting ||
                (cart.length === 0 &&
                  !(Boolean(editingOrder) && (editingOrder!.kotCount ?? 0) === 0 && !['HOLD', 'DRAFT', 'CANCELLED'].includes(editingOrder!.status)))
              }
              style={{ background: '#26292e', color: '#fff', borderColor: '#4b5563' }}
              onClick={() => void triggerAction('KOT')}
            >
              {submittingAction === 'KOT' ? 'Sending...' : 'KOT'}
            </button>
            <button
              type="button"
              disabled={submitting || (cart.length === 0 && !editingOrder) || (Boolean(editingOrder) && !['HOLD', 'DRAFT'].includes(editingOrder!.status))}
              title={editingOrder && !['HOLD', 'DRAFT'].includes(editingOrder.status) ? 'Running KOT orders cannot be placed on Hold' : 'Save order on Hold'}
              style={{ background: '#ffffff', color: '#1f2937' }}
              onClick={() => void triggerAction('HOLD')}
            >
              {submittingAction === 'HOLD' ? 'Holding...' : 'Hold'}
            </button>
          </div>
        </div>
      </aside>

      <Modal open={customerModal} title="Guest / Delivery Details" onClose={() => setCustomerModal(false)}>
        <div className="k-field">
          <label className="k-label">Customer Name</label>
          <input className="k-input" value={meta.customerName} onChange={(e) => onUpdateMeta({ customerName: e.target.value })} placeholder="Guest name" />
        </div>
        <div className="k-field">
          <label className="k-label">Mobile Number</label>
          <input className="k-input" value={meta.customerPhone} onChange={(e) => onUpdateMeta({ customerPhone: e.target.value })} placeholder="+91..." />
        </div>
        {orderType === 'DELIVERY' && (
          <div className="k-field">
            <label className="k-label">Delivery Address</label>
            <textarea className="k-textarea" rows={2} value={meta.deliveryAddress} onChange={(e) => onUpdateMeta({ deliveryAddress: e.target.value })} />
          </div>
        )}
        <button type="button" className="pp-btn-red" onClick={() => setCustomerModal(false)}>Done</button>
      </Modal>

      <Modal open={paxModal} title="Guest Count (Pax)" onClose={() => setPaxModal(false)}>
        <div className="k-field">
          <label className="k-label">Number of Guests</label>
          <input className="k-input" type="number" min={1} max={50} value={meta.paxCount} onChange={(e) => onUpdateMeta({ paxCount: Number(e.target.value) || 1 })} />
        </div>
        <button type="button" className="pp-btn-red" onClick={() => setPaxModal(false)}>Save</button>
      </Modal>

      <Modal open={noteModal} title="Special Order Note" onClose={() => setNoteModal(false)}>
        <div className="k-field">
          <label className="k-label">Order Instructions</label>
          <textarea className="k-textarea" rows={3} value={meta.orderNote} onChange={(e) => onUpdateMeta({ orderNote: e.target.value })} placeholder="Allergy info, less oil, serve together..." />
        </div>
        <button type="button" className="pp-btn-red" onClick={() => setNoteModal(false)}>Save Note</button>
      </Modal>

      <Modal open={waiterModal} title="Assign Waiter / Server" onClose={() => setWaiterModal(false)}>
        <div className="k-field">
          <label className="k-label">Waiter</label>
          <select
            className="k-select"
            value={meta.assignedWaiterId}
            onChange={(e) => {
              const found = waiters.find((w) => w.userId === e.target.value);
              onUpdateMeta({ assignedWaiterId: e.target.value, assignedWaiterName: found?.fullName ?? '' });
            }}
          >
            <option value="">Unassigned</option>
            {waiters.map((w) => (
              <option key={w.id} value={w.userId}>{w.fullName} ({w.role})</option>
            ))}
          </select>
        </div>
        <button type="button" className="pp-btn-red" onClick={() => setWaiterModal(false)}>Done</button>
      </Modal>

      <Modal open={discountModal} title="Apply Discount or Part Payment" onClose={() => setDiscountModal(false)}>
        <div className="k-grid k-grid-2">
          <div className="k-field">
            <label className="k-label">Discount (%)</label>
            <input
              className="k-input"
              type="number"
              min={0}
              max={100}
              value={meta.discountPercent}
              onChange={(e) => onUpdateMeta({ discountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Reason</label>
            <input className="k-input" value={meta.discountReason} onChange={(e) => onUpdateMeta({ discountReason: e.target.value })} placeholder="Loyalty / Manager ok" />
          </div>
        </div>
        <div className="k-between" style={{ marginTop: 8 }}>
          <button
            type="button"
            className="pp-btn-dark"
            onClick={() => {
              onUpdateMeta({ payMode: 'PART' });
              setDiscountModal(false);
            }}
          >
            Use Part / Split Payment
          </button>
          <button type="button" className="pp-btn-red" onClick={() => setDiscountModal(false)}>Apply</button>
        </div>
      </Modal>
    </div>
  );
}
