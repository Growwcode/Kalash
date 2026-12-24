export type TokenStorageKind = 'localStorage' | 'sessionStorage';

export interface PanelEnvConfig {
  panelId: string;
  panelName: string;
  apiBaseUrl: string;
  wsUrl: string;
  allowedRoles: string[];
  tokenStorage: TokenStorageKind;
  idleTimeoutMinutes: number;
  enableDemoLogin: boolean;
  panelSalt: string;
}

export function getApiBaseUrl(): string {
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '')
    .trim()
    .replace(/\/$/, '');
}

export function getPanelEnv(defaults: {
  panelId: string;
  panelName: string;
  allowedRoles: string[];
  tokenStorage?: TokenStorageKind;
  idleTimeoutMinutes?: number;
  enableDemoLogin?: boolean;
  panelSalt?: string;
}): PanelEnvConfig {
  const apiBaseUrl = getApiBaseUrl();
  const wsUrl = apiBaseUrl.startsWith('http')
    ? `${apiBaseUrl.replace(/^http/, 'ws')}/ws`
    : '';

  return {
    panelId: defaults.panelId,
    panelName: defaults.panelName,
    apiBaseUrl,
    wsUrl,
    allowedRoles: defaults.allowedRoles,
    tokenStorage: defaults.tokenStorage ?? 'sessionStorage',
    idleTimeoutMinutes: defaults.idleTimeoutMinutes ?? 30,
    enableDemoLogin: defaults.enableDemoLogin ?? false,
    panelSalt: defaults.panelSalt || defaults.panelId,
  };
}
