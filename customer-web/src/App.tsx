import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError } from './core/api';
import { PanelLoader, useAuth, usePanelRoute, useRealtimeCustomer, useToast } from './core/ui';
import { createIdempotencyKey } from './core/permissions';
import { applyWebsiteTheme, useCustomerTheme } from './core/theme';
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
  PublicTableSessionDto,
  PublicWebsiteDto,
  WaiterCallDto,
} from './core/contracts';
import { HotelWebsitePage } from './pages/HotelWebsitePage';
import { TableQrScanPage } from './pages/TableQrScanPage';
import { TablesBookingPage } from './pages/TablesBookingPage';
import { MenuPage, type DietFilter, type MenuTab } from './pages/MenuPage';
import { CartPage, type CartEntry } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';

const ROUTES = ['home', 'tables', 'menu', 'cart', 'checkout', 'tracking'] as const;
const QR_TABLE_STORAGE_KEY = 'kalas:customer:qrSession';
const DINING_SESSION_STORAGE_KEY = 'kalas:customer:diningSession';
const WEBSITE_CACHE_PREFIX = 'kalas:customer:websiteCache:v1:';
const TABLES_CACHE_PREFIX = 'kalas:customer:tablesCache:v1:';
const DEFAULT_QR_SESSION_TTL_MS = 120 * 60 * 1000;

interface StoredDiningSession {
  mode: 'DINE_IN' | 'TAKEAWAY' | 'WEBSITE';
  tableId?: string;
  restaurant?: PublicRestaurantDto | null;
  cart: CartEntry[];
  trackedOrderIds: string[];
  sessionOrders?: OrderDto[];
  bookedTable?: { tableNumber: string; reservationTime: string; guestCount: number } | null;
  waiterCalledAt?: number | null;
  billRequestedAt?: number | null;
  dietFilter?: DietFilter;
}

function getRequestedWebsiteSlug(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('slug')?.trim() ?? '';
  } catch {
    return '';
  }
}

function readCachedWebsite(slug?: string | null): PublicWebsiteDto | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = `${WEBSITE_CACHE_PREFIX}${slug?.trim() || 'default'}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: PublicWebsiteDto };
    if (!parsed?.data || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCachedWebsite(slug: string | null | undefined, data: PublicWebsiteDto): void {
  if (typeof window === 'undefined') return;
  try {
    const payload = JSON.stringify({ savedAt: Date.now(), data });
    localStorage.setItem(`${WEBSITE_CACHE_PREFIX}${slug?.trim() || 'default'}`, payload);
    if (data.slug) {
      localStorage.setItem(`${WEBSITE_CACHE_PREFIX}${data.slug}`, payload);
    }
  } catch {
    // ignore quota errors
  }
}

function readCachedTables(
  slug?: string | null,
  branchId?: string | null
): { sections: FloorSectionDto[]; tables: PublicTableAvailabilityDto[] } | null {
  if (typeof window === 'undefined' || !slug) return null;
  try {
    const raw = localStorage.getItem(`${TABLES_CACHE_PREFIX}${slug}:${branchId || 'default'}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      sections?: FloorSectionDto[];
      tables?: PublicTableAvailabilityDto[];
    };
    if (!Array.isArray(parsed?.tables) || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > 6 * 60 * 60 * 1000) return null;
    return { sections: parsed.sections ?? [], tables: parsed.tables };
  } catch {
    return null;
  }
}

function writeCachedTables(
  slug: string,
  branchId: string | null | undefined,
  sections: FloorSectionDto[],
  tables: PublicTableAvailabilityDto[]
): void {
  if (typeof window === 'undefined' || !slug) return;
  try {
    localStorage.setItem(
      `${TABLES_CACHE_PREFIX}${slug}:${branchId || 'default'}`,
      JSON.stringify({ savedAt: Date.now(), sections, tables })
    );
  } catch {
    // ignore quota errors
  }
}

function readStoredDiningSession(): StoredDiningSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DINING_SESSION_STORAGE_KEY) ?? sessionStorage.getItem(DINING_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDiningSession>;
    if (!parsed || (parsed.mode !== 'DINE_IN' && parsed.mode !== 'TAKEAWAY' && parsed.mode !== 'WEBSITE')) return null;
    return {
      mode: parsed.mode,
      tableId: typeof parsed.tableId === 'string' ? parsed.tableId : undefined,
      restaurant: parsed.restaurant ?? null,
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      trackedOrderIds: Array.isArray(parsed.trackedOrderIds) ? parsed.trackedOrderIds : [],
      sessionOrders: Array.isArray(parsed.sessionOrders) ? parsed.sessionOrders : undefined,
      bookedTable: parsed.bookedTable ?? null,
      waiterCalledAt: typeof parsed.waiterCalledAt === 'number' ? parsed.waiterCalledAt : null,
      billRequestedAt: typeof parsed.billRequestedAt === 'number' ? parsed.billRequestedAt : null,
      dietFilter: parsed.dietFilter,
    };
  } catch {
    return null;
  }
}

function writeStoredDiningSession(data: StoredDiningSession): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(data);
    localStorage.setItem(DINING_SESSION_STORAGE_KEY, serialized);
    sessionStorage.setItem(DINING_SESSION_STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
}

function clearStoredDiningSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(DINING_SESSION_STORAGE_KEY);
  sessionStorage.removeItem(DINING_SESSION_STORAGE_KEY);
}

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
  cart: 'My Plate',
  checkout: 'Confirm Order',
  tables: 'Tables',
  tracking: 'Order Status',
};

function readQrTableIdFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('table') || params.get('tableId') || '').trim();
}

