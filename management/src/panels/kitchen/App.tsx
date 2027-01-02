import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flame,
  History,
  Settings,
} from 'lucide-react';
import { AppShell, LoginView, PanelLoader, capList, readPanelCache, useAuth, usePanelRoute, useRealtimeBranch, useToast, writePanelCache } from '../../core/ui';
import { hasAnyPermission, PERMISSIONS } from '../../core/permissions';
import type { KitchenTicketDto } from '../../core/contracts';
import type { KitchenStationDto } from './components/KitchenTicketBoard';
import { KitchenQueuePage } from './pages/KitchenQueuePage';
import { CompletedTicketsPage } from './pages/CompletedTicketsPage';
import { StationSettingsPage } from './pages/StationSettingsPage';

const ROUTES = [
  'queue',
  'completed',
  'settings',
] as const;

type KitchenRoute = (typeof ROUTES)[number];

const NAV: { id: KitchenRoute; label: string; icon: React.ReactNode }[] = [
  { id: 'queue', label: 'Kitchen Queue', icon: <Flame size={16} /> },
  { id: 'completed', label: 'Completed', icon: <History size={16} /> },
  { id: 'settings', label: 'Station Settings', icon: <Settings size={16} /> },
];

interface KitchenCacheSnapshot {
  tickets: KitchenTicketDto[];
  stations: KitchenStationDto[];
  selectedStation?: string;
}

export default function App({ panelSwitcher }: { panelSwitcher?: React.ReactNode } = {}) {
  const { api, user, loading, activeBranchId, accessToken } = useAuth();
  const { pushToast } = useToast();
  const [section, setSection] = usePanelRoute(ROUTES, 'queue');

  const initialCacheScope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
  const initialBootCacheRef = useRef<{ scope: string; data: KitchenCacheSnapshot | null } | null>(null);
  if (initialBootCacheRef.current === null) {
    initialBootCacheRef.current = {
      scope: initialCacheScope,
      data: initialCacheScope ? readPanelCache<KitchenCacheSnapshot>('kitchen', user?.id, activeBranchId) : null,
    };
  }
  const bootCache = initialBootCacheRef.current.data;

  const [selectedStation, setSelectedStation] = useState(() => bootCache?.selectedStation || 'ALL');
  const [tickets, setTickets] = useState<KitchenTicketDto[]>(() => bootCache?.tickets ?? []);
  const [stations, setStations] = useState<KitchenStationDto[]>(() => bootCache?.stations ?? []);
  const [nowMs, setNowMs] = useState(Date.now());
  const [initialLoaded, setInitialLoaded] = useState(() => Boolean(bootCache));
  const hydratedScopeRef = useRef(initialCacheScope);

  useEffect(() => {
    const scope = user?.id && activeBranchId ? `${user.id}:${activeBranchId}` : '';
    if (hydratedScopeRef.current === scope) return;
    hydratedScopeRef.current = scope;
    const cached = scope ? readPanelCache<KitchenCacheSnapshot>('kitchen', user?.id, activeBranchId) : null;
    if (cached) {
      setTickets(cached.tickets ?? []);
      setStations(cached.stations ?? []);
      if (cached.selectedStation) setSelectedStation(cached.selectedStation);
      setInitialLoaded(true);
    } else {
      setInitialLoaded(false);
    }
  }, [activeBranchId, user?.id]);

  useEffect(() => {
    if (!initialLoaded || !user?.id || !activeBranchId) return;
    const timer = window.setTimeout(() => {
      writePanelCache<KitchenCacheSnapshot>('kitchen', user.id, activeBranchId, {
        tickets: capList(tickets, 200),
        stations,
        selectedStation,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeBranchId, initialLoaded, selectedStation, stations, tickets, user?.id]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadData = useCallback(async () => {
    if (!user || !activeBranchId) return;
    try {
      const [kts, sts] = await Promise.all([
        api.get<KitchenTicketDto[]>(`/api/v1/kitchen/tickets?branchId=${activeBranchId}`),
        api.get<KitchenStationDto[]>(`/api/v1/kitchen/stations?branchId=${activeBranchId}`),
      ]);
      setTickets(kts);
      setStations(sts);
    } catch {
      // keep existing state on transient error
    } finally {
      setInitialLoaded(true);
    }
  }, [activeBranchId, api, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useRealtimeBranch({
    accessToken,
    branchId: activeBranchId || null,
    topics: ['kitchen', 'orders'],
    onEvent: (msg) => {
      if (msg.eventType === 'KitchenTicketCreated') {
        pushToast(`New ticket: ${String(msg.payload.ticketNumber ?? '')} (${String(msg.payload.station ?? '')})`, 'info');
      }
      void loadData();
    },
  });

  if (loading || (user && activeBranchId && !initialLoaded)) {
    return <PanelLoader title="Kitchen Display (KDS)" subtitle="Loading live station tickets..." />;
  }
  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Kitchen Display (KDS)"
        panelDescription="Real-Time Station Routing, Prep Timers & Bump Screen"
      />
    );
  }

  const canManageStations = hasAnyPermission(user.permissions, [
    PERMISSIONS.KITCHEN_STATION_MANAGE_LIMITED,
    PERMISSIONS.KITCHEN_READ,
    PERMISSIONS.BRANCHES_MANAGE,
  ]);

  const handleSelectStation = (stationCode: string) => {
    setSelectedStation(stationCode);
  };

  const sharedBoardProps = {
    tickets,
    stations,
    selectedStation,
    onSelectStation: handleSelectStation,
    nowMs,
    api,
    onReload: loadData,
    pushToast,
  };

  return (
    <AppShell
      brandTitle="Kalas KDS"
      brandSubtitle="Kitchen Display PWA"
      navItems={NAV.map((n) => ({
        ...n,
        badge:
          n.id === 'queue'
            ? tickets.filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED').length
            : undefined,
      }))}
      activeSection={section}
      onSelectSection={(id) => setSection(id as KitchenRoute)}
      showBranchSelector={false}
      topbarExtra={panelSwitcher}
    >
      {section === 'queue' && <KitchenQueuePage {...sharedBoardProps} />}
      {section === 'completed' && <CompletedTicketsPage {...sharedBoardProps} />}
      {section === 'settings' && (
        <StationSettingsPage
          api={api}
          stations={stations}
          canManageStations={canManageStations}
          onReload={loadData}
          pushToast={pushToast}
        />
      )}
    </AppShell>
  );
}
