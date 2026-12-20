import React from 'react';
import ReactDOM from 'react-dom/client';
import './core/styles.css';
import { AuthProvider, getPanelEnv, ToastProvider } from './core/ui';
import App from './App';

const panelEnv = getPanelEnv({
  panelId: 'super-admin',
  panelName: 'Kalas Super Admin',
  allowedRoles: 'PLATFORM_OWNER,PLATFORM_OPERATIONS,PLATFORM_SUPPORT,PLATFORM_FINANCE'.split(','),
  tokenStorage: 'sessionStorage',
  idleTimeoutMinutes: 15,
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <AuthProvider
        appId={panelEnv.panelId}
        allowedRoles={panelEnv.allowedRoles}
        cloudUrl={panelEnv.apiBaseUrl}
        tokenStorageKind={panelEnv.tokenStorage}
        idleTimeoutMinutes={panelEnv.idleTimeoutMinutes}
        panelSalt={panelEnv.panelSalt}
      >
        <App />
      </AuthProvider>
    </ToastProvider>
  </React.StrictMode>
);
