import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  Flame,
  Grid,
  QrCode,
  Receipt,
  User,
} from 'lucide-react';
import {
  AppShell,
  LoginView,
  capList,
  readPanelCache,
  useAuth,
  useOfflineQueue,
  usePanelRoute,
  useRealtimeBranch,
  useToast,
  writePanelCache,
} from './core/ui';
import { VariationAddonModal, type WaiterSelectedLine } from './VariationAddonModal';
import type { DiningTableDto, MenuCategoryDto, MenuItemDto, OrderDto, WaiterCallDto } from './core/contracts';
import { MyTablesPage } from './pages/MyTablesPage';
import { FloorPlanPage } from './pages/FloorPlanPage';
import { NewOrderPage, type WaiterDraftLine } from './pages/NewOrderPage';
import { ActiveOrdersPage } from './pages/ActiveOrdersPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { BillRequestPage } from './pages/BillRequestPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ScannerPage } from './pages/ScannerPage';
import { ShiftProfilePage } from './pages/ShiftProfilePage';

const ROUTES = [
  'my-orders',
  'active',
  'scanner',
  'bill-req',
  'my-tables',
  'floor',
  'new-order',
  'kitchen',
  'notifications',
  'profile',
] as const;

type WaiterRoute = (typeof ROUTES)[number];

const NAV: { id: WaiterRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'my-orders', label: 'My Orders', icon: <ClipboardList size={16} /> },
  { id: 'active', label: 'Active Orders', icon: <ClipboardList size={16} /> },
  { id: 'scanner', label: 'Scan', icon: <QrCode size={18} /> },
  { id: 'bill-req', label: 'Bills', icon: <Receipt size={16} /> },
  { id: 'floor', label: 'Areas & Tables', icon: <Grid size={16} /> },
  { id: 'kitchen', label: 'Kitchen Status', icon: <Flame size={16} /> },
  { id: 'profile', label: 'My Shift / Profile', icon: <User size={16} /> },
];

interface WaiterCacheSnapshot {
  tables: DiningTableDto[];
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  orders: OrderDto[];
  waiterCalls: WaiterCallDto[];
  notifications: { id: string; text: string; time: string; kind?: 'call' | 'kitchen' | 'order' }[];
  selectedTableId?: string;
}

