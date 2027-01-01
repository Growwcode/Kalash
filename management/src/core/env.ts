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

/**
 * Resolves the live Customer QR Menu portal base URL:
 * 1. Explicit `VITE_CUSTOMER_PORTAL_URL` env var (if set)
 * 2. When hosted on a subdomain (e.g. managemnet.growwcode.com), strips the subdomain -> https://growwcode.com
 * 3. Local dev fallback -> http://localhost:5177
 */
export function getCustomerPortalBaseUrl(): string {
  const configured = ((import.meta.env.VITE_CUSTOMER_PORTAL_URL as string | undefined) ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    const isLocalHost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);

    if (!isLocalHost && hostname.includes('.')) {
      const parts = hostname.split('.').filter(Boolean);
      const secondLevelSuffixes = new Set(['co', 'com', 'org', 'net', 'in', 'ac', 'gov']);
      const rootParts =
        parts.length >= 3 &&
        parts[parts.length - 1].length === 2 &&
        secondLevelSuffixes.has(parts[parts.length - 2].toLowerCase())
          ? parts.slice(-3)
          : parts.slice(-2);
      return `${protocol}//${rootParts.join('.')}`;
    }

    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
      return `${protocol}//${hostname}:5177`;
    }
  }

  return 'http://localhost:5177';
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
