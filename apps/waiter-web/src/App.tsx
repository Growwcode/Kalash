import { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle,
  ClipboardList,
  Flame,
  Grid,
  PlusCircle,
  Receipt,
  User,
  Utensils,
} from 'lucide-react';
import {
  AppShell,
  LoginView,
  useAuth,
  useOfflineQueue,
  usePanelRoute,
  useRealtimeBranch,
  useToast,
} from './core/ui';
import { VariationAddonModal, type WaiterSelectedLine } from './VariationAddonModal';
import type { DiningTableDto, MenuCategoryDto, MenuItemDto, OrderDto, WaiterCallDto } from './core/contracts';
import { MyTablesPage } from './pages/MyTablesPage';
import { FloorPlanPage } from './pages/FloorPlanPage';
import { NewOrderPage, type WaiterDraftLine } from './pages/NewOrderPage';
import { ActiveOrdersPage } from './pages/ActiveOrdersPage';
import { KitchenStatusPage } from './pages/KitchenStatusPage';
import { ReadyOrdersPage } from './pages/ReadyOrdersPage';
import { BillRequestPage } from './pages/BillRequestPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ShiftProfilePage } from './pages/ShiftProfilePage';

const ROUTES = [
  'my-tables',
  'floor',
  'new-order',
  'active',
  'kitchen',
  'ready',
  'bill-req',
  'notifications',
  'profile',
] as const;

type WaiterRoute = (typeof ROUTES)[number];

const NAV: { id: WaiterRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'my-tables', label: 'My Tables', icon: <Utensils size={16} /> },
  { id: 'floor', label: 'Areas & Tables', icon: <Grid size={16} /> },
  { id: 'new-order', label: 'New Order', icon: <PlusCircle size={16} /> },
  { id: 'active', label: 'Active Orders', icon: <ClipboardList size={16} /> },
  { id: 'kitchen', label: 'Kitchen Status', icon: <Flame size={16} /> },
  { id: 'ready', label: 'Ready Orders', icon: <CheckCircle size={16} /> },
  { id: 'bill-req', label: 'Bill Request', icon: <Receipt size={16} /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={16} /> },
  { id: 'profile', label: 'My Shift / Profile', icon: <User size={16} /> },
];

export default function App() {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const offline = useOfflineQueue('kalas:waiter:outbox', api);

  const [section, setSection] = usePanelRoute(ROUTES, 'my-tables');
  const [tables, setTables] = useState<DiningTableDto[]>([]);
  const [categories, setCategories] = useState<MenuCategoryDto[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemDto[]>([]);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCallDto[]>([]);
  const [notifications, setNotifications] = useState<{ id: string; text: string; time: string; kind?: 'call' | 'kitchen' | 'order' }[]>([]);

  const [selectedTableId, setSelectedTableId] = useState('');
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

  useEffect(() => {
    localStorage.setItem('kalas:waiter:draft', JSON.stringify(draftLines));
  }, [draftLines]);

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
      localStorage.removeItem('kalas:waiter:cachedMenu');
      localStorage.removeItem('kalas:waiter:cachedTables');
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
          { label: 'Waiter (Arjun Verma)', email: 'waiter@saffron.io', password: 'Password123!' },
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
  const readyOrders = orders.filter((o) => o.status === 'READY' || o.items.some((i) => i.kitchenStatus === 'READY'));
  const pendingCustomerOrders = orders.filter((o) => o.status === 'PENDING_WAITER');
  const alertCount = waiterCalls.length + pendingCustomerOrders.length;

  const handleSelectTable = (tableId: string, existingOrder: OrderDto | null, chairNumbers: number[] = []) => {
    setSelectedTableId(tableId);
    setSelectedChairNumbers(chairNumbers);
    setAddToOrderTarget(existingOrder);
    setSection('new-order');
  };

  const handleAddItems = (o: OrderDto) => {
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
          n.id === 'ready'
            ? readyOrders.length
            : n.id === 'active'
              ? pendingCustomerOrders.length || undefined
              : n.id === 'notifications'
                ? alertCount || notifications.length || undefined
                : n.id === 'profile'
                  ? offline.queue.length
                  : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as WaiterRoute)}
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

      {section === 'my-tables' && (
        <MyTablesPage tables={myTables} orders={orders} onSelectTable={handleSelectTable} />
      )}
      {section === 'floor' && (
        <FloorPlanPage tables={tables} orders={orders} onSelectTable={handleSelectTable} />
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
        />
      )}
      {section === 'active' && (
        <ActiveOrdersPage api={api} orders={orders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'kitchen' && (
        <KitchenStatusPage api={api} orders={orders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'ready' && (
        <ReadyOrdersPage api={api} orders={orders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'bill-req' && (
        <BillRequestPage api={api} orders={orders} tables={tables} onAddItems={handleAddItems} onReload={loadData} pushToast={pushToast} />
      )}
      {section === 'notifications' && (
        <NotificationsPage
          notifications={notifications}
          waiterCalls={waiterCalls}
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
