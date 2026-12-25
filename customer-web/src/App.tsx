import { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from './core/api';
import { PanelLoader, useAuth, usePanelRoute, useToast } from './core/ui';
import { createIdempotencyKey } from './core/permissions';
import { useCustomerTheme } from './core/theme';
import { getChannelBasePriceMinor, VariationAddonModal, type CustomerSelectedLine } from './VariationAddonModal';
import { CustomerShell } from './components/CustomerShell';
import type {
  CartQuoteResponse,
  CustomerProfileDto,
  FloorSectionDto,
  MenuCategoryDto,
  MenuItemDto,
  OrderDto,
  OrderType,
  PublicRestaurantDto,
  PublicTableAvailabilityDto,
} from './core/contracts';
import { HomePage } from './pages/HomePage';
import { TableQrScanPage } from './pages/TableQrScanPage';
import { TablesBookingPage } from './pages/TablesBookingPage';
import { MenuPage, type DietFilter, type MenuTab } from './pages/MenuPage';
import { CartPage, type CartEntry } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';

const ROUTES = ['home', 'tables', 'menu', 'cart', 'checkout', 'tracking'] as const;
const QR_TABLE_STORAGE_KEY = 'kalas:customer:qrSession';
const DEFAULT_QR_SESSION_TTL_MS = 120 * 60 * 1000;

type CustomerRoute = (typeof ROUTES)[number];

type PublicTableQrDto = PublicRestaurantDto & {
  tableId: string;
  tableNumber: string;
  sectionName?: string;
  capacity?: number;
  status?: string;
  qrGeofenceEnabled?: boolean;
  qrRadiusMeters?: number;
  qrSessionTtlMinutes?: number;
};

interface StoredQrSession {
  tableId: string;
  expiresAt: number;
}

const SECTION_TITLE: Partial<Record<CustomerRoute, string>> = {
  menu: 'Menu',
  cart: 'Cart',
  checkout: 'Checkout',
  tables: 'Tables',
  tracking: 'Order Tracking',
};

function readQrTableIdFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('table') || params.get('tableId') || '').trim();
}

function readStoredQrSession(): { session: StoredQrSession | null; wasExpired: boolean } {
  if (typeof window === 'undefined') return { session: null, wasExpired: false };
  const raw = sessionStorage.getItem(QR_TABLE_STORAGE_KEY);
  if (!raw) return { session: null, wasExpired: false };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredQrSession>;
    if (parsed && typeof parsed.tableId === 'string' && typeof parsed.expiresAt === 'number') {
      if (Date.now() < parsed.expiresAt) {
        return { session: { tableId: parsed.tableId, expiresAt: parsed.expiresAt }, wasExpired: false };
      }
      sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
      return { session: null, wasExpired: true };
    }
  } catch {
    // ignore malformed storage
  }
  sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
  return { session: null, wasExpired: false };
}

function getCurrentCoordinates(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}

