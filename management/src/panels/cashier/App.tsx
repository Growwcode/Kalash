import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  FileText,
  Flame,
  Keyboard,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Power,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import './posStyles.css';
import {
  LoginView,
  Modal,
  PanelLoader,
  capList,
  readPanelCache,
  useAuth,
  useOfflineQueue,
  usePanelRoute,
  useRealtimeBranch,
  useToast,
  writePanelCache,
} from '../../core/ui';
import { createIdempotencyKey, formatMoneyMinor } from '../../core/permissions';
import { hasOpenModal, isTypingTarget } from '../../core/kbdNav';
import type {
  CashShiftDto,
  DiningTableDto,
  FloorSectionDto,
  HotelSettingsDto,
  InvoiceDto,
  KitchenTicketDto,
  MenuCategoryDto,
  MenuItemDto,
  OrderDto,
  OrderItemSnapshotDto,
  OrderType,
  PaymentDto,
  PosCheckoutResultDto,
  StaffMemberDto,
  WaiterCallDto,
} from '../../core/contracts';
import {
  PrintReceiptModal,
  downloadEBill,
  printReceiptDirectly,
  type PrintPreviewTarget,
} from './PrintReceiptModal';
import { VariationAddonModal, type SelectedLineResult } from './VariationAddonModal';
import { TableViewPage } from './pages/TableViewPage';
import {
  PosBillingPage,
  type PosCartLine,
  type PosOrderMetaState,
  type PosSubmitAction,
} from './pages/PosBillingPage';
import { PartPaymentPage, type SplitTenderLine } from './pages/PartPaymentPage';
import { ActiveOrdersPage } from './pages/ActiveOrdersPage';
import { CashDrawerPage } from './pages/CashDrawerPage';
import { ShiftControlPage } from './pages/ShiftControlPage';
import { InvoicesRefundsPage } from './pages/InvoicesRefundsPage';
import { KitchenKotsPage } from './pages/KitchenKotsPage';
import { MenuManagementPage } from './pages/MenuManagementPage';
import { DaySummaryPage } from './pages/DaySummaryPage';

const POS_ROUTES = [
  'tables',
  'billing',
  'part-payment',
  'active',
  'kots',
  'menu',
  'reprints',
  'day-summary',
  'drawer',
  'shift',
] as const;

type PosScreenView = (typeof POS_ROUTES)[number];

function defaultOrderMeta(): PosOrderMetaState {
  return {
    customerName: '',
    customerPhone: '',
    deliveryAddress: '',
    paxCount: 2,
    orderNote: '',
    assignedWaiterId: '',
    assignedWaiterName: '',
    complimentary: false,
    discountPercent: 0,
    discountReason: '',
    payMode: 'CASH',
    itsPaid: true,
    loyaltyApplied: true,
    sendFeedbackSms: true,
    serviceChargeApplied: true,
  };
}

interface PosSlotDraft {
  orderType: OrderType;
  tableId: string;
  chairNumbers: number[];
  cart: PosCartLine[];
  meta: PosOrderMetaState;
}

interface ActivePosContext {
  orderType: OrderType;
  tableId: string;
  chairNumbers: number[];
  editingOrderId: string | null;
}

interface CashierCacheSnapshot {
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  sections: FloorSectionDto[];
  tables: DiningTableDto[];
  orders: OrderDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  shifts: CashShiftDto[];
  tickets: KitchenTicketDto[];
  waiterCalls: WaiterCallDto[];
  staffList: StaffMemberDto[];
  hotelSettings: HotelSettingsDto | null;
}

function buildSlotKey(ot: OrderType, tblId: string, chairs: number[], editingOrderId?: string | null): string {
  if (editingOrderId) return `ORDER:${editingOrderId}`;
  if (ot !== 'DINE_IN') return ot;
  if (!tblId) return 'DINE_IN:NA';
  const sorted = [...chairs].sort((a, b) => a - b);
  return sorted.length > 0 ? `DINE_IN:${tblId}:${sorted.join(',')}` : `DINE_IN:${tblId}:FULL`;
}

function loadStoredDrafts(branchId: string): Record<string, PosSlotDraft> {
  if (!branchId) return {};
  try {
    const raw =
      localStorage.getItem(`kalas:cashier:drafts:${branchId}`) ??
      sessionStorage.getItem(`kalas:cashier:drafts:${branchId}`);
    return raw ? (JSON.parse(raw) as Record<string, PosSlotDraft>) : {};
  } catch {
    return {};
  }
}

