export const ROLES = {
  PLATFORM_OWNER: 'PLATFORM_OWNER',
  PLATFORM_OPERATIONS: 'PLATFORM_OPERATIONS',
  PLATFORM_SUPPORT: 'PLATFORM_SUPPORT',
  PLATFORM_FINANCE: 'PLATFORM_FINANCE',
  HOTEL_ADMIN: 'HOTEL_ADMIN',
  HOTEL_MANAGER: 'HOTEL_MANAGER',
  CASHIER: 'CASHIER',
  WAITER: 'WAITER',
  KITCHEN_STAFF: 'KITCHEN_STAFF',
  CUSTOMER: 'CUSTOMER',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

export const PERMISSIONS = {
  // Platform / Super Admin
  PLATFORM_DASHBOARD_READ: 'platform.dashboard.read',
  PLATFORM_TENANTS_READ: 'platform.tenants.read',
  PLATFORM_TENANTS_CREATE: 'platform.tenants.create',
  PLATFORM_TENANTS_SUSPEND: 'platform.tenants.suspend',
  PLATFORM_PLANS_MANAGE: 'platform.plans.manage',
  PLATFORM_SUBSCRIPTIONS_READ: 'platform.subscriptions.read',
  PLATFORM_FEATURE_FLAGS_MANAGE: 'platform.feature_flags.manage',
  PLATFORM_SUPPORT_MANAGE: 'platform.support.manage',
  PLATFORM_AUDIT_READ: 'platform.audit.read',
  PLATFORM_SETTINGS_MANAGE: 'platform.settings.manage',

  // Hotel Admin / Owner
  BUSINESS_SETTINGS_MANAGE: 'business.settings.manage',
  BRANCHES_MANAGE: 'branches.manage',
  STAFF_MANAGE: 'staff.manage',
  ROLES_ASSIGN: 'roles.assign',
  MENU_MANAGE: 'menu.manage',
  ORDERS_READ_ALL: 'orders.read_all',
  BILLING_READ: 'billing.read',
  REFUNDS_APPROVE: 'refunds.approve',
  INVENTORY_MANAGE: 'inventory.manage',
  PURCHASES_APPROVE: 'purchases.approve',
  FINANCE_READ: 'finance.read',
  REPORTS_READ: 'reports.read',
  CRM_MANAGE: 'crm.manage',

  // Manager
  BRANCH_DASHBOARD_READ: 'branch.dashboard.read',
  ORDERS_READ_BRANCH: 'orders.read_branch',
  ORDERS_UPDATE_STATUS: 'orders.update_status',
  TABLES_MANAGE: 'tables.manage',
  STAFF_READ_BRANCH: 'staff.read_branch',
  SHIFTS_MANAGE: 'shifts.manage',
  KITCHEN_READ: 'kitchen.read',
  INVENTORY_READ: 'inventory.read',
  INVENTORY_ADJUST_LIMITED: 'inventory.adjust_limited',
  PURCHASES_REQUEST: 'purchases.request',
  DISCOUNTS_APPROVE_LIMITED: 'discounts.approve_limited',
  REFUNDS_APPROVE_LIMITED: 'refunds.approve_limited',
  REPORTS_SHIFT_READ: 'reports.shift.read',

  // Cashier
  ORDERS_CREATE: 'orders.create',
  BILLING_CREATE: 'billing.create',
  BILLING_PRINT: 'billing.print',
  BILLING_REPRINT: 'billing.reprint',
  PAYMENTS_COLLECT: 'payments.collect',
  CASH_SHIFT_OPEN: 'cash_shift.open',
  CASH_SHIFT_CLOSE: 'cash_shift.close',
  DISCOUNTS_APPLY_LIMITED: 'discounts.apply_limited',
  REFUNDS_REQUEST: 'refunds.request',

  // Waiter
  TABLES_READ_ASSIGNED: 'tables.read_assigned',
  TABLES_ASSIGN: 'tables.assign',
  ORDERS_READ_ASSIGNED: 'orders.read_assigned',
  ORDERS_ADD_ITEMS: 'orders.add_items',
  ORDERS_REQUEST_CANCEL: 'orders.request_cancel',
  ORDERS_READ_KITCHEN_STATUS: 'orders.read_kitchen_status',
  ORDERS_REQUEST_BILL: 'orders.request_bill',
  ORDERS_TRANSFER_LIMITED: 'orders.transfer_limited',

  // Kitchen
  KITCHEN_TICKETS_READ_STATION: 'kitchen.tickets.read_station',
  KITCHEN_TICKET_START: 'kitchen.ticket.start',
  KITCHEN_ITEM_READY: 'kitchen.item.ready',
  KITCHEN_TICKET_COMPLETE: 'kitchen.ticket.complete',
  KITCHEN_TICKET_RECALL: 'kitchen.ticket.recall',
  KITCHEN_STATION_MANAGE_LIMITED: 'kitchen.station.manage_limited',

  // Customer
  PUBLIC_MENU_READ: 'public.menu.read',
  CUSTOMER_PROFILE_READ_OWN: 'customer.profile.read_own',
  CUSTOMER_PROFILE_UPDATE_OWN: 'customer.profile.update_own',
  CUSTOMER_ORDERS_CREATE_OWN: 'customer.orders.create_own',
  CUSTOMER_ORDERS_READ_OWN: 'customer.orders.read_own',
  CUSTOMER_FEEDBACK_CREATE: 'customer.feedback.create',
  CUSTOMER_LOYALTY_READ_OWN: 'customer.loyalty.read_own',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export function hasPermission(userPermissions: readonly string[] | undefined, required: string): boolean {
  if (!userPermissions || userPermissions.length === 0) return false;
  return userPermissions.includes(required) || userPermissions.includes('*');
}

export function hasAnyPermission(userPermissions: readonly string[] | undefined, required: readonly string[]): boolean {
  if (!userPermissions || userPermissions.length === 0) return false;
  return required.some((perm) => hasPermission(userPermissions, perm));
}

export function formatMoneyMinor(amountMinor: number | undefined | null, currency = 'INR'): string {
  const safeMinor = typeof amountMinor === 'number' && Number.isFinite(amountMinor) ? amountMinor : 0;
  const major = safeMinor / 100;
  try {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency} ${major.toFixed(2)}`;
  }
}

export function createIdempotencyKey(prefix = 'cmd'): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function formatElapsedSeconds(createdAtIso: string, nowMs = Date.now()): { seconds: number; label: string } {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdAtIso).getTime()) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return {
    seconds: diffSec,
    label: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
  };
}

/**
 * Formats a table label cleanly with its area name, preventing duplicate "Table Table 1".
 * Example: formatTableWithArea('Table 1', 'AC room') -> 'AC room · Table 1'
 */
export function formatTableWithArea(tableNumber?: string | null, sectionName?: string | null): string {
  const raw = String(tableNumber ?? '').trim();
  if (!raw || raw === 'NA') return '';
  const tablePart = /^table\b/i.test(raw) ? raw : `Table ${raw}`;
  const areaPart = String(sectionName ?? '').trim();
  return areaPart ? `${areaPart} · ${tablePart}` : tablePart;
}

