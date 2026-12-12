import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Clock,
  CreditCard,
  History,
  MapPin,
  MessageSquare,
  ShoppingBag,
  Store,
  User,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react';
import { AppShell, LoginView, Modal, useAuth, usePanelRoute, useToast } from './core/ui';
import { createIdempotencyKey } from './core/permissions';
import { VariationAddonModal, getChannelBasePriceMinor, type CustomerSelectedLine } from './VariationAddonModal';
import { CustomerAuthGate } from './components/CustomerAuthGate';
import type {
  BranchDto,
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
import { DiscoverPage } from './pages/DiscoverPage';
import { RestaurantProfilePage } from './pages/RestaurantProfilePage';
import { TablesBookingPage } from './pages/TablesBookingPage';
import { MenuPage } from './pages/MenuPage';
import { CartPage, type CartEntry } from './pages/CartPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { OrderHistoryPage } from './pages/OrderHistoryPage';
import { LoyaltyPage } from './pages/LoyaltyPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { PreferencesPage } from './pages/PreferencesPage';

const ROUTES = [
  'discover',
  'profile',
  'tables',
  'menu',
  'cart',
  'checkout',
  'tracking',
  'history',
  'loyalty',
  'feedback',
  'preferences',
] as const;

type CustomerRoute = (typeof ROUTES)[number];

const NAV: { id: CustomerRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'discover', label: 'Restaurant Discovery', icon: <Store size={16} /> },
  { id: 'profile', label: 'Restaurant Profile', icon: <MapPin size={16} /> },
  { id: 'tables', label: 'Tables & Booking', icon: <Utensils size={16} /> },
  { id: 'menu', label: 'Menu', icon: <UtensilsCrossed size={16} /> },
  { id: 'cart', label: 'Cart', icon: <ShoppingBag size={16} /> },
  { id: 'checkout', label: 'Checkout', icon: <CreditCard size={16} /> },
  { id: 'tracking', label: 'Order Tracking', icon: <Clock size={16} /> },
  { id: 'history', label: 'Order History', icon: <History size={16} /> },
  { id: 'loyalty', label: 'Loyalty & Offers', icon: <Award size={16} /> },
  { id: 'feedback', label: 'Feedback', icon: <MessageSquare size={16} /> },
  { id: 'preferences', label: 'Profile & Preferences', icon: <User size={16} /> },
];

