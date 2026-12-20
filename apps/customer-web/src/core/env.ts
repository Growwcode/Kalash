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

export interface PanelDefaults {
  panelId: string;
  panelName: string;
  allowedRoles: string[];
  tokenStorage?: TokenStorageKind;
  idleTimeoutMinutes?: number;
  enableDemoLogin?: boolean;
  panelSalt?: string;
  wsUrl?: string;
}

export function getApiBaseUrl(): string {
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').trim().replace(/\/$/, '');
}

export function getPanelEnv(defaults: PanelDefaults): PanelEnvConfig {
  return {
    panelId: defaults.panelId,
    panelName: defaults.panelName,
    apiBaseUrl: getApiBaseUrl(),
    wsUrl: (defaults.wsUrl ?? '').trim(),
    allowedRoles: defaults.allowedRoles,
    tokenStorage: defaults.tokenStorage ?? 'localStorage',
    idleTimeoutMinutes: defaults.idleTimeoutMinutes ?? 120,
    enableDemoLogin: defaults.enableDemoLogin ?? true,
    panelSalt: defaults.panelSalt || defaults.panelId,
  };
}

/**
 * Fetches runtime panel configuration from the backend so `.env` only needs `VITE_API_BASE_URL`.
 * Falls back to `defaults` if the backend is temporarily unreachable.
 */
export async function fetchPanelConfig(defaults: PanelDefaults): Promise<PanelEnvConfig> {
  const fallback = getPanelEnv(defaults);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(`${fallback.apiBaseUrl}/api/v1/public/panel-config/${encodeURIComponent(defaults.panelId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return fallback;
    }
    const json = (await res.json()) as { data?: Partial<PanelEnvConfig> };
    const remote = json?.data;
    if (!remote) {
      return fallback;
    }

    const tokenStorage: TokenStorageKind =
      remote.tokenStorage === 'sessionStorage' || remote.tokenStorage === 'localStorage'
        ? remote.tokenStorage
        : fallback.tokenStorage;

    const idleTimeout = Number(remote.idleTimeoutMinutes);
    const allowedRoles = Array.isArray(remote.allowedRoles) && remote.allowedRoles.length > 0
      ? remote.allowedRoles.map((r) => String(r).trim()).filter(Boolean)
      : fallback.allowedRoles;

    return {
      panelId: remote.panelId?.trim() || fallback.panelId,
      panelName: remote.panelName?.trim() || fallback.panelName,
      apiBaseUrl: fallback.apiBaseUrl,
      wsUrl: typeof remote.wsUrl === 'string' ? remote.wsUrl.trim() : fallback.wsUrl,
      allowedRoles,
      tokenStorage,
      idleTimeoutMinutes: Number.isFinite(idleTimeout) && idleTimeout > 0 ? idleTimeout : fallback.idleTimeoutMinutes,
      enableDemoLogin: typeof remote.enableDemoLogin === 'boolean' ? remote.enableDemoLogin : fallback.enableDemoLogin,
      panelSalt: remote.panelSalt?.trim() || fallback.panelSalt,
    };
  } catch {
    return fallback;
  } finally {
    window.clearTimeout(timer);
  }
}
