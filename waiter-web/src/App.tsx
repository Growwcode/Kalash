import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  ClipboardList,
  Flame,
  Grid,
  Home,
  PlusCircle,
  Receipt,
} from 'lucide-react';
import {
  AppShell,
  LoginView,
  PanelLoader,
  useAuth,
  usePanelRoute,
  useRealtimeBranch,
  useToast,
} from './core/ui';
import { createIdempotencyKey } from './core/permissions';
import type { DiningTableDto, HotelSettingsDto, MenuCategoryDto, MenuItemDto, OrderDto, WaiterCallDto } from './core/contracts';
import { WaiterTablesBoard } from './components/WaiterTablesBoard';
import { WaiterOrdersBoard } from './components/WaiterOrdersBoard';
import { HomePage } from './pages/HomePage';
import { NewOrderPage, type WaiterDraftLine } from './pages/NewOrderPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { WaiterCallsPage } from './pages/WaiterCallsPage';
import { BillRequestPage } from './pages/BillRequestPage';
import { VariationAddonModal, type WaiterSelectedLine } from './VariationAddonModal';

const ROUTES = [
  'home',
  'tables',
  'new-order',
  'orders',
  'kitchen',
  'calls',
  'bills',
] as const;

type WaiterRoute = (typeof ROUTES)[number];

const NAV: { id: WaiterRoute; label: string; shortLabel: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', shortLabel: 'Home', icon: <Home size={18} /> },
  { id: 'tables', label: 'Tables', shortLabel: 'Tables', icon: <Grid size={18} /> },
  { id: 'orders', label: 'Orders', shortLabel: 'Orders', icon: <ClipboardList size={18} /> },
  { id: 'new-order', label: 'Manual Order', shortLabel: 'Order', icon: <PlusCircle size={20} /> },
  { id: 'calls', label: 'Waiter Calls', shortLabel: 'Calls', icon: <BellRing size={18} /> },
  { id: 'bills', label: 'Bill Requests', shortLabel: 'Bills', icon: <Receipt size={18} /> },
  { id: 'kitchen', label: 'Kitchen Status', shortLabel: 'Kitchen', icon: <Flame size={18} /> },
];

const PAGE_TITLES: Record<WaiterRoute, string> = {
  home: 'Home',
  tables: 'Tables',
  'new-order': 'Manual Order',
  orders: 'Orders',
  kitchen: 'Kitchen Status',
  calls: 'Waiter Calls',
  bills: 'Bill Requests',
};

