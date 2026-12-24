import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  LoginView,
  MANAGEMENT_PANELS,
  type ManagementPanelId,
  PanelLoader,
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

const loadHotelAdminApp = () => import('./panels/hotel-admin/App');
const loadManagerApp = () => import('./panels/manager/App');
const loadCashierApp = () => import('./panels/cashier/App');
const loadKitchenApp = () => import('./panels/kitchen/App');

const HotelAdminApp = React.lazy(loadHotelAdminApp);
const ManagerApp = React.lazy(loadManagerApp);
const CashierApp = React.lazy(loadCashierApp);
const KitchenApp = React.lazy(loadKitchenApp);

function preloadPanelChunk(panelId: ManagementPanelId) {
  if (panelId === 'hotel-admin') void loadHotelAdminApp();
  else if (panelId === 'manager') void loadManagerApp();
  else if (panelId === 'cashier') void loadCashierApp();
  else if (panelId === 'kitchen') void loadKitchenApp();
}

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

function FirstTimeSetupView({ onComplete }: { onComplete: (email: string, password: string) => Promise<void> }) {
  const { api } = useAuth();
  const [form, setForm] = useState({
    hotelName: '',
    address: '',
    phone: '',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.ownerPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/v1/setup/initialize', form);
      await onComplete(form.ownerEmail.trim().toLowerCase(), form.ownerPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete hotel setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: 'var(--bg)',
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="k-card"
        style={{ width: '100%', maxWidth: 460, padding: 28, display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Register Your Hotel</h1>
          <p className="k-muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
            First-time setup only. Once registered, this page will never appear again.
          </p>
        </div>
        {error && <div className="k-banner k-banner-danger">{error}</div>}
        <div className="k-field" style={{ margin: 0 }}>
          <label className="k-label">Hotel Name *</label>
          <input
            className="k-input"
            required
            placeholder="e.g. Hotel Royal Spice"
            value={form.hotelName}
            onChange={(e) => setForm({ ...form, hotelName: e.target.value })}
          />
        </div>
        <div className="k-grid k-grid-2" style={{ gap: 10 }}>
          <div className="k-field" style={{ margin: 0 }}>
            <label className="k-label">Phone</label>
            <input
              className="k-input"
              placeholder="+91..."
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="k-field" style={{ margin: 0 }}>
            <label className="k-label">Address</label>
            <input
              className="k-input"
              placeholder="City / Area"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="k-field" style={{ margin: 0 }}>
            <label className="k-label">Admin Full Name *</label>
            <input
              className="k-input"
              required
              placeholder="Owner Name"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
            />
          </div>
          <div className="k-field" style={{ margin: 0 }}>
            <label className="k-label">Admin Email *</label>
            <input
              className="k-input"
              type="email"
              required
              placeholder="owner@hotel.com"
              value={form.ownerEmail}
              onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
            />
          </div>
          <div className="k-field" style={{ margin: 0 }}>
            <label className="k-label">Admin Password (min 6 chars) *</label>
            <input
              className="k-input"
              type="password"
              required
              minLength={6}
              placeholder="Create password"
              value={form.ownerPassword}
              onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
            />
          </div>
        </div>
        <button type="submit" className="k-btn k-btn-primary" disabled={submitting} style={{ justifyContent: 'center', padding: '10px 14px' }}>
          {submitting ? 'Setting up hotel...' : 'Create Hotel & Sign In'}
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const { api, user, loading, login } = useAuth();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [setupChecked, setSetupChecked] = useState(false);
  const [selectedPanelId, setSelectedPanelId] = useState<ManagementPanelId>(() => {
    const fromUrl = typeof window !== 'undefined' ? resolvePanelFromPathname(window.location.pathname) : null;
    if (fromUrl) return fromUrl;
    return getStoredPanelId() ?? 'hotel-admin';
  });

  useEffect(() => {
    preloadPanelChunk(selectedPanelId);
  }, [selectedPanelId]);

  useEffect(() => {
    if (user || setupChecked) return;
    let active = true;
    api
      .get<{ needsSetup: boolean }>('/api/v1/setup/status')
      .then((res) => {
        if (active) setNeedsSetup(Boolean(res?.needsSetup));
      })
      .catch(() => {
        if (active) setNeedsSetup(false);
      })
      .finally(() => {
        if (active) setSetupChecked(true);
      });
    return () => {
      active = false;
    };
  }, [api, setupChecked, user]);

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
    return <PanelLoader title="Kalas Management" subtitle="Verifying your session..." />;
  }

  if (!user) {
    if (needsSetup) {
      return (
        <FirstTimeSetupView
          onComplete={async (email, password) => {
            setNeedsSetup(false);
            const profile = await login(email, password, 'HOTEL_ADMIN');
            handleAuthenticated('hotel-admin', profile.activeRole);
          }}
        />
      );
    }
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
        fallback={<PanelLoader title={activePanel.label} subtitle="Opening panel..." />}
      >
        {effectivePanelId === 'hotel-admin' && <HotelAdminApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'manager' && <ManagerApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'cashier' && <CashierApp panelSwitcher={panelSwitcher} />}
        {effectivePanelId === 'kitchen' && <KitchenApp panelSwitcher={panelSwitcher} />}
      </Suspense>
    </RouteBasePathProvider>
  );
}
