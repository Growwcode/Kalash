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

let runtimeCustomerPortalUrl = '';
let runtimeConfigPromise: Promise<string> | null = null;

function normalizeBaseUrl(raw?: string | null): string {
  return (raw ?? '').trim().replace(/\/+$/, '');
}

/**
 * Resolves the live Customer QR Menu portal base URL:
 * 1. Backend runtime config `CUSTOMER_PORTAL_URL` (works for BOTH web and Desktop `.exe` with zero rebuild!)
 * 2. Optional `VITE_CUSTOMER_PORTAL_URL` env var (if set)
 * 3. When hosted on a subdomain (e.g. managemnet.growwcode.com), strips the subdomain -> https://growwcode.com
 * 4. Local dev fallback -> http://localhost:5177
 */
export function getCustomerPortalBaseUrl(): string {
  if (runtimeCustomerPortalUrl) return runtimeCustomerPortalUrl;

  const configured = normalizeBaseUrl(import.meta.env.VITE_CUSTOMER_PORTAL_URL as string | undefined);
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

/**
 * Fetches `CUSTOMER_PORTAL_URL` from Mbackend (`GET /api/v1/public/app-config`)
 * so both live web management and the Windows `.exe` desktop app always use the backend `.env`.
 */
export function fetchRuntimeCustomerPortalUrl(): Promise<string> {
  if (runtimeCustomerPortalUrl) return Promise.resolve(runtimeCustomerPortalUrl);
  if (runtimeConfigPromise) return runtimeConfigPromise;

  const apiBase = getApiBaseUrl();
  runtimeConfigPromise = fetch(`${apiBase}/api/v1/public/app-config`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
    .then(async (res) => {
      if (!res.ok) return getCustomerPortalBaseUrl();
      const json = (await res.json()) as { data?: { customerPortalUrl?: string } };
      const clean = normalizeBaseUrl(json?.data?.customerPortalUrl);
      if (clean) runtimeCustomerPortalUrl = clean;
      return getCustomerPortalBaseUrl();
    })
    .catch(() => getCustomerPortalBaseUrl())
    .finally(() => {
      runtimeConfigPromise = null;
    });

  return runtimeConfigPromise;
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