function loadActivePosContext(branchId: string): ActivePosContext | null {
  if (!branchId) return null;
  try {
    const raw = localStorage.getItem(`kalas:cashier:active:${branchId}`);
    return raw ? (JSON.parse(raw) as ActivePosContext) : null;
  } catch {
    return null;
  }
}

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, branches, activeBranchId, accessToken, logout } = useAuth();
  const { pushToast } = useToast();
  const offline = useOfflineQueue('kalas:cashier:outbox', api);

  const [view, setView] = usePanelRoute(POS_ROUTES, 'tables');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [billSearch, setBillSearch] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const billSearchRef = useRef<HTMLInputElement>(null);

  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [editingOrder, setEditingOrder] = useState<OrderDto | null>(null);
  const [draftsBySlot, setDraftsBySlot] = useState<Record<string, PosSlotDraft>>({});
  const [hydratedBranchId, setHydratedBranchId] = useState('');

  const currentSlotKey = buildSlotKey(orderType, selectedTableId, selectedChairNumbers, editingOrder?.id);
  const currentSlotDraft = draftsBySlot[currentSlotKey];
  const cart = currentSlotDraft?.cart ?? [];
  const meta = currentSlotDraft?.meta ?? defaultOrderMeta();

  const viewRef = useRef(view);
  const orderTypeRef = useRef(orderType);
  const selectedTableIdRef = useRef(selectedTableId);
  const selectedChairNumbersRef = useRef(selectedChairNumbers);
  const editingOrderRef = useRef(editingOrder);
  const draftsBySlotRef = useRef(draftsBySlot);
  const pendingRestoreOrderIdRef = useRef<string | null>(null);
  viewRef.current = view;
  orderTypeRef.current = orderType;
  selectedTableIdRef.current = selectedTableId;
  selectedChairNumbersRef.current = selectedChairNumbers;
  editingOrderRef.current = editingOrder;
  draftsBySlotRef.current = draftsBySlot;

  const setCart = useCallback(
    (updater: PosCartLine[] | ((prev: PosCartLine[]) => PosCartLine[])) => {
      const slotKey = buildSlotKey(
        orderTypeRef.current,
        selectedTableIdRef.current,
        selectedChairNumbersRef.current,
        editingOrderRef.current?.id
      );
      setDraftsBySlot((prev) => {
        const existing = prev[slotKey];
        const prevCart = existing?.cart ?? [];
        const nextCart = typeof updater === 'function' ? updater(prevCart) : updater;
        const nextMeta = existing?.meta ?? defaultOrderMeta();
        if (
          nextCart.length === 0 &&
          !nextMeta.customerName &&
          !nextMeta.orderNote &&
          !nextMeta.assignedWaiterId &&
          nextMeta.discountPercent === 0 &&
          !nextMeta.complimentary
        ) {
          const copy = { ...prev };
          delete copy[slotKey];
          return copy;
        }
        return {
          ...prev,
          [slotKey]: {
            orderType: orderTypeRef.current,
            tableId: selectedTableIdRef.current,
            chairNumbers: selectedChairNumbersRef.current,
            cart: nextCart,
            meta: nextMeta,
          },
        };
      });
    },
    []
  );

  const setMeta = useCallback(
    (updater: PosOrderMetaState | ((prev: PosOrderMetaState) => PosOrderMetaState)) => {
      const slotKey = buildSlotKey(
        orderTypeRef.current,
        selectedTableIdRef.current,
        selectedChairNumbersRef.current,
        editingOrderRef.current?.id
      );
      setDraftsBySlot((prev) => {
        const existing = prev[slotKey];
        const prevMeta = existing?.meta ?? defaultOrderMeta();
        const nextMeta = typeof updater === 'function' ? updater(prevMeta) : updater;
        return {
          ...prev,
          [slotKey]: {
            orderType: orderTypeRef.current,
            tableId: selectedTableIdRef.current,
            chairNumbers: selectedChairNumbersRef.current,
            cart: existing?.cart ?? [],
            meta: nextMeta,
          },
        };
      });
    },
    []
  );

  const clearSlotDraft = useCallback((slotKey: string) => {
    setDraftsBySlot((prev) => {
      if (!(slotKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[slotKey];
      return copy;
    });
  }, []);

  const initialCacheScope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
  const initialBootCacheRef = useRef<{ scope: string; data: CashierCacheSnapshot | null } | null>(null);
  if (initialBootCacheRef.current === null) {
    initialBootCacheRef.current = {
      scope: initialCacheScope,
      data: initialCacheScope ? readPanelCache<CashierCacheSnapshot>('cashier', user?.id, activeBranchId) : null,
    };
  }
  const bootCache = initialBootCacheRef.current.data;

  const [categories, setCategories] = useState<MenuCategoryDto[]>(() => bootCache?.categories ?? []);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>(() => bootCache?.menuItems ?? []);
  const [sections, setSections] = useState<FloorSectionDto[]>(() => bootCache?.sections ?? []);
  const [tables, setTables] = useState<DiningTableDto[]>(() => bootCache?.tables ?? []);
  const [orders, setOrders] = useState<OrderDto[]>(() => bootCache?.orders ?? []);
  const [invoices, setInvoices] = useState<InvoiceDto[]>(() => bootCache?.invoices ?? []);
  const [payments, setPayments] = useState<PaymentDto[]>(() => bootCache?.payments ?? []);
  const [shifts, setShifts] = useState<CashShiftDto[]>(() => bootCache?.shifts ?? []);
  const [tickets, setTickets] = useState<KitchenTicketDto[]>(() => bootCache?.tickets ?? []);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>(() => bootCache?.waiterCalls ?? []);
  const [kotLoadError, setKotLoadError] = useState<string | null>(null);
  const [initialLoaded, setInitialLoaded] = useState(() => Boolean(bootCache));
  const [staffList, setStaffList] = useState<StaffMemberDto[]>(() => bootCache?.staffList ?? []);
  const [hotelSettings, setHotelSettings] = useState<HotelSettingsDto | null>(() => bootCache?.hotelSettings ?? null);
  const hydratedCacheScopeRef = useRef(initialCacheScope);

  useEffect(() => {
    const scope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
    if (hydratedCacheScopeRef.current === scope) return;
    hydratedCacheScopeRef.current = scope;
    const cached = scope ? readPanelCache<CashierCacheSnapshot>('cashier', user?.id, activeBranchId) : null;
    if (cached) {
      setCategories(cached.categories ?? []);
      setMenuItems(cached.menuItems ?? []);
      setSections(cached.sections ?? []);
      setTables(cached.tables ?? []);
      setOrders(cached.orders ?? []);
      setInvoices(cached.invoices ?? []);
      setPayments(cached.payments ?? []);
      setShifts(cached.shifts ?? []);
      setTickets(cached.tickets ?? []);
      setWaiterCalls(cached.waiterCalls ?? []);
      setStaffList(cached.staffList ?? []);
      setHotelSettings(cached.hotelSettings ?? null);
      setInitialLoaded(true);
    } else {
      setInitialLoaded(false);
    }
  }, [activeBranchId, user?.id]);

  useEffect(() => {
    if (!initialLoaded || !user?.id || !activeBranchId) return;
    const timer = window.setTimeout(() => {
      const snapshot: CashierCacheSnapshot = {
        categories,
        menuItems,
        sections,
        tables,
        orders: capList(orders, 150),
        invoices: capList(invoices, 150),
        payments: capList(payments, 150),
        shifts: capList(shifts, 60),
        tickets: capList(tickets, 150),
        waiterCalls: capList(waiterCalls, 100),
        staffList,
        hotelSettings,
      };
      writePanelCache('cashier', user.id, activeBranchId, snapshot, () => ({
        ...snapshot,
        orders: capList(orders, 60),
        invoices: capList(invoices, 60),
        payments: capList(payments, 60),
        tickets: capList(tickets, 60),
      }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    activeBranchId,
    categories,
    hotelSettings,
    initialLoaded,
    invoices,
    menuItems,
    orders,
    payments,
    sections,
    shifts,
    staffList,
    tables,
    tickets,
    user?.id,
    waiterCalls,
  ]);

  const [modalItem, setModalItem] = useState<MenuItemDto | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDto | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintPreviewTarget | null>(null);
  const [posActionNotice, setPosActionNotice] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [takeAwayConfirmOrder, setTakeAwayConfirmOrder] = useState<OrderDto | null>(null);
  const [takeAwayPayMethod, setTakeAwayPayMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [takeAwayPayRef, setTakeAwayPayRef] = useState('');
  const [takeAwayConfirmBusy, setTakeAwayConfirmBusy] = useState(false);

  const upsertOrderLocal = useCallback((ord: OrderDto) => {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.id === ord.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = ord;
        return next;
      }
      return [ord, ...prev];
    });
  }, []);

  const upsertInvoiceLocal = useCallback((inv: InvoiceDto) => {
    setInvoices((prev) => {
      const idx = prev.findIndex((i) => i.id === inv.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = inv;
        return next;
      }
      return [inv, ...prev];
    });
  }, []);

  const upsertPaymentLocal = useCallback((pay: PaymentDto) => {
    setPayments((prev) => {
      const idx = prev.findIndex((p) => p.id === pay.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = pay;
        return next;
      }
      return [pay, ...prev];
    });
  }, []);

  const liveFetchInFlightRef = useRef(false);
  const liveFetchQueuedRef = useRef(false);
  const liveDebounceTimerRef = useRef<number | null>(null);
  const pendingScopesRef = useRef<Set<'full' | 'tickets' | 'orders' | 'billing' | 'shifts'>>(new Set());
  const scopedTimerRef = useRef<number | null>(null);

  const loadStaticCatalog = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      const [cats, items, secs, hSettings] = await Promise.all([
        api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
        api.get<MenuItemDto[]>('/api/v1/menu/items'),
        api.get<FloorSectionDto[]>(`/api/v1/tables/sections?branchId=${activeBranchId}`),
        api.get<HotelSettingsDto>('/api/v1/business/settings').catch(() => null),
      ]);
      setCategories(cats);
      setMenuItems(items);
      setSections(secs);
      if (hSettings) setHotelSettings(hSettings);
      if (user.permissions.includes('staff.read_branch') || user.permissions.includes('tables.assign')) {
        api.get<StaffMemberDto[]>(`/api/v1/staff?branchId=${activeBranchId}`).then(setStaffList).catch(() => {});
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to sync catalog data from server', 'error');
    }
  }, [activeBranchId, api, pushToast, user]);

  const loadLiveState = useCallback(async () => {
    if (!user || !activeBranchId) return;
    if (liveFetchInFlightRef.current) {
      liveFetchQueuedRef.current = true;
      return;
    }
    liveFetchInFlightRef.current = true;
    try {
      const [tbls, ords, invs, pays, shs, kts, calls] = await Promise.all([
        api.get<DiningTableDto[]>(`/api/v1/tables?branchId=${activeBranchId}`),
        api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`),
        api.get<InvoiceDto[]>(`/api/v1/bills?branchId=${activeBranchId}`),
        api.get<PaymentDto[]>(`/api/v1/payments?branchId=${activeBranchId}`),
        api.get<CashShiftDto[]>(`/api/v1/cash-shifts?branchId=${activeBranchId}`),
        api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`)
          .then((rows) => {
            setKotLoadError(null);
            return rows;
          })
          .catch((err) => {
            setKotLoadError(err instanceof Error ? err.message : 'Unable to load kitchen tickets');
            return [] as KitchenTicketDto[];
          }),
        api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${activeBranchId}`).catch(() => [] as WaiterCallDto[]),
      ]);
      setTables(tbls);
      setOrders(ords);
      setInvoices(invs);
      setPayments(pays);
      setShifts(shs);
      setTickets(kts);
      setWaiterCalls(calls);

      const curEditing = editingOrderRef.current;
      const pendingRestoreId = pendingRestoreOrderIdRef.current;
      if (curEditing) {
        const fresh = ords.find((o) => o.id === curEditing.id);
        if (!fresh || fresh.status === 'CANCELLED') {
          setEditingOrder(null);
        } else if (!['HOLD', 'DRAFT'].includes(curEditing.status)) {
          setEditingOrder(fresh);
        }
      } else if (pendingRestoreId) {
        const restored = ords.find((o) => o.id === pendingRestoreId);
        pendingRestoreOrderIdRef.current = null;
        if (restored && !['PAID', 'CANCELLED', 'HOLD', 'DRAFT'].includes(restored.status)) {
          setOrderType(restored.orderType);
          setSelectedTableId(restored.tableId ?? '');
          setSelectedChairNumbers(restored.chairNumbers ?? []);
          setEditingOrder(restored);
        }
      } else if (
        viewRef.current === 'billing' &&
        orderTypeRef.current === 'DINE_IN' &&
        selectedTableIdRef.current
      ) {
        const wantChairs = [...selectedChairNumbersRef.current].sort((a, b) => a - b).join(',');
        const matchedLive = ords.find((o) => {
          if (o.tableId !== selectedTableIdRef.current || ['PAID', 'CANCELLED', 'HOLD'].includes(o.status)) {
            return false;
          }
          const oChairs = [...(o.chairNumbers ?? [])].sort((a, b) => a - b).join(',');
          return oChairs === wantChairs;
        });
        if (matchedLive && !['HOLD', 'DRAFT'].includes(matchedLive.status)) {
          setEditingOrder(matchedLive);
        }
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to sync live POS data from server', 'error');
    } finally {
      liveFetchInFlightRef.current = false;
      if (liveFetchQueuedRef.current) {
        liveFetchQueuedRef.current = false;
        window.setTimeout(() => {
          void loadLiveState();
        }, 120);
      }
    }
  }, [activeBranchId, api, pushToast, user]);

  const scheduleLiveRefresh = useCallback((delayMs = 250) => {
    if (liveDebounceTimerRef.current !== null) {
      window.clearTimeout(liveDebounceTimerRef.current);
    }
    liveDebounceTimerRef.current = window.setTimeout(() => {
      liveDebounceTimerRef.current = null;
      void loadLiveState();
    }, delayMs);
  }, [loadLiveState]);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      await Promise.all([loadStaticCatalog(), loadLiveState()]);
    } finally {
      setInitialLoaded(true);
    }
  }, [activeBranchId, loadLiveState, loadStaticCatalog, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (liveDebounceTimerRef.current !== null) {
        window.clearTimeout(liveDebounceTimerRef.current);
        liveDebounceTimerRef.current = null;
      }
      if (scopedTimerRef.current !== null) {
        window.clearTimeout(scopedTimerRef.current);
        scopedTimerRef.current = null;
      }
    };
  }, []);

  const flushScopedRefresh = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const scopes = Array.from(pendingScopesRef.current);
    pendingScopesRef.current.clear();
    if (scopes.length === 0) return;
    if (scopes.includes('full')) {
      await loadLiveState();
      return;
    }
    const jobs: Promise<void>[] = [];
    if (scopes.includes('tickets')) {
      jobs.push(
        api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`)
          .then((rows) => {
            setKotLoadError(null);
            setTickets(rows);
          })
          .catch((err) => {
            setKotLoadError(err instanceof Error ? err.message : 'Unable to load kitchen tickets');
          })
      );
    }
    if (scopes.includes('orders')) {
      jobs.push(api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`).then(setOrders).catch(() => undefined));
    }
    if (scopes.includes('billing')) {
      jobs.push(
        Promise.allSettled([
          api.get<DiningTableDto[]>(`/api/v1/tables?branchId=${activeBranchId}`),
          api.get<OrderDto[]>(`/api/v1/orders?branchId=${activeBranchId}`),
          api.get<InvoiceDto[]>(`/api/v1/bills?branchId=${activeBranchId}`),
          api.get<PaymentDto[]>(`/api/v1/payments?branchId=${activeBranchId}`),
          api.get<CashShiftDto[]>(`/api/v1/cash-shifts?branchId=${activeBranchId}`),
        ]).then(([t, o, b, p, s]) => {
          if (t.status === 'fulfilled') setTables(t.value);
          if (o.status === 'fulfilled') setOrders(o.value);
          if (b.status === 'fulfilled') setInvoices(b.value);
          if (p.status === 'fulfilled') setPayments(p.value);
          if (s.status === 'fulfilled') setShifts(s.value);
        })
      );
    } else if (scopes.includes('shifts')) {
      jobs.push(api.get<CashShiftDto[]>(`/api/v1/cash-shifts?branchId=${activeBranchId}`).then(setShifts).catch(() => undefined));
    }
    await Promise.all(jobs);
  }, [activeBranchId, api, loadLiveState, user]);

  const scheduleScopedRefresh = useCallback(
    (scope: 'full' | 'tickets' | 'orders' | 'billing' | 'shifts', delayMs = 350) => {
      pendingScopesRef.current.add(scope);
      if (scopedTimerRef.current !== null) {
        window.clearTimeout(scopedTimerRef.current);
      }
      scopedTimerRef.current = window.setTimeout(() => {
        scopedTimerRef.current = null;
        void flushScopedRefresh();
      }, delayMs);
    },
    [flushScopedRefresh]
  );

  useEffect(() => {
    if (!activeBranchId) return;
    const activeCtx = loadActivePosContext(activeBranchId);
    setOrderType(activeCtx?.orderType ?? 'DINE_IN');
    setSelectedTableId(activeCtx?.tableId ?? '');
    setSelectedChairNumbers(activeCtx?.chairNumbers ?? []);
    setEditingOrder(null);
    pendingRestoreOrderIdRef.current = activeCtx?.editingOrderId ?? null;
    if (activeCtx?.editingOrderId && orders.length > 0) {
      const cachedOrd = orders.find((o) => o.id === activeCtx.editingOrderId);
      if (cachedOrd && !['PAID', 'CANCELLED', 'HOLD', 'DRAFT'].includes(cachedOrd.status)) {
        setEditingOrder(cachedOrd);
        pendingRestoreOrderIdRef.current = null;
      }
    }
    setDraftsBySlot(loadStoredDrafts(activeBranchId));
    setHydratedBranchId(activeBranchId);
  }, [activeBranchId]);

  useEffect(() => {
    if (!activeBranchId || hydratedBranchId !== activeBranchId) return;
    try {
      localStorage.setItem(`kalas:cashier:drafts:${activeBranchId}`, JSON.stringify(draftsBySlot));
    } catch {
      // ignore storage quota errors
    }
  }, [activeBranchId, hydratedBranchId, draftsBySlot]);

  useEffect(() => {
    if (!activeBranchId || hydratedBranchId !== activeBranchId) return;
    if (pendingRestoreOrderIdRef.current) return;
    try {
      const activeId =
        editingOrder && !['PAID', 'CANCELLED'].includes(editingOrder.status)
          ? editingOrder.id
          : null;
      const ctx: ActivePosContext = {
        orderType,
        tableId: editingOrder?.status === 'PAID' ? '' : selectedTableId,
        chairNumbers: editingOrder?.status === 'PAID' ? [] : selectedChairNumbers,
        editingOrderId: activeId,
      };
      localStorage.setItem(`kalas:cashier:active:${activeBranchId}`, JSON.stringify(ctx));
    } catch {
      // ignore storage quota errors
    }
  }, [activeBranchId, hydratedBranchId, orderType, selectedTableId, selectedChairNumbers, editingOrder]);

  const { connected: socketConnected } = useRealtimeBranch({
    accessToken,
    branchId: activeBranchId || null,
    topics: ['orders', 'kitchen'],
    onEvent: (msg) => {
      const evt = msg.eventType;
      const payload = msg.payload as Record<string, unknown> | undefined;

      if (evt === 'BillRequested') {
        const seat = String(payload?.seatLabel ?? (payload?.tableNumber ? String(payload.tableNumber) : 'A table'));
        pushToast(`Bill requested by ${seat}`, 'info');
      } else if (evt === 'OrderCreated') {
        const num = String(payload?.orderNumber ?? '');
        const tableLabel = payload?.tableNumber ? String(payload.tableNumber) : 'No Table';
        const by = payload?.createdByName ? ` (${payload.createdByName})` : '';
        if (num) {
          pushToast(`New order ${num} · ${tableLabel}${by}`, 'info');
        }
      }

      if (evt === 'ReservationCreated' || evt === 'ReservationUpdated') {
        void loadData();
        if (evt === 'ReservationCreated' && payload?.customerName) {
          pushToast(`New reservation: ${String(payload.customerName)} (${String(payload.tableNumber ?? '')})`, 'info');
        }
        return;
      }
      if (
        (evt === 'OrderCreated' || evt === 'OrderUpdated' || evt === 'OrderStatusUpdated' || evt === 'BillRequested' || evt === 'OrderPaid') &&
        payload &&
        typeof payload.id === 'string' &&
        typeof payload.orderNumber === 'string' &&
        typeof payload.orderType === 'string' &&
        !('ticketNumber' in payload && payload.ticketNumber) &&
        payload.totals &&
        typeof payload.totals === 'object' &&
        Array.isArray(payload.items) &&
        typeof payload.status === 'string'
      ) {
        const ord = payload as unknown as OrderDto;
        upsertOrderLocal(ord);
        if (editingOrderRef.current?.id === ord.id) {
          setEditingOrder(ord);
        }
        return;
      }
      if (evt === 'TableDeleted' && typeof payload?.id === 'string') {
        setTables((prev) => prev.filter((t) => t.id !== payload.id));
        return;
      }
      if (payload && typeof payload.id === 'string' && typeof payload.tableNumber === 'string' && typeof payload.capacity === 'number') {
        const tbl = payload as unknown as DiningTableDto;
        setTables((prev) => {
          const idx = prev.findIndex((t) => t.id === tbl.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = tbl;
            return copy;
          }
          return [...prev, tbl];
        });
        return;
      }
      if (payload && typeof payload.id === 'string' && typeof payload.reason === 'string') {
        const call = payload as unknown as WaiterCallDto;
        setWaiterCalls((prev) => {
          const idx = prev.findIndex((c) => c.id === call.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = call;
            return copy;
          }
          return [call, ...prev];
        });
        return;
      }
      if (evt === 'CashShiftUpdated') {
        if (payload && typeof payload.id === 'string' && typeof payload.openingFloatMinor === 'number') {
          const sh = payload as unknown as CashShiftDto;
          setShifts((prev) => {
            const idx = prev.findIndex((s) => s.id === sh.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = sh;
              return copy;
            }
            return [sh, ...prev];
          });
          return;
        }
        scheduleScopedRefresh('shifts', 350);
        return;
      }
      if (evt === 'KitchenTicketStarted' || evt === 'KitchenItemReady' || evt === 'KitchenTicketCompleted' || evt === 'KitchenTicketRecalled') {
        scheduleScopedRefresh('tickets', 350);
        if (evt === 'KitchenItemReady' || evt === 'KitchenTicketCompleted' || evt === 'KitchenTicketStarted') {
          scheduleScopedRefresh('orders', 350);
        }
        return;
      }
      if (evt === 'InvoiceIssued' || evt === 'OrderPaid') {
        scheduleScopedRefresh('billing', 350);
        return;
      }
      scheduleLiveRefresh(300);
    },
  });

  const prevSocketConnectedRef = useRef(false);
  useEffect(() => {
    if (socketConnected && !prevSocketConnectedRef.current && user && activeBranchId) {
      scheduleLiveRefresh(100);
    }
    prevSocketConnectedRef.current = socketConnected;
  }, [activeBranchId, scheduleLiveRefresh, socketConnected, user]);

  const derivedWaiters = useMemo(() => {
    if (staffList.length > 0) return staffList;
    const seen = new Map<string, StaffMemberDto>();
    for (const t of tables) {
      if (t.assignedWaiterId && t.assignedWaiterName && !seen.has(t.assignedWaiterId)) {
        seen.set(t.assignedWaiterId, {
          id: t.assignedWaiterId,
          userId: t.assignedWaiterId,
          email: '',
          fullName: t.assignedWaiterName,
          role: 'WAITER',
          branchIds: [activeBranchId],
          permissions: [],
          maxDiscountPercent: 0,
          maxRefundMinor: 0,
          status: 'ACTIVE',
        });
      }
    }
    return Array.from(seen.values());
  }, [activeBranchId, staffList, tables]);

  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const activeShift = shifts.find((s) => s.status === 'OPEN') ?? null;

  const switchOrderSlot = (
    nextType: OrderType = 'DINE_IN',
    nextTableId = '',
    nextChairs: number[] = [],
    clearTargetDraft = false
  ) => {
    pendingRestoreOrderIdRef.current = null;
    const nextKey = buildSlotKey(nextType, nextTableId, nextChairs);
    if (clearTargetDraft) {
      clearSlotDraft(nextKey);
    }
    orderTypeRef.current = nextType;
    selectedTableIdRef.current = nextTableId;
    selectedChairNumbersRef.current = nextChairs;
    editingOrderRef.current = null;
    setOrderType(nextType);
    setSelectedTableId(nextTableId);
    setSelectedChairNumbers(nextChairs);
    setEditingOrder(null);
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if (loading || !user) return;
      if (e.key === 'F1') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        billSearchRef.current?.focus();
        billSearchRef.current?.select();
        return;
      }

      if (hasOpenModal()) return;

      if (e.key === '?' && !isTypingTarget(e.target)) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (e.key === 'F2') {
        e.preventDefault();
        switchOrderSlot('DINE_IN', '', [], false);
        setView('tables');
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'n') {
          e.preventDefault();
          switchOrderSlot('DINE_IN', '', [], false);
          setView('tables');
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          setSidebarExpanded((v) => !v);
          return;
        }
        if (lower === 'r') {
          e.preventDefault();
          void loadData();
          return;
        }
        const altViews: Record<string, PosScreenView> = {
          '1': 'tables',
          '2': 'billing',
          '3': 'active',
          '4': 'kots',
          '5': 'menu',
          '6': 'reprints',
        };
        if (altViews[e.key]) {
          e.preventDefault();
          if (altViews[e.key] === 'billing') {
            switchOrderSlot('DINE_IN', '', [], false);
          }
          setView(altViews[e.key]);
        }
      }
    };

    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  });

  if (loading || (user && activeBranchId && !initialLoaded)) {
    return <PanelLoader title="Kalas POS Terminal" subtitle="Loading tables, menu & orders..." />;
  }
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas POS Terminal"
        panelDescription="PetPooja-Style Fast Billing, Table Management & Payments"
      />
    );
  }

  const resetOrderDraft = (nextType: OrderType = 'DINE_IN', nextTableId = '', nextChairs: number[] = []) => {
    const curKey = buildSlotKey(
      orderTypeRef.current,
      selectedTableIdRef.current,
      selectedChairNumbersRef.current,
      editingOrderRef.current?.id
    );
    clearSlotDraft(curKey);
    switchOrderSlot(nextType, nextTableId, nextChairs, false);
  };

  const handleDiscardOrder = async (targetOrder: OrderDto, reason: string, returnToTables = false) => {
    try {
      const updated = await api.post<OrderDto>(`/api/v1/orders/${targetOrder.id}/discard`, { reason });
      const targetSlotKey = buildSlotKey(
        targetOrder.orderType,
        targetOrder.tableId ?? '',
        targetOrder.chairNumbers ?? [],
        targetOrder.id
      );
      clearSlotDraft(targetSlotKey);
      if (editingOrderRef.current?.id === targetOrder.id) {
        setEditingOrder(null);
      }
      if (returnToTables) {
        resetOrderDraft('DINE_IN', '');
      }
      upsertOrderLocal(updated);
      scheduleLiveRefresh(150);
      pushToast(`Discarded order ${updated.orderNumber}`, 'info');
      if (returnToTables) {
        setView('tables');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to discard order', 'error');
      throw err;
    }
  };

  const handleRemoveKotItem = async (orderId: string, lineId: string, quantity?: number) => {
    try {
      const updated = await api.post<OrderDto>(`/api/v1/orders/${orderId}/items/${lineId}/cancel`, {
        quantity: quantity ?? null,
        reason: 'Cancelled by cashier from billing terminal',
      });
      if (updated.status === 'CANCELLED') {
        if (editingOrderRef.current?.id === orderId) {
          setEditingOrder(null);
        }
        if (cart.length === 0) {
          clearSlotDraft(currentSlotKey);
        }
        pushToast(`Order ${updated.orderNumber} cancelled & table/seat freed`, 'info');
      } else {
        if (editingOrderRef.current?.id === orderId) {
          setEditingOrder(updated);
        }
        pushToast(`Item discarded from ${updated.orderNumber}`, 'info');
      }
      upsertOrderLocal(updated);
      scheduleLiveRefresh(150);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to cancel KOT item', 'error');
      throw err;
    }
  };

  const getChannelPriceMinor = (item: MenuItemDto, ot: OrderType) => {
    if (ot === 'DELIVERY') return item.deliveryPriceMinor ?? item.basePriceMinor;
    if (ot === 'TAKEAWAY' || ot === 'ONLINE_PICKUP') return item.takeawayPriceMinor ?? item.basePriceMinor;
    return item.basePriceMinor;
  };

  const ensureOrderEditableForCart = () => {
    if (editingOrder && ['PAID', 'BILLED', 'CANCELLED'].includes(editingOrder.status)) {
      pushToast(`Order #${editingOrder.orderNumber} is ${editingOrder.status.toLowerCase()}. Click "+ New Order" to start a new order.`, 'info');
      return false;
    }
    return true;
  };

  const handleRepeatSavedLine = (snap: OrderItemSnapshotDto) => {
    if (!ensureOrderEditableForCart()) return;
    const matchedMenu = menuItems.find((m) => m.id === snap.menuItemId);
    const isAddonOnlySnap = snap.unitPriceMinor === 0 && Boolean(snap.variantName?.startsWith('Extra · '));
    const baseItemName = isAddonOnlySnap
      ? snap.variantName!.replace(/^Extra · /, '')
      : snap.nameSnapshot;
    const fallbackItem: MenuItemDto = matchedMenu ?? {
      id: snap.menuItemId,
      tenantId: editingOrder?.tenantId ?? '',
      categoryId: '',
      name: baseItemName,
      description: '',
      basePriceMinor: snap.unitPriceMinor,
      currency: editingOrder?.totals.currency || 'INR',
      taxRateBps: 500,
      station: snap.station,
      vegetarian: true,
      available: true,
      prepTimeMinutes: 15,
      variants: [],
      modifiers: [],
    };
    const matchedVariant = isAddonOnlySnap
      ? undefined
      : matchedMenu?.variants?.find((v) => v.name === snap.variantName);
    const modifierIds = (snap.modifiers ?? []).map((m) => m.id);
    const addonNames = (snap.modifiers ?? []).map((m) => m.name);
    const unitPriceMinor = snap.unitPriceMinor + (snap.modifierTotalMinor ?? 0);
    const notes = snap.notes ?? '';
    const modKey = [...modifierIds].sort().join(',');

    setCart((prev) => {
      const idx = prev.findIndex(
        (c) =>
          c.menuItem.id === fallbackItem.id &&
          Boolean(c.addonOnly) === isAddonOnlySnap &&
          (c.variantId ?? '') === (matchedVariant?.id ?? '') &&
          (c.variantName ?? '') === (isAddonOnlySnap ? '' : (snap.variantName ?? '')) &&
          [...c.modifierIds].sort().join(',') === modKey &&
          c.notes === notes
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: fallbackItem,
          addonOnly: isAddonOnlySnap,
          variantId: matchedVariant?.id,
          variantName: isAddonOnlySnap ? undefined : snap.variantName,
          modifierIds,
          addonNames,
          quantity: 1,
          unitPriceMinor,
          notes,
        },
      ];
    });
  };

  const handlePickItem = (item: MenuItemDto) => {
    if (!ensureOrderEditableForCart()) return;
    if (!item.available) {
      pushToast(`${item.name} is sold out`, 'error');
      return;
    }
    const price = getChannelPriceMinor(item, orderType);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === item.id && !c.variantId && c.modifierIds.length === 0 && !c.notes);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: item,
          modifierIds: [],
          addonNames: [],
          quantity: 1,
          unitPriceMinor: price,
          notes: '',
        },
      ];
    });
  };

  const handlePickVariant = (item: MenuItemDto, variant: { id: string; name: string; priceDeltaMinor: number }) => {
    if (!ensureOrderEditableForCart()) return;
    if (!item.available) {
      pushToast(`${item.name} is sold out`, 'error');
      return;
    }
    const price = Math.max(0, getChannelPriceMinor(item, orderType) + variant.priceDeltaMinor);
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.menuItem.id === item.id && c.variantId === variant.id && c.modifierIds.length === 0 && !c.notes
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: item,
          variantId: variant.id,
          variantName: variant.name,
          modifierIds: [],
          addonNames: [],
          quantity: 1,
          unitPriceMinor: price,
          notes: '',
        },
      ];
    });
  };

  const handleSaveVariantAddon = (selectionOrList: SelectedLineResult | SelectedLineResult[]) => {
    if (!ensureOrderEditableForCart()) {
      setModalItem(null);
      return;
    }
    const selections = Array.isArray(selectionOrList) ? selectionOrList : [selectionOrList];
    setCart((prev) => {
      const next = [...prev];
      const baseTs = Date.now();
      selections.forEach((sel, offset) => {
        const key = [...sel.modifierIds].sort().join(',');
        if (sel.addonOnly) {
          const idx = next.findIndex(
            (c) =>
              c.addonOnly &&
              c.menuItem.id === sel.menuItem.id &&
              [...c.modifierIds].sort().join(',') === key
          );
          if (idx >= 0) {
            next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
            return;
          }
        }
        next.push({
          id: `line-${baseTs}-${offset}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: sel.menuItem,
          addonOnly: sel.addonOnly,
          variantId: sel.variantId,
          variantName: sel.variantName,
          modifierIds: sel.modifierIds,
          addonNames: sel.addonNames,
          quantity: 1,
          unitPriceMinor: sel.unitPriceMinor,
          notes: sel.notes,
        });
      });
      return next;
    });
    setModalItem(null);
  };

  const loadOrderIntoBilling = (ord: OrderDto, table?: DiningTableDto) => {
    pendingRestoreOrderIdRef.current = null;
    const targetTableId = table?.id ?? ord.tableId ?? '';
    const targetChairs = ord.chairNumbers ?? [];
    const targetKey = buildSlotKey(ord.orderType, targetTableId, targetChairs, ord.id);
    setOrderType(ord.orderType);
    setSelectedTableId(targetTableId);
    setSelectedChairNumbers(targetChairs);
    const isEditableHold = ord.status === 'HOLD' || ord.status === 'DRAFT';
    const nextMeta: PosOrderMetaState = {
      ...defaultOrderMeta(),
      customerName: ord.customerName ?? '',
      customerPhone: ord.customerPhone ?? '',
      deliveryAddress: ord.deliveryAddress ?? '',
      paxCount: ord.paxCount ?? 2,
      orderNote: ord.orderNote ?? '',
      assignedWaiterId: ord.assignedWaiterId ?? '',
      assignedWaiterName: ord.assignedWaiterName ?? '',
      complimentary: Boolean(ord.complimentary),
      loyaltyApplied: ord.loyaltyApplied ?? true,
      sendFeedbackSms: ord.sendFeedbackSms ?? true,
      serviceChargeApplied: (ord as { serviceChargeApplied?: boolean }).serviceChargeApplied !== false,
    };

    if (isEditableHold) {
      const hydrated: PosCartLine[] = ord.items.flatMap<PosCartLine>((snap, idx) => {
        const matchedMenu = menuItems.find((m) => m.id === snap.menuItemId);
        const isAddonOnlySnap = snap.unitPriceMinor === 0 && Boolean(snap.variantName?.startsWith('Extra · '));
        const baseItemName = isAddonOnlySnap
          ? snap.variantName!.replace(/^Extra · /, '')
          : snap.nameSnapshot;
        const fallbackItem: MenuItemDto = matchedMenu ?? {
          id: snap.menuItemId,
          tenantId: ord.tenantId,
          categoryId: '',
          name: baseItemName,
          description: '',
          basePriceMinor: snap.unitPriceMinor,
          currency: ord.totals.currency || 'INR',
          taxRateBps: 500,
          station: snap.station,
          vegetarian: true,
          available: true,
          prepTimeMinutes: 15,
          variants: [],
          modifiers: [],
        };
        if (isAddonOnlySnap && (snap.modifiers?.length ?? 0) > 0) {
          return snap.modifiers.map((m, modIdx) => ({
            id: `hold-${snap.lineId || idx}-${modIdx}`,
            menuItem: fallbackItem,
            addonOnly: true,
            modifierIds: [m.id],
            addonNames: [m.name],
            quantity: snap.quantity,
            unitPriceMinor: m.priceMinor,
            notes: snap.notes ?? '',
          }));
        }
        const matchedVariant = matchedMenu?.variants?.find((v) => v.name === snap.variantName);
        const unit = snap.unitPriceMinor + snap.modifierTotalMinor;
        return [{
          id: `hold-${snap.lineId || idx}`,
          menuItem: fallbackItem,
          addonOnly: isAddonOnlySnap,
          variantId: isAddonOnlySnap ? undefined : matchedVariant?.id,
          variantName: isAddonOnlySnap ? undefined : snap.variantName,
          modifierIds: (snap.modifiers ?? []).map((m) => m.id),
          addonNames: (snap.modifiers ?? []).map((m) => m.name),
          quantity: snap.quantity,
          unitPriceMinor: unit,
          notes: snap.notes ?? '',
        }];
      });
      setEditingOrder({ ...ord, items: [] });
      setDraftsBySlot((prev) => {
        const existingLocal = prev[targetKey];
        if (existingLocal && existingLocal.cart.length > 0 && ord.status === 'DRAFT') {
          return prev;
        }
        return {
          ...prev,
          [targetKey]: {
            orderType: ord.orderType,
            tableId: targetTableId,
            chairNumbers: targetChairs,
            cart: hydrated,
            meta: nextMeta,
          },
        };
      });
    } else {
      setEditingOrder(ord);
      setDraftsBySlot((prev) => {
        const existingLocal = prev[targetKey];
        if (existingLocal) return prev;
        return {
          ...prev,
          [targetKey]: {
            orderType: ord.orderType,
            tableId: targetTableId,
            chairNumbers: targetChairs,
            cart: [],
            meta: nextMeta,
          },
        };
      });
    }
    setView('billing');
  };

  const buildOrderPayload = (saveAsHold: boolean, sendToKitchen: boolean) => ({
    branchId: activeBranchId,
    orderType,
    tableId: orderType === 'DINE_IN' ? selectedTableId || null : null,
    chairNumbers: orderType === 'DINE_IN' && selectedTableId ? selectedChairNumbers : [],
    customerName: meta.customerName || null,
    customerPhone: meta.customerPhone || null,
    deliveryAddress: meta.deliveryAddress || null,
    paxCount: meta.paxCount,
    orderNote: meta.orderNote || null,
    assignedWaiterId: meta.assignedWaiterId || null,
    assignedWaiterName: meta.assignedWaiterName || null,
    saveAsDraft: false,
    saveAsHold,
    sendToKitchen,
    complimentary: meta.complimentary,
    loyaltyApplied: meta.loyaltyApplied,
    sendFeedbackSms: meta.sendFeedbackSms,
    serviceChargeApplied: meta.serviceChargeApplied,
    discountPercent: meta.discountPercent,
    discountReason: meta.discountReason || null,
    sourceDeviceId: 'cashier-web-pos',
    items: cart.map((c) => ({
      menuItemId: c.menuItem.id,
      variantId: c.variantId,
      modifierIds: c.modifierIds,
      quantity: c.quantity,
      notes: c.notes || undefined,
      addonOnly: Boolean(c.addonOnly),
    })),
  });

  const handlePosSubmitAction = async (action: PosSubmitAction) => {
    const preSubmitSlotKey = currentSlotKey;
    try {
      if (action === 'HOLD') {
        const heldOrder =
          editingOrder && ['HOLD', 'DRAFT'].includes(editingOrder.status)
            ? await api.put<OrderDto>(`/api/v1/orders/${editingOrder.id}`, buildOrderPayload(true, false))
            : await api.post<OrderDto>('/api/v1/orders', buildOrderPayload(true, false), createIdempotencyKey('hold'));
        upsertOrderLocal(heldOrder);
        pushToast('Order placed on Hold', 'info');
        resetOrderDraft('DINE_IN', '');
        scheduleLiveRefresh(150);
        setView('tables');
        return;
      }

      if (action === 'KOT') {
        let resultingOrder: OrderDto;
        if (editingOrder && ['HOLD', 'DRAFT'].includes(editingOrder.status)) {
          resultingOrder = await api.put<OrderDto>(`/api/v1/orders/${editingOrder.id}`, buildOrderPayload(false, true));
        } else if (editingOrder && cart.length > 0) {
          resultingOrder = await api.post<OrderDto>(
            `/api/v1/orders/${editingOrder.id}/items`,
            { items: buildOrderPayload(false, true).items, sendToKitchen: true },
            createIdempotencyKey('kot-add')
          );
        } else if (editingOrder) {
          resultingOrder = await api.post<OrderDto>(
            `/api/v1/orders/${editingOrder.id}/kot`,
            {},
            createIdempotencyKey('kot-send')
          );
        } else {
          const res = await offline.executeOrQueue<OrderDto>({
            endpoint: '/api/v1/orders',
            payload: buildOrderPayload(false, true),
            description: `KOT Order (${cart.length} items, ${orderType})`,
          });
          if (!res.synced) {
            pushToast('Offline: KOT queued locally until network recovers', 'info');
            resetOrderDraft('DINE_IN', '');
            return;
          }
          resultingOrder = res.data;
        }
        upsertOrderLocal(resultingOrder);
        clearSlotDraft(preSubmitSlotKey);
        clearSlotDraft(buildSlotKey(resultingOrder.orderType, resultingOrder.tableId ?? '', resultingOrder.chairNumbers ?? [], resultingOrder.id));
        editingOrderRef.current = resultingOrder;
        setEditingOrder(resultingOrder);
        setPosActionNotice({
          title: 'Order Sent to Kitchen',
          message: `Order #${resultingOrder.orderNumber} sent to kitchen to get ready.`,
        });
        scheduleLiveRefresh(150);
        return;
      }

      if (action === 'SAVE') {
        let targetOrder: OrderDto;
        if (editingOrder) {
          if (cart.length > 0 && ['HOLD', 'DRAFT'].includes(editingOrder.status)) {
            targetOrder = await api.put<OrderDto>(`/api/v1/orders/${editingOrder.id}`, buildOrderPayload(false, false));
          } else if (cart.length > 0 && !['BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status)) {
            targetOrder = await api.post<OrderDto>(
              `/api/v1/orders/${editingOrder.id}/items`,
              { items: buildOrderPayload(false, false).items, sendToKitchen: false },
              createIdempotencyKey('save-add')
            );
          } else if (!['BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status)) {
            targetOrder = await api.put<OrderDto>(`/api/v1/orders/${editingOrder.id}`, {
              ...buildOrderPayload(false, false),
              items: [],
            });
          } else {
            targetOrder = editingOrder;
          }
        } else {
          const res = await offline.executeOrQueue<OrderDto>({
            endpoint: '/api/v1/orders',
            payload: buildOrderPayload(false, false),
            description: `POS Order (${cart.length} items, ${orderType})`,
          });
          if (!res.synced) {
            pushToast('Offline: Order saved to offline device queue', 'info');
            resetOrderDraft('DINE_IN', '');
            return;
          }
          targetOrder = res.data;
        }

        upsertOrderLocal(targetOrder);
        clearSlotDraft(preSubmitSlotKey);
        clearSlotDraft(buildSlotKey(targetOrder.orderType, targetOrder.tableId ?? '', targetOrder.chairNumbers ?? [], targetOrder.id));
        editingOrderRef.current = targetOrder;
        setEditingOrder(targetOrder);
        setPosActionNotice({
          title: 'Order Saved',
          message: `Order #${targetOrder.orderNumber} saved successfully.`,
        });
        scheduleLiveRefresh(150);
        return;
      }

      // SAVE_PRINT / SAVE_EBILL — single atomic HTTP round-trip via /api/v1/pos/checkout
      const baseOrderPayload = buildOrderPayload(false, false);
      const isPartMode = meta.payMode === 'PART';
      const checkoutReq = {
        orderId: editingOrder ? editingOrder.id : null,
        orderStatus: editingOrder ? editingOrder.status : null,
        order: !editingOrder || (cart.length > 0 && ['HOLD', 'DRAFT'].includes(editingOrder.status))
          ? baseOrderPayload
          : null,
        newItems: editingOrder && cart.length > 0 && !['HOLD', 'DRAFT', 'BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status)
          ? baseOrderPayload.items
          : null,
        discountPercent: meta.discountPercent,
        discountReason: meta.discountReason || null,
        complimentary: meta.complimentary,
        loyaltyApplied: meta.loyaltyApplied,
        sendFeedbackSms: meta.sendFeedbackSms,
        serviceChargeApplied: meta.serviceChargeApplied,
        payMode: meta.payMode,
        itsPaid: isPartMode ? false : meta.itsPaid,
      };

      let checkoutResult: PosCheckoutResultDto;
      if (!editingOrder) {
        const res = await offline.executeOrQueue<PosCheckoutResultDto>({
          endpoint: '/api/v1/pos/checkout',
          payload: checkoutReq,
          description: `POS Checkout (${cart.length} items, ${orderType})`,
        });
        if (!res.synced) {
          pushToast('Offline: Order & bill queued to offline device queue', 'info');
          resetOrderDraft('DINE_IN', '');
          return;
        }
        checkoutResult = res.data;
      } else {
        checkoutResult = await api.post<PosCheckoutResultDto>(
          '/api/v1/pos/checkout',
          checkoutReq,
          createIdempotencyKey('checkout')
        );
      }

      const targetOrder = checkoutResult.order;
      const latestInv = checkoutResult.invoice;
      const capturedPay = checkoutResult.payment;

      upsertOrderLocal(targetOrder);
      upsertInvoiceLocal(latestInv);
      if (capturedPay) upsertPaymentLocal(capturedPay);
      setSelectedInvoice(latestInv);

      if (isPartMode && latestInv.status !== 'PAID') {
        clearSlotDraft(preSubmitSlotKey);
        clearSlotDraft(buildSlotKey(targetOrder.orderType, targetOrder.tableId ?? '', targetOrder.chairNumbers ?? [], targetOrder.id));
        resetOrderDraft('DINE_IN', '');
        scheduleLiveRefresh(150);
        setView('part-payment');
        return;
      }

      clearSlotDraft(preSubmitSlotKey);
      clearSlotDraft(buildSlotKey(targetOrder.orderType, targetOrder.tableId ?? '', targetOrder.chairNumbers ?? [], targetOrder.id));
      editingOrderRef.current = targetOrder;
      setEditingOrder(targetOrder);
      pushToast(`Bill ${latestInv.invoiceNumber} saved (${latestInv.status})`, 'success');

      if (action === 'SAVE_PRINT') {
        printReceiptDirectly({ kind: 'INVOICE', invoice: latestInv }, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings);
        resetOrderDraft('DINE_IN', '');
      } else if (action === 'SAVE_EBILL') {
        downloadEBill(latestInv, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings);
        pushToast(`eBill downloaded for ${latestInv.invoiceNumber}`, 'info');
        if (latestInv.status === 'PAID') {
          resetOrderDraft('DINE_IN', '');
        }
      }
      scheduleLiveRefresh(150);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save order/bill', 'error');
    }
  };

  const handleBillSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = billSearch.trim().toLowerCase();
    if (!q) return;
    const foundInv = invoices.find(
      (i) =>
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.orderNumber.toLowerCase().includes(q) ||
        (i.tableNumber ?? '').toLowerCase() === q
    );
    if (foundInv) {
      setSelectedInvoice(foundInv);
      if (foundInv.status !== 'PAID') {
        setView('part-payment');
      } else {
        setPrintTarget({ kind: 'INVOICE', invoice: foundInv });
      }
      return;
    }
    const foundOrd = orders.find(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableNumber ?? '').toLowerCase() === q
    );
    if (foundOrd) {
      loadOrderIntoBilling(foundOrd);
      return;
    }
    pushToast(`No bill or active order matching "${billSearch}"`, 'error');
  };

  const holdOrders = orders.filter((o) => o.status === 'HOLD' || o.status === 'DRAFT');
  const activeOrdersList = orders.filter((o) => !['PAID', 'CANCELLED'].includes(o.status));
  const pendingTakeawayOrders = orders.filter(
    (o) =>
      (o.orderType === 'TAKEAWAY' || o.orderType === 'ONLINE_PICKUP') &&
      o.status === 'PENDING_WAITER'
  );
  const openBillReqCount = waiterCalls.filter(
    (c) => c.reason === 'BILL_REQUEST' && c.status !== 'COMPLETED'
  ).length;

  const openTakeAwayConfirmModal = (ord: OrderDto) => {
    setTakeAwayConfirmOrder(ord);
    setTakeAwayPayMethod('CASH');
    setTakeAwayPayRef('');
  };

  const handleConfirmTakeAwayAndPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!takeAwayConfirmOrder || takeAwayConfirmBusy) return;
    setTakeAwayConfirmBusy(true);
    try {
      const result = await api.post<{
        order: OrderDto;
        invoice: InvoiceDto | null;
        payment: PaymentDto | null;
      }>(
        `/api/v1/orders/${takeAwayConfirmOrder.id}/confirm-takeaway-and-pay`,
        {
          method: takeAwayPayMethod,
          providerReference: takeAwayPayRef.trim() || null,
        },
        createIdempotencyKey('confirm-takeaway')
      );
      if (result.order) upsertOrderLocal(result.order);
      if (result.invoice) upsertInvoiceLocal(result.invoice);
      if (result.payment) upsertPaymentLocal(result.payment);
      const confirmedNum = result.order?.orderNumber ?? takeAwayConfirmOrder.orderNumber;
      const invNum = result.invoice?.invoiceNumber ?? '';
      setTakeAwayConfirmOrder(null);
      pushToast(
        `Take Away ${confirmedNum} paid (${takeAwayPayMethod}), sent to Kitchen & billed${invNum ? ` (${invNum})` : ''}`,
        'success'
      );
      if (result.invoice) {
        printReceiptDirectly(
          { kind: 'INVOICE', invoice: result.invoice },
          activeBranch?.name ?? 'Kalas Hospitality',
          hotelSettings
        );
      }
      scheduleLiveRefresh(150);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to confirm & collect payment', 'error');
    } finally {
      setTakeAwayConfirmBusy(false);
    }
  };

  const navItems: Array<{ id: PosScreenView; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'tables', label: 'Table View', icon: <LayoutGrid size={18} /> },
    { id: 'billing', label: 'Order & Billing', icon: <ReceiptIndianRupee size={18} /> },
    { id: 'active', label: 'Active & Hold Orders', icon: <ClipboardList size={18} />, badge: (openBillReqCount + pendingTakeawayOrders.length) || undefined },
    { id: 'kots', label: 'Live Kitchen KOTs', icon: <Flame size={18} /> },
    { id: 'menu', label: 'Menu Management', icon: <BookOpen size={18} /> },
    { id: 'reprints', label: 'Bills & Dues', icon: <FileText size={18} /> },
    { id: 'day-summary', label: 'Day Summary (Z-Report)', icon: <BarChart3 size={18} /> },
    { id: 'drawer', label: 'Cash Drawer', icon: <Banknote size={18} /> },
    { id: 'shift', label: 'Shift Open / Close', icon: <Clock size={18} /> },
  ];

  const showFullNav = sidebarExpanded || mobileDrawerOpen;

  return (
    <div className={`pp-pos-shell ${view === 'billing' ? 'is-billing' : ''}`}>
      {mobileDrawerOpen && (
        <div className="pp-mobile-backdrop no-print" onClick={() => setMobileDrawerOpen(false)} />
      )}
      {/* Persistent Collapsible Sidebar (Desktop rail/expanded, Mobile slide-out drawer) */}
      <aside className={`pp-sidebar no-print ${sidebarExpanded ? 'expanded' : ''} ${mobileDrawerOpen ? 'mobile-open' : ''}`}>
        <div
          className="pp-sidebar-head"
          style={{ justifyContent: showFullNav ? 'space-between' : 'center', padding: showFullNav ? '0 12px' : 0 }}
        >
          {showFullNav ? (
            <>
              <div style={{ minWidth: 0 }}>
                <div className="pp-brand" style={{ fontSize: 16 }}>Kalas POS</div>
                <div className="k-muted" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {activeBranch?.name ?? 'POS Counter'}
                </div>
              </div>
              <button
                type="button"
                className="pp-icon-btn pp-desktop-only"
                style={{ width: 28, height: 28, flexShrink: 0 }}
                title="Collapse Sidebar"
                onClick={() => setSidebarExpanded(false)}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                className="pp-icon-btn pp-mobile-only"
                style={{ width: 28, height: 28, flexShrink: 0 }}
                title="Close Menu"
                onClick={() => setMobileDrawerOpen(false)}
              >
                <X size={17} />
              </button>
            </>
          ) : (
            <button
              type="button"
              style={{
                width: 34,
                height: 34,
                flexShrink: 0,
                border: 'none',
                borderRadius: 8,
                background: '#d92b2b',
                color: '#fff',
                fontWeight: 800,
                fontSize: 16,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              title="KalasPOS — Click to Expand Sidebar"
              onClick={() => setSidebarExpanded(true)}
            >
              K
            </button>
          )}
        </div>

        <nav className="pp-sidebar-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`pp-snav-item ${view === item.id ? 'active' : ''}`}
              title={!showFullNav ? item.label : undefined}
              onClick={() => {
                if (item.id === 'billing') {
                  switchOrderSlot('DINE_IN', '', [], false);
                }
                setView(item.id);
                setMobileDrawerOpen(false);
              }}
            >
              {item.icon}
              {showFullNav && <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>}
              {showFullNav && item.badge ? (
                <span className="k-badge k-badge-warning" style={{ fontSize: 10.5, padding: '1px 6px' }}>{item.badge}</span>
              ) : null}
            </button>
          ))}
        </nav>

        <div className="pp-sidebar-foot">
          {showFullNav ? (
            <>
              <div style={{ padding: '4px 6px', fontSize: 12 }}>
                <div style={{ fontWeight: 700, color: '#111827' }}>{user.fullName}</div>
                <div className="k-muted" style={{ fontSize: 11 }}>{user.activeRole}</div>
              </div>
              <button type="button" className="pp-btn-red" style={{ width: '100%', justifyContent: 'center', fontSize: 12 }} onClick={() => void logout()}>
                <LogOut size={13} /> Sign Out
              </button>
            </>
          ) : (
            <>
              <button type="button" className="pp-icon-btn" style={{ width: '100%' }} title={`Expand Sidebar (${user.fullName})`} onClick={() => setSidebarExpanded(true)}>
                <ChevronRight size={17} />
              </button>
              <button type="button" className="pp-icon-btn" style={{ width: '100%', color: '#dc2626' }} title="Sign Out" onClick={() => void logout()}>
                <LogOut size={16} />
              </button>
            </>
          )}
        </div>
      </aside>

      <div className="pp-main-col">
        <header className="pp-topbar no-print">
          <div className="pp-topbar-left">
            <button
              type="button"
              className="pp-icon-btn pp-desktop-only"
              title={sidebarExpanded ? 'Collapse Sidebar' : 'Expand Sidebar'}
              onClick={() => setSidebarExpanded((v) => !v)}
            >
              {sidebarExpanded ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
            </button>
            <button
              type="button"
              className="pp-icon-btn pp-mobile-only"
              title="Open Menu"
              onClick={() => setMobileDrawerOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="pp-brand" style={{ cursor: 'pointer', fontSize: 18 }} onClick={() => setView('tables')}>
              KalasPOS
            </div>
            <button
              type="button"
              className="pp-btn-red"
              style={{ padding: '6px 12px', whiteSpace: 'nowrap', flexShrink: 0 }}
              title="New Order (F2)"
              onClick={() => {
                switchOrderSlot('DINE_IN', '', [], false);
                setView('tables');
              }}
            >
              <Plus size={14} /> New Order (F2)
            </button>
            <form className="pp-bill-search" style={{ minWidth: 145, flex: '0 1 195px', maxWidth: 205, width: 'auto' }} onSubmit={handleBillSearch}>
              <Search size={14} color="#9ca3af" style={{ marginRight: 5, flexShrink: 0 }} />
              <input
                ref={billSearchRef}
                placeholder="Bill / Order / Table (Ctrl+K)"
                value={billSearch}
                onChange={(e) => setBillSearch(e.target.value)}
              />
            </form>
          </div>

          <div className="pp-topbar-right">
            {panelSwitcher}
            {pendingTakeawayOrders.length > 0 && (
              <button
                type="button"
                className="k-badge k-badge-danger"
                style={{ border: 'none', cursor: 'pointer', fontWeight: 700 }}
                onClick={() => openTakeAwayConfirmModal(pendingTakeawayOrders[0])}
              >
                <ShoppingBag size={12} /> Take Away Counter: {pendingTakeawayOrders.length}
              </button>
            )}
            {holdOrders.length > 0 && (
              <button type="button" className="k-badge k-badge-warning" style={{ border: 'none', cursor: 'pointer' }} onClick={() => setView('active')}>
                Hold Bills: {holdOrders.length}
              </button>
            )}
            <button
              type="button"
              className={`k-badge ${activeShift ? 'k-badge-success' : 'k-badge-warning'}`}
              style={{ border: 'none', cursor: 'pointer' }}
              title="Open Cash Shift Controls"
              onClick={() => setView('shift')}
            >
              {activeShift ? `Shift: ${formatMoneyMinor(activeShift.expectedCashMinor)}` : 'Shift Closed · Open'}
            </button>
            <button type="button" className="pp-icon-btn" title="Refresh POS Data (Alt+R)" onClick={() => void loadData()}>
              <RefreshCw size={16} />
            </button>
            <button type="button" className="pp-icon-btn" title="Keyboard Shortcuts (F1)" onClick={() => setShortcutsOpen(true)}>
              <Keyboard size={16} />
            </button>
            <span className="k-badge k-badge-neutral" title={user.email}>
              <User size={12} /> {user.fullName}
            </span>
            <button type="button" className="pp-icon-btn" title="Sign Out" onClick={() => void logout()}>
              <Power size={17} color="#dc2626" />
            </button>
          </div>
        </header>

        {pendingTakeawayOrders.length > 0 && (
          <div
            className="no-print"
            style={{
              background: '#fff7ed',
              borderBottom: '2px solid #fb923c',
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span className="k-badge k-badge-warning" style={{ fontWeight: 800 }}>
                <ShoppingBag size={13} /> Take Away Waiting at Counter ({pendingTakeawayOrders.length})
              </span>
              {pendingTakeawayOrders.slice(0, 4).map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  className="pp-btn-red"
                  style={{ padding: '5px 12px', fontSize: 12.5, background: '#ea580c' }}
                  onClick={() => openTakeAwayConfirmModal(ord)}
                >
                  <strong className="k-mono">{ord.orderNumber}</strong>
                  <span>· {ord.customerName || 'Guest'} · {formatMoneyMinor(ord.totals.totalMinor, ord.totals.currency)} — Confirm &amp; Collect Payment</span>
                </button>
              ))}
            </div>
            {pendingTakeawayOrders.length > 4 && (
              <button type="button" className="pp-btn-outline" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setView('active')}>
                View All ({pendingTakeawayOrders.length})
              </button>
            )}
          </div>
        )}

      {view === 'tables' && (
        <TableViewPage
          sections={sections}
          tables={tables}
          orders={orders}
          drafts={Object.entries(draftsBySlot)
            .filter(([, d]) => d.orderType === 'DINE_IN' && Boolean(d.tableId) && d.cart.length > 0)
            .map(([slotKey, d]) => ({
              slotKey,
              tableId: d.tableId,
              chairNumbers: d.chairNumbers,
              itemCount: d.cart.reduce((s, l) => s + l.quantity, 0),
              totalMinor: d.cart.reduce((s, l) => s + l.unitPriceMinor * l.quantity, 0),
            }))}
          canAddTable={user.permissions.includes('tables.manage')}
          onRefresh={loadData}
          onSelectBlankTable={(t, chairs) => {
            const seatList = chairs ?? [];
            const key = buildSlotKey('DINE_IN', t.id, seatList);
            const existingDraft = draftsBySlotRef.current[key];
            switchOrderSlot('DINE_IN', t.id, seatList, false);
            if (!existingDraft) {
              if (t.status === 'RESERVED') {
                setDraftsBySlot((prev) => ({
                  ...prev,
                  [key]: {
                    orderType: 'DINE_IN',
                    tableId: t.id,
                    chairNumbers: seatList,
                    cart: [],
                    meta: {
                      ...defaultOrderMeta(),
                      customerName: t.reservationName ?? '',
                      customerPhone: t.reservationPhone ?? '',
                      paxCount: seatList.length > 0 ? seatList.length : (t.guestCount ?? t.capacity ?? 2),
                    },
                  },
                }));
              } else if (seatList.length > 0) {
                setDraftsBySlot((prev) => ({
                  ...prev,
                  [key]: {
                    orderType: 'DINE_IN',
                    tableId: t.id,
                    chairNumbers: seatList,
                    cart: [],
                    meta: {
                      ...defaultOrderMeta(),
                      paxCount: seatList.length,
                    },
                  },
                }));
              }
            }
            setView('billing');
          }}
          onSelectActiveOrder={(ord, tbl) => loadOrderIntoBilling(ord, tbl)}
          onStartDineInNA={() => {
            switchOrderSlot('DINE_IN', '', [], false);
            setView('billing');
          }}
          onStartDelivery={() => {
            switchOrderSlot('DELIVERY', '', [], false);
            setView('billing');
          }}
          onStartPickUp={() => {
            switchOrderSlot('TAKEAWAY', '', [], false);
            setView('billing');
          }}
          onAddTable={async (payload) => {
            await api.post(`/api/v1/tables?branchId=${activeBranchId}`, payload);
            pushToast(`${payload.tableNumber} added`, 'success');
            await loadData();
          }}
          onReserveTable={async (tableId, payload) => {
            try {
              await api.post(`/api/v1/tables/${tableId}/assign`, { status: 'RESERVED', ...payload });
              pushToast('Table reserved for selected date & time', 'success');
              await loadData();
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Unable to reserve table', 'error');
              throw err;
            }
          }}
          onCancelReservation={async (reservationId) => {
            try {
              await api.post(`/api/v1/tables/reservations/${reservationId}/cancel`, {});
              pushToast('Reservation slot cancelled', 'info');
              await loadData();
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Unable to cancel reservation', 'error');
            }
          }}
          onSeatReservation={async (reservationId, tbl, guest) => {
            try {
              await api.post(`/api/v1/tables/reservations/${reservationId}/seat`, {});
              await loadData();
            } catch {
              // proceed to seat even if reservation already seated
            }
            const key = buildSlotKey('DINE_IN', tbl.id, []);
            switchOrderSlot('DINE_IN', tbl.id, [], false);
            if (guest && !draftsBySlotRef.current[key]) {
              setDraftsBySlot((prev) => ({
                ...prev,
                [key]: {
                  orderType: 'DINE_IN',
                  tableId: tbl.id,
                  chairNumbers: [],
                  cart: [],
                  meta: {
                    ...defaultOrderMeta(),
                    customerName: guest.customerName ?? '',
                    customerPhone: guest.customerPhone ?? '',
                    paxCount: guest.guestCount ?? tbl.capacity ?? 2,
                  },
                },
              }));
            }
            setView('billing');
          }}
          onClearTable={async (tableId) => {
            await api.post(`/api/v1/tables/${tableId}/assign`, { status: 'AVAILABLE' });
            pushToast('Table marked blank / available', 'success');
            await loadData();
          }}
          onMoveTableOrOrder={async ({ sourceOrderId, targetTableId, lineIds, targetOrderId, targetChairNumbers, reason }) => {
            try {
              const moved = lineIds && lineIds.length > 0
                ? await api.post<OrderDto>(`/api/v1/orders/${sourceOrderId}/move-items`, {
                    targetTableId,
                    lineIds,
                    targetOrderId: targetOrderId || null,
                    targetChairNumbers: targetChairNumbers ?? [],
                    reason: reason || 'POS Move KOT / Items',
                  })
                : await api.post<OrderDto>(`/api/v1/orders/${sourceOrderId}/transfer-table`, {
                    targetTableId,
                    targetChairNumbers: targetChairNumbers ?? [],
                    reason: reason || 'POS Table Move',
                  });
              if (editingOrderRef.current?.id === sourceOrderId) {
                setSelectedTableId(moved.tableId ?? targetTableId);
                setSelectedChairNumbers(moved.chairNumbers ?? []);
              }
              pushToast(`Moved to Table ${moved.tableNumber || targetTableId} successfully`, 'success');
              await loadData();
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Unable to move KOT / items', 'error');
              throw err;
            }
          }}
        />
      )}

      {view === 'billing' && (
        <PosBillingPage
          categories={categories}
          menuItems={menuItems}
          tables={tables}
          staff={derivedWaiters}
          selectedTableId={selectedTableId}
          selectedChairNumbers={selectedChairNumbers}
          orderType={orderType}
          editingOrder={editingOrder}
          cart={cart}
          meta={meta}
          defaultTaxRateBps={hotelSettings?.defaultTaxRateBps ?? activeBranch?.taxRateBps ?? 500}
          serviceChargeBps={hotelSettings?.serviceChargeBps ?? activeBranch?.serviceChargeBps ?? 0}
          onSelectOrderType={(ot) => {
            if (ot === orderType) return;
            if (!editingOrder && !selectedTableId && cart.length > 0) {
              const targetKey = buildSlotKey(ot, '', []);
              const prevKey = currentSlotKey;
              setDraftsBySlot((prev) => {
                if (prev[targetKey]?.cart.length) return prev;
                const copy = { ...prev };
                copy[targetKey] = {
                  orderType: ot,
                  tableId: '',
                  chairNumbers: [],
                  cart,
                  meta,
                };
                delete copy[prevKey];
                return copy;
              });
            }
            setOrderType(ot);
          }}
          onOpenTableView={() => setView('tables')}
          onPickItem={handlePickItem}
          onPickVariant={handlePickVariant}
          onOpenCustomize={(item) => setModalItem(item)}
          onUpdateQty={(lineId, delta) => {
            const next = cart
              .map((l) => (l.id === lineId ? { ...l, quantity: l.quantity + delta } : l))
              .filter((l) => l.quantity > 0);
            setCart(next);
            if (next.length === 0 && editingOrder && ['HOLD', 'DRAFT'].includes(editingOrder.status)) {
              void handleDiscardOrder(editingOrder, 'Removed last item from Hold order', false);
            }
          }}
          onRemoveLine={(lineId) => {
            const next = cart.filter((l) => l.id !== lineId);
            setCart(next);
            if (next.length === 0 && editingOrder && ['HOLD', 'DRAFT'].includes(editingOrder.status)) {
              void handleDiscardOrder(editingOrder, 'Removed last item from Hold order', false);
            }
          }}
          onUpdateMeta={(patch) => setMeta((prev) => ({ ...prev, ...patch }))}
          onSubmitAction={handlePosSubmitAction}
          onSubmitSplitCheckout={async (tenders, printAfter) => {
            try {
              const preSubmitSlotKey = currentSlotKey;
              const baseOrderPayload = buildOrderPayload(false, false);
              const checkoutReq = {
                orderId: editingOrder ? editingOrder.id : null,
                orderStatus: editingOrder ? editingOrder.status : null,
                order: !editingOrder || (cart.length > 0 && ['HOLD', 'DRAFT'].includes(editingOrder.status))
                  ? baseOrderPayload
                  : null,
                newItems: editingOrder && cart.length > 0 && !['HOLD', 'DRAFT', 'BILLED', 'PAID', 'CANCELLED'].includes(editingOrder.status)
                  ? baseOrderPayload.items
                  : null,
                discountPercent: meta.discountPercent,
                discountReason: meta.discountReason || null,
                complimentary: meta.complimentary,
                loyaltyApplied: meta.loyaltyApplied,
                sendFeedbackSms: meta.sendFeedbackSms,
                serviceChargeApplied: meta.serviceChargeApplied,
                payMode: 'PART',
                itsPaid: false,
              };
              const checkoutResult = await api.post<PosCheckoutResultDto>(
                '/api/v1/pos/checkout',
                checkoutReq,
                createIdempotencyKey('checkout-split')
              );
              const targetOrder = checkoutResult.order;
              const inv = checkoutResult.invoice;
              await api.post('/api/v1/payments/batch', {
                invoiceId: inv.id,
                tenders: tenders.map((t) => ({
                  method: t.method,
                  amountMinor: t.amountMinor,
                  providerReference: `${t.method}-SPLIT`,
                })),
                keepTablePaid: false,
              });
              const refreshed = await api.get<InvoiceDto[]>(`/api/v1/bills?branchId=${activeBranchId}`);
              const updatedInv = refreshed.find((i) => i.id === inv.id) ?? inv;
              upsertOrderLocal(targetOrder);
              upsertInvoiceLocal(updatedInv);
              clearSlotDraft(preSubmitSlotKey);
              clearSlotDraft(buildSlotKey(targetOrder.orderType, targetOrder.tableId ?? '', targetOrder.chairNumbers ?? [], targetOrder.id));
              resetOrderDraft('DINE_IN', '');
              pushToast(`Split payment saved for ${updatedInv.invoiceNumber} (${updatedInv.status})`, 'success');
              if (printAfter) {
                printReceiptDirectly({ kind: 'INVOICE', invoice: updatedInv }, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings);
              }
              scheduleLiveRefresh(150);
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Unable to save split payment', 'error');
              throw err;
            }
          }}
          onRemoveKotItem={handleRemoveKotItem}
          onRepeatSavedLine={handleRepeatSavedLine}
          onStartNewOrder={() => resetOrderDraft('DINE_IN', '')}
        />
      )}

      {view === 'part-payment' && (
        <PartPaymentPage
          invoice={selectedInvoice}
          onBackToOrder={() => setView('tables')}
          onNewOrder={() => {
            resetOrderDraft('DINE_IN', '');
            setView('billing');
          }}
          onOpenPrint={(inv) => printReceiptDirectly({ kind: 'INVOICE', invoice: inv }, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings)}
          onSubmitSplit={async (tenders: SplitTenderLine[], postAction) => {
            if (!selectedInvoice) return;
            await api.post('/api/v1/payments/batch', {
              invoiceId: selectedInvoice.id,
              tenders: tenders.map((t) => ({
                method: t.method,
                amountMinor: t.amountMinor,
                providerReference: t.providerReference,
              })),
              keepTablePaid: false,
            });
            const refreshed = await api.get<InvoiceDto[]>(`/api/v1/bills?branchId=${activeBranchId}`);
            const updatedInv = refreshed.find((i) => i.id === selectedInvoice.id) ?? selectedInvoice;
            setSelectedInvoice(updatedInv);
            pushToast('Split payment recorded', 'success');
            await loadData();
            if (postAction === 'PRINT') {
              printReceiptDirectly({ kind: 'INVOICE', invoice: updatedInv }, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings);
              resetOrderDraft('DINE_IN', '');
              setView('tables');
            } else if (postAction === 'EBILL') {
              downloadEBill(updatedInv, activeBranch?.name ?? 'Kalas Hospitality', hotelSettings);
              pushToast(`eBill downloaded for ${updatedInv.invoiceNumber}`, 'info');
              resetOrderDraft('DINE_IN', '');
              setView('tables');
            } else {
              resetOrderDraft('DINE_IN', '');
              setView('billing');
            }
          }}
        />
      )}

      {view === 'active' && (
        <ActiveOrdersPage
          api={api}
          orders={orders}
          activeOrdersList={activeOrdersList}
          invoices={invoices}
          tables={tables}
          waiterCalls={waiterCalls}
          onOpenOrder={(o) => loadOrderIntoBilling(o)}
          onConfirmTakeaway={openTakeAwayConfirmModal}
          onOpenSplitPayment={(inv) => {
            setSelectedInvoice(inv);
            setView('part-payment');
          }}
          onPrintTarget={setPrintTarget}
          onDiscardOrder={(ord, reason) => handleDiscardOrder(ord, reason, false)}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {view === 'kots' && (
        <KitchenKotsPage
          tickets={tickets}
          orders={orders}
          kotError={kotLoadError}
          onOpenOrder={(o) => loadOrderIntoBilling(o)}
          onPrintKot={(o) => setPrintTarget({ kind: 'KOT', order: o })}
          onRefresh={loadData}
        />
      )}

      {view === 'menu' && (
        <MenuManagementPage
          api={api}
          categories={categories}
          menuItems={menuItems}
          onReload={loadData}
        />
      )}

      {view === 'day-summary' && (
        <DaySummaryPage
          branchName={activeBranch?.name ?? 'Branch'}
          cashierName={user.fullName}
          orders={orders}
          invoices={invoices}
          payments={payments}
          activeShift={activeShift}
        />
      )}

      {view === 'drawer' && (
        <CashDrawerPage
          api={api}
          activeShift={activeShift}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {view === 'shift' && (
        <ShiftControlPage
          api={api}
          activeBranchId={activeBranchId}
          activeShift={activeShift}
          shifts={shifts}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {view === 'reprints' && (
        <InvoicesRefundsPage
          api={api}
          invoices={invoices}
          payments={payments}
          onPrintTarget={setPrintTarget}
          onOpenPartPay={(inv) => {
            setSelectedInvoice(inv);
            setView('part-payment');
          }}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      <VariationAddonModal
        item={modalItem}
        orderType={orderType}
        onClose={() => setModalItem(null)}
        onSave={handleSaveVariantAddon}
      />

      <PrintReceiptModal
        target={printTarget}
        branchName={activeBranch?.name ?? 'Kalas Hospitality'}
        receiptSettings={hotelSettings}
        onClose={() => setPrintTarget(null)}
      />

      <Modal
        open={Boolean(takeAwayConfirmOrder)}
        title={`Confirm Take Away & Collect Payment — ${takeAwayConfirmOrder?.orderNumber ?? ''}`}
        onClose={() => {
          if (!takeAwayConfirmBusy) setTakeAwayConfirmOrder(null);
        }}
      >
        {takeAwayConfirmOrder && (
          <form onSubmit={handleConfirmTakeAwayAndPay} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: '#fff7ed', border: '1px solid #fdba74', borderRadius: 10, padding: 12 }}>
              <div className="k-between" style={{ marginBottom: 6 }}>
                <strong>{takeAwayConfirmOrder.customerName || 'Guest'}</strong>
                <span style={{ fontSize: 13, color: '#9a3412', fontWeight: 700 }}>
                  {takeAwayConfirmOrder.customerPhone || 'Counter Pickup'}
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#374151', marginBottom: 8 }}>
                {takeAwayConfirmOrder.items.map((it) => `${it.quantity}× ${it.nameSnapshot}`).join(', ')}
              </div>
              <div className="k-between" style={{ paddingTop: 8, borderTop: '1px solid #fed7aa', fontSize: 16 }}>
                <span>Total to Collect</span>
                <strong>{formatMoneyMinor(takeAwayConfirmOrder.totals.totalMinor, takeAwayConfirmOrder.totals.currency)}</strong>
              </div>
            </div>

            <div className="k-field">
              <label className="k-label">Payment Method (Upfront Take Away Payment)</label>
              <div className="k-row" style={{ gap: 8 }}>
                {(['CASH', 'UPI', 'CARD'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={takeAwayPayMethod === m ? 'pp-btn-red' : 'pp-btn-outline'}
                    style={{ flex: 1, justifyContent: 'center', padding: '10px 12px', fontWeight: 700 }}
                    onClick={() => setTakeAwayPayMethod(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="k-field">
              <label className="k-label">Reference / UTR (optional)</label>
              <input
                className="k-input"
                placeholder="UPI ref / Card slip #"
                value={takeAwayPayRef}
                onChange={(e) => setTakeAwayPayRef(e.target.value)}
              />
            </div>

            <div className="k-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="pp-btn-outline"
                disabled={takeAwayConfirmBusy}
                onClick={() => setTakeAwayConfirmOrder(null)}
              >
                Cancel
              </button>
              <button type="submit" className="pp-btn-red" disabled={takeAwayConfirmBusy}>
                {takeAwayConfirmBusy ? 'Processing…' : 'Confirm, Pay, KOT & Print Bill'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(posActionNotice)}
        title={posActionNotice?.title ?? ''}
        onClose={() => setPosActionNotice(null)}
      >
        {posActionNotice && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="k-row" style={{ gap: 10, fontSize: 14, color: '#111827' }}>
              <CheckCircle2 size={20} color="#059669" style={{ flexShrink: 0 }} />
              <span>{posActionNotice.message}</span>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="pp-btn-red" onClick={() => setPosActionNotice(null)}>
                OK
              </button>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={shortcutsOpen} title="POS Keyboard Shortcuts" onClose={() => setShortcutsOpen(false)}>
        <div className="k-grid k-grid-2" style={{ fontSize: 12.5, gap: 14 }}>
          <div>
            <div style={{ fontWeight: 700, marginBottom: 6, color: '#111827' }}>Global &amp; Navigation</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div><span className="pp-kbd-hint">F1</span> / <span className="pp-kbd-hint">?</span> Shortcuts help</div>
              <div><span className="pp-kbd-hint">F2</span> / <span className="pp-kbd-hint">Alt+N</span> New Order (Tables)</div>
              <div><span className="pp-kbd-hint">Ctrl+K</span> Search Bill / Order / Table</div>
              <div><span className="pp-kbd-hint">Alt+1..6</span> Switch Tables / Billing / Active / KOTs / Menu / Bills</div>
              <div><span className="pp-kbd-hint">Alt+M</span> Expand / Collapse Sidebar</div>
              <div><span className="pp-kbd-hint">Esc</span> Close modal / Back to Search</div>
            </div>
            <div style={{ fontWeight: 700, margin: '12px 0 6px', color: '#111827' }}>Table View</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div><span className="pp-kbd-hint">↑ ↓ ← →</span> Move across tables</div>
              <div><span className="pp-kbd-hint">Enter</span> Open selected table</div>
              <div><span className="pp-kbd-hint">C</span> Select chairs on table</div>
              <div><span className="pp-kbd-hint">N</span> / <span className="pp-kbd-hint">D</span> / <span className="pp-kbd-hint">P</span> Dine In (NA) / Delivery / Pick Up</div>
              <div><span className="pp-kbd-hint">[</span> / <span className="pp-kbd-hint">]</span> Switch floor area</div>
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: 6, color: '#111827' }}>Order &amp; Billing</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div><span className="pp-kbd-hint">F3</span> / <span className="pp-kbd-hint">/</span> Search Item or Short Code</div>
              <div><span className="pp-kbd-hint">←</span> Categories · <span className="pp-kbd-hint">→</span> Dine In &amp; Cart Panel · <span className="pp-kbd-hint">↓</span> Menu Grid</div>
              <div><span className="pp-kbd-hint">↑ ↓ ← →</span> Navigate · <span className="pp-kbd-hint">Enter</span> Select / Toggle / Add</div>
              <div><span className="pp-kbd-hint">PgUp</span> / <span className="pp-kbd-hint">PgDn</span> Switch Category</div>
              <div><span className="pp-kbd-hint">Alt+C</span> Cart focus (<span className="pp-kbd-hint">+</span> <span className="pp-kbd-hint">-</span> <span className="pp-kbd-hint">Del</span>)</div>
              <div><span className="pp-kbd-hint">Alt+Q</span> Order Type · <span className="pp-kbd-hint">Alt+Y</span> Pay Mode</div>
              <div><span className="pp-kbd-hint">Alt+G</span> Guest · <span className="pp-kbd-hint">Alt+P</span> Pax · <span className="pp-kbd-hint">Alt+O</span> Note · <span className="pp-kbd-hint">Alt+W</span> Waiter · <span className="pp-kbd-hint">Alt+D</span> Discount</div>
            </div>
            <div style={{ fontWeight: 700, margin: '12px 0 6px', color: '#111827' }}>Billing Actions</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div><span className="pp-kbd-hint">F6</span> KOT · <span className="pp-kbd-hint">F7</span> Hold</div>
              <div><span className="pp-kbd-hint">F8</span> Save · <span className="pp-kbd-hint">F9</span> / <span className="pp-kbd-hint">Ctrl+↵</span> Paid &amp; Print · <span className="pp-kbd-hint">F10</span> Save &amp; eBill</div>
            </div>
          </div>
        </div>
      </Modal>
      </div>
    </div>
  );
}