function readStoredQrSession(): { session: StoredQrSession | null; wasExpired: boolean } {
  if (typeof window === 'undefined') return { session: null, wasExpired: false };
  const raw = localStorage.getItem(QR_TABLE_STORAGE_KEY) ?? sessionStorage.getItem(QR_TABLE_STORAGE_KEY);
  if (!raw) return { session: null, wasExpired: false };
  try {
    const parsed = JSON.parse(raw) as Partial<StoredQrSession>;
    if (parsed && typeof parsed.tableId === 'string' && typeof parsed.expiresAt === 'number') {
      if (Date.now() < parsed.expiresAt) {
        return { session: { tableId: parsed.tableId, expiresAt: parsed.expiresAt }, wasExpired: false };
      }
      localStorage.removeItem(QR_TABLE_STORAGE_KEY);
      sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
      return { session: null, wasExpired: true };
    }
  } catch {
    // ignore malformed storage
  }
  localStorage.removeItem(QR_TABLE_STORAGE_KEY);
  sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
  return { session: null, wasExpired: false };
}

export interface CoordinatesResult {
  coords: { lat: number; lng: number } | null;
  status: 'granted' | 'denied' | 'policy_blocked' | 'unavailable' | 'timeout' | 'unsupported' | 'insecure';
  errorDetail?: string;
}

function getPositionOnce(options: PositionOptions): Promise<{ pos?: GeolocationPosition; code?: number; message?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const guard = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ code: 3, message: 'Location request timed out.' });
      }
    }, (options.timeout ?? 7000) + 500);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(guard);
          resolve({ pos });
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(guard);
          resolve({ code: err.code, message: err.message });
        }
      },
      options
    );
  });
}

function watchPositionBriefly(timeoutMs: number): Promise<{ pos?: GeolocationPosition; code?: number; message?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    let watchId = 0;
    const done = (result: { pos?: GeolocationPosition; code?: number; message?: string }) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (watchId) navigator.geolocation.clearWatch(watchId);
      resolve(result);
    };
    const timer = window.setTimeout(() => done({ code: 3, message: 'Location request timed out.' }), timeoutMs);
    watchId = navigator.geolocation.watchPosition(
      (pos) => done({ pos }),
      (err) => done({ code: err.code, message: err.message }),
      { enableHighAccuracy: false, maximumAge: 120000, timeout: timeoutMs }
    );
  });
}

const GEO_CACHE_KEY = 'kalas:customer:geoCache:v1';
const GEO_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedCustomerCoords: { lat: number; lng: number; fetchedAt: number } | null = null;
let inFlightCoordsPromise: Promise<CoordinatesResult> | null = null;

function readFreshCachedCoords(): { lat: number; lng: number } | null {
  if (cachedCustomerCoords && Date.now() - cachedCustomerCoords.fetchedAt < GEO_CACHE_TTL_MS) {
    return { lat: cachedCustomerCoords.lat, lng: cachedCustomerCoords.lng };
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(GEO_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { lat?: number; lng?: number; fetchedAt?: number };
        if (
          typeof parsed.lat === 'number' &&
          typeof parsed.lng === 'number' &&
          typeof parsed.fetchedAt === 'number' &&
          Date.now() - parsed.fetchedAt < GEO_CACHE_TTL_MS
        ) {
          cachedCustomerCoords = { lat: parsed.lat, lng: parsed.lng, fetchedAt: parsed.fetchedAt };
          return { lat: parsed.lat, lng: parsed.lng };
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

function saveCachedCoords(lat: number, lng: number): { lat: number; lng: number } {
  cachedCustomerCoords = { lat, lng, fetchedAt: Date.now() };
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cachedCustomerCoords));
    } catch {
      // ignore storage errors
    }
  }
  return { lat, lng };
}

function hasFreshCachedCoordinates(): boolean {
  return Boolean(readFreshCachedCoords());
}

async function resolveCoordinatesNow(): Promise<CoordinatesResult> {
  // Query fast coarse/cached fix and high-accuracy fix in parallel; resolve as soon as either succeeds.
  const coarsePromise = getPositionOnce({ enableHighAccuracy: false, timeout: 2500, maximumAge: GEO_CACHE_TTL_MS });
  const precisePromise = getPositionOnce({ enableHighAccuracy: true, timeout: 3500, maximumAge: 120000 });

  const firstSuccess = await new Promise<{ pos?: GeolocationPosition } | null>((resolve) => {
    let remaining = 2;
    let settled = false;
    const check = (res: { pos?: GeolocationPosition; code?: number; message?: string }) => {
      if (settled) return;
      if (res.pos) {
        settled = true;
        resolve({ pos: res.pos });
        return;
      }
      remaining -= 1;
      if (remaining === 0) {
        settled = true;
        resolve(null);
      }
    };
    void coarsePromise.then(check);
    void precisePromise.then(check);
  });

  if (firstSuccess?.pos) {
    const coords = saveCachedCoords(firstSuccess.pos.coords.latitude, firstSuccess.pos.coords.longitude);
    return { coords, status: 'granted' };
  }

  const [coarseRes, preciseRes] = await Promise.all([coarsePromise, precisePromise]);
  if (preciseRes.code === 1 || coarseRes.code === 1) {
    const msg = preciseRes.code === 1 ? preciseRes.message : coarseRes.message;
    const isPolicy = /permissions policy|feature policy/i.test(msg ?? '');
    return { coords: null, status: isPolicy ? 'policy_blocked' : 'denied', errorDetail: msg };
  }

  const watched = await watchPositionBriefly(2000);
  if (watched.pos) {
    const coords = saveCachedCoords(watched.pos.coords.latitude, watched.pos.coords.longitude);
    return { coords, status: 'granted' };
  }

  return {
    coords: null,
    status: (watched.code ?? coarseRes.code ?? preciseRes.code) === 3 ? 'timeout' : 'unavailable',
    errorDetail: watched.message || coarseRes.message || preciseRes.message,
  };
}

async function getCurrentCoordinates(forceFresh = false): Promise<CoordinatesResult> {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return { coords: null, status: 'insecure' };
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { coords: null, status: 'unsupported' };
  }
  if (!forceFresh) {
    const fresh = readFreshCachedCoords();
    if (fresh) {
      return { coords: fresh, status: 'granted' };
    }
    if (inFlightCoordsPromise) {
      return inFlightCoordsPromise;
    }
  }

  const run = resolveCoordinatesNow().finally(() => {
    if (inFlightCoordsPromise === run) {
      inFlightCoordsPromise = null;
    }
  });
  inFlightCoordsPromise = run;
  return run;
}

