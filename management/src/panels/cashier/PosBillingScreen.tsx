import { useEffect, useMemo, useRef, useState } from 'react';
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
} from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { findNextGridIndex, hasOpenModal, isTypingTarget } from '../../core/kbdNav';
import { Modal } from '../../core/ui';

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
  serviceChargeApplied: boolean;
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
  defaultTaxRateBps = 500,
  serviceChargeBps = 0,
  onSelectOrderType,
  onOpenTableView,
  onPickItem,
  onUpdateQty,
  onRemoveLine,
  onUpdateMeta,
  onSubmitAction,
  onSubmitSplitCheckout,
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
  defaultTaxRateBps?: number;
  serviceChargeBps?: number;
  onSelectOrderType: (ot: OrderType) => void;
  onOpenTableView: () => void;
  onPickItem: (item: MenuItemDto) => void;
  onPickVariant?: (item: MenuItemDto, variant: { id: string; name: string; priceDeltaMinor: number }) => void;
  onOpenCustomize?: (item: MenuItemDto) => void;
  onUpdateQty: (lineId: string, delta: number) => void;
  onRemoveLine: (lineId: string) => void;
  onUpdateMeta: (patch: Partial<PosOrderMetaState>) => void;
  onSubmitAction: (action: PosSubmitAction) => Promise<void>;
  onSubmitSplitCheckout?: (
    tenders: Array<{ method: 'CASH' | 'UPI' | 'CARD' | 'DUE' | 'OTHER'; amountMinor: number }>,
    printAfter: boolean
  ) => Promise<void>;
  onRemoveKotItem?: (orderId: string, lineId: string, quantity?: number) => Promise<void>;
  onRepeatSavedLine?: (snap: OrderItemSnapshotDto) => void;
  onStartNewOrder?: () => void;
}) {
  const [selectedCat, setSelectedCat] = useState<string>('FAVORITES');
  const [searchText, setSearchText] = useState('');
  const [submittingAction, setSubmittingAction] = useState<PosSubmitAction | null>(null);
  const submitting = submittingAction !== null;

  const [customerModal, setCustomerModal] = useState(false);
  const [paxModal, setPaxModal] = useState(false);
  const [noteModal, setNoteModal] = useState(false);
  const [waiterModal, setWaiterModal] = useState(false);
  const [discountModal, setDiscountModal] = useState(false);
  const [splitModalOpen, setSplitModalOpen] = useState(false);
  const [splitSaving, setSplitSaving] = useState(false);
  const [splitAmounts, setSplitAmounts] = useState<Record<'CASH' | 'UPI' | 'CARD' | 'DUE' | 'OTHER', string>>({
    CASH: '',
    UPI: '',
    CARD: '',
    DUE: '',
    OTHER: '',
  });
  const [removingLineId, setRemovingLineId] = useState<string | null>(null);
  const splitInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!splitModalOpen) return;
    const t = window.setTimeout(() => {
      splitInputRefs.current[0]?.focus();
    }, 40);
    return () => window.clearTimeout(t);
  }, [splitModalOpen]);

  const searchRef = useRef<HTMLInputElement>(null);
  const catButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const itemTileRefs = useRef<Array<HTMLElement | null>>([]);
  const cartLinesRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const rightCtrlRefs = useRef<Record<string, HTMLElement | null>>({});
  const prevCartSnapshotRef = useRef<Map<string, number>>(new Map(cart.map((c) => [c.id, c.quantity])));
  const internalQtyChangeRef = useRef<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [flashLineId, setFlashLineId] = useState<string | null>(null);
  const [focusZone, setFocusZone] = useState<'SEARCH' | 'CATEGORIES' | 'MENU' | 'CART'>('SEARCH');
  const [focusedItemIdx, setFocusedItemIdx] = useState(0);
  const [focusedCartCtrlId, setFocusedCartCtrlId] = useState<string>('mode-dine-in');

  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!hasOpenModal()) {
        searchRef.current?.focus();
      }
    }, 40);
    return () => window.clearTimeout(id);
  }, []);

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
    return menuItems.filter((item) => {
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
  }, [menuItems, searchText, selectedCat]);

  const getChannelPriceMinor = (item: MenuItemDto) => {
    if (orderType === 'DELIVERY') return item.deliveryPriceMinor ?? item.basePriceMinor;
    if (orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP') {
      return item.takeawayPriceMinor ?? item.basePriceMinor;
    }
    return item.basePriceMinor;
  };

  const cartSummary = useMemo(() => {
    if (meta.complimentary) {
      return { subtotalMinor: 0, discountMinor: 0, serviceChargeMinor: 0, taxMinor: 0, totalMinor: 0, taxPct: defaultTaxRateBps / 100, svcPct: serviceChargeBps / 100 };
    }
    const existingLines = (editingOrder?.items ?? []).filter((l) => String(l.kitchenStatus) !== 'CANCELLED');
    const draftLines = cart.map((l) => ({
      gross: l.unitPriceMinor * l.quantity,
      taxBps: (l.menuItem.taxRateBps ?? 0) > 0
        ? Number(l.menuItem.taxRateBps)
        : defaultTaxRateBps,
    }));
    const savedLines = existingLines.map((l) => {
      const itemTax = (l as { taxRateBps?: number }).taxRateBps ?? menuItems.find((m) => m.id === l.menuItemId)?.taxRateBps ?? 0;
      return {
        gross: (l.unitPriceMinor + l.modifierTotalMinor) * l.quantity,
        taxBps: Number(itemTax) > 0 ? Number(itemTax) : defaultTaxRateBps,
      };
    });
    const allLines = [...savedLines, ...draftLines];
    const subtotalMinor = allLines.reduce((s, l) => s + l.gross, 0);
    if (subtotalMinor === 0) {
      return { subtotalMinor: 0, discountMinor: 0, serviceChargeMinor: 0, taxMinor: 0, totalMinor: 0, taxPct: defaultTaxRateBps / 100, svcPct: serviceChargeBps / 100 };
    }
    if (editingOrder && cart.length === 0 && meta.discountPercent === 0 && meta.serviceChargeApplied === ((editingOrder as { serviceChargeApplied?: boolean }).serviceChargeApplied !== false)) {
      const sub = editingOrder.totals.subtotalMinor;
      const disc = editingOrder.totals.discountMinor;
      const net = Math.max(1, sub - disc);
      return {
        subtotalMinor: sub,
        discountMinor: disc,
        serviceChargeMinor: editingOrder.totals.serviceChargeMinor,
        taxMinor: editingOrder.totals.taxMinor,
        totalMinor: editingOrder.totals.totalMinor,
        taxPct: editingOrder.totals.taxMinor > 0 ? Number(((editingOrder.totals.taxMinor * 100) / net).toFixed(1)) : defaultTaxRateBps / 100,
        svcPct: editingOrder.totals.serviceChargeMinor > 0 ? Number(((editingOrder.totals.serviceChargeMinor * 100) / net).toFixed(1)) : serviceChargeBps / 100,
      };
    }
    const discountMinor = Math.round((subtotalMinor * Math.max(0, Math.min(100, meta.discountPercent))) / 100);
    const discountedSubtotal = Math.max(0, subtotalMinor - discountMinor);
    let taxMinor = 0;
    for (const l of allLines) {
      const lineNet = Math.round((l.gross * discountedSubtotal) / subtotalMinor);
      taxMinor += Math.round((lineNet * l.taxBps) / 10000);
    }
    const serviceChargeMinor =
      orderType === 'DINE_IN' && serviceChargeBps > 0 && meta.serviceChargeApplied
        ? Math.round((discountedSubtotal * serviceChargeBps) / 10000)
        : 0;
    const deliveryFeeMinor = orderType === 'DELIVERY' ? 4000 : 0;
    const totalMinor = discountedSubtotal + serviceChargeMinor + deliveryFeeMinor + taxMinor;
    return {
      subtotalMinor,
      discountMinor,
      serviceChargeMinor,
      taxMinor,
      totalMinor,
      taxPct: discountedSubtotal > 0 ? Number(((taxMinor * 100) / discountedSubtotal).toFixed(1)) : defaultTaxRateBps / 100,
      svcPct: serviceChargeBps / 100,
    };
  }, [cart, defaultTaxRateBps, editingOrder, menuItems, meta.complimentary, meta.discountPercent, meta.serviceChargeApplied, orderType, serviceChargeBps]);
  const cartEstimateMinor = cartSummary.totalMinor;

  const openSplitModal = () => {
    setSplitAmounts({ CASH: '', UPI: '', CARD: '', DUE: '', OTHER: '' });
    onUpdateMeta({ payMode: 'PART', itsPaid: false });
    setSplitModalOpen(true);
  };

  const splitEnteredMinor = (['CASH', 'UPI', 'CARD', 'DUE', 'OTHER'] as const).reduce(
    (sum, m) => sum + Math.max(0, Math.round((Number(splitAmounts[m]) || 0) * 100)),
    0
  );
  const splitRemainingMinor = Math.max(0, cartEstimateMinor - splitEnteredMinor);
  const splitOverEntered = splitEnteredMinor > cartEstimateMinor;

  const submitSplitFromModal = async (printAfter: boolean) => {
    if (!onSubmitSplitCheckout) {
      setSplitModalOpen(false);
      await triggerAction('SAVE_PRINT');
      return;
    }
    const tenders = (['CASH', 'UPI', 'CARD', 'DUE', 'OTHER'] as const)
      .map((method) => ({
        method,
        amountMinor: Math.max(0, Math.round((Number(splitAmounts[method]) || 0) * 100)),
      }))
      .filter((t) => t.amountMinor > 0);
    if (tenders.length === 0 || splitOverEntered) return;
    setSplitSaving(true);
    try {
      await onSubmitSplitCheckout(tenders, printAfter);
      setSplitModalOpen(false);
      setSplitAmounts({ CASH: '', UPI: '', CARD: '', DUE: '', OTHER: '' });
    } finally {
      setSplitSaving(false);
    }
  };

  const triggerAction = async (action: PosSubmitAction) => {
    setSubmittingAction(action);
    try {
      await onSubmitAction(action);
    } finally {
      setSubmittingAction(null);
    }
  };

  const savedItems = editingOrder?.items ?? [];

  const cartRows = useMemo(() => {
    const rows: string[][] = [
      ['mode-dine-in', 'mode-delivery', 'mode-pickup'],
      ['meta-table', 'meta-guest', 'meta-pax', 'meta-note', 'meta-waiter'],
    ];
    if (editingOrder && editingOrder.orderNumber && onStartNewOrder) {
      rows.push(['order-new']);
    }
    for (const snap of savedItems) {
      rows.push([`item-saved-${snap.lineId}`]);
    }
    for (const line of cart) {
      rows.push([`item-cart-${line.id}`]);
    }
    rows.push(['footer-discount', 'footer-complimentary']);
    rows.push(['pay-CASH', 'pay-UPI', 'pay-CARD', 'pay-DUE', 'pay-OTHER', 'pay-PART']);
    rows.push(
      orderType === 'DINE_IN' && serviceChargeBps > 0
        ? ['chk-paid', 'chk-svc', 'chk-loyalty', 'chk-sms']
        : ['chk-paid', 'chk-loyalty', 'chk-sms']
    );
    rows.push(['act-save', 'act-print', 'act-ebill', 'act-kot', 'act-hold']);
    return rows;
  }, [editingOrder, onStartNewOrder, savedItems, cart, orderType, serviceChargeBps]);

  const prevFlatCartCtrlIdsRef = useRef<string[]>([]);

  useEffect(() => {
    if (filteredItems.length === 0) {
      setFocusedItemIdx(0);
    } else if (focusedItemIdx >= filteredItems.length) {
      setFocusedItemIdx(0);
    }
  }, [filteredItems.length, focusedItemIdx]);

  useEffect(() => {
    const flatIds = cartRows.flat();
    const prevFlatIds = prevFlatCartCtrlIdsRef.current;
    prevFlatCartCtrlIdsRef.current = flatIds;

    if (!flatIds.includes(focusedCartCtrlId)) {
      const oldIdx = prevFlatIds.indexOf(focusedCartCtrlId);
      const itemIds = flatIds.filter((id) => id.startsWith('item-'));
      if (itemIds.length > 0) {
        const prevItemIds = prevFlatIds.filter((id) => id.startsWith('item-'));
        const prevItemPos = prevItemIds.indexOf(focusedCartCtrlId);
        const nextItem =
          prevItemPos >= 0 ? itemIds[Math.min(itemIds.length - 1, prevItemPos)] : itemIds[0];
        setFocusedCartCtrlId(nextItem);
      } else if (oldIdx >= 0 && flatIds[Math.min(flatIds.length - 1, oldIdx)]) {
        setFocusedCartCtrlId('meta-table');
      } else {
        setFocusedCartCtrlId('mode-dine-in');
      }
    }
  }, [cartRows, focusedCartCtrlId]);

  useEffect(() => {
    if (focusZone === 'CART') {
      rightCtrlRefs.current[focusedCartCtrlId]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [focusZone, focusedCartCtrlId]);

  const canSave = !(submitting || (cart.length === 0 && !editingOrder) || editingOrder?.status === 'PAID');
  const canPrintOrEbill = !(submitting || (cart.length === 0 && !editingOrder));
  const canKot = !(
    submitting ||
    (cart.length === 0 &&
      !(Boolean(editingOrder) && (editingOrder!.kotCount ?? 0) === 0 && !['HOLD', 'DRAFT', 'CANCELLED'].includes(editingOrder!.status)))
  );
  const canHold = !(
    submitting ||
    (cart.length === 0 && !editingOrder) ||
    (Boolean(editingOrder) && !['HOLD', 'DRAFT'].includes(editingOrder!.status))
  );

  const pickItemByKeyboard = (item: MenuItemDto) => {
    if (!item.available) return;
    onPickItem(item);
  };

  useEffect(() => {
    const categoryOrder = ['FAVORITES', 'ALL', ...categories.map((c) => c.id)];
    const orderModes: OrderType[] = ['DINE_IN', 'DELIVERY', 'TAKEAWAY'];
    const payModes: PosSettlementPayMode[] = ['CASH', 'UPI', 'CARD', 'DUE', 'OTHER', 'PART'];

    const onKeyDown = (e: KeyboardEvent) => {
      if (hasOpenModal()) return;
      const inInput = isTypingTarget(e.target);

      if (e.key === 'F3' || (!inInput && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/')) {
        e.preventDefault();
        setFocusZone('SEARCH');
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        if (canKot) void triggerAction('KOT');
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        if (canHold) void triggerAction('HOLD');
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        if (canSave) void triggerAction('SAVE');
        return;
      }
      if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault();
        if (canPrintOrEbill) void triggerAction('SAVE_PRINT');
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        if (canPrintOrEbill) void triggerAction('SAVE_EBILL');
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const curIdx = Math.max(0, categoryOrder.indexOf(selectedCat));
          const nextIdx =
            e.key === 'ArrowDown'
              ? (curIdx + 1) % categoryOrder.length
              : (curIdx - 1 + categoryOrder.length) % categoryOrder.length;
          setSelectedCat(categoryOrder[nextIdx]);
          setSearchText('');
          setFocusedItemIdx(0);
          return;
        }
        if (lower === 't') {
          e.preventDefault();
          onOpenTableView();
          return;
        }
        if (lower === 'c') {
          e.preventDefault();
          if (focusZone === 'CART') {
            setFocusZone('SEARCH');
            searchRef.current?.focus();
          } else {
            (document.activeElement as HTMLElement | null)?.blur();
            setFocusZone('CART');
            if (cart.length > 0) {
              setFocusedCartCtrlId(`item-cart-${cart[cart.length - 1].id}`);
            } else if (savedItems.length > 0) {
              setFocusedCartCtrlId(`item-saved-${savedItems[savedItems.length - 1].lineId}`);
            } else {
              setFocusedCartCtrlId('mode-dine-in');
            }
          }
          return;
        }
        if (lower === 'g') {
          e.preventDefault();
          setCustomerModal(true);
          return;
        }
        if (lower === 'p') {
          e.preventDefault();
          setPaxModal(true);
          return;
        }
        if (lower === 'o') {
          e.preventDefault();
          setNoteModal(true);
          return;
        }
        if (lower === 'w') {
          e.preventDefault();
          setWaiterModal(true);
          return;
        }
        if (lower === 'd') {
          e.preventDefault();
          setDiscountModal(true);
          return;
        }
        if (lower === 'q') {
          e.preventDefault();
          const curMode = orderType === 'ONLINE_PICKUP' ? 'TAKEAWAY' : orderType;
          const idx = Math.max(0, orderModes.indexOf(curMode));
          onSelectOrderType(orderModes[(idx + 1) % orderModes.length]);
          return;
        }
        if (lower === 'y') {
          e.preventDefault();
          const idx = Math.max(0, payModes.indexOf(meta.payMode));
          onUpdateMeta({ payMode: payModes[(idx + 1) % payModes.length] });
          return;
        }
      }

      if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault();
        const curIdx = Math.max(0, categoryOrder.indexOf(selectedCat));
        const nextIdx =
          e.key === 'PageDown'
            ? (curIdx + 1) % categoryOrder.length
            : (curIdx - 1 + categoryOrder.length) % categoryOrder.length;
        setSelectedCat(categoryOrder[nextIdx]);
        setSearchText('');
        setFocusedItemIdx(0);
        return;
      }

      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      if (focusZone === 'CATEGORIES') {
        if (e.key === 'Escape') {
          e.preventDefault();
          setFocusZone('SEARCH');
          searchRef.current?.focus();
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const curIdx = Math.max(0, categoryOrder.indexOf(selectedCat));
          const nextIdx =
            e.key === 'ArrowDown'
              ? (curIdx + 1) % categoryOrder.length
              : (curIdx - 1 + categoryOrder.length) % categoryOrder.length;
          setSelectedCat(categoryOrder[nextIdx]);
          setSearchText('');
          setFocusedItemIdx(0);
          catButtonRefs.current[nextIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setFocusZone('SEARCH');
          searchRef.current?.focus();
          searchRef.current?.select();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (filteredItems.length > 0) {
            setFocusZone('MENU');
            setFocusedItemIdx(0);
          } else {
            setFocusZone('SEARCH');
            searchRef.current?.focus();
          }
          return;
        }
        return;
      }

      const activateCartControl = (ctrlId: string) => {
        if (ctrlId === 'mode-dine-in') return onSelectOrderType('DINE_IN');
        if (ctrlId === 'mode-delivery') return onSelectOrderType('DELIVERY');
        if (ctrlId === 'mode-pickup') return onSelectOrderType('TAKEAWAY');
        if (ctrlId === 'meta-table') return onOpenTableView();
        if (ctrlId === 'meta-guest') return setCustomerModal(true);
        if (ctrlId === 'meta-pax') return setPaxModal(true);
        if (ctrlId === 'meta-note') return setNoteModal(true);
        if (ctrlId === 'meta-waiter') return setWaiterModal(true);
        if (ctrlId === 'order-new') return onStartNewOrder?.();
        if (ctrlId === 'footer-discount') return setDiscountModal(true);
        if (ctrlId === 'footer-complimentary') return onUpdateMeta({ complimentary: !meta.complimentary });
        if (ctrlId.startsWith('pay-')) {
          const mode = ctrlId.slice(4) as PosSettlementPayMode;
          if (mode === 'PART') {
            if (canPrintOrEbill) return openSplitModal();
            return onUpdateMeta({ payMode: 'PART', itsPaid: false });
          }
          return onUpdateMeta({ payMode: mode });
        }
        if (ctrlId === 'chk-paid') return onUpdateMeta({ itsPaid: !meta.itsPaid });
        if (ctrlId === 'chk-svc') return onUpdateMeta({ serviceChargeApplied: !meta.serviceChargeApplied });
        if (ctrlId === 'chk-loyalty') return onUpdateMeta({ loyaltyApplied: !meta.loyaltyApplied });
        if (ctrlId === 'chk-sms') return onUpdateMeta({ sendFeedbackSms: !meta.sendFeedbackSms });
        if (ctrlId === 'act-save') {
          if (canSave) void triggerAction('SAVE');
          return;
        }
        if (ctrlId === 'act-print') {
          if (canPrintOrEbill) void triggerAction('SAVE_PRINT');
          return;
        }
        if (ctrlId === 'act-ebill') {
          if (canPrintOrEbill) void triggerAction('SAVE_EBILL');
          return;
        }
        if (ctrlId === 'act-kot') {
          if (canKot) void triggerAction('KOT');
          return;
        }
        if (ctrlId === 'act-hold') {
          if (canHold) void triggerAction('HOLD');
          return;
        }
        if (ctrlId.startsWith('item-saved-') && onRepeatSavedLine) {
          const snap = savedItems.find((s) => `item-saved-${s.lineId}` === ctrlId);
          if (snap) onRepeatSavedLine(snap);
          return;
        }
        if (ctrlId.startsWith('item-cart-')) {
          const line = cart.find((c) => `item-cart-${c.id}` === ctrlId);
          if (line) {
            internalQtyChangeRef.current = line.id;
            onUpdateQty(line.id, 1);
          }
        }
      };

      const enterCartNearRect = (menuRect?: DOMRect) => {
        if (!menuRect) {
          setFocusedCartCtrlId('mode-dine-in');
          return;
        }
        const targetY = menuRect.top + menuRect.height / 2;
        const linesRect = cartLinesRef.current?.getBoundingClientRect();
        let bestId = 'mode-dine-in';
        let bestDist = Infinity;
        for (const row of cartRows) {
          const id = row[0];
          const el = rightCtrlRefs.current[id];
          if (!el) continue;
          const r = el.getBoundingClientRect();
          if (id.startsWith('item-') && linesRect) {
            if (r.bottom < linesRect.top || r.top > linesRect.bottom) continue;
          }
          const dist = Math.abs(r.top + r.height / 2 - targetY);
          if (dist < bestDist) {
            bestDist = dist;
            bestId = id;
          }
        }
        setFocusedCartCtrlId(bestId);
      };

      if (focusZone === 'CART') {
        if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body && document.activeElement !== searchRef.current) {
          document.activeElement.blur();
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          setFocusZone('SEARCH');
          searchRef.current?.focus();
          return;
        }
        const rowIdx = Math.max(0, cartRows.findIndex((r) => r.includes(focusedCartCtrlId)));
        const curRow = cartRows[rowIdx] ?? cartRows[0];
        const colIdx = Math.max(0, curRow.indexOf(focusedCartCtrlId));

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (colIdx + 1 < curRow.length) {
            setFocusedCartCtrlId(curRow[colIdx + 1]);
          }
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (colIdx > 0) {
            setFocusedCartCtrlId(curRow[colIdx - 1]);
            return;
          }
          if (rowIdx === 0 || filteredItems.length === 0) {
            setFocusZone('SEARCH');
            searchRef.current?.focus();
          } else {
            setFocusZone('MENU');
          }
          return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const nextRowIdx =
            e.key === 'ArrowDown'
              ? Math.min(cartRows.length - 1, rowIdx + 1)
              : Math.max(0, rowIdx - 1);
          const nextRow = cartRows[nextRowIdx];
          if (!nextRow || nextRow.length === 0) return;
          if (nextRow.length === 1) {
            setFocusedCartCtrlId(nextRow[0]);
            return;
          }
          const curEl = rightCtrlRefs.current[focusedCartCtrlId];
          if (!curEl) {
            setFocusedCartCtrlId(nextRow[0]);
            return;
          }
          const curRect = curEl.getBoundingClientRect();
          const curCenterX = curRect.left + curRect.width / 2;
          let bestId = nextRow[0];
          let bestDist = Infinity;
          for (const candidateId of nextRow) {
            const cEl = rightCtrlRefs.current[candidateId];
            if (!cEl) continue;
            const cRect = cEl.getBoundingClientRect();
            const d = Math.abs(cRect.left + cRect.width / 2 - curCenterX);
            if (d < bestDist) {
              bestDist = d;
              bestId = candidateId;
            }
          }
          setFocusedCartCtrlId(bestId);
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activateCartControl(focusedCartCtrlId);
          return;
        }
        if (focusedCartCtrlId.startsWith('item-saved-')) {
          const snap = savedItems.find((s) => `item-saved-${s.lineId}` === focusedCartCtrlId);
          if (!snap) return;
          const canCancel = Boolean(onRemoveKotItem && editingOrder && !['BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status));
          if ((e.key === '+' || e.key === '=') && onRepeatSavedLine) {
            e.preventDefault();
            onRepeatSavedLine(snap);
            return;
          }
          if ((e.key === '-' || e.key === '_') && canCancel && editingOrder && onRemoveKotItem) {
            e.preventDefault();
            void onRemoveKotItem(editingOrder.id, snap.lineId, 1);
            return;
          }
          if ((e.key === 'Delete' || e.key === 'Backspace') && canCancel && editingOrder && onRemoveKotItem) {
            e.preventDefault();
            void onRemoveKotItem(editingOrder.id, snap.lineId, snap.quantity);
            return;
          }
        } else if (focusedCartCtrlId.startsWith('item-cart-')) {
          const line = cart.find((c) => `item-cart-${c.id}` === focusedCartCtrlId);
          if (!line) return;
          if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            internalQtyChangeRef.current = line.id;
            onUpdateQty(line.id, 1);
            return;
          }
          if (e.key === '-' || e.key === '_') {
            e.preventDefault();
            internalQtyChangeRef.current = line.id;
            onUpdateQty(line.id, -1);
            return;
          }
          if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            onRemoveLine(line.id);
            return;
          }
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        if (filteredItems.length === 0) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            setFocusZone('CATEGORIES');
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            setFocusZone('CART');
            setFocusedCartCtrlId('mode-dine-in');
          }
          return;
        }
        e.preventDefault();
        const curEl = itemTileRefs.current[focusedItemIdx];
        if (curEl) {
          const curRect = curEl.getBoundingClientRect();
          const rowTiles = itemTileRefs.current
            .map((el, idx) => ({ el, idx }))
            .filter((entry): entry is { el: HTMLElement; idx: number } => Boolean(entry.el))
            .map((entry) => ({ ...entry, rect: entry.el.getBoundingClientRect() }))
            .filter((entry) => Math.abs(entry.rect.top - curRect.top) <= 18);

          if (e.key === 'ArrowLeft') {
            const hasLeft = rowTiles.some((entry) => entry.rect.left < curRect.left - 8);
            if (!hasLeft) {
              setFocusZone('CATEGORIES');
              return;
            }
          }
          if (e.key === 'ArrowRight') {
            const hasRight = rowTiles.some((entry) => entry.rect.left > curRect.left + 8);
            if (!hasRight) {
              setFocusZone('CART');
              enterCartNearRect(curRect);
              return;
            }
          }
        }

        const dir =
          e.key === 'ArrowRight' ? 'RIGHT' : e.key === 'ArrowLeft' ? 'LEFT' : e.key === 'ArrowUp' ? 'UP' : 'DOWN';
        const nextIdx = findNextGridIndex(itemTileRefs.current, focusedItemIdx, dir);
        if (e.key === 'ArrowUp' && nextIdx === focusedItemIdx) {
          setFocusZone('SEARCH');
          searchRef.current?.focus();
          searchRef.current?.select();
          return;
        }
        if (nextIdx >= 0) {
          setFocusedItemIdx(nextIdx);
          itemTileRefs.current[nextIdx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return;
      }

      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if ((e.key === 'Enter' || e.key === ' ') && activeTag !== 'BUTTON') {
        const target = filteredItems[focusedItemIdx];
        if (!target) return;
        e.preventDefault();
        pickItemByKeyboard(target);
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const waiters = staff.filter((s) => ['WAITER', 'HOTEL_MANAGER', 'HOTEL_ADMIN'].includes(s.role));

  return (
    <div className="pp-billing-grid">
      {/* Left Category Sidebar */}
      <aside className={`pp-cat-rail${focusZone === 'CATEGORIES' ? ' kbd-zone-active' : ''}`}>
        <button
          ref={(el) => {
            catButtonRefs.current[0] = el;
          }}
          type="button"
          className={`pp-cat-btn ${selectedCat === 'FAVORITES' && !searchText ? 'favorite-active' : ''}${focusZone === 'CATEGORIES' && selectedCat === 'FAVORITES' ? ' kbd-cat-focus' : ''}`}
          onClick={() => {
            setSelectedCat('FAVORITES');
            setSearchText('');
          }}
        >
          Favorite Items
        </button>
        <button
          ref={(el) => {
            catButtonRefs.current[1] = el;
          }}
          type="button"
          className={`pp-cat-btn ${selectedCat === 'ALL' && !searchText ? 'active' : ''}${focusZone === 'CATEGORIES' && selectedCat === 'ALL' ? ' kbd-cat-focus' : ''}`}
          onClick={() => {
            setSelectedCat('ALL');
            setSearchText('');
          }}
        >
          All Categories
        </button>
        {categories.map((c, idx) => (
          <button
            key={c.id}
            ref={(el) => {
              catButtonRefs.current[idx + 2] = el;
            }}
            type="button"
            className={`pp-cat-btn ${selectedCat === c.id && !searchText ? 'active' : ''}${focusZone === 'CATEGORIES' && selectedCat === c.id ? ' kbd-cat-focus' : ''}`}
            onClick={() => {
              setSelectedCat(c.id);
              setSearchText('');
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
              placeholder="Search Item or Short Code (F3 · Enter to Add)"
              value={searchText}
              onFocus={() => setFocusZone('SEARCH')}
              onChange={(e) => {
                setSearchText(e.target.value);
                setFocusedItemIdx(0);
              }}
              onKeyDown={(e) => {
                const startPos = e.currentTarget.selectionStart ?? 0;
                const endPos = e.currentTarget.selectionEnd ?? 0;
                if (e.key === 'ArrowLeft' && (searchText.length === 0 || (startPos === 0 && endPos === 0))) {
                  e.preventDefault();
                  searchRef.current?.blur();
                  setFocusZone('CATEGORIES');
                  return;
                }
                if (e.key === 'ArrowRight' && (searchText.length === 0 || (startPos === searchText.length && endPos === searchText.length))) {
                  e.preventDefault();
                  searchRef.current?.blur();
                  setFocusZone('CART');
                  setFocusedCartCtrlId('mode-dine-in');
                  return;
                }
                if (e.key === 'ArrowDown' && filteredItems.length > 0) {
                  e.preventDefault();
                  searchRef.current?.blur();
                  setFocusZone('MENU');
                  setFocusedItemIdx(0);
                  itemTileRefs.current[0]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  return;
                }
                if (e.key === 'Enter' && searchText.trim()) {
                  e.preventDefault();
                  const q = searchText.trim().toLowerCase();
                  const exactShort = menuItems.find((m) => (m.shortCode ?? '').toLowerCase() === q);
                  const target = exactShort ?? filteredItems[0];
                  if (!target) return;
                  pickItemByKeyboard(target);
                  if (exactShort) setSearchText('');
                }
              }}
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
        </div>

        <div className="pp-items-grid">
          {filteredItems.map((item, itemIdx) => {
            const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
            const dietClass = diet === 'NON_VEG' ? 'non-veg' : diet === 'EGG' ? 'egg' : '';
            const isKbdActive = focusZone === 'MENU' && itemIdx === focusedItemIdx;

            return (
              <button
                key={item.id}
                ref={(el) => {
                  itemTileRefs.current[itemIdx] = el;
                }}
                type="button"
                disabled={!item.available}
                className={`pp-item-tile ${dietClass} ${!item.available ? 'unavailable' : ''}${isKbdActive ? ' kbd-active' : ''}`}
                onFocus={() => setFocusedItemIdx(itemIdx)}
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
            ref={(el) => {
              rightCtrlRefs.current['mode-dine-in'] = el;
            }}
            type="button"
            className={`pp-mode-tab ${orderType === 'DINE_IN' ? 'active' : ''}${focusZone === 'CART' && focusedCartCtrlId === 'mode-dine-in' ? ' kbd-active' : ''}`}
            onClick={() => onSelectOrderType('DINE_IN')}
          >
            Dine In
          </button>
          <button
            ref={(el) => {
              rightCtrlRefs.current['mode-delivery'] = el;
            }}
            type="button"
            className={`pp-mode-tab ${orderType === 'DELIVERY' ? 'active' : ''}${focusZone === 'CART' && focusedCartCtrlId === 'mode-delivery' ? ' kbd-active' : ''}`}
            onClick={() => onSelectOrderType('DELIVERY')}
          >
            Delivery
          </button>
          <button
            ref={(el) => {
              rightCtrlRefs.current['mode-pickup'] = el;
            }}
            type="button"
            className={`pp-mode-tab ${orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP' ? 'active' : ''}${focusZone === 'CART' && focusedCartCtrlId === 'mode-pickup' ? ' kbd-active' : ''}`}
            onClick={() => onSelectOrderType('TAKEAWAY')}
          >
            Pick Up
          </button>
        </div>

        <div className="pp-meta-strip">
          <button
            ref={(el) => {
              rightCtrlRefs.current['meta-table'] = el;
            }}
            type="button"
            className={`pp-meta-btn${focusZone === 'CART' && focusedCartCtrlId === 'meta-table' ? ' kbd-active' : ''}`}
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
          <button
            ref={(el) => {
              rightCtrlRefs.current['meta-guest'] = el;
            }}
            type="button"
            className={`pp-meta-btn${focusZone === 'CART' && focusedCartCtrlId === 'meta-guest' ? ' kbd-active' : ''}`}
            onClick={() => setCustomerModal(true)}
            title="Guest Details"
          >
            <User size={15} />
            <span>{meta.customerName ? meta.customerName.slice(0, 8) : 'Guest'}</span>
          </button>
          <button
            ref={(el) => {
              rightCtrlRefs.current['meta-pax'] = el;
            }}
            type="button"
            className={`pp-meta-btn${focusZone === 'CART' && focusedCartCtrlId === 'meta-pax' ? ' kbd-active' : ''}`}
            onClick={() => setPaxModal(true)}
            title="Pax Count"
          >
            <Users size={15} />
            <span>{meta.paxCount} Pax</span>
          </button>
          <button
            ref={(el) => {
              rightCtrlRefs.current['meta-note'] = el;
            }}
            type="button"
            className={`pp-meta-btn${focusZone === 'CART' && focusedCartCtrlId === 'meta-note' ? ' kbd-active' : ''}`}
            onClick={() => setNoteModal(true)}
            title="Order Note"
          >
            <Edit3 size={15} />
            <span>{meta.orderNote ? 'Note ✓' : 'Note'}</span>
          </button>
          <button
            ref={(el) => {
              rightCtrlRefs.current['meta-waiter'] = el;
            }}
            type="button"
            className={`pp-meta-btn${focusZone === 'CART' && focusedCartCtrlId === 'meta-waiter' ? ' kbd-active' : ''}`}
            onClick={() => setWaiterModal(true)}
            title="Assign Waiter"
          >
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
                ref={(el) => {
                  rightCtrlRefs.current['order-new'] = el;
                }}
                type="button"
                className={`pp-btn-outline${focusZone === 'CART' && focusedCartCtrlId === 'order-new' ? ' kbd-active' : ''}`}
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
            const ctrlId = `item-saved-${snap.lineId}`;
            const isKbdCartRow = focusZone === 'CART' && focusedCartCtrlId === ctrlId;
            return (
              <div
                key={snap.lineId}
                ref={(el) => {
                  rightCtrlRefs.current[ctrlId] = el;
                }}
                className={`pp-cart-row${isKbdCartRow ? ' kbd-active' : ''}`}
                style={{ background: '#fafafa', opacity: removingLineId === snap.lineId ? 0.55 : 0.95 }}
              >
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
          {cart.map((line) => {
            const ctrlId = `item-cart-${line.id}`;
            const isKbdCartRow = focusZone === 'CART' && focusedCartCtrlId === ctrlId;
            return (
            <div
              key={line.id}
              ref={(el) => {
                rowRefs.current[line.id] = el;
                rightCtrlRefs.current[ctrlId] = el;
              }}
              className={`pp-cart-row${isKbdCartRow ? ' kbd-active' : ''}`}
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
            );
          })}

          {cart.length === 0 && !editingOrder && (
            <div style={{ textAlign: 'center', padding: '56px 16px', color: '#9ca3af' }}>
              <Utensils size={38} style={{ opacity: 0.4, marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: '#6b7280' }}>No Item Selected</div>
              <div style={{ fontSize: 12, marginTop: 4 }}>Please select items from left menu</div>
            </div>
          )}
        </div>

        {/* Settlement Footer */}
        <div className="pp-settlement-footer">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'nowrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                ref={(el) => {
                  rightCtrlRefs.current['footer-discount'] = el;
                }}
                type="button"
                className={`pp-btn-red${focusZone === 'CART' && focusedCartCtrlId === 'footer-discount' ? ' kbd-active' : ''}`}
                style={{ padding: '4px 9px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                onClick={() => setDiscountModal(true)}
              >
                {meta.discountPercent > 0 ? `Disc ${meta.discountPercent}%` : 'Discount / Split'}
              </button>
              <label
                ref={(el) => {
                  rightCtrlRefs.current['footer-complimentary'] = el;
                }}
                className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === 'footer-complimentary' ? ' kbd-active' : ''}`}
                style={{ fontSize: 11.5 }}
              >
                <input
                  type="checkbox"
                  checked={meta.complimentary}
                  onChange={(e) => onUpdateMeta({ complimentary: e.target.checked })}
                />
                Complimentary
              </label>
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0 }}>
              Total <span style={{ color: '#fbbf24', marginLeft: 4 }}>{formatMoneyMinor(cartEstimateMinor)}</span>
            </div>
          </div>

          {cartSummary.subtotalMinor > 0 && !meta.complimentary && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: 11,
                color: 'rgba(255,255,255,0.82)',
                background: 'rgba(255,255,255,0.06)',
                borderRadius: 5,
                padding: '4px 8px',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              <span>Sub: <strong>{formatMoneyMinor(cartSummary.subtotalMinor)}</strong></span>
              {cartSummary.discountMinor > 0 && (
                <span style={{ color: '#86efac' }}>Disc: <strong>-{formatMoneyMinor(cartSummary.discountMinor)}</strong></span>
              )}
              {cartSummary.serviceChargeMinor > 0 && (
                <span>Svc ({cartSummary.svcPct}%): <strong>{formatMoneyMinor(cartSummary.serviceChargeMinor)}</strong></span>
              )}
              <span>GST ({cartSummary.taxPct}%): <strong>{formatMoneyMinor(cartSummary.taxMinor)}</strong></span>
            </div>
          )}

          <div className="pp-pay-modes-row">
            {(['CASH', 'UPI', 'CARD', 'DUE', 'OTHER', 'PART'] as PosSettlementPayMode[]).map((mode) => {
              const payCtrlId = `pay-${mode}`;
              return (
              <label
                key={mode}
                ref={(el) => {
                  rightCtrlRefs.current[payCtrlId] = el;
                }}
                className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === payCtrlId ? ' kbd-active' : ''}`}
                title={mode === 'PART' ? 'Split payment across multiple methods (e.g. Cash + UPI)' : undefined}
              >
                <input
                  type="radio"
                  name="posPayMode"
                  checked={meta.payMode === mode}
                  onClick={() => {
                    if (mode === 'PART' && meta.payMode === 'PART' && canPrintOrEbill) {
                      openSplitModal();
                    }
                  }}
                  onChange={() => {
                    if (mode === 'PART') {
                      if (canPrintOrEbill) {
                        openSplitModal();
                      } else {
                        onUpdateMeta({ payMode: 'PART', itsPaid: false });
                      }
                    } else {
                      onUpdateMeta({ payMode: mode });
                    }
                  }}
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
              );
            })}
          </div>

          <div className="pp-footer-checks-row">
            <label
              ref={(el) => {
                rightCtrlRefs.current['chk-paid'] = el;
              }}
              className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === 'chk-paid' ? ' kbd-active' : ''}`}
            >
              <input type="checkbox" checked={meta.itsPaid} onChange={(e) => onUpdateMeta({ itsPaid: e.target.checked })} />
              It&apos;s Paid
            </label>
            {orderType === 'DINE_IN' && serviceChargeBps > 0 && (
              <label
                ref={(el) => {
                  rightCtrlRefs.current['chk-svc'] = el;
                }}
                className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === 'chk-svc' ? ' kbd-active' : ''}`}
                title="Uncheck if customer requests no service charge"
              >
                <input
                  type="checkbox"
                  checked={meta.serviceChargeApplied}
                  onChange={(e) => onUpdateMeta({ serviceChargeApplied: e.target.checked })}
                />
                Svc ({(serviceChargeBps / 100).toFixed(1).replace(/\.0$/, '')}%)
              </label>
            )}
            <label
              ref={(el) => {
                rightCtrlRefs.current['chk-loyalty'] = el;
              }}
              className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === 'chk-loyalty' ? ' kbd-active' : ''}`}
            >
              <input type="checkbox" checked={meta.loyaltyApplied} onChange={(e) => onUpdateMeta({ loyaltyApplied: e.target.checked })} />
              Loyalty
            </label>
            <label
              ref={(el) => {
                rightCtrlRefs.current['chk-sms'] = el;
              }}
              className={`pp-footer-toggle${focusZone === 'CART' && focusedCartCtrlId === 'chk-sms' ? ' kbd-active' : ''}`}
            >
              <input type="checkbox" checked={meta.sendFeedbackSms} onChange={(e) => onUpdateMeta({ sendFeedbackSms: e.target.checked })} />
              SMS
            </label>
          </div>

          <div className="pp-action-buttons-row">
            <button
              ref={(el) => {
                rightCtrlRefs.current['act-save'] = el;
              }}
              type="button"
              disabled={!canSave}
              className={focusZone === 'CART' && focusedCartCtrlId === 'act-save' ? 'kbd-active' : undefined}
              style={{ background: '#d92b2b', color: '#fff' }}
              title="Save Order (F8)"
              onClick={() => void triggerAction('SAVE')}
            >
              {submittingAction === 'SAVE' ? 'Saving...' : editingOrder?.status === 'PAID' ? 'Saved ✓' : 'Save (F8)'}
            </button>
            <button
              ref={(el) => {
                rightCtrlRefs.current['act-print'] = el;
              }}
              type="button"
              disabled={!canPrintOrEbill}
              className={focusZone === 'CART' && focusedCartCtrlId === 'act-print' ? 'kbd-active' : undefined}
              style={{ background: '#d92b2b', color: '#fff' }}
              title="Paid & Print Receipt (F9 or Ctrl+Enter)"
              onClick={() => void triggerAction('SAVE_PRINT')}
            >
              {submittingAction === 'SAVE_PRINT' ? 'Printing...' : 'Print (F9)'}
            </button>
            <button
              ref={(el) => {
                rightCtrlRefs.current['act-ebill'] = el;
              }}
              type="button"
              disabled={!canPrintOrEbill}
              className={focusZone === 'CART' && focusedCartCtrlId === 'act-ebill' ? 'kbd-active' : undefined}
              style={{ background: '#d92b2b', color: '#fff' }}
              title="Save & Download eBill (F10)"
              onClick={() => void triggerAction('SAVE_EBILL')}
            >
              {submittingAction === 'SAVE_EBILL' ? 'Saving...' : 'eBill (F10)'}
            </button>
            <button
              ref={(el) => {
                rightCtrlRefs.current['act-kot'] = el;
              }}
              type="button"
              disabled={!canKot}
              className={focusZone === 'CART' && focusedCartCtrlId === 'act-kot' ? 'kbd-active' : undefined}
              style={{ background: '#26292e', color: '#fff', borderColor: '#4b5563' }}
              title="Send to Kitchen (F6)"
              onClick={() => void triggerAction('KOT')}
            >
              {submittingAction === 'KOT' ? 'Sending...' : 'KOT (F6)'}
            </button>
            <button
              ref={(el) => {
                rightCtrlRefs.current['act-hold'] = el;
              }}
              type="button"
              disabled={!canHold}
              className={focusZone === 'CART' && focusedCartCtrlId === 'act-hold' ? 'kbd-active' : undefined}
              title={editingOrder && !['HOLD', 'DRAFT'].includes(editingOrder.status) ? 'Running KOT orders cannot be placed on Hold' : 'Save order on Hold (F7)'}
              style={{ background: '#ffffff', color: '#1f2937' }}
              onClick={() => void triggerAction('HOLD')}
            >
              {submittingAction === 'HOLD' ? 'Holding...' : 'Hold (F7)'}
            </button>
          </div>
        </div>
      </aside>

      <Modal open={customerModal} title="Guest / Delivery Details" onClose={() => setCustomerModal(false)}>
        <div className="k-field">
          <label className="k-label">Customer Name</label>
          <input autoFocus className="k-input" value={meta.customerName} onChange={(e) => onUpdateMeta({ customerName: e.target.value })} placeholder="Guest name" />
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
          <input
            autoFocus
            className="k-input"
            type="number"
            min={1}
            max={50}
            value={meta.paxCount}
            onChange={(e) => onUpdateMeta({ paxCount: Number(e.target.value) || 1 })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setPaxModal(false);
              }
            }}
          />
        </div>
        <button type="button" className="pp-btn-red" onClick={() => setPaxModal(false)}>Save</button>
      </Modal>

      <Modal open={noteModal} title="Special Order Note" onClose={() => setNoteModal(false)}>
        <div className="k-field">
          <label className="k-label">Order Instructions</label>
          <textarea autoFocus className="k-textarea" rows={3} value={meta.orderNote} onChange={(e) => onUpdateMeta({ orderNote: e.target.value })} placeholder="Allergy info, less oil, serve together..." />
        </div>
        <button type="button" className="pp-btn-red" onClick={() => setNoteModal(false)}>Save Note</button>
      </Modal>

      <Modal open={waiterModal} title="Assign Waiter / Server" onClose={() => setWaiterModal(false)}>
        <div className="k-field">
          <label className="k-label">Waiter</label>
          <select
            autoFocus
            className="k-select"
            value={meta.assignedWaiterId}
            onChange={(e) => {
              const found = waiters.find((w) => w.userId === e.target.value);
              onUpdateMeta({ assignedWaiterId: e.target.value, assignedWaiterName: found?.fullName ?? '' });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                setWaiterModal(false);
              }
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
              autoFocus
              className="k-input"
              type="number"
              min={0}
              max={100}
              value={meta.discountPercent}
              onChange={(e) => onUpdateMeta({ discountPercent: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setDiscountModal(false);
                }
              }}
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
              setDiscountModal(false);
              if (canPrintOrEbill) {
                openSplitModal();
              } else {
                onUpdateMeta({ payMode: 'PART', itsPaid: false });
              }
            }}
          >
            Use Part / Split Payment
          </button>
          <button type="button" className="pp-btn-red" onClick={() => setDiscountModal(false)}>Apply</button>
        </div>
      </Modal>

      <Modal
        open={splitModalOpen}
        title="Split / Part Payment"
        onClose={() => {
          if (!splitSaving) setSplitModalOpen(false);
        }}
        maxWidth={420}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            background: '#f3f4f6',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 14,
            textAlign: 'center',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <div>
            <div style={{ fontSize: 11, color: '#6b7280' }}>Bill Total</div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>{formatMoneyMinor(cartEstimateMinor)}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#6b7280' }}>Entered</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: splitOverEntered ? '#dc2626' : '#111827' }}>
              {formatMoneyMinor(splitEnteredMinor)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#6b7280' }}>Remaining</div>
            <div style={{ fontWeight: 800, fontSize: 14, color: splitOverEntered ? '#dc2626' : splitRemainingMinor === 0 ? '#059669' : '#d97706' }}>
              {splitOverEntered ? 'Too high' : formatMoneyMinor(splitRemainingMinor)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 12 }}>
          {([
            { id: 'CASH', label: 'Cash' },
            { id: 'UPI', label: 'UPI' },
            { id: 'CARD', label: 'Card' },
            { id: 'DUE', label: 'Due (Credit)' },
            { id: 'OTHER', label: 'Other' },
          ] as const).map((m, idx, arr) => (
            <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '110px 1fr auto', alignItems: 'center', gap: 8 }}>
              <label style={{ fontWeight: 700, fontSize: 13 }}>{m.label}</label>
              <input
                ref={(el) => {
                  splitInputRefs.current[idx] = el;
                }}
                className="k-input"
                type="number"
                step="0.01"
                min="0"
                placeholder="₹ 0.00"
                value={splitAmounts[m.id]}
                onChange={(e) => setSplitAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    splitInputRefs.current[(idx + 1) % arr.length]?.focus();
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    splitInputRefs.current[(idx - 1 + arr.length) % arr.length]?.focus();
                  } else if (e.key === 'f' || e.key === 'F') {
                    e.preventDefault();
                    if (splitRemainingMinor > 0) {
                      const cur = Math.max(0, Math.round((Number(splitAmounts[m.id]) || 0) * 100));
                      const next = cur + splitRemainingMinor;
                      setSplitAmounts((prev) => ({ ...prev, [m.id]: (next / 100).toFixed(2) }));
                    }
                  } else if (e.key === 'F9' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                    e.preventDefault();
                    if (!splitSaving && splitEnteredMinor > 0 && !splitOverEntered) {
                      void submitSplitFromModal(true);
                    }
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (splitRemainingMinor === 0 && splitEnteredMinor > 0 && !splitOverEntered) {
                      void submitSplitFromModal(false);
                    } else if (idx < arr.length - 1) {
                      splitInputRefs.current[idx + 1]?.focus();
                    } else if (splitEnteredMinor > 0 && !splitOverEntered) {
                      void submitSplitFromModal(false);
                    }
                  }
                }}
              />
              <button
                type="button"
                className="pp-btn-outline"
                style={{ padding: '6px 9px', fontSize: 11.5 }}
                disabled={splitRemainingMinor <= 0}
                onClick={() => {
                  const cur = Math.max(0, Math.round((Number(splitAmounts[m.id]) || 0) * 100));
                  const next = cur + splitRemainingMinor;
                  setSplitAmounts((prev) => ({ ...prev, [m.id]: (next / 100).toFixed(2) }));
                }}
              >
                Fill
              </button>
            </div>
          ))}
        </div>
        <div className="k-muted" style={{ fontSize: 11, marginBottom: 12 }}>
          Keys: <strong>↑/↓</strong> move · <strong>F</strong> fill remaining · <strong>Enter</strong> next / Save · <strong>Ctrl+Enter</strong> Save &amp; Print · <strong>Esc</strong> close
        </div>

        <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="pp-btn-outline" disabled={splitSaving} onClick={() => setSplitModalOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="pp-btn-dark"
            disabled={splitSaving || splitEnteredMinor <= 0 || splitOverEntered}
            onClick={() => void submitSplitFromModal(false)}
          >
            {splitSaving ? 'Saving...' : 'Save Split'}
          </button>
          <button
            type="button"
            className="pp-btn-red"
            disabled={splitSaving || splitEnteredMinor <= 0 || splitOverEntered}
            onClick={() => void submitSplitFromModal(true)}
          >
            {splitSaving ? 'Saving...' : 'Save & Print'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