export default function App() {
  const { api, user, loading, branches, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();

  const [section, setSection] = usePanelRoute(ROUTES, 'home');
  const [settings, setSettings] = useState<HotelSettingsDto | null>(null);
  const [tables, setTables] = useState<DiningTableDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>([]);

  const [selectedTableId, setSelectedTableId] = useState('');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [noTableMode, setNoTableMode] = useState(false);
  const [manualOrderStep, setManualOrderStep] = useState<'table' | 'menu'>('table');
  const [draftLines, setDraftLines] = useState<WaiterDraftLine[]>([]);
  const [orderNote, setOrderNote] = useState('');
  const [addToOrderTarget, setAddToOrderTarget] = useState<OrderDto | null>(null);
  const [modalItem, setModalItem] = useState<MenuItemDto | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [initialLoaded, setInitialLoaded] = useState(false);

  useEffect(() => {
    setInitialLoaded(false);
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setNoTableMode(false);
    setManualOrderStep('table');
    setDraftLines([]);
    setOrderNote('');
    setAddToOrderTarget(null);
  }, [activeBranchId, user?.id]);

  const liveSyncTimerRef = useRef<number | null>(null);
  const pendingWaiterScopesRef = useRef<Set<'full' | 'orders'>>(new Set());

  const loadCatalog = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      const [cats, items, hotelSettings] = await Promise.all([
        api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
        api.get<MenuItemDto[]>('/api/v1/menu/items'),
        api.get<HotelSettingsDto>('/api/v1/business/settings').catch(() => null),
      ]);
      const apiBase = api.getBaseUrl().replace(/\/+$/, '');
      setCategories(cats);
      setMenuItems(
        items.map((m) => ({
          ...m,
          imageUrl: m.imageUrl && m.imageUrl.startsWith('/') ? `${apiBase}${m.imageUrl}` : m.imageUrl,
        }))
      );
      if (hotelSettings) setSettings(hotelSettings);
    } catch {
      // ignore background catalog errors; live data still loads
    }
  }, [activeBranchId, api, user]);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      const [tbls, ords, calls] = await Promise.all([
        api.get<DiningTableDto[]>(`/api/v1/waiter/tables?branchId=${activeBranchId}`),
        api.get<OrderDto[]>(`/api/v1/orders/assigned?branchId=${activeBranchId}`),
        api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${activeBranchId}`),
      ]);
      setTables(tbls);
      setOrders(ords);
      setWaiterCalls(calls);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load waiter data', 'error');
    } finally {
      setInitialLoaded(true);
    }
  }, [activeBranchId, api, pushToast, user]);

  const flushWaiterScopes = useCallback(async () => {
    if (!user || !activeBranchId) return;
    const scopes = Array.from(pendingWaiterScopesRef.current);
    pendingWaiterScopesRef.current.clear();
    if (scopes.length === 0) return;
    if (scopes.includes('full')) {
      await loadData();
      return;
    }
    if (scopes.includes('orders')) {
      try {
        const ords = await api.get<OrderDto[]>(`/api/v1/orders/assigned?branchId=${activeBranchId}`);
        setOrders(ords);
      } catch {
        // ignore transient refresh failure
      }
    }
  }, [activeBranchId, api, loadData, user]);

  const scheduleLiveReload = useCallback(
    (delayMs = 250, scope: 'full' | 'orders' = 'full') => {
      pendingWaiterScopesRef.current.add(scope);
      if (liveSyncTimerRef.current !== null) {
        window.clearTimeout(liveSyncTimerRef.current);
      }
      liveSyncTimerRef.current = window.setTimeout(() => {
        liveSyncTimerRef.current = null;
        void flushWaiterScopes();
      }, delayMs);
    },
    [flushWaiterScopes]
  );

  useEffect(() => {
    void loadCatalog();
    void loadData();
    return () => {
      if (liveSyncTimerRef.current !== null) {
        window.clearTimeout(liveSyncTimerRef.current);
        liveSyncTimerRef.current = null;
      }
    };
  }, [loadCatalog, loadData]);

  const { connected } = useRealtimeBranch({
    baseUrl: api.getBaseUrl(),
    accessToken,
    branchId: activeBranchId || null,
    topics: ['orders', 'kitchen'],
    onEvent: (msg) => {
      const evt = msg.eventType;
      const payload = msg.payload as Record<string, unknown> | undefined;

      if (evt === 'WaiterCalled' || evt === 'WaiterCallCreated') {
        const seat = String(payload?.seatLabel ?? (payload?.tableNumber ? `Table ${payload.tableNumber}` : 'A table'));
        pushToast(`${seat} is calling you`, 'info');
      } else if (evt === 'BillRequested') {
        const seat = String(payload?.seatLabel ?? (payload?.tableNumber ? `Table ${payload.tableNumber}` : 'A table'));
        pushToast(`${seat} asked for the bill`, 'info');
      } else if (evt === 'OrderCreated' && String(payload?.status ?? '') === 'PENDING_WAITER') {
        const table = payload?.tableNumber ? `Table ${String(payload.tableNumber)}` : 'New order';
        pushToast(`${table}: confirm order to send to kitchen`, 'info');
      } else if (evt === 'KitchenItemReady' || evt === 'KitchenTicketCompleted') {
        const num = String(payload?.orderNumber ?? payload?.ticketNumber ?? '');
        pushToast(num ? `Food ready for ${num}` : 'Food is ready in kitchen!', 'success');
      }

      if (payload && typeof payload.id === 'string' && Array.isArray(payload.items) && typeof payload.status === 'string') {
        const ord = payload as unknown as OrderDto;
        setOrders((prev) => {
          if (['PAID', 'CANCELLED'].includes(ord.status)) {
            return prev.filter((o) => o.id !== ord.id);
          }
          const idx = prev.findIndex((o) => o.id === ord.id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = ord;
            return copy;
          }
          return [ord, ...prev];
        });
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
      if (evt === 'KitchenTicketStarted' || evt === 'KitchenItemReady' || evt === 'KitchenTicketCompleted' || evt === 'KitchenTicketRecalled') {
        scheduleLiveReload(250, 'orders');
        return;
      }
      scheduleLiveReload(250, 'full');
    },
  });

  const prevConnectedRef = useRef(false);
  useEffect(() => {
    if (connected && !prevConnectedRef.current && user && activeBranchId) {
      scheduleLiveReload(150, 'full');
    }
    prevConnectedRef.current = connected;
  }, [activeBranchId, connected, scheduleLiveReload, user]);

  if (loading || (user && activeBranchId && !initialLoaded)) {
    return <PanelLoader title="Waiter Panel" subtitle="Loading tables, orders & menu..." />;
  }
  if (!user) {
    return (
      <LoginView
        panelTitle="Waiter Panel"
        panelDescription="Sign in to view tables, calls, orders & bills"
      />
    );
  }

  const activeMembership = user.memberships?.find((m) => m.tenantId === user.activeTenantId) ?? user.memberships?.[0];
  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const hotelBrandName = settings?.businessName || activeMembership?.tenantName || 'Waiter Panel';
  const branchLabel = activeBranch?.name || 'Waiter';
  const currency = settings?.currency || orders[0]?.totals?.currency || menuItems[0]?.currency || 'INR';

  const pickMenuItem = (item: MenuItemDto) => {
    if (!item.available) return;
    const hasCustomOptions = Boolean(
      (item.variants && item.variants.length > 0) ||
      (item.addonGroups && item.addonGroups.length > 0) ||
      (item.modifiers && item.modifiers.length > 0)
    );
    if (hasCustomOptions) {
      setModalItem(item);
      return;
    }
    setDraftLines((prev) => {
      const idx = prev.findIndex((p) => p.menuItem.id === item.id && !p.variantId && !(p.modifierIds?.length) && !p.notes);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: item,
          unitPriceMinor: item.basePriceMinor,
          quantity: 1,
        },
      ];
    });
  };

  const handleSaveVariantLine = (line: WaiterSelectedLine) => {
    setModalItem(null);
    const modKey = [...line.modifierIds].sort().join(',');
    setDraftLines((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.menuItem.id === line.menuItem.id &&
          (p.variantId ?? '') === (line.variantId ?? '') &&
          [...(p.modifierIds ?? [])].sort().join(',') === modKey &&
          (p.notes ?? '') === line.notes
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          menuItem: line.menuItem,
          variantId: line.variantId,
          variantName: line.variantName,
          modifierIds: line.modifierIds,
          addonNames: line.addonNames,
          notes: line.notes,
          unitPriceMinor: line.unitPriceMinor,
          quantity: 1,
        },
      ];
    });
  };

  const submitOrder = async () => {
    if (draftLines.length === 0) return;
    const targetOrder = addToOrderTarget;
    if (!targetOrder && !selectedTableId && !noTableMode) {
      pushToast('Please select a table or choose No Table Number.', 'error');
      return;
    }

    const itemsPayload = draftLines.map((d) => ({
      menuItemId: d.menuItem.id,
      variantId: d.variantId ?? undefined,
      modifierIds: d.modifierIds ?? [],
      quantity: d.quantity,
      notes: d.notes ?? '',
    }));

    try {
      if (targetOrder) {
        await api.post<OrderDto>(
          `/api/v1/orders/${targetOrder.id}/items`,
          { items: itemsPayload },
          createIdempotencyKey('waiter-add')
        );
        pushToast(`Added food to ${targetOrder.orderNumber} & updated Cashier!`, 'success');
      } else {
        const order = await api.post<OrderDto>(
          '/api/v1/orders',
          {
            branchId: activeBranchId,
            orderType: 'DINE_IN',
            tableId: noTableMode ? null : selectedTableId || null,
            chairNumbers: noTableMode ? [] : selectedChairNumbers,
            orderNote: orderNote.trim(),
            saveAsDraft: false,
            sourceDeviceId: 'waiter-web',
            items: itemsPayload,
          },
          createIdempotencyKey('waiter-ord')
        );
        pushToast(`Order ${order.orderNumber} confirmed & sent to Cashier!`, 'success');
      }
      setDraftLines([]);
      setSelectedChairNumbers([]);
      setSelectedTableId('');
      setNoTableMode(false);
      setOrderNote('');
      setManualOrderStep('table');
      setAddToOrderTarget(null);
      setSection('orders');
      await loadData();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not confirm order', 'error');
    }
  };

  const openAssistanceCallsCount = waiterCalls.filter(
    (c) => c.reason !== 'BILL_REQUEST' && c.status !== 'COMPLETED' && c.status !== 'CLOSED'
  ).length;
  const openBillRequestsCount = waiterCalls.filter(
    (c) => c.reason === 'BILL_REQUEST' && c.status !== 'COMPLETED' && c.status !== 'CLOSED'
  ).length;
  const activeOrders = orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT', 'HOLD'].includes(o.status));
  const pendingConfirmOrders = activeOrders.filter((o) => o.status === 'PENDING_WAITER');
  const pendingConfirmCount = pendingConfirmOrders.length;
  const pendingDineInCount = pendingConfirmOrders.filter((o) => o.orderType === 'DINE_IN').length;
  const pendingTakeAwayCount = pendingConfirmOrders.filter(
    (o) => o.orderType === 'TAKEAWAY' || o.orderType === 'ONLINE_PICKUP'
  ).length;
  const readyFoodCount = activeOrders.filter((o) => o.status === 'READY').length;
  const cookingCount = activeOrders.filter((o) => ['CONFIRMED', 'IN_KITCHEN'].includes(o.status)).length;

  const isTableBusy = (t: DiningTableDto) =>
    activeOrders.some((o) => o.tableId === t.id) ||
    t.status === 'OCCUPIED' ||
    t.status === 'BILL_REQUESTED' ||
    t.status === 'RESERVED';
  const busyTablesCount = tables.filter((t) => isTableBusy(t)).length;
  const freeTablesCount = tables.length - busyTablesCount;

  const q = searchQuery.trim().toLowerCase();
  const filteredTables = q
    ? tables.filter(
        (t) =>
          t.tableNumber.toLowerCase().includes(q) ||
          (t.sectionName ?? '').toLowerCase().includes(q)
      )
    : tables;
  const filteredOrders = q
    ? orders.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          (o.tableNumber ?? '').toLowerCase().includes(q) ||
          o.items.some((it) => it.nameSnapshot.toLowerCase().includes(q))
      )
    : orders;
  const filteredCalls = q
    ? waiterCalls.filter((c) => `${c.tableNumber ?? ''} ${c.seatLabel ?? ''}`.toLowerCase().includes(q))
    : waiterCalls;

  const searchPlaceholder =
    section === 'tables'
      ? 'Search table...'
      : section === 'new-order'
        ? 'Search food...'
        : section === 'bills' || section === 'calls'
          ? 'Search table...'
          : 'Search table or food...';

  const handleSelectSection = (id: string) => {
    setSearchQuery('');
    if (id === 'new-order') {
      setSelectedTableId('');
      setSelectedChairNumbers([]);
      setNoTableMode(false);
      setAddToOrderTarget(null);
      setDraftLines([]);
      setOrderNote('');
      setManualOrderStep('table');
    }
    setSection(id as WaiterRoute);
  };

  const handleSelectTableFromBoard = (
    tableId: string,
    existingOrder: OrderDto | null,
    chairNumbers: number[] = []
  ) => {
    setSearchQuery('');
    setNoTableMode(false);
    setSelectedTableId(tableId);
    setSelectedChairNumbers(chairNumbers);
    setAddToOrderTarget(existingOrder);
    setDraftLines([]);
    setOrderNote('');
    setManualOrderStep('menu');
    setSection('new-order');
  };

  const handlePickTableAndAdvance = (
    tableId: string,
    existingOrder: OrderDto | null,
    chairNumbers: number[] = []
  ) => {
    setNoTableMode(false);
    setSelectedTableId(tableId);
    setSelectedChairNumbers(chairNumbers);
    const activeOnTable =
      existingOrder ??
      orders.find(
        (o) =>
          o.tableId === tableId &&
          !['PAID', 'CANCELLED', 'HOLD', 'PENDING_WAITER', 'BILLED', 'BILL_REQUESTED'].includes(o.status) &&
          (!o.chairNumbers || o.chairNumbers.length === 0)
      ) ??
      null;
    setAddToOrderTarget(activeOnTable);
    setManualOrderStep('menu');
  };

  const handleChooseNoTable = () => {
    setSelectedTableId('');
    setSelectedChairNumbers([]);
    setAddToOrderTarget(null);
    setNoTableMode(true);
    setManualOrderStep('menu');
  };

  const handleAddItems = (o: OrderDto) => {
    setSearchQuery('');
    setNoTableMode(!o.tableId);
    setSelectedTableId(o.tableId ?? '');
    setSelectedChairNumbers(o.chairNumbers ?? []);
    setAddToOrderTarget(o);
    setDraftLines([]);
    setOrderNote('');
    setManualOrderStep('menu');
    setSection('new-order');
  };

  return (
    <AppShell
      brandTitle={hotelBrandName}
      brandSubtitle={branchLabel}
      showBranchSelector={branches.length > 1}
      navItems={NAV.map((n) => ({
        ...n,
        badge:
          n.id === 'calls'
            ? openAssistanceCallsCount || undefined
            : n.id === 'bills'
              ? openBillRequestsCount || undefined
              : n.id === 'orders'
                ? pendingConfirmCount || undefined
                : n.id === 'kitchen'
                  ? readyFoodCount || undefined
                  : undefined,
      }))}
      activeSection={section}
      onSelectSection={handleSelectSection}
      mobilePrimaryIds={['home', 'orders', 'new-order', 'tables']}
      mobileCenterItemId="new-order"
      topbarNotiCount={openAssistanceCallsCount || undefined}
      notificationsActive={section === 'calls'}
      onOpenNotifications={() => handleSelectSection('calls')}
      searchQuery={searchQuery}
      onSearchChange={section === 'home' ? undefined : setSearchQuery}
      searchPlaceholder={searchPlaceholder}
      wsConnected={connected}
    >
      {section !== 'home' && (
        <div className="w-subpage-bar">
          <div className="w-subpage-left">
            <button
              type="button"
              className="k-btn k-btn-sm"
              onClick={() => handleSelectSection('home')}
            >
              <ArrowLeft size={14} /> Home
            </button>
            <h1 className="w-subpage-title">{PAGE_TITLES[section]}</h1>
          </div>
        </div>
      )}

      {section === 'home' && (
        <HomePage
          openCallsCount={openAssistanceCallsCount}
          pendingConfirmCount={pendingConfirmCount}
          pendingDineInCount={pendingDineInCount}
          pendingTakeAwayCount={pendingTakeAwayCount}
          activeOrdersCount={activeOrders.length}
          openBillsCount={openBillRequestsCount}
          readyFoodCount={readyFoodCount}
          cookingCount={cookingCount}
          freeTablesCount={freeTablesCount}
          busyTablesCount={busyTablesCount}
          onOpen={(target) => handleSelectSection(target)}
        />
      )}

      {section === 'tables' && (
        <WaiterTablesBoard
          tables={filteredTables}
          orders={orders}
          currency={currency}
          searchActive={Boolean(q)}
          onSelectTable={handleSelectTableFromBoard}
        />
      )}

      {section === 'new-order' && (
        <NewOrderPage
          step={manualOrderStep}
          categories={categories}
          menuItems={menuItems}
          tables={tables}
          orders={orders}
          currency={currency}
          selectedTableId={selectedTableId}
          selectedChairNumbers={selectedChairNumbers}
          noTableMode={noTableMode}
          addToOrderTarget={addToOrderTarget}
          onPickTable={handlePickTableAndAdvance}
          onChooseNoTable={handleChooseNoTable}
          onBackToTables={() => setManualOrderStep('table')}
          onClearAddToOrder={() => setAddToOrderTarget(null)}
          draftLines={draftLines}
          orderNote={orderNote}
          onChangeOrderNote={setOrderNote}
          onUpdateQty={(idx, delta) =>
            setDraftLines((p) =>
              p.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + delta } : x)).filter((x) => x.quantity > 0)
            )
          }
          onPickItem={pickMenuItem}
          onSubmitOrder={submitOrder}
          searchQuery={searchQuery}
        />
      )}

      {section === 'orders' && (
        <WaiterOrdersBoard
          api={api}
          orders={filteredOrders}
          tables={tables}
          onAddItems={handleAddItems}
          onTakeNewOrder={() => handleSelectSection('new-order')}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {section === 'kitchen' && (
        <KitchenStatusPage
          api={api}
          orders={filteredOrders}
          tables={tables}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {section === 'calls' && (
        <WaiterCallsPage
          api={api}
          waiterCalls={filteredCalls}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}

      {section === 'bills' && (
        <BillRequestPage
          api={api}
          waiterCalls={filteredCalls}
          orders={orders}
          currency={currency}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      <VariationAddonModal
        item={modalItem}
        onClose={() => setModalItem(null)}
        onSave={handleSaveVariantLine}
      />
    </AppShell>
  );
}