export default function App() {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const offline = useOfflineQueue('kalas:waiter:outbox', api);

  const initialCacheScope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
  const initialBootCacheRef = useRef<{ scope: string; data: WaiterCacheSnapshot | null } | null>(null);
  if (initialBootCacheRef.current === null) {
    initialBootCacheRef.current = {
      scope: initialCacheScope,
      data: initialCacheScope ? readPanelCache<WaiterCacheSnapshot>('waiter', user?.id, activeBranchId) : null,
    };
  }
  const bootCache = initialBootCacheRef.current.data;

  const [section, setSection] = usePanelRoute(ROUTES, 'my-orders');
  const [tables, setTables] = useState<DiningTableDto[]>(() => bootCache?.tables ?? []);
  const [categories, setCategories] = useState<MenuCategoryDto[]>(() => bootCache?.categories ?? []);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>(() => bootCache?.menuItems ?? []);
  const [orders, setOrders] = useState<OrderDto[]>(() => bootCache?.orders ?? []);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>(() => bootCache?.waiterCalls ?? []);
  const [notifications, setNotifications] = useState<{ id: string; text: string; time: string; kind?: 'call' | 'kitchen' | 'order' }[]>(
    () => bootCache?.notifications ?? []
  );
  const [hasLoadedOnce, setHasLoadedOnce] = useState(() => Boolean(bootCache));
  const hydratedScopeRef = useRef(initialCacheScope);

  const [selectedTableId, setSelectedTableId] = useState(() => bootCache?.selectedTableId ?? '');
  const [selectedChairNumbers, setSelectedChairNumbers] = useState<number[]>([]);
  const [draftLines, setDraftLines] = useState<WaiterDraftLine[]>(() => {
    try {
      const raw = localStorage.getItem('kalas:waiter:draft');
      return raw ? (JSON.parse(raw) as WaiterDraftLine[]) : [];
    } catch {
      return [];
    }
  });
  const [itemModal, setItemModal] = useState<MenuItemDto | null>(null);
  const [addToOrderTarget, setAddToOrderTarget] = useState<OrderDto | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    localStorage.setItem('kalas:waiter:draft', JSON.stringify(draftLines));
  }, [draftLines]);

  useEffect(() => {
    const scope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
    if (hydratedScopeRef.current === scope) return;
    hydratedScopeRef.current = scope;
    const cached = scope ? readPanelCache<WaiterCacheSnapshot>('waiter', user?.id, activeBranchId) : null;
    if (cached) {
      setTables(cached.tables ?? []);
      setCategories(cached.categories ?? []);
      setMenuItems(cached.menuItems ?? []);
      setOrders(cached.orders ?? []);
      setWaiterCalls(cached.waiterCalls ?? []);
      setNotifications(cached.notifications ?? []);
      if (cached.selectedTableId) setSelectedTableId(cached.selectedTableId);
      setHasLoadedOnce(true);
    } else {
      setHasLoadedOnce(false);
    }
  }, [activeBranchId, user?.id]);

  useEffect(() => {
    if (!hasLoadedOnce || !user?.id || !activeBranchId) return;
    const timer = window.setTimeout(() => {
      writePanelCache<WaiterCacheSnapshot>('waiter', user.id, activeBranchId, {
        tables,
        categories,
        menuItems,
        orders: capList(orders, 150),
        waiterCalls: capList(waiterCalls, 100),
        notifications: capList(notifications, 30),
        selectedTableId,
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [activeBranchId, categories, hasLoadedOnce, menuItems, notifications, orders, selectedTableId, tables, user?.id, waiterCalls]);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      const [tbls, cats, items, ords, calls] = await Promise.all([
        api.get<DiningTableDto[]>(`/api/v1/waiter/tables?branchId=${activeBranchId}`),
        api.get<MenuCategoryDto[]>('/api/v1/menu/categories'),
        api.get<MenuItemDto[]>('/api/v1/menu/items'),
        api.get<OrderDto[]>(`/api/v1/orders/assigned?branchId=${activeBranchId}`),
        api.get<WaiterCallDto[]>(`/api/v1/waiter/calls?branchId=${activeBranchId}`),
      ]);
      setTables(tbls);
      setCategories(cats);
      setMenuItems(items);
      setOrders(ords);
      setWaiterCalls(calls);
      setHasLoadedOnce(true);
      if (!selectedTableId && tbls.length > 0) {
        setSelectedTableId((tbls.find((t) => t.status === 'AVAILABLE') ?? tbls[0]).id);
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to reach live backend database', 'error');
    }
  }, [activeBranchId, api, pushToast, selectedTableId, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!user || !activeBranchId) return;
    const id = window.setInterval(() => {
      void loadData();
    }, 8000);
    return () => window.clearInterval(id);
  }, [activeBranchId, loadData, user]);

  const { connected } = useRealtimeBranch({
    accessToken,
    branchId: activeBranchId || null,
    topics: ['orders', 'kitchen'],
    onEvent: (msg) => {
      if (msg.eventType === 'WaiterCalled') {
        const seat = String(msg.payload.seatLabel ?? (msg.payload.tableNumber ? `Table ${msg.payload.tableNumber}` : 'A table'));
        const text = `${seat} is calling you`;
        setNotifications((prev) => [{ id: msg.eventId, text, time: msg.occurredAt, kind: 'call' }, ...prev.slice(0, 20)]);
        pushToast(text, 'info');
        setSection('notifications');
      } else if (msg.eventType === 'OrderCreated' && String(msg.payload.status ?? '') === 'PENDING_WAITER') {
        const table = msg.payload.tableNumber ? ` · Table ${String(msg.payload.tableNumber)}` : '';
        const text = `New customer order ${String(msg.payload.orderNumber ?? '')}${table} — confirm to send kitchen`;
        setNotifications((prev) => [{ id: msg.eventId, text, time: msg.occurredAt, kind: 'order' }, ...prev.slice(0, 20)]);
        pushToast(text, 'info');
      } else if (msg.eventType === 'KitchenItemReady' || msg.eventType === 'KitchenTicketCompleted') {
        const text = `Kitchen ready: ${String(msg.payload.orderNumber ?? msg.payload.ticketNumber ?? msg.aggregateId)}`;
        setNotifications((prev) => [{ id: msg.eventId, text, time: msg.occurredAt, kind: 'kitchen' }, ...prev.slice(0, 20)]);
        pushToast(text, 'success');
      }
      void loadData();
    },
  });

  if (loading) return <div style={{ padding: 40 }}>Loading Waiter Terminal...</div>;
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Waiter Service"
        panelDescription="Table Management, Mobile Ordering & Kitchen Tracking"
        demoAccounts={[
          { label: 'Waiter (Rohan Das)', email: 'waiter@saffron.local', password: 'Pass@1234' },
        ]}
      />
    );
  }

  const openAddDialog = (item: MenuItemDto) => {
    if (!item.available) return;
    const hasChoices =
      (item.variants && item.variants.length > 0) ||
      (item.addonGroups && item.addonGroups.length > 0) ||
      (item.modifiers && item.modifiers.length > 0);
    if (!hasChoices) {
      setDraftLines((prev) => {
        const idx = prev.findIndex((p) => p.menuItem.id === item.id && !p.variantId && p.modifierIds.length === 0 && !p.notes);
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
            modifierIds: [],
            addonNames: [],
            unitPriceMinor: item.basePriceMinor,
            quantity: 1,
            notes: '',
          },
        ];
      });
      return;
    }
    setItemModal(item);
  };

  const confirmLineAdd = (line: WaiterSelectedLine) => {
    setDraftLines((prev) => [
      ...prev,
      {
        id: `wl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        menuItem: line.menuItem,
        variantId: line.variantId,
        variantName: line.variantName,
        modifierIds: line.modifierIds,
        addonNames: line.addonNames,
        unitPriceMinor: line.unitPriceMinor,
        quantity: 1,
        notes: line.notes,
      },
    ]);
    setItemModal(null);
  };

  const submitOrder = async (saveAsDraft: boolean) => {
    if (draftLines.length === 0) return;
    const payload = {
      branchId: activeBranchId,
      orderType: 'DINE_IN',
      tableId: selectedTableId || null,
      chairNumbers: selectedTableId ? selectedChairNumbers : [],
      saveAsDraft,
      paxCount: selectedChairNumbers.length > 0 ? selectedChairNumbers.length : undefined,
      sourceDeviceId: 'waiter-web',
      items: draftLines.map((d) => ({
        menuItemId: d.menuItem.id,
        variantId: d.variantId,
        modifierIds: d.modifierIds,
        quantity: d.quantity,
        notes: d.notes,
      })),
    };

    try {
      const result = await offline.executeOrQueue<OrderDto>({
        endpoint: addToOrderTarget ? `/api/v1/orders/${addToOrderTarget.id}/items` : '/api/v1/orders',
        payload: addToOrderTarget ? { items: payload.items } : payload,
        description: addToOrderTarget ? `Add ${draftLines.length} items to ${addToOrderTarget.orderNumber}` : 'New Dine-In Order',
      });
      setDraftLines([]);
      setSelectedChairNumbers([]);
      setAddToOrderTarget(null);
      if (!result.synced) {
        pushToast('Queued offline locally — NOT yet visible to kitchen staff until synced!', 'info');
      } else {
        pushToast(
          saveAsDraft
            ? `Saved draft ${result.data.orderNumber}`
            : `Order ${result.data.orderNumber} acknowledged & sent to kitchen!`,
          'success'
        );
        setSection('active');
        await loadData();
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Order submission failed', 'error');
    }
  };

  const myTables = tables.filter((t) => !t.assignedWaiterId || t.assignedWaiterId === user.id || user.activeRole !== 'WAITER');
  const pendingBillsCount = orders.filter((o) => !['PAID', 'CANCELLED', 'DRAFT', 'HOLD'].includes(o.status)).length;
  const pendingCustomerOrders = orders.filter((o) => o.status === 'PENDING_WAITER');
  const alertCount = waiterCalls.length + pendingCustomerOrders.length;

  const q = searchQuery.trim().toLowerCase();
  const filterTable = (t: DiningTableDto) =>
    !q ||
    t.tableNumber.toLowerCase().includes(q) ||
    (t.sectionName ?? '').toLowerCase().includes(q) ||
    t.status.toLowerCase().includes(q);
  const filterOrder = (o: OrderDto) =>
    !q ||
    o.orderNumber.toLowerCase().includes(q) ||
    (o.tableNumber ?? '').toLowerCase().includes(q) ||
    o.status.toLowerCase().includes(q) ||
    o.items.some((it) => it.nameSnapshot.toLowerCase().includes(q));
  const filteredTables = tables.filter(filterTable);
  const filteredMyTables = myTables.filter(filterTable);
  const filteredOrders = orders.filter(filterOrder);
  const filteredNotifications = q
    ? notifications.filter((n) => n.text.toLowerCase().includes(q))
    : notifications;
  const filteredCalls = q
    ? waiterCalls.filter((c) => `${c.tableNumber ?? ''} ${c.seatLabel ?? ''}`.toLowerCase().includes(q))
    : waiterCalls;

  const searchPlaceholder =
    section === 'my-orders' || section === 'my-tables' || section === 'floor'
      ? 'Search tables or section…'
      : section === 'new-order'
        ? 'Search dishes or short code…'
        : section === 'bill-req'
          ? 'Search table or bill…'
          : section === 'notifications'
            ? 'Search notifications…'
            : 'Search orders, table, or item…';

  const handleSelectSection = (id: string) => {
    setSearchQuery('');
    setSection(id as WaiterRoute);
  };

  const handleSelectTable = (tableId: string, existingOrder: OrderDto | null, chairNumbers: number[] = []) => {
    setSearchQuery('');
    setSelectedTableId(tableId);
    setSelectedChairNumbers(chairNumbers);
    setAddToOrderTarget(existingOrder);
    setSection('new-order');
  };

  const handleAddItems = (o: OrderDto) => {
    setSearchQuery('');
    setAddToOrderTarget(o);
    setSection('new-order');
  };

  return (
    <AppShell
      brandTitle="Kalas Waiter"
      brandSubtitle="Table & Order App"
      navItems={NAV.map((n) => ({
        ...n,
        badge:
          n.id === 'bill-req'
            ? pendingBillsCount || undefined
            : n.id === 'active'
              ? pendingCustomerOrders.length || undefined
              : n.id === 'profile'
                ? offline.queue.length
                : undefined,
      }))}
      activeSection={section}
      onSelectSection={handleSelectSection}
      mobilePrimaryIds={['my-orders', 'active', 'scanner', 'bill-req']}
      mobileCenterItemId="scanner"
      topbarNotiCount={alertCount || notifications.length || undefined}
      notificationsActive={section === 'notifications'}
      onOpenNotifications={() => handleSelectSection('notifications')}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder={searchPlaceholder}
      wsConnected={connected}
      pendingOfflineCount={offline.queue.length}
    >
      {offline.queue.length > 0 && (
        <div className="k-banner k-banner-warning">
          <span>
            <strong>{offline.queue.length} order command(s) queued offline.</strong> These orders have NOT yet reached kitchen staff.
          </span>
          <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={() => void offline.flushQueue().then(() => loadData())}>
            Retry Sync Now
          </button>
        </div>
      )}

      {section === 'my-orders' && (
        <MyTablesPage tables={filteredMyTables} orders={orders} onSelectTable={handleSelectTable} />
      )}
      {section === 'scanner' && (
        <ScannerPage tables={tables} orders={orders} onSelectTable={handleSelectTable} pushToast={pushToast} />
      )}
      {section === 'my-tables' && (
        <MyTablesPage tables={filteredMyTables} orders={orders} onSelectTable={handleSelectTable} />
      )}
      {section === 'floor' && (
        <FloorPlanPage tables={filteredTables} orders={orders} onSelectTable={handleSelectTable} />
      )}
      {section === 'new-order' && (
        <NewOrderPage
          categories={categories}
          menuItems={menuItems}
          tables={tables}
          orders={orders}
          selectedTableId={selectedTableId}
          selectedChairNumbers={selectedChairNumbers}
          onSelectTableId={setSelectedTableId}
          onSelectChairs={setSelectedChairNumbers}
          addToOrderTarget={addToOrderTarget}
          onClearAddToOrder={() => setAddToOrderTarget(null)}
          draftLines={draftLines}
          onUpdateQty={(idx, delta) =>
            setDraftLines((p) => p.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + delta } : x)).filter((x) => x.quantity > 0))
          }
          onPickItem={openAddDialog}
          onSubmitOrder={submitOrder}
          onBackToTables={() => handleSelectSection('my-orders')}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />
      )}
      {section === 'active' && (
        <ActiveOrdersPage api={api} orders={filteredOrders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'kitchen' && (
        <KitchenStatusPage api={api} orders={filteredOrders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'bill-req' && (
        <BillRequestPage api={api} orders={filteredOrders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'notifications' && (
        <NotificationsPage
          notifications={filteredNotifications}
          waiterCalls={filteredCalls}
          api={api}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
      {section === 'profile' && (
        <ShiftProfilePage
          user={user}
          queueLength={offline.queue.length}
          onFlushSync={() => void offline.flushQueue().then(() => loadData())}
        />
      )}

      <VariationAddonModal
        item={itemModal}
        onClose={() => setItemModal(null)}
        onSave={confirmLineAdd}
      />
    </AppShell>
  );
}
