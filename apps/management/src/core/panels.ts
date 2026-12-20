export type ManagementPanelId = 'hotel-admin' | 'manager' | 'cashier' | 'kitchen';

export interface PanelDemoAccount {
  label: string;
  email: string;
  password: string;
  roleHint?: string;
}

export interface ManagementPanelDefinition {
  id: ManagementPanelId;
  label: string;
  shortLabel: string;
  pageTitle: string;
  description: string;
  routePrefix: `/${ManagementPanelId}`;
  defaultRoute: string;
  allowedRoles: readonly string[];
  preferredRole: string;
  demoAccounts: readonly PanelDemoAccount[];
}

export const MANAGEMENT_PANELS: readonly ManagementPanelDefinition[] = [
  {
    id: 'hotel-admin',
    label: 'Hotel Admin',
    shortLabel: 'Admin',
    pageTitle: 'Kalas Owner | Hotel Admin',
    description: 'Business owner dashboard, branches, menu, finance & setup',
    routePrefix: '/hotel-admin',
    defaultRoute: 'dashboard',
    allowedRoles: ['HOTEL_ADMIN'],
    preferredRole: 'HOTEL_ADMIN',
    demoAccounts: [
      {
        label: 'Saffron Heritage Owner',
        email: 'owner@saffron.io',
        password: 'Password123!',
        roleHint: 'HOTEL_ADMIN',
      },
      {
        label: 'Coastal Spice Owner (Tenant 2)',
        email: 'owner@coastal.io',
        password: 'Password123!',
        roleHint: 'HOTEL_ADMIN',
      },
    ],
  },
  {
    id: 'manager',
    label: 'Manager',
    shortLabel: 'Manager',
    pageTitle: 'Kalas Manager | Branch Ops',
    description: 'Day-to-day branch operations, staff shifts & approvals',
    routePrefix: '/manager',
    defaultRoute: 'dashboard',
    allowedRoles: ['HOTEL_MANAGER', 'HOTEL_ADMIN'],
    preferredRole: 'HOTEL_MANAGER',
    demoAccounts: [
      {
        label: 'Indiranagar Branch Manager',
        email: 'manager@saffron.io',
        password: 'Password123!',
        roleHint: 'HOTEL_MANAGER',
      },
    ],
  },
  {
    id: 'cashier',
    label: 'Cashier POS',
    shortLabel: 'Cashier',
    pageTitle: 'Kalas POS | Cashier Terminal',
    description: 'Fast billing, table view, KOTs, cash drawer & receipts',
    routePrefix: '/cashier',
    defaultRoute: 'tables',
    allowedRoles: ['CASHIER', 'HOTEL_MANAGER', 'HOTEL_ADMIN'],
    preferredRole: 'CASHIER',
    demoAccounts: [
      {
        label: 'Indiranagar Cashier',
        email: 'cashier@saffron.io',
        password: 'Password123!',
        roleHint: 'CASHIER',
      },
    ],
  },
  {
    id: 'kitchen',
    label: 'Kitchen Display',
    shortLabel: 'Kitchen',
    pageTitle: 'Kalas KDS | Kitchen Display',
    description: 'Real-time station routing, prep timers & bump screen',
    routePrefix: '/kitchen',
    defaultRoute: 'queue',
    allowedRoles: ['KITCHEN_STAFF', 'HOTEL_MANAGER', 'HOTEL_ADMIN'],
    preferredRole: 'KITCHEN_STAFF',
    demoAccounts: [
      {
        label: 'Kitchen Chef (Kabir Singh)',
        email: 'kitchen@saffron.io',
        password: 'Password123!',
        roleHint: 'KITCHEN_STAFF',
      },
    ],
  },
] as const;

export const PANEL_STORAGE_KEY = 'kalas:management:active-panel';

export function getPanelById(id: ManagementPanelId): ManagementPanelDefinition {
  return MANAGEMENT_PANELS.find((p) => p.id === id) ?? MANAGEMENT_PANELS[0];
}

export function resolvePanelFromPathname(pathname: string): ManagementPanelId | null {
  const firstSegment = pathname.replace(/^\/+|\/+$/g, '').split('/')[0] ?? '';
  if (firstSegment === 'owner') return 'hotel-admin';
  if (firstSegment === 'kds') return 'kitchen';
  const match = MANAGEMENT_PANELS.find((p) => p.id === firstSegment);
  return match ? match.id : null;
}

export function getStoredPanelId(): ManagementPanelId | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PANEL_STORAGE_KEY) ?? window.localStorage.getItem(PANEL_STORAGE_KEY);
    if (raw === 'hotel-admin' || raw === 'manager' || raw === 'cashier' || raw === 'kitchen') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveStoredPanelId(panelId: ManagementPanelId): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PANEL_STORAGE_KEY, panelId);
  } catch {
    // ignore storage errors
  }
}

export function getDefaultPanelForRole(role: string): ManagementPanelId {
  if (role === 'HOTEL_ADMIN') return 'hotel-admin';
  if (role === 'HOTEL_MANAGER') return 'manager';
  if (role === 'KITCHEN_STAFF') return 'kitchen';
  return 'cashier';
}

export function getAccessiblePanels(role: string): ManagementPanelDefinition[] {
  return MANAGEMENT_PANELS.filter((panel) => panel.allowedRoles.includes(role));
}

export function canAccessPanel(role: string, panelId: ManagementPanelId): boolean {
  return getPanelById(panelId).allowedRoles.includes(role);
}
