import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  LoginView,
  MANAGEMENT_PANELS,
  type ManagementPanelId,
  RouteBasePathProvider,
  canAccessPanel,
  getAccessiblePanels,
  getDefaultPanelForRole,
  getPanelById,
  getStoredPanelId,
  resolvePanelFromPathname,
  saveStoredPanelId,
  useAuth,
} from './core/ui';

const HotelAdminApp = React.lazy(() => import('./panels/hotel-admin/App'));
const ManagerApp = React.lazy(() => import('./panels/manager/App'));
const CashierApp = React.lazy(() => import('./panels/cashier/App'));
const KitchenApp = React.lazy(() => import('./panels/kitchen/App'));

function PanelSwitcher({
  activePanelId,
  allowedPanels,
  onSwitch,
}: {
  activePanelId: ManagementPanelId;
  allowedPanels: ReturnType<typeof getAccessiblePanels>;
  onSwitch: (next: ManagementPanelId) => void;
}) {
  if (allowedPanels.length <= 1) return null;
  return (
    <label className="k-panel-switcher" title="Switch active management panel">
      <span className="k-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>Panel</span>
      <select
        className="k-select k-panel-switcher-select"
        aria-label="Switch active panel"
        value={activePanelId}
        onChange={(e) => onSwitch(e.target.value as ManagementPanelId)}
      >
        {allowedPanels.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  const [selectedPanelId, setSelectedPanelId] = useState<ManagementPanelId>(() => {
    const fromUrl = typeof window !== 'undefined' ? resolvePanelFromPathname(window.location.pathname) : null;
    if (fromUrl) return fromUrl;
    return getStoredPanelId() ?? 'hotel-admin';
  });

  const switchPanel = useCallback((nextPanelId: ManagementPanelId, replace = false) => {
    const panel = getPanelById(nextPanelId);
    setSelectedPanelId(nextPanelId);
    saveStoredPanelId(nextPanelId);
    if (typeof window !== 'undefined') {
      const targetPath = `${panel.routePrefix}/${panel.defaultRoute}`;
      if (window.location.pathname !== targetPath) {
        if (replace) {
          window.history.replaceState(null, '', targetPath);
        } else {
          window.history.pushState(null, '', targetPath);
        }
      }
    }
  }, []);

  // Keep panel selection synced with browser back/forward navigation.
  useEffect(() => {
    const onPopState = () => {
      const fromUrl = resolvePanelFromPathname(window.location.pathname);
      if (!fromUrl) return;
      if (user && !canAccessPanel(user.activeRole, fromUrl)) {
        const fallback = getDefaultPanelForRole(user.activeRole);
        switchPanel(fallback, true);
        return;
      }
      setSelectedPanelId(fromUrl);
      saveStoredPanelId(fromUrl);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [switchPanel, user]);

  // Enforce panel authorization whenever a logged-in user loads or refreshes.
  useEffect(() => {
    if (!user) return;
    const fromUrl = typeof window !== 'undefined' ? resolvePanelFromPathname(window.location.pathname) : null;
    if (fromUrl && canAccessPanel(user.activeRole, fromUrl)) {
      if (selectedPanelId !== fromUrl) {
        setSelectedPanelId(fromUrl);
      }
      saveStoredPanelId(fromUrl);
      return;
    }
    if (!canAccessPanel(user.activeRole, selectedPanelId)) {
      const fallback = getDefaultPanelForRole(user.activeRole);
      switchPanel(fallback, true);
    } else if (!fromUrl) {
      switchPanel(selectedPanelId, true);
    }
  }, [selectedPanelId, switchPanel, user]);

  // Update browser tab title dynamically.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!user) {
      document.title = 'Kalas Management | Sign In';
      return;
    }
    document.title = getPanelById(selectedPanelId).pageTitle;
  }, [selectedPanelId, user]);

  const handleSelectLoginPanel = useCallback((panelId: ManagementPanelId) => {
    setSelectedPanelId(panelId);
    saveStoredPanelId(panelId);
    if (typeof window !== 'undefined') {
      const targetPath = getPanelById(panelId).routePrefix;
      if (!window.location.pathname.startsWith(targetPath)) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  }, []);

  const handleAuthenticated = useCallback((panelId: ManagementPanelId, activeRole: string) => {
    const targetPanel = canAccessPanel(activeRole, panelId) ? panelId : getDefaultPanelForRole(activeRole);
    switchPanel(targetPanel, true);
  }, [switchPanel]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
        Loading Kalas Management...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        panelTitle="Kalas Management"
        panelDescription="Single sign-in for Hotel Admin, Manager, Cashier POS & Kitchen"
        panels={MANAGEMENT_PANELS}
        selectedPanelId={selectedPanelId}
        onSelectPanel={handleSelectLoginPanel}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const effectivePanelId = canAccessPanel(user.activeRole, selectedPanelId)
    ? selectedPanelId
    : getDefaultPanelForRole(user.activeRole);
  const activePanel = getPanelById(effectivePanelId);
  const accessiblePanels = getAccessiblePanels(user.activeRole);
  const panelSwitcher = (
    <PanelSwitcher
      activePanelId={effectivePanelId}
      allowedPanels={accessiblePanels}
      onSwitch={(next) => switchPanel(next, false)}
    />
  );

  return (
    <RouteBasePathProvider basePath={activePanel.routePrefix}>
      <Suspense
        fallback={
          <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}>
            Loading {activePanel.label}...
          </div>
        }
      >
        {effectivePanelId === 'hotel-admin' && <HotelAdminApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'manager' && <ManagerApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'cashier' && <CashierApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'kitchen' && <KitchenApp panelSwitcher={panelSwitcher} />}
      </Suspense>
    </RouteBasePathProvider>
  );
}
