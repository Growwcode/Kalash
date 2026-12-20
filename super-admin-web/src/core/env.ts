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

export function getPanelEnv(defaults: {
  panelId: string;
  panelName: string;
  allowedRoles: string[];
  tokenStorage?: TokenStorageKind;
  idleTimeoutMinutes?: number;
}): PanelEnvConfig {
  const rawRoles = import.meta.env.VITE_ALLOWED_ROLES as string | undefined;
  const parsedRoles = rawRoles
    ? rawRoles.split(',').map((s) => s.trim()).filter(Boolean)
    : defaults.allowedRoles;

  const storageEnv = import.meta.env.VITE_TOKEN_STORAGE as string | undefined;
  const tokenStorage: TokenStorageKind =
    storageEnv === 'sessionStorage' || storageEnv === 'localStorage'
      ? storageEnv
      : (defaults.tokenStorage ?? 'sessionStorage');

  const idleEnv = Number(import.meta.env.VITE_IDLE_TIMEOUT_MINUTES);
  const idleTimeoutMinutes =
    Number.isFinite(idleEnv) && idleEnv > 0 ? idleEnv : (defaults.idleTimeoutMinutes ?? 30);

  const demoEnv = import.meta.env.VITE_ENABLE_DEMO_LOGIN as string | undefined;
  const enableDemoLogin = demoEnv !== 'false';

  return {
    panelId: (import.meta.env.VITE_PANEL_ID as string) || defaults.panelId,
    panelName: (import.meta.env.VITE_PANEL_NAME as string) || defaults.panelName,
    apiBaseUrl: ((import.meta.env.VITE_API_BASE_URL as string) ?? '').trim(),
    wsUrl: ((import.meta.env.VITE_WS_URL as string) ?? '').trim(),
    allowedRoles: parsedRoles,
    tokenStorage,
    idleTimeoutMinutes,
    enableDemoLogin,
    panelSalt: (import.meta.env.VITE_PANEL_SALT as string) || defaults.panelId,
  };
}