export default function App() {
  const { api, user, loading, logout } = useAuth();
  const { pushToast } = useToast();
  const { theme, toggleTheme } = useCustomerTheme();
  const [section, setSection] = usePanelRoute(ROUTES, 'home');
  const [menuInitialTab, setMenuInitialTab] = useState<MenuTab>('all');
  const [dietFilter, setDietFilter] = useState<DietFilter>('VEG');

  const [selectedRestaurant, setSelectedRestaurant] = useState<PublicRestaurantDto | null>(null);
  const [sections, setSections] = useState<FloorSectionDto[]>([]);
  const [publicTables, setPublicTables] = useState<PublicTableAvailabilityDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [qrTableNumber, setQrTableNumber] = useState('');
  const [qrSectionName, setQrSectionName] = useState('');
  const [qrCapacity, setQrCapacity] = useState<number | undefined>(undefined);
  const [qrBound, setQrBound] = useState(false);
  const [qrGeofenceEnabled, setQrGeofenceEnabled] = useState(false);
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrMinutesLeft, setQrMinutesLeft] = useState<number | null>(null);
  const [qrExpired, setQrExpired] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [pendingQrTableId, setPendingQrTableId] = useState<string>('');
  const [qrResolving, setQrResolving] = useState(() => {
    if (readQrTableIdFromLocation()) return true;
    return Boolean(readStoredQrSession().session);
  });
  const [bookedTable, setBookedTable] = useState<{ tableNumber: string; reservationTime: string; guestCount: number } | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [quote, setQuote] = useState<CartQuoteResponse | null>(null);

  const [trackedOrder, setTrackedOrder] = useState<OrderDto | null>(null);
  const [trackedKitchenStatus, setTrackedKitchenStatus] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<MenuItemDto | null>(null);
  const [takeAwayMode, setTakeAwayMode] = useState(false);
  const [takeAwayLoading, setTakeAwayLoading] = useState(false);
  const [takeAwayBranches, setTakeAwayBranches] = useState<PublicRestaurantDto[]>([]);
  const [loyalty, setLoyalty] = useState<CustomerProfileDto | null>(null);

  const clearQrSessionState = useCallback(async (markExpired: boolean) => {
    sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
    setQrBound(false);
    setTakeAwayMode(false);
    setTakeAwayBranches([]);
    setTrackedKitchenStatus(null);
    setQrGeofenceEnabled(false);
    setQrExpiresAt(null);
    setQrMinutesLeft(null);
    setSelectedRestaurant(null);
    setSections([]);
    setPublicTables([]);
    setCategories([]);
    setMenuItems([]);
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setQrTableNumber('');
    setQrSectionName('');
    setQrCapacity(undefined);
    setBookedTable(null);
    setCouponCode('');
    setRedeemPoints(0);
    setCart([]);
    setQuote(null);
    setTrackedOrder(null);
    setLoyalty(null);
    setPendingQrTableId('');
    setQrError(null);
    setOrderType('DINE_IN');
    if (typeof document !== 'undefined') {
      document.title = 'Scan Table QR';
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/home');
    }
    setSection('home');
    if (markExpired) {
      setQrExpired(true);
    }
    await logout();
  }, [logout, setSection]);

  const bindTableFromQr = useCallback(async (tableId: string, existingExpiresAt?: number | null) => {
    if (!tableId) return;
    setQrResolving(true);
    setQrError(null);
    setQrExpired(false);
    setPendingQrTableId(tableId);
    try {
      const resolved = await api.get<PublicTableQrDto>(
        `/api/v1/public/table-qr/${encodeURIComponent(tableId)}`
      );
      const restaurant: PublicRestaurantDto = {
        tenantId: resolved.tenantId,
        tenantName: resolved.tenantName,
        slug: resolved.slug,
        branchId: resolved.branchId,
        branchName: resolved.branchName,
        address: resolved.address,
        businessHours: resolved.businessHours,
        currency: resolved.currency,
        deliveryEnabled: resolved.deliveryEnabled,
        pickupEnabled: resolved.pickupEnabled,
      };
      const ttlMs = (resolved.qrSessionTtlMinutes ?? 120) * 60 * 1000 || DEFAULT_QR_SESSION_TTL_MS;
      const nextExpiresAt = existingExpiresAt && existingExpiresAt > Date.now()
        ? existingExpiresAt
        : Date.now() + ttlMs;

      setSelectedRestaurant(restaurant);
      setSelectedTableId(resolved.tableId);
      setSelectedChairNumbers([]);
      setQrTableNumber(resolved.tableNumber);
      setQrSectionName(resolved.sectionName || '');
      setQrCapacity(resolved.capacity);
      setQrGeofenceEnabled(Boolean(resolved.qrGeofenceEnabled));
      setTakeAwayMode(false);
      setTakeAwayBranches([]);
      setOrderType('DINE_IN');
      setQrBound(true);
      setQrExpiresAt(nextExpiresAt);
      setQrMinutesLeft(Math.max(1, Math.ceil((nextExpiresAt - Date.now()) / 60000)));
      setPendingQrTableId('');
      sessionStorage.setItem(
        QR_TABLE_STORAGE_KEY,
        JSON.stringify({ tableId: resolved.tableId, expiresAt: nextExpiresAt } satisfies StoredQrSession)
      );
      const currentSlug = typeof window !== 'undefined'
        ? window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0]
        : '';
      const targetRoute: CustomerRoute = currentSlug === 'menu' ? 'menu' : 'home';
      setSection(targetRoute);
      pushToast(
        `Welcome to ${resolved.tenantName} (${resolved.branchName}) — Table ${resolved.tableNumber}${resolved.sectionName ? `, ${resolved.sectionName}` : ''}.`,
        'success'
      );
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `/${targetRoute}`);
      }
    } catch (err) {
      setQrBound(false);
      setQrExpiresAt(null);
      setQrMinutesLeft(null);
      setSelectedRestaurant(null);
      setSelectedTableId('');
      setQrTableNumber('');
      setQrSectionName('');
      setQrCapacity(undefined);
      sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('table');
        url.searchParams.delete('tableId');
        const path = `/${url.pathname.replace(/^\/+|\/+$/g, '') || 'home'}`;
        const qs = url.searchParams.toString();
        window.history.replaceState(null, '', qs ? `${path}?${qs}` : path);
      }
      const msg = err instanceof Error ? err.message : 'Invalid table QR code';
      setQrError(msg);
      pushToast(msg, 'error');
      throw err;
    } finally {
      setQrResolving(false);
    }
  }, [api, pushToast, setSection]);

  useEffect(() => {
    const fromUrl = readQrTableIdFromLocation();
    if (fromUrl) {
      void bindTableFromQr(fromUrl, null).catch(() => undefined);
      return;
    }
    const { session, wasExpired } = readStoredQrSession();
    if (session && !qrBound) {
      void bindTableFromQr(session.tableId, session.expiresAt).catch(() => undefined);
    } else if (wasExpired) {
      setQrResolving(false);
      void clearQrSessionState(true);
    } else {
      setQrResolving(false);
    }
    // Only auto-bind once from URL/storage when landing; scanner calls bind directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!qrBound || !qrExpiresAt) return;
    const updateRemaining = () => {
      const remainingMs = qrExpiresAt - Date.now();
      if (remainingMs <= 0) {
        setQrMinutesLeft(0);
        void clearQrSessionState(true);
        pushToast('Your 2-hour table QR session expired. Please scan the table QR again.', 'error');
        return false;
      }
      setQrMinutesLeft(Math.max(1, Math.ceil(remainingMs / 60000)));
      return true;
    };
    if (!updateRemaining()) return;
    const timeoutId = window.setTimeout(() => {
      void clearQrSessionState(true);
      pushToast('Your 2-hour table QR session expired. Please scan the table QR again.', 'error');
    }, Math.max(0, qrExpiresAt - Date.now()));
    const intervalId = window.setInterval(updateRemaining, 30_000);
    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
  }, [clearQrSessionState, pushToast, qrBound, qrExpiresAt]);

  const loadRestaurantTables = useCallback(async (rest: PublicRestaurantDto) => {
    try {
      const tblData = await api.get<{
        sections: FloorSectionDto[];
        tables: PublicTableAvailabilityDto[];
      }>(`/api/v1/public/restaurants/${rest.slug}/tables?branchId=${rest.branchId}`);
      setSections(tblData.sections ?? []);
      setPublicTables(tblData.tables ?? []);
    } catch {
      // keep existing tables view silent on transient poll
    }
  }, [api]);

  const loadRestaurantMenu = useCallback(async (rest: PublicRestaurantDto) => {
    setMenuLoading(true);
    try {
      const [data] = await Promise.all([
        api.get<{
          categories: MenuCategoryDto[];
          items: MenuItemDto[];
        }>(`/api/v1/public/restaurants/${rest.slug}/menu?branchId=${rest.branchId}`),
        loadRestaurantTables(rest),
      ]);
      const apiBase = api.getBaseUrl().replace(/\/+$/, '');
      setCategories(data.categories);
      setMenuItems(
        (data.items ?? []).map((m) => ({
          ...m,
          imageUrl: m.imageUrl && m.imageUrl.startsWith('/') ? `${apiBase}${m.imageUrl}` : m.imageUrl,
        }))
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
    } finally {
      setMenuLoading(false);
    }
  }, [api, loadRestaurantTables, pushToast]);

  const enterTakeAwayRestaurant = useCallback((rest: PublicRestaurantDto) => {
    sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
    setQrBound(false);
    setQrGeofenceEnabled(false);
    setQrExpiresAt(null);
    setQrMinutesLeft(null);
    setQrExpired(false);
    setQrError(null);
    setPendingQrTableId('');
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setQrTableNumber('');
    setQrSectionName('');
    setQrCapacity(undefined);
    setCart([]);
    setQuote(null);
    setTrackedOrder(null);
    setTrackedKitchenStatus(null);
    setOrderType('TAKEAWAY');
    setSelectedRestaurant(rest);
    setTakeAwayBranches([]);
    setTakeAwayMode(true);
    setMenuInitialTab('all');
    setSection('menu');
    pushToast(`Take Away — ${rest.tenantName}${rest.branchName ? ` (${rest.branchName})` : ''}`, 'info');
  }, [pushToast, setSection]);

  const startTakeAwayFlow = useCallback(async () => {
    setTakeAwayLoading(true);
    setQrError(null);
    setQrExpired(false);
    try {
      const list = await api.get<PublicRestaurantDto[]>('/api/v1/public/restaurants');
      if (!list || list.length === 0) {
        pushToast('No restaurant is currently open for Take Away.', 'error');
        return;
      }
      if (list.length === 1) {
        enterTakeAwayRestaurant(list[0]);
      } else {
        setTakeAwayBranches(list);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load restaurants for Take Away', 'error');
    } finally {
      setTakeAwayLoading(false);
    }
  }, [api, enterTakeAwayRestaurant, pushToast]);

  const loadCustomerAccountData = useCallback(async () => {
    if (!user) {
      setLoyalty(null);
      return;
    }
    try {
      const [ords, loy] = await Promise.all([
        api.get<OrderDto[]>('/api/v1/customer/orders'),
        api.get<CustomerProfileDto>('/api/v1/customer/loyalty'),
      ]);
      setLoyalty(loy);
      if (ords.length > 0) {
        setTrackedOrder((prev) => prev ?? ords[0]);
      }
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        setLoyalty(null);
        await logout();
      }
    }
  }, [api, logout, user]);

  useEffect(() => {
    if (selectedRestaurant) {
      document.title = selectedRestaurant.branchName
        ? `${selectedRestaurant.tenantName} — ${selectedRestaurant.branchName}`
        : selectedRestaurant.tenantName;
      void loadRestaurantMenu(selectedRestaurant);
    } else {
      setCategories([]);
      setMenuItems([]);
      setSections([]);
      setPublicTables([]);
      document.title = 'Scan Table QR';
    }
  }, [loadRestaurantMenu, selectedRestaurant]);

  useEffect(() => {
    void loadCustomerAccountData();
  }, [loadCustomerAccountData]);

  useEffect(() => {
    if (section !== 'tracking' || !trackedOrder?.id) return;
    if (['CANCELLED', 'SERVED'].includes(trackedOrder.status)) return;
    if (trackedOrder.orderType === 'TAKEAWAY' && trackedOrder.status === 'PAID' && trackedKitchenStatus === 'SERVED') return;

    let cancelled = false;
    const pollStatus = async () => {
      try {
        const fresh = await api.get<OrderDto & { kitchenStatus?: string | null }>(
          `/api/v1/public/orders/${encodeURIComponent(trackedOrder.id)}/status`
        );
        if (!cancelled && fresh) {
          setTrackedOrder(fresh);
          setTrackedKitchenStatus(fresh.kitchenStatus ?? null);
        }
      } catch {
        // ignore transient polling failures
      }
    };
    void pollStatus();
    const timer = window.setInterval(() => {
      void pollStatus();
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api, section, trackedKitchenStatus, trackedOrder?.id, trackedOrder?.orderType, trackedOrder?.status]);

  useEffect(() => {
    if (!selectedRestaurant || cart.length === 0) {
      setQuote(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.post<CartQuoteResponse>('/api/v1/customer/cart/quote', {
          tenantId: selectedRestaurant.tenantId,
          branchId: selectedRestaurant.branchId,
          orderType,
          couponCode: couponCode.trim() || null,
          redeemPoints: user ? redeemPoints : 0,
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            variantId: c.variantId,
            modifierIds: c.modifierIds,
            quantity: c.quantity,
            notes: c.notes,
          })),
        });
        setQuote(res);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Quote calculation error', 'error');
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [api, cart, couponCode, orderType, pushToast, redeemPoints, selectedRestaurant, user]);

  const appendCartLine = (line: CustomerSelectedLine) => {
    const key = `${line.item.id}::${line.variantId ?? ''}::${[...line.modifierIds].sort().join(',')}::${line.notes}`;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { ...line, key, quantity: 1 }];
    });
    const label = line.variantName ? `${line.item.name} (${line.variantName})` : line.item.name;
    pushToast(`Added ${label} to cart`, 'success');
  };

  const addToCart = (item: MenuItemDto) => {
    const hasCustomOptions = Boolean(
      (item.variants && item.variants.length > 0) ||
      (item.addonGroups && item.addonGroups.length > 0) ||
      (item.modifiers && item.modifiers.length > 0)
    );
    if (hasCustomOptions) {
      setModalItem(item);
      return;
    }
    appendCartLine({
      item,
      modifierIds: [],
      addonNames: [],
      unitPriceMinor: getChannelBasePriceMinor(item, orderType),
      notes: '',
    });
  };

  const decrementCartItem = (itemId: string) => {
    setCart((prev) => {
      const idx = [...prev].reverse().findIndex((c) => c.item.id === itemId);
      if (idx < 0) return prev;
      const realIdx = prev.length - 1 - idx;
      return prev
        .map((x, i) => (i === realIdx ? { ...x, quantity: x.quantity - 1 } : x))
        .filter((x) => x.quantity > 0);
    });
  };

  const placeOrder = async (info: { guestName: string; guestPhone?: string; paymentMethod: 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER' }) => {
    if (!selectedRestaurant || cart.length === 0) return;
    const isTakeAway = orderType === 'TAKEAWAY' || takeAwayMode;
    if (!isTakeAway && !selectedTableId) {
      pushToast('Please scan your table QR code before placing an order.', 'error');
      return;
    }
    try {
      const endpoint = user ? '/api/v1/customer/orders' : '/api/v1/customer/orders/guest';
      const idempotencyKey = createIdempotencyKey('cust-ord');

      if (isTakeAway) {
        const coords = await getCurrentCoordinates();
        if (!coords) {
          const msg = 'Location permission is required for Take Away orders. Please allow GPS access near the restaurant and try again.';
          pushToast(msg, 'error');
          throw new Error(msg);
        }
        const takeAwayPayload = {
          tenantId: selectedRestaurant.tenantId,
          branchId: selectedRestaurant.branchId,
          orderType: 'TAKEAWAY' as OrderType,
          tableId: null,
          tableNumber: null,
          chairNumbers: [],
          couponCode: couponCode.trim() || null,
          redeemPoints: user ? redeemPoints : 0,
          customerName: user ? user.fullName : info.guestName,
          customerPhone: info.guestPhone || '',
          paymentMethod: 'PAY_AT_COUNTER',
          paymentGatewayToken: null,
          lat: coords.lat,
          lng: coords.lng,
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            variantId: c.variantId,
            modifierIds: c.modifierIds,
            quantity: c.quantity,
            notes: c.notes,
          })),
        };
        const order = await api.post<OrderDto>(endpoint, takeAwayPayload, idempotencyKey);
        setCart([]);
        setTrackedOrder(order);
        setTrackedKitchenStatus(null);
        setSection('tracking');
        pushToast('Go to counter to confirm the order', 'success');
        await loadCustomerAccountData();
        return;
      }

      const basePayload = {
        tenantId: selectedRestaurant.tenantId,
        branchId: selectedRestaurant.branchId,
        orderType: 'DINE_IN' as OrderType,
        tableId: selectedTableId,
        tableNumber: qrTableNumber || null,
        chairNumbers: selectedChairNumbers,
        couponCode: couponCode.trim() || null,
        redeemPoints: user ? redeemPoints : 0,
        customerName: user ? user.fullName : info.guestName,
        customerPhone: info.guestPhone || '',
        paymentMethod: info.paymentMethod,
        paymentGatewayToken: info.paymentMethod === 'GATEWAY' ? 'GW_VERIFIED_SANDBOX_OK' : null,
        items: cart.map((c) => ({
          menuItemId: c.item.id,
          variantId: c.variantId,
          modifierIds: c.modifierIds,
          quantity: c.quantity,
          notes: c.notes,
        })),
      };
      let coords = qrGeofenceEnabled ? await getCurrentCoordinates() : null;
      let order: OrderDto;
      try {
        order = await api.post<OrderDto>(
          endpoint,
          { ...basePayload, lat: coords?.lat ?? null, lng: coords?.lng ?? null },
          idempotencyKey
        );
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'LOCATION_REQUIRED' && !coords) {
          setQrGeofenceEnabled(true);
          coords = await getCurrentCoordinates();
          if (!coords) throw err;
          order = await api.post<OrderDto>(
            endpoint,
            { ...basePayload, lat: coords.lat, lng: coords.lng },
            idempotencyKey
          );
        } else {
          throw err;
        }
      }
      setCart([]);
      // Keep QR-bound table so Call Waiter still routes to the same seat.
      if (!qrBound) {
        setSelectedTableId('');
        setSelectedChairNumbers([]);
        setQrTableNumber('');
      }
      setTrackedOrder(order);
      setTrackedKitchenStatus(null);
      setSection('tracking');
      pushToast(
        order.status === 'PENDING_WAITER'
          ? `Order ${order.orderNumber} sent — waiting for waiter confirmation before kitchen.`
          : `Order ${order.orderNumber} placed!`,
        'success'
      );
      await Promise.all([loadCustomerAccountData(), loadRestaurantTables(selectedRestaurant)]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
      throw err;
    }
  };

  const selectedTableObj = publicTables.find((t) => t.id === selectedTableId) ?? null;
  const tableNumberLabel = selectedTableObj?.tableNumber || qrTableNumber;
  const tableSectionLabel = selectedTableObj?.sectionName || qrSectionName;
  const tableCapacityValue = selectedTableObj?.capacity ?? qrCapacity;
  const selectedSeatLabel = selectedTableId && tableNumberLabel
    ? selectedChairNumbers.length > 0
      ? `Table ${tableNumberLabel} (${selectedChairNumbers.map((c) => `C${c}`).join(', ')})`
      : `Table ${tableNumberLabel}`
    : '';

  if (loading) return <PanelLoader title="Kalas Dining" subtitle="Restoring your session..." />;

  if (qrResolving || qrExpired || qrError || !selectedRestaurant || (!qrBound && !takeAwayMode)) {
    return (
      <TableQrScanPage
        resolving={qrResolving}
        expired={qrExpired}
        errorMessage={qrError}
        takeAwayLoading={takeAwayLoading}
        takeAwayRestaurants={takeAwayBranches}
        onChooseTakeAway={() => {
          void startTakeAwayFlow();
        }}
        onSelectTakeAwayRestaurant={enterTakeAwayRestaurant}
        onCancelTakeAwaySelection={() => setTakeAwayBranches([])}
        onScanTableId={(tableId) => {
          void bindTableFromQr(tableId, null).catch(() => undefined);
        }}
        onRetry={
          pendingQrTableId
            ? () => {
                void bindTableFromQr(pendingQrTableId, null).catch(() => undefined);
              }
            : undefined
        }
      />
    );
  }

  const cartCount = cart.reduce((a, b) => a + b.quantity, 0);
  const cartSubtotalMinor = cart.reduce((a, b) => a + b.unitPriceMinor * b.quantity, 0);

  const requestBill = async (targetOrder?: OrderDto | null) => {
    const tId = targetOrder?.tableId || selectedTableId;
    if (!selectedRestaurant) {
      pushToast('Select a restaurant before requesting the bill.', 'error');
      return;
    }
    if (!tId) {
      pushToast('Scan the QR code on your table first.', 'error');
      return;
    }
    try {
      const endpoint = user ? '/api/v1/customer/waiter-calls' : '/api/v1/customer/waiter-calls/guest';
      const callLabel = targetOrder?.tableNumber
        ? `Table ${targetOrder.tableNumber}`
        : tableNumberLabel
          ? `Table ${tableNumberLabel}`
          : selectedSeatLabel || 'A table';
      await api.post(endpoint, {
        tenantId: selectedRestaurant.tenantId,
        branchId: selectedRestaurant.branchId,
        tableId: tId,
        chairNumbers: targetOrder?.chairNumbers ?? selectedChairNumbers,
        orderId: targetOrder?.id ?? trackedOrder?.id ?? null,
        customerName: user?.fullName ?? 'Guest',
        reason: 'BILL_REQUEST',
        note: `${callLabel} requested the bill`,
      });
      if (targetOrder) {
        setTrackedOrder({ ...targetOrder, status: 'BILL_REQUESTED' });
      } else if (trackedOrder && trackedOrder.tableId === tId) {
        setTrackedOrder({ ...trackedOrder, status: 'BILL_REQUESTED' });
      }
      pushToast(`Bill requested for ${callLabel}. Waiter & Cashier notified!`, 'success');
      if (user) {
        await loadCustomerAccountData();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not request bill', 'error');
      throw err;
    }
  };

  if (section === 'home' && !takeAwayMode) {
    const availableItems = menuItems.filter((m) => m.available);
    const activeCatCount = categories.filter(
      (c) => c.active !== false && menuItems.some((m) => m.categoryId === c.id)
    ).length;
    const popularItems = availableItems.filter((m) => m.favorite);

    return (
      <HomePage
        restaurantName={selectedRestaurant?.tenantName}
        branchName={selectedRestaurant?.branchName}
        address={selectedRestaurant?.address}
        businessHours={selectedRestaurant?.businessHours}
        seatLabel={selectedSeatLabel || undefined}
        sectionName={tableSectionLabel || undefined}
        tableCapacity={tableCapacityValue}
        qrMinutesLeft={qrMinutesLeft}
        popularItems={popularItems.slice(0, 3)}
        totalDishCount={availableItems.length}
        categoryCount={activeCatCount}
        specialsCount={popularItems.length}
        cartCount={cartCount}
        hasTrackedOrder={Boolean(trackedOrder)}
        dietFilter={dietFilter}
        onChangeDietFilter={setDietFilter}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenMenu={() => {
          setMenuInitialTab('all');
          setSection('menu');
        }}
        onOpenSpecials={() => {
          setMenuInitialTab('specials');
          setSection('menu');
        }}
        onOpenCart={() => setSection('cart')}
        onOpenTracking={() => setSection('tracking')}
        onOpenItem={(item) => {
          setSection('menu');
          addToCart(item);
        }}
        onCallWaiter={async () => {
          if (!selectedRestaurant) {
            pushToast('Select a restaurant before calling a waiter.', 'error');
            return;
          }
          if (!selectedTableId) {
            pushToast('Scan the QR code on your table first.', 'error');
            return;
          }
          try {
            const endpoint = user ? '/api/v1/customer/waiter-calls' : '/api/v1/customer/waiter-calls/guest';
            const callLabel = tableNumberLabel ? `Table ${tableNumberLabel}` : selectedSeatLabel || 'A table';
            await api.post(endpoint, {
              tenantId: selectedRestaurant.tenantId,
              branchId: selectedRestaurant.branchId,
              tableId: selectedTableId,
              chairNumbers: selectedChairNumbers,
              customerName: user?.fullName ?? 'Guest',
              reason: 'ASSISTANCE',
              note: `${callLabel} is calling you`,
            });
            pushToast(`Waiter notified: ${callLabel} is calling you.`, 'success');
          } catch (err) {
            pushToast(err instanceof Error ? err.message : 'Could not call waiter', 'error');
            throw err;
          }
        }}
        onRequestBill={() => requestBill(trackedOrder && trackedOrder.tableId === selectedTableId ? trackedOrder : null)}
      />
    );
  }

  if (section === 'menu' || (section === 'home' && takeAwayMode)) {
    return (
      <>
        <MenuPage
          selectedRestaurant={selectedRestaurant}
          categories={categories}
          menuItems={menuItems}
          loading={menuLoading}
          orderType={orderType}
          selectedSeatLabel={selectedSeatLabel}
          tableSectionName={tableSectionLabel || undefined}
          cart={cart}
          cartCount={cartCount}
          cartSubtotalMinor={cartSubtotalMinor}
          initialTab={menuInitialTab}
          dietFilter={dietFilter}
          onChangeDietFilter={setDietFilter}
          onBack={() => {
            if (takeAwayMode && !qrBound) {
              setTakeAwayMode(false);
              setSelectedRestaurant(null);
              setCart([]);
              setQuote(null);
              setOrderType('DINE_IN');
            } else {
              setSection('home');
            }
          }}
          onViewCart={() => setSection('cart')}
          onAddToCart={addToCart}
          onDecrementItem={decrementCartItem}
        />
        <VariationAddonModal
          item={modalItem}
          orderType={orderType}
          onClose={() => setModalItem(null)}
          onSave={(line) => {
            setModalItem(null);
            appendCartLine(line);
          }}
        />
      </>
    );
  }

  return (
    <CustomerShell
      title={SECTION_TITLE[section]}
      restaurantName={selectedRestaurant?.tenantName}
      cartCount={cartCount}
      onHome={() => setSection(takeAwayMode ? 'menu' : 'home')}
      onMenu={() => setSection('menu')}
      onCart={() => setSection('cart')}
    >
      {section === 'tables' && (
        <TablesBookingPage
          user={user}
          selectedRestaurant={selectedRestaurant}
          sections={sections}
          tables={publicTables}
          selectedTableId={selectedTableId}
          selectedChairNumbers={selectedChairNumbers}
          bookedTable={bookedTable}
          onRefresh={() => (selectedRestaurant ? loadRestaurantTables(selectedRestaurant) : Promise.resolve())}
          onChooseDineInSeat={(tbl, chairs) => {
            setOrderType('DINE_IN');
            setSelectedTableId(tbl.id);
            setSelectedChairNumbers(chairs);
            setSection('menu');
            pushToast(
              chairs.length > 0
                ? `Selected Table ${tbl.tableNumber} (${chairs.map((c) => `C${c}`).join(', ')})`
                : `Selected Full Table ${tbl.tableNumber}`,
              'info'
            );
          }}
          onBookFullTable={async (payload) => {
            if (!selectedRestaurant) return;
            try {
              const endpoint = user ? '/api/v1/customer/tables/book' : '/api/v1/customer/tables/book/guest';
              const reserved = await api.post<{ tableNumber: string; reservationTime: string; guestCount: number }>(endpoint, {
                tenantId: selectedRestaurant.tenantId,
                branchId: selectedRestaurant.branchId,
                ...payload,
              });
              setBookedTable({
                tableNumber: reserved.tableNumber,
                reservationTime: reserved.reservationTime || payload.reservationTime,
                guestCount: reserved.guestCount || payload.guestCount,
              });
              if (user) {
                setSelectedTableId(payload.tableId);
                setSelectedChairNumbers([]);
                setOrderType('DINE_IN');
              }
              pushToast(`Table ${reserved.tableNumber} booked!`, 'success');
              await loadRestaurantTables(selectedRestaurant);
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Unable to book table slot', 'error');
              throw err;
            }
          }}
          onGoDiscover={() => setSection('home')}
        />
      )}
      {section === 'cart' && (
        <CartPage
          cart={cart}
          orderType={orderType}
          selectedSeatLabel={selectedSeatLabel}
          couponCode={couponCode}
          redeemPoints={redeemPoints}
          userSignedIn={Boolean(user)}
          loyalty={loyalty}
          quote={quote}
          onUpdateQty={(idx, delta) =>
            setCart((p) => p.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + delta } : x)).filter((x) => x.quantity > 0))
          }
          onChangeCouponCode={setCouponCode}
          onChangeRedeemPoints={setRedeemPoints}
          onBrowseMenu={() => setSection('menu')}
          onProceedCheckout={() => setSection('checkout')}
        />
      )}
      {section === 'checkout' && (
        <CheckoutPage
          user={user}
          orderType={orderType}
          selectedSeatLabel={selectedSeatLabel}
          cartEmpty={cart.length === 0}
          cartCount={cartCount}
          quote={quote}
          onPlaceOrder={placeOrder}
        />
      )}
      {section === 'tracking' && (
        <OrderTrackingPage
          trackedOrder={trackedOrder}
          kitchenStatus={trackedKitchenStatus}
          onRequestBill={(o) => requestBill(o)}
          onBrowseMenu={() => setSection('menu')}
        />
      )}
    </CustomerShell>
  );
}