export default function App() {
  const { api, user, loading, registerCustomer, logout } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'discover');
  const [guestMode, setGuestMode] = useState(false);

  const [restaurants, setRestaurants] = useState<PublicRestaurantDto[]>([]);
  const [selectedRestaurant, setSelectedRestaurant] = useState<PublicRestaurantDto | null>(null);
  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [sections, setSections] = useState<FloorSectionDto[]>([]);
  const [publicTables, setPublicTables] = useState<PublicTableAvailabilityDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItemDto | null>(null);
  const [orderType, setOrderType] = useState<OrderType>('ONLINE_PICKUP');
  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [bookedTable, setBookedTable] = useState<{ tableNumber: string; reservationTime: string; guestCount: number } | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [quote, setQuote] = useState<CartQuoteResponse | null>(null);

  const [trackedOrder, setTrackedOrder] = useState<OrderDto | null>(null);
  const [myOrders, setMyOrders] = useState<OrderDto[]>([]);
  const [loyalty, setLoyalty] = useState<CustomerProfileDto | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const loadDiscovery = useCallback(async () => {
    try {
      const list = await api.get<PublicRestaurantDto[]>('/api/v1/public/restaurants');
      setRestaurants(list);
      if (list.length > 0 && !selectedRestaurant) {
        setSelectedRestaurant(list[0]);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load restaurants', 'error');
    }
  }, [api, pushToast, selectedRestaurant]);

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
    try {
      const data = await api.get<{
        branches: BranchDto[];
        categories: MenuCategoryDto[];
        items: MenuItemDto[];
      }>(`/api/v1/public/restaurants/${rest.slug}/menu?branchId=${rest.branchId}`);
      setBranches(data.branches);
      setCategories(data.categories);
      setMenuItems(data.items);
      await loadRestaurantTables(rest);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load menu', 'error');
    }
  }, [api, loadRestaurantTables, pushToast]);

  const loadCustomerAccountData = useCallback(async () => {
    if (!user) {
      setMyOrders([]);
      setLoyalty(null);
      return;
    }
    try {
      const [ords, loy] = await Promise.all([
        api.get<OrderDto[]>('/api/v1/customer/orders'),
        api.get<CustomerProfileDto>('/api/v1/customer/loyalty'),
      ]);
      setMyOrders(ords);
      setLoyalty(loy);
      if (!trackedOrder && ords.length > 0) setTrackedOrder(ords[0]);
    } catch {
      // ignore if guest
    }
  }, [api, trackedOrder, user]);

  useEffect(() => {
    void loadDiscovery();
  }, [loadDiscovery]);

  useEffect(() => {
    if (selectedRestaurant) {
      void loadRestaurantMenu(selectedRestaurant);
    }
  }, [loadRestaurantMenu, selectedRestaurant]);

  useEffect(() => {
    void loadCustomerAccountData();
  }, [loadCustomerAccountData]);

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
    const hasCustomizations =
      (item.variants && item.variants.length > 0) ||
      (item.addonGroups && item.addonGroups.length > 0) ||
      (item.modifiers && item.modifiers.length > 0);
    if (hasCustomizations) {
      setCustomizingItem(item);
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

  const placeOrder = async (info: { guestName: string; guestPhone: string; paymentMethod: 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER' }) => {
    if (!selectedRestaurant || cart.length === 0) return;
    try {
      const endpoint = user ? '/api/v1/customer/orders' : '/api/v1/customer/orders/guest';
      const order = await api.post<OrderDto>(
        endpoint,
        {
          tenantId: selectedRestaurant.tenantId,
          branchId: selectedRestaurant.branchId,
          orderType,
          tableId: orderType === 'DINE_IN' ? selectedTableId || null : null,
          chairNumbers: orderType === 'DINE_IN' && selectedTableId ? selectedChairNumbers : [],
          couponCode: couponCode.trim() || null,
          redeemPoints: user ? redeemPoints : 0,
          customerName: user ? user.fullName : info.guestName,
          customerPhone: info.guestPhone,
          paymentMethod: info.paymentMethod,
          paymentGatewayToken: info.paymentMethod === 'GATEWAY' ? 'GW_VERIFIED_SANDBOX_OK' : null,
          items: cart.map((c) => ({
            menuItemId: c.item.id,
            variantId: c.variantId,
            modifierIds: c.modifierIds,
            quantity: c.quantity,
            notes: c.notes,
          })),
        },
        createIdempotencyKey('cust-ord')
      );
      setCart([]);
      setSelectedTableId('');
      setSelectedChairNumbers([]);
      setTrackedOrder(order);
      setSection('tracking');
      pushToast(`Order ${order.orderNumber} placed!`, 'success');
      await Promise.all([loadCustomerAccountData(), loadRestaurantTables(selectedRestaurant)]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Checkout failed', 'error');
    }
  };

  const selectedTableObj = publicTables.find((t) => t.id === selectedTableId) ?? null;
  const selectedSeatLabel = selectedTableObj
    ? selectedChairNumbers.length > 0
      ? `Table ${selectedTableObj.tableNumber} (${selectedChairNumbers.map((c) => `C${c}`).join(', ')})`
      : `Table ${selectedTableObj.tableNumber} (Full Table)`
    : '';

  if (loading) return <div style={{ padding: 40 }}>Loading Customer Portal...</div>;
  if (!user && !guestMode) {
    return (
      <CustomerAuthGate
        selectedTenantId={selectedRestaurant?.tenantId}
        onRegisterCustomer={registerCustomer}
        onGuestMode={() => setGuestMode(true)}
        pushToast={pushToast}
      />
    );
  }

  return (
    <AppShell
      brandTitle="Kalas Dining"
      brandSubtitle="Customer Portal"
      navItems={NAV.map((n) => ({
        ...n,
        badge: n.id === 'cart' ? cart.reduce((a, b) => a + b.quantity, 0) : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as CustomerRoute)}
      showBranchSelector={false}
      topbarExtra={
        <div className="k-row">
          {selectedRestaurant && (
            <span className="k-badge k-badge-info">
              {selectedRestaurant.tenantName} · {selectedRestaurant.branchName}
            </span>
          )}
          {user ? (
            <button type="button" className="k-btn k-btn-sm" onClick={() => void logout()}>
              {user.fullName} (Sign Out)
            </button>
          ) : (
            <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={() => setLoginModalOpen(true)}>
              Sign In / Loyalty
            </button>
          )}
        </div>
      }
    >
      {section === 'discover' && (
        <DiscoverPage
          restaurants={restaurants}
          onBrowseMenu={(r) => {
            setSelectedRestaurant(r);
            setCart([]);
            setSection('menu');
          }}
        />
      )}
      {section === 'profile' && (
        <RestaurantProfilePage
          selectedRestaurant={selectedRestaurant}
          branches={branches}
          onSelectBranch={(b) => {
            if (!selectedRestaurant) return;
            setSelectedRestaurant({ ...selectedRestaurant, branchId: b.id, branchName: b.name, address: b.address });
            setSection('menu');
          }}
          onGoDiscover={() => setSection('discover')}
        />
      )}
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
          onGoDiscover={() => setSection('discover')}
        />
      )}
      {section === 'menu' && (
        <MenuPage
          selectedRestaurant={selectedRestaurant}
          categories={categories}
          menuItems={menuItems}
          orderType={orderType}
          selectedSeatLabel={selectedSeatLabel}
          cartCount={cart.reduce((s, c) => s + c.quantity, 0)}
          onChangeOrderType={setOrderType}
          onOpenTablePicker={() => setSection('tables')}
          onViewCart={() => setSection('cart')}
          onAddToCart={addToCart}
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
          onChangeOrderType={setOrderType}
          onOpenTablePicker={() => setSection('tables')}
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
          quote={quote}
          onPlaceOrder={placeOrder}
        />
      )}
      {section === 'tracking' && <OrderTrackingPage trackedOrder={trackedOrder} />}
      {section === 'history' && (
        <OrderHistoryPage
          user={user}
          myOrders={myOrders}
          onOpenLogin={() => setLoginModalOpen(true)}
          onTrackOrder={(o) => {
            setTrackedOrder(o);
            setSection('tracking');
          }}
        />
      )}
      {section === 'loyalty' && (
        <LoyaltyPage loyalty={loyalty} onOpenLogin={() => setLoginModalOpen(true)} />
      )}
      {section === 'feedback' && (
        <FeedbackPage
          api={api}
          user={user}
          selectedRestaurant={selectedRestaurant}
          onOpenLogin={() => setLoginModalOpen(true)}
          pushToast={pushToast}
        />
      )}
      {section === 'preferences' && (
        <PreferencesPage
          api={api}
          user={user}
          loyalty={loyalty}
          onLoyaltyUpdate={setLoyalty}
          onOpenLogin={() => setLoginModalOpen(true)}
          pushToast={pushToast}
        />
      )}

      <Modal open={loginModalOpen} title="Customer Sign In" onClose={() => setLoginModalOpen(false)}>
        <LoginView
          panelTitle="Kalas Customer Account"
          panelDescription="Track orders, redeem loyalty points, and manage preferences"
          demoAccounts={[{ label: 'Demo Diner (Ananya Iyer)', email: 'customer@saffron.io', password: 'Password123!' }]}
        />
        <div className="k-muted" style={{ marginTop: 8, textAlign: 'center' }}>
          Or close this dialog to continue with Guest Checkout.
        </div>
      </Modal>

      <VariationAddonModal
        item={customizingItem}
        orderType={orderType}
        onClose={() => setCustomizingItem(null)}
        onSave={(line) => {
          appendCartLine(line);
          setCustomizingItem(null);
        }}
      />
    </AppShell>
  );
}