export default function App() {
  const { api, user, loading, accessToken, logout } = useAuth();
  const { pushToast } = useToast();
  useCustomerTheme();
  const [section, setSection] = usePanelRoute(ROUTES, 'home');
  const [menuInitialTab, setMenuInitialTab] = useState<MenuTab>('all');

  const initialCacheRef = useRef<{
    website: PublicWebsiteDto | null;
    dining: StoredDiningSession | null;
    tables: { sections: FloorSectionDto[]; tables: PublicTableAvailabilityDto[] } | null;
  } | null>(null);
  if (initialCacheRef.current === null) {
    const dining = readStoredDiningSession();
    const website = readCachedWebsite(getRequestedWebsiteSlug() || dining?.restaurant?.slug);
    const slug = website?.slug || dining?.restaurant?.slug;
    const branchId = website?.branchId || dining?.restaurant?.branchId;
    const tables = readCachedTables(slug, branchId);
    if (website?.website) {
      applyWebsiteTheme(website.website);
    } else if (dining?.restaurant?.website) {
      applyWebsiteTheme(dining.restaurant.website);
    }
    initialCacheRef.current = { website, dining, tables };
  }
  const bootWebsite = initialCacheRef.current.website;
  const bootDining = initialCacheRef.current.dining;
  const bootTables = initialCacheRef.current.tables;

  const [dietFilter, setDietFilter] = useState<DietFilter>(() => bootDining?.dietFilter ?? 'VEG');

  const [selectedRestaurant, setSelectedRestaurant] = useState<PublicRestaurantDto | null>(() => {
    if (bootDining?.restaurant) return bootDining.restaurant;
    if (!bootWebsite) return null;
    return {
      tenantId: bootWebsite.tenantId,
      tenantName: bootWebsite.tenantName,
      slug: bootWebsite.slug,
      branchId: bootWebsite.branchId,
      branchName: bootWebsite.branchName,
      address: bootWebsite.address,
      businessHours: bootWebsite.businessHours,
      phone: bootWebsite.phone,
      currency: bootWebsite.currency,
      deliveryEnabled: bootWebsite.deliveryEnabled,
      pickupEnabled: bootWebsite.pickupEnabled,
      website: bootWebsite.website,
    };
  });
  const [sections, setSections] = useState<FloorSectionDto[]>(() => bootTables?.sections ?? []);
  const [publicTables, setPublicTables] = useState<PublicTableAvailabilityDto[]>(() => bootTables?.tables ?? []);
  const [categories, setCategories] = useState<MenuCategoryDto[]>(() => bootWebsite?.categories ?? []);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>(() => bootWebsite?.items ?? []);
  const [menuLoading, setMenuLoading] = useState(false);

  const [cart, setCart] = useState<CartEntry[]>(() => bootDining?.cart ?? []);
  const [orderType, setOrderType] = useState<OrderType>(() =>
    bootDining?.mode === 'TAKEAWAY' ? 'TAKEAWAY' : 'DINE_IN'
  );
  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [qrTableNumber, setQrTableNumber] = useState('');
  const [qrSectionName, setQrSectionName] = useState('');
  const [qrBound, setQrBound] = useState(false);
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrExpired, setQrExpired] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [pendingQrTableId, setPendingQrTableId] = useState<string>('');
  const [qrResolving, setQrResolving] = useState(() => {
    if (readQrTableIdFromLocation()) return true;
    return Boolean(readStoredQrSession().session);
  });
  const [bookedTable, setBookedTable] = useState<{ tableNumber: string; reservationTime: string; guestCount: number } | null>(
    () => bootDining?.bookedTable ?? null
  );
  const [reservePrefillDate, setReservePrefillDate] = useState<string | undefined>(undefined);
  const [reservePrefillGuests, setReservePrefillGuests] = useState<number | undefined>(undefined);
  const [couponCode, setCouponCode] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [quote, setQuote] = useState<CartQuoteResponse | null>(null);

  const [sessionOrders, setSessionOrders] = useState<OrderDto[]>(() => bootDining?.sessionOrders ?? []);
  const [activeWaiterCall, setActiveWaiterCall] = useState<WaiterCallDto | null>(null);
  const [activeBillRequest, setActiveBillRequest] = useState<WaiterCallDto | null>(null);
  const [waiterCalledAt, setWaiterCalledAt] = useState<number | null>(() => bootDining?.waiterCalledAt ?? null);
  const [billRequestedAt, setBillRequestedAt] = useState<number | null>(() => bootDining?.billRequestedAt ?? null);
  const [trackedKitchenStatus, setTrackedKitchenStatus] = useState<string | null>(null);
  const [kitchenStatusByOrderId, setKitchenStatusByOrderId] = useState<Record<string, string>>({});
  const [modalItem, setModalItem] = useState<MenuItemDto | null>(null);
  const [takeAwayMode, setTakeAwayMode] = useState(() => bootDining?.mode === 'TAKEAWAY');
  const [takeAwayLoading, setTakeAwayLoading] = useState(false);
  const [takeAwayBranches, setTakeAwayBranches] = useState<PublicRestaurantDto[]>([]);
  const [websiteData, setWebsiteData] = useState<PublicWebsiteDto | null>(() => bootWebsite);
  const [websiteLoading, setWebsiteLoading] = useState(false);
  const [websiteError, setWebsiteError] = useState<string | null>(null);
  const [qrScannerPromptOpen, setQrScannerPromptOpen] = useState(false);
  const [loyalty, setLoyalty] = useState<CustomerProfileDto | null>(null);
  const [sessionHydrated, setSessionHydrated] = useState(false);

  const trackedOrder = sessionOrders[sessionOrders.length - 1] ?? null;

  const clearQrSessionState = useCallback(async (markExpired: boolean) => {
    localStorage.removeItem(QR_TABLE_STORAGE_KEY);
    sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
    clearStoredDiningSession();
    setQrBound(false);
    setTakeAwayMode(false);
    setTakeAwayBranches([]);
    setSessionOrders([]);
    setActiveWaiterCall(null);
    setActiveBillRequest(null);
    setWaiterCalledAt(null);
    setBillRequestedAt(null);
    setTrackedKitchenStatus(null);
    setKitchenStatusByOrderId({});
    setQrExpiresAt(null);
    setSelectedRestaurant(null);
    setSections([]);
    setPublicTables([]);
    setCategories([]);
    setMenuItems([]);
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setQrTableNumber('');
    setQrSectionName('');
    setBookedTable(null);
    setCouponCode('');
    setRedeemPoints(0);
    setCart([]);
    setQuote(null);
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

  const syncTableSession = useCallback(async (tId: string, explicitOrderIds?: string[]) => {
    if (!tId) return;
    try {
      const stored = readStoredDiningSession();
      const ids = Array.from(
        new Set([
          ...(explicitOrderIds ?? []),
          ...(stored?.tableId === tId ? stored.trackedOrderIds : []),
        ])
      ).filter(Boolean);
      const qs = ids.length > 0 ? `?orderIds=${encodeURIComponent(ids.join(','))}` : '';
      const sessionData = await api.get<PublicTableSessionDto>(
        `/api/v1/public/table-qr/${encodeURIComponent(tId)}/session${qs}`
      );
      const serverWaiterAt = sessionData.activeWaiterCall?.createdAt
        ? Date.parse(sessionData.activeWaiterCall.createdAt)
        : NaN;
      const serverBillAt = sessionData.activeBillRequest?.createdAt
        ? Date.parse(sessionData.activeBillRequest.createdAt)
        : NaN;
      if (sessionData.activeOrders && sessionData.activeOrders.length > 0) {
        setSessionOrders(sessionData.activeOrders);
        setActiveWaiterCall(sessionData.activeWaiterCall ?? null);
        setActiveBillRequest(sessionData.activeBillRequest ?? null);
        if (!Number.isNaN(serverWaiterAt)) {
          setWaiterCalledAt((prev) => prev ?? serverWaiterAt);
        }
        if (
          sessionData.activeBillRequest ||
          sessionData.activeOrders.some((o) => o.status === 'BILL_REQUESTED')
        ) {
          setBillRequestedAt((prev) => prev ?? (!Number.isNaN(serverBillAt) ? serverBillAt : Date.now()));
        }
      } else if (sessionData.billGenerated) {
        setSessionOrders((prev) => {
          if (prev.length > 0) {
            pushToast('Your bill has been generated by the cashier.', 'info');
          }
          return [];
        });
        setActiveWaiterCall(null);
        setActiveBillRequest(null);
        setWaiterCalledAt(null);
        setBillRequestedAt(null);
        setCart([]);
        setQuote(null);
      } else {
        setSessionOrders([]);
        setActiveWaiterCall(sessionData.activeWaiterCall ?? null);
        setActiveBillRequest(sessionData.activeBillRequest ?? null);
        if (!Number.isNaN(serverWaiterAt)) {
          setWaiterCalledAt((prev) => prev ?? serverWaiterAt);
        }
        if (!Number.isNaN(serverBillAt)) {
          setBillRequestedAt((prev) => prev ?? serverBillAt);
        }
      }
    } catch {
      // keep existing local state on transient offline poll
    }
  }, [api, pushToast]);

  const loadPublicWebsite = useCallback(async (silent = false, explicitSlug?: string) => {
    if (!silent) {
      setWebsiteLoading(true);
      setWebsiteError(null);
    }
    try {
      const slug = explicitSlug?.trim() || getRequestedWebsiteSlug();
      const query = slug ? `?slug=${encodeURIComponent(slug)}` : '';
      const data = await api.get<PublicWebsiteDto>(`/api/v1/public/website${query}`);
      const apiBase = api.getBaseUrl().replace(/\/+$/, '');
      const normalizedItems = (data.items || []).map((m) => ({
        ...m,
        imageUrl: m.imageUrl && m.imageUrl.startsWith('/') ? `${apiBase}${m.imageUrl}` : m.imageUrl,
      }));
      const nextWebsiteData = { ...data, items: normalizedItems };
      setWebsiteData(nextWebsiteData);
      writeCachedWebsite(slug, nextWebsiteData);
      const nextRestaurant: PublicRestaurantDto = {
        tenantId: data.tenantId,
        tenantName: data.tenantName,
        slug: data.slug,
        branchId: data.branchId,
        branchName: data.branchName,
        address: data.address,
        businessHours: data.businessHours,
        phone: data.phone,
        currency: data.currency,
        deliveryEnabled: data.deliveryEnabled,
        pickupEnabled: data.pickupEnabled,
        website: data.website,
      };
      setSelectedRestaurant((prev) => (!prev || (!qrBound && !takeAwayMode) ? nextRestaurant : prev));
      setCategories(data.categories || []);
      setMenuItems(normalizedItems);
    } catch (err) {
      if (!silent) {
        setWebsiteError(err instanceof Error ? err.message : 'Unable to load restaurant website');
      }
    } finally {
      if (!silent) {
        setWebsiteLoading(false);
      }
    }
  }, [api, qrBound, takeAwayMode]);

  const bindTableFromQr = useCallback(async (
    tableId: string,
    existingExpiresAt?: number | null,
    preserveRoute = false,
    preserveCart = false
  ) => {
    if (!tableId) return;
    setQrResolving(true);
    setQrError(null);
    setQrExpired(false);
    setQrScannerPromptOpen(false);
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
        phone: resolved.phone,
        currency: resolved.currency,
        deliveryEnabled: resolved.deliveryEnabled,
        pickupEnabled: resolved.pickupEnabled,
        website: resolved.website ?? null,
      };
      const ttlMs = (resolved.qrSessionTtlMinutes ?? 120) * 60 * 1000 || DEFAULT_QR_SESSION_TTL_MS;
      const nextExpiresAt = existingExpiresAt && existingExpiresAt > Date.now()
        ? existingExpiresAt
        : Date.now() + ttlMs;

      const storedDining = readStoredDiningSession();
      const sameTableDining =
        storedDining && storedDining.mode === 'DINE_IN' && storedDining.tableId === resolved.tableId
          ? storedDining
          : null;

      if (sameTableDining) {
        if (!preserveCart) setCart(sameTableDining.cart);
        if (sameTableDining.dietFilter) setDietFilter(sameTableDining.dietFilter);
        setWaiterCalledAt(sameTableDining.waiterCalledAt ?? null);
        setBillRequestedAt(sameTableDining.billRequestedAt ?? null);
      } else if (!preserveCart) {
        setCart([]);
        setWaiterCalledAt(null);
        setBillRequestedAt(null);
      }

      setSelectedRestaurant(restaurant);
      setSelectedTableId(resolved.tableId);
      setSelectedChairNumbers([]);
      setQrTableNumber(resolved.tableNumber);
      setQrSectionName(resolved.sectionName || '');
      setTakeAwayMode(false);
      setTakeAwayBranches([]);
      setOrderType('DINE_IN');
      setQrBound(true);
      setQrExpiresAt(nextExpiresAt);
      setPendingQrTableId('');
      const qrPayload = JSON.stringify({ tableId: resolved.tableId, expiresAt: nextExpiresAt } satisfies StoredQrSession);
      localStorage.setItem(QR_TABLE_STORAGE_KEY, qrPayload);
      sessionStorage.setItem(QR_TABLE_STORAGE_KEY, qrPayload);

      await syncTableSession(resolved.tableId, sameTableDining?.trackedOrderIds);
      void loadPublicWebsite(true, resolved.slug);

      const currentSlug = typeof window !== 'undefined'
        ? window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0]
        : '';
      const validSlug = ROUTES.includes(currentSlug as CustomerRoute) ? (currentSlug as CustomerRoute) : null;
      // Direct QR scan via phone camera / Google Lens opens Menu immediately; refresh preserves current route
      const targetRoute: CustomerRoute = preserveRoute && validSlug ? validSlug : 'menu';
      setSection(targetRoute);
      if (!preserveRoute) {
        pushToast(
          `Welcome to ${resolved.tenantName} (${resolved.branchName}) — Table ${resolved.tableNumber}${resolved.sectionName ? `, ${resolved.sectionName}` : ''}.`,
          'success'
        );
      }
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `/${targetRoute}`);
      }
      setSessionHydrated(true);
    } catch (err) {
      setQrBound(false);
      setQrExpiresAt(null);
      if (!preserveCart) {
        setSelectedRestaurant(null);
      }
      setSelectedTableId('');
      setQrTableNumber('');
      setQrSectionName('');
      localStorage.removeItem(QR_TABLE_STORAGE_KEY);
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
      setSessionHydrated(true);
      throw err;
    } finally {
      setQrResolving(false);
    }
  }, [api, pushToast, setSection, syncTableSession]);

  useEffect(() => {
    const fromUrl = readQrTableIdFromLocation();
    if (fromUrl) {
      void bindTableFromQr(fromUrl, null, false, false).catch(() => undefined);
      return;
    }
    const { session, wasExpired } = readStoredQrSession();
    if (session && !qrBound) {
      void bindTableFromQr(session.tableId, session.expiresAt, true, false).catch(() => undefined);
      return;
    }
    if (wasExpired) {
      setQrResolving(false);
      setSessionHydrated(true);
      void clearQrSessionState(true);
      return;
    }

    const storedDining = readStoredDiningSession();
    if (storedDining?.mode === 'TAKEAWAY' && storedDining.restaurant) {
      setSelectedRestaurant(storedDining.restaurant);
      setOrderType('TAKEAWAY');
      setTakeAwayMode(true);
      setCart(storedDining.cart);
      if (storedDining.dietFilter) setDietFilter(storedDining.dietFilter);
      void loadRestaurantMenu(storedDining.restaurant);
      void loadPublicWebsite(true);
      if (storedDining.trackedOrderIds.length > 0) {
        void Promise.all(
          storedDining.trackedOrderIds.map((id) =>
            api
              .get<OrderDto & { kitchenStatus?: string | null }>(`/api/v1/public/orders/${encodeURIComponent(id)}/status`)
              .catch(() => null)
          )
        ).then((results) => {
          const alive = results.filter(
            (o): o is OrderDto & { kitchenStatus?: string | null } =>
              o !== null && !['CANCELLED', 'SERVED'].includes(o.status)
          );
          if (alive.length > 0) {
            setSessionOrders(alive);
            setTrackedKitchenStatus(alive[alive.length - 1]?.kitchenStatus ?? null);
          }
        });
      }
      setQrResolving(false);
      setSessionHydrated(true);
      return;
    }

    if (storedDining?.mode === 'WEBSITE') {
      if (storedDining.cart.length > 0) setCart(storedDining.cart);
      if (storedDining.dietFilter) setDietFilter(storedDining.dietFilter);
      if (storedDining.bookedTable) setBookedTable(storedDining.bookedTable);
    }
    void loadPublicWebsite(Boolean(bootWebsite));
    setQrResolving(false);
    setSessionHydrated(true);
    // Only auto-bind once from URL/storage when landing; scanner calls bind directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!qrBound || !qrExpiresAt) return;
    const remainingMs = qrExpiresAt - Date.now();
    if (remainingMs <= 0) {
      void clearQrSessionState(true);
      pushToast('Your 2-hour table QR session expired. Please scan the table QR again.', 'error');
      return;
    }
    const timeoutId = window.setTimeout(() => {
      void clearQrSessionState(true);
      pushToast('Your 2-hour table QR session expired. Please scan the table QR again.', 'error');
    }, remainingMs);
    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [clearQrSessionState, pushToast, qrBound, qrExpiresAt]);

  const loadRestaurantTables = useCallback(async (rest: PublicRestaurantDto) => {
    try {
      const tblData = await api.get<{
        sections: FloorSectionDto[];
        tables: PublicTableAvailabilityDto[];
      }>(`/api/v1/public/restaurants/${rest.slug}/tables?branchId=${rest.branchId}`);
      const secs = tblData.sections ?? [];
      const tbls = tblData.tables ?? [];
      setSections(secs);
      setPublicTables(tbls);
      writeCachedTables(rest.slug, rest.branchId, secs, tbls);
    } catch {
      // keep existing tables view silent on transient poll
    }
  }, [api]);

  useEffect(() => {
    if (section === 'tables' && selectedRestaurant) {
      void loadRestaurantTables(selectedRestaurant);
    }
  }, [section, selectedRestaurant, loadRestaurantTables]);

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
    localStorage.removeItem(QR_TABLE_STORAGE_KEY);
    sessionStorage.removeItem(QR_TABLE_STORAGE_KEY);
    setQrBound(false);
    setQrExpiresAt(null);
    setQrExpired(false);
    setQrError(null);
    setPendingQrTableId('');
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setQrTableNumber('');
    setQrSectionName('');
    setCart([]);
    setQuote(null);
    setSessionOrders([]);
    setActiveWaiterCall(null);
    setActiveBillRequest(null);
    setWaiterCalledAt(null);
    setBillRequestedAt(null);
    setTrackedKitchenStatus(null);
    setKitchenStatusByOrderId({});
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

  useEffect(() => {
    if (!sessionHydrated) return;
    if (qrBound && selectedTableId) {
      writeStoredDiningSession({
        mode: 'DINE_IN',
        tableId: selectedTableId,
        restaurant: selectedRestaurant,
        cart,
        trackedOrderIds: sessionOrders.map((o) => o.id),
        sessionOrders,
        bookedTable,
        waiterCalledAt,
        billRequestedAt,
        dietFilter,
      });
    } else if (takeAwayMode && selectedRestaurant) {
      writeStoredDiningSession({
        mode: 'TAKEAWAY',
        restaurant: selectedRestaurant,
        cart,
        trackedOrderIds: sessionOrders.map((o) => o.id),
        sessionOrders,
        bookedTable,
        dietFilter,
      });
    } else if (selectedRestaurant) {
      writeStoredDiningSession({
        mode: 'WEBSITE',
        restaurant: selectedRestaurant,
        cart,
        trackedOrderIds: sessionOrders.map((o) => o.id),
        sessionOrders,
        bookedTable,
        dietFilter,
      });
    }
  }, [
    billRequestedAt,
    bookedTable,
    cart,
    dietFilter,
    qrBound,
    selectedRestaurant,
    selectedTableId,
    sessionHydrated,
    sessionOrders,
    takeAwayMode,
    waiterCalledAt,
  ]);

  const refreshTakeAwayOrders = useCallback(async (orderIds: string[]) => {
    const uniqueIds = Array.from(new Set(orderIds)).filter(Boolean);
    if (uniqueIds.length === 0) return;
    try {
      const results = await Promise.all(
        uniqueIds.map((id) =>
          api
            .get<OrderDto & { kitchenStatus?: string | null }>(`/api/v1/public/orders/${encodeURIComponent(id)}/status`)
            .catch(() => null)
        )
      );
      const valid = results.filter((o): o is OrderDto & { kitchenStatus?: string | null } => o !== null);
      const alive = valid.filter((o) => !['CANCELLED', 'SERVED'].includes(o.status));
      setSessionOrders(alive);
      const nextStatusMap: Record<string, string> = {};
      for (const ord of alive) {
        if (ord.kitchenStatus) {
          nextStatusMap[ord.id] = ord.kitchenStatus;
        }
      }
      setKitchenStatusByOrderId(nextStatusMap);
      setTrackedKitchenStatus(alive[alive.length - 1]?.kitchenStatus ?? null);
    } catch {
      // ignore transient failures
    }
  }, [api]);

  const { connected: socketConnected } = useRealtimeCustomer({
    baseUrl: api.getBaseUrl(),
    accessToken,
    tenantId: websiteData?.tenantId ?? selectedRestaurant?.tenantId ?? null,
    tableId: qrBound && selectedTableId ? selectedTableId : null,
    orderIds: sessionOrders.map((o) => o.id),
    onEvent: (msg) => {
      if (msg.eventType === 'WEBSITE_UPDATED' || msg.eventType === 'MENU_UPDATED') {
        void loadPublicWebsite(true);
        return;
      }
      if (qrBound && selectedTableId) {
        void syncTableSession(selectedTableId, sessionOrders.map((o) => o.id));
        return;
      }
      const orderIds = sessionOrders.map((o) => o.id);
      const evtOrderId = typeof msg.payload?.orderId === 'string' ? msg.payload.orderId : '';
      if (evtOrderId && !orderIds.includes(evtOrderId)) {
        orderIds.push(evtOrderId);
      }
      if (orderIds.length > 0) {
        void refreshTakeAwayOrders(orderIds);
      }
    },
  });

  useEffect(() => {
    applyWebsiteTheme(websiteData?.website ?? selectedRestaurant?.website);
  }, [websiteData?.website, selectedRestaurant?.website]);

  const lastWebsiteSyncRef = useRef(0);
  useEffect(() => {
    const syncOnFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const nowMs = Date.now();
      if (nowMs - lastWebsiteSyncRef.current < 2000) return;
      lastWebsiteSyncRef.current = nowMs;
      void loadPublicWebsite(true);
    };
    window.addEventListener('focus', syncOnFocus);
    document.addEventListener('visibilitychange', syncOnFocus);
    return () => {
      window.removeEventListener('focus', syncOnFocus);
      document.removeEventListener('visibilitychange', syncOnFocus);
    };
  }, [loadPublicWebsite]);

  const prevSocketConnectedRef = useRef(false);
  useEffect(() => {
    if (socketConnected && !prevSocketConnectedRef.current && sessionHydrated) {
      if (qrBound && selectedTableId) {
        void syncTableSession(selectedTableId, sessionOrders.map((o) => o.id));
      } else if (takeAwayMode && sessionOrders.length > 0) {
        void refreshTakeAwayOrders(sessionOrders.map((o) => o.id));
      }
    }
    prevSocketConnectedRef.current = socketConnected;
  }, [
    qrBound,
    refreshTakeAwayOrders,
    selectedTableId,
    sessionHydrated,
    sessionOrders,
    socketConnected,
    syncTableSession,
    takeAwayMode,
  ]);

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
        const openOrds = ords.filter((o) => !['BILLED', 'PAID', 'CANCELLED', 'DRAFT', 'HOLD'].includes(o.status));
        if (openOrds.length > 0) {
          setSessionOrders((prev) => (prev.length > 0 ? prev : openOrds));
        }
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

  // Initial Take Away load when navigating onto tracking before first socket push
  useEffect(() => {
    if (section !== 'tracking' || !trackedOrder?.id || trackedOrder.orderType !== 'TAKEAWAY') return;
    void refreshTakeAwayOrders(sessionOrders.map((o) => o.id));
  }, [refreshTakeAwayOrders, section, trackedOrder?.id, trackedOrder?.orderType]);

  useEffect(() => {
    if (!selectedRestaurant || cart.length === 0) {
      setQuote(null);
      return;
    }
    if (section !== 'cart' && section !== 'checkout') {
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
    }, 250);
    return () => window.clearTimeout(timer);
  }, [api, cart, couponCode, orderType, pushToast, redeemPoints, section, selectedRestaurant, user]);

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
      const loc = await getCurrentCoordinates();
      if (!loc.coords) {
        const msg =
          loc.status === 'insecure'
            ? 'Location access requires HTTPS or localhost. Open this site over HTTPS to place an order.'
            : loc.status === 'policy_blocked'
              ? 'Location access is blocked by site Permissions-Policy headers. Redeploy or reload after updating headers.'
              : loc.status === 'denied'
                ? 'Please allow Location access in your browser popup (or site settings) to place an order near the restaurant.'
                : loc.status === 'unsupported'
                  ? 'Location is not supported in this browser.'
                  : loc.errorDetail
                    ? `Unable to fetch your location (${loc.errorDetail}). Turn on device GPS / location services and try again.`
                    : 'Unable to fetch your location. Turn on GPS / location services and try again.';
        throw new Error(msg);
      }
      const coords = loc.coords;

      if (isTakeAway) {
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
        setSessionOrders((prev) => [...prev.filter((o) => o.id !== order.id), order]);
        setTrackedKitchenStatus(null);
        setSection('tracking');
        pushToast('Go to counter to confirm the order', 'success');
        void loadCustomerAccountData();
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
      const order = await api.post<OrderDto>(
        endpoint,
        { ...basePayload, lat: coords.lat, lng: coords.lng },
        idempotencyKey
      );
      setCart([]);
      // Keep QR-bound table so Call Waiter still routes to the same seat.
      if (!qrBound) {
        setSelectedTableId('');
        setSelectedChairNumbers([]);
        setQrTableNumber('');
      }
      setSessionOrders((prev) => [...prev.filter((o) => o.id !== order.id), order]);
      setTrackedKitchenStatus(null);
      setSection('tracking');
      pushToast(
        order.status === 'PENDING_WAITER'
          ? `Order ${order.orderNumber} sent — waiting for waiter confirmation before kitchen.`
          : `Order ${order.orderNumber} placed!`,
        'success'
      );
      void Promise.all([loadCustomerAccountData(), loadRestaurantTables(selectedRestaurant)]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
      throw err;
    }
  };

  const selectedTableObj = publicTables.find((t) => t.id === selectedTableId) ?? null;
  const tableNumberLabel = selectedTableObj?.tableNumber || qrTableNumber;
  const tableSectionLabel = selectedTableObj?.sectionName || qrSectionName;
  const formattedTableLabel = tableNumberLabel
    ? /^table\b/i.test(tableNumberLabel.trim())
      ? tableNumberLabel.trim()
      : `Table ${tableNumberLabel.trim()}`
    : '';
  const selectedSeatLabel = selectedTableId && formattedTableLabel
    ? selectedChairNumbers.length > 0
      ? `${formattedTableLabel} (${selectedChairNumbers.map((c) => `C${c}`).join(', ')})`
      : formattedTableLabel
    : '';

  if (loading || qrResolving) return <PanelLoader title="Kalas Dining" subtitle="Loading restaurant experience..." />;

  if (qrExpired || qrError || qrScannerPromptOpen || takeAwayBranches.length > 1) {
    return (
      <TableQrScanPage
        resolving={qrResolving}
        expired={qrExpired}
        errorMessage={qrError}
        takeAwayLoading={takeAwayLoading}
        takeAwayRestaurants={takeAwayBranches}
        onChooseTakeAway={() => {
          setQrScannerPromptOpen(false);
          void startTakeAwayFlow();
        }}
        onSelectTakeAwayRestaurant={enterTakeAwayRestaurant}
        onCancelTakeAwaySelection={() => setTakeAwayBranches([])}
        onScanTableId={(tableId) => {
          void bindTableFromQr(tableId, null, section === 'checkout' || section === 'cart', cart.length > 0).catch(() => undefined);
        }}
        onRetry={
          pendingQrTableId
            ? () => {
                void bindTableFromQr(pendingQrTableId, null, false, cart.length > 0).catch(() => undefined);
              }
            : () => {
                setQrError(null);
                setQrExpired(false);
                setQrScannerPromptOpen(false);
                void loadPublicWebsite();
              }
        }
      />
    );
  }

  const cartCount = cart.reduce((a, b) => a + b.quantity, 0);
  const cartSubtotalMinor = cart.reduce((a, b) => a + b.unitPriceMinor * b.quantity, 0);

  if (section === 'home') {
    return (
      <>
        <HotelWebsitePage
          websiteData={websiteData}
          loading={websiteLoading}
          errorMessage={websiteError}
          apiBaseUrl={api.getBaseUrl()}
          cart={cart}
          cartCount={cartCount}
          cartSubtotalMinor={cartSubtotalMinor}
          dietFilter={dietFilter}
          onChangeDietFilter={setDietFilter}
          qrBound={qrBound}
          seatLabel={selectedSeatLabel || undefined}
          tableSectionName={tableSectionLabel || undefined}
          activeWaiterCall={activeWaiterCall}
          waiterCalledAt={waiterCalledAt}
          onOpenFullMenu={() => {
            setMenuInitialTab('all');
            setSection('menu');
          }}
          onOpenSpecials={() => {
            setMenuInitialTab('specials');
            setSection('menu');
          }}
          onOpenPlate={() => setSection('cart')}
          onCallWaiter={async () => {
            if (!selectedRestaurant) {
              pushToast('Select a restaurant before calling a waiter.', 'error');
              return;
            }
            if (!selectedTableId) {
              setQrScannerPromptOpen(true);
              pushToast('Scan your table QR code so the waiter knows your table.', 'info');
              return;
            }
            try {
              const endpoint = user ? '/api/v1/customer/waiter-calls' : '/api/v1/customer/waiter-calls/guest';
              const callLabel = tableNumberLabel ? `Table ${tableNumberLabel}` : selectedSeatLabel || 'A table';
              const call = await api.post<WaiterCallDto>(endpoint, {
                tenantId: selectedRestaurant.tenantId,
                branchId: selectedRestaurant.branchId,
                tableId: selectedTableId,
                chairNumbers: selectedChairNumbers,
                customerName: user?.fullName ?? 'Guest',
                reason: 'ASSISTANCE',
                note: `${callLabel} is calling you`,
              });
              setActiveWaiterCall(call);
              setWaiterCalledAt(Date.now());
              pushToast(`Waiter notified: ${callLabel} is calling you.`, 'success');
            } catch (err) {
              pushToast(err instanceof Error ? err.message : 'Could not call waiter', 'error');
              throw err;
            }
          }}
          onOpenTables={(initialDate, initialGuests) => {
            setBookedTable(null);
            setReservePrefillDate(initialDate);
            setReservePrefillGuests(initialGuests);
            if (selectedRestaurant) void loadRestaurantTables(selectedRestaurant);
            setSection('tables');
          }}
          onOpenCheckout={() => setSection('checkout')}
          onAddToPlate={addToCart}
          onDecrementItem={decrementCartItem}
          onScanTableQr={() => setQrScannerPromptOpen(true)}
          onChooseTakeAway={() => void startTakeAwayFlow()}
          sessionOrders={sessionOrders}
          trackedKitchenStatus={trackedKitchenStatus}
          onOpenTracking={() => setSection('tracking')}
          onRetry={() => void loadPublicWebsite()}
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
      const createdCall = await api.post<WaiterCallDto>(endpoint, {
        tenantId: selectedRestaurant.tenantId,
        branchId: selectedRestaurant.branchId,
        tableId: tId,
        chairNumbers: targetOrder?.chairNumbers ?? selectedChairNumbers,
        orderId: targetOrder?.id ?? trackedOrder?.id ?? null,
        customerName: user?.fullName ?? 'Guest',
        reason: 'BILL_REQUEST',
        note: `${callLabel} requested the bill`,
      });
      setActiveBillRequest(createdCall);
      setBillRequestedAt(Date.now());
      setSessionOrders((prev) =>
        prev.map((o) =>
          o.tableId === tId && !['BILLED', 'PAID', 'CANCELLED'].includes(o.status)
            ? { ...o, status: 'BILL_REQUESTED' }
            : o
        )
      );
      pushToast(`Bill requested for ${callLabel}. Waiter & Cashier notified!`, 'success');
      if (user) {
        await loadCustomerAccountData();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && tId) {
        await syncTableSession(tId, sessionOrders.map((o) => o.id));
      }
      pushToast(err instanceof Error ? err.message : 'Could not request bill', 'error');
      throw err;
    }
  };

  if (section === 'menu') {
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
              clearStoredDiningSession();
              setTakeAwayMode(false);
              setSelectedRestaurant(null);
              setCart([]);
              setSessionOrders([]);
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

  if (section === 'tables') {
    return (
      <TablesBookingPage
        user={user}
        selectedRestaurant={selectedRestaurant}
        website={websiteData?.website}
        sections={sections}
        tables={publicTables}
        cartCount={cartCount}
        bookedTable={bookedTable}
        initialDate={reservePrefillDate}
        initialGuests={reservePrefillGuests}
        onRefresh={() => (selectedRestaurant ? loadRestaurantTables(selectedRestaurant) : Promise.resolve())}
        onOpenMenu={() => setSection('menu')}
        onOpenCart={() => setSection('cart')}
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
        onGoDiscover={() => setSection(takeAwayMode ? 'menu' : 'home')}
      />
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
          qrBound={qrBound}
          pickupEnabled={selectedRestaurant?.pickupEnabled !== false}
          selectedSeatLabel={selectedSeatLabel}
          cartEmpty={cart.length === 0}
          cartCount={cartCount}
          quote={quote}
          onBindTableFromCheckoutQr={async (tableId) => {
            await bindTableFromQr(tableId, null, true, true);
          }}
          onSwitchOrderType={(nextType) => {
            setOrderType(nextType);
            setTakeAwayMode(nextType === 'TAKEAWAY');
          }}
          hasGrantedLocation={hasFreshCachedCoordinates()}
          onWarmLocation={() => getCurrentCoordinates(false)}
          onRequestLocation={() => getCurrentCoordinates(true)}
          onPlaceOrder={placeOrder}
        />
      )}
      {section === 'tracking' && (
        <OrderTrackingPage
          orders={sessionOrders}
          trackedOrder={trackedOrder}
          activeWaiterCall={activeWaiterCall}
          activeBillRequest={activeBillRequest}
          billRequested={Boolean(activeBillRequest || sessionOrders.some((o) => o.status === 'BILL_REQUESTED'))}
          billRequestedAt={billRequestedAt}
          kitchenStatus={trackedKitchenStatus}
          kitchenStatusByOrderId={kitchenStatusByOrderId}
          onRequestBill={(o) => requestBill(o)}
          onBrowseMenu={() => setSection('menu')}
        />
      )}
    </CustomerShell>
  );
}
