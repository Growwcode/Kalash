import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './core/styles.css';
import { AuthProvider, fetchPanelConfig, getPanelEnv, type PanelEnvConfig, ToastProvider } from './core/ui';
import App from './App';

const CUSTOMER_PANEL_DEFAULTS = {
  panelId: 'customer',
  panelName: 'Menu & Ordering',
  allowedRoles: ['CUSTOMER'],
  tokenStorage: 'localStorage' as const,
  idleTimeoutMinutes: 120,
  enableDemoLogin: true,
};

function CustomerBootstrap() {
  const [panelEnv, setPanelEnv] = useState<PanelEnvConfig>(() => getPanelEnv(CUSTOMER_PANEL_DEFAULTS));

  useEffect(() => {
    let active = true;
    void fetchPanelConfig(CUSTOMER_PANEL_DEFAULTS).then((cfg) => {
      if (active) setPanelEnv(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <ToastProvider>
      <AuthProvider
        appId={panelEnv.panelId}
        allowedRoles={panelEnv.allowedRoles}
        cloudUrl={panelEnv.apiBaseUrl}
        wsUrl={panelEnv.wsUrl}
        tokenStorageKind={panelEnv.tokenStorage}
        idleTimeoutMinutes={panelEnv.idleTimeoutMinutes}
        panelSalt={panelEnv.panelSalt}
        enableDemoLogin={panelEnv.enableDemoLogin}
      >
        <App />
      </AuthProvider>
    </ToastProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CustomerBootstrap />
  </React.StrictMode>
);
