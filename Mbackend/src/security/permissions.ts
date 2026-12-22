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

export const STAFF_ROLES: readonly string[] = [
  ROLES.HOTEL_ADMIN,
  ROLES.HOTEL_MANAGER,
  ROLES.CASHIER,
  ROLES.WAITER,
  ROLES.KITCHEN_STAFF,
];

export const PLATFORM_ROLES: readonly string[] = [
  ROLES.PLATFORM_OWNER,
  ROLES.PLATFORM_OPERATIONS,
  ROLES.PLATFORM_SUPPORT,
  ROLES.PLATFORM_FINANCE,
];

const ROLE_PERMISSIONS: Record<string, string[]> = {
  PLATFORM_OWNER: [
    'platform.dashboard.read', 'platform.tenants.read', 'platform.tenants.create',
    'platform.tenants.suspend', 'platform.plans.manage', 'platform.subscriptions.read',
    'platform.feature_flags.manage', 'platform.support.manage', 'platform.audit.read',
    'platform.settings.manage',
  ],
  PLATFORM_OPERATIONS: [
    'platform.dashboard.read', 'platform.tenants.read', 'platform.tenants.create',
    'platform.feature_flags.manage', 'platform.audit.read',
  ],
  PLATFORM_SUPPORT: [
    'platform.dashboard.read', 'platform.tenants.read', 'platform.support.manage',
    'platform.audit.read',
  ],
  PLATFORM_FINANCE: [
    'platform.dashboard.read', 'platform.tenants.read', 'platform.subscriptions.read',
    'platform.audit.read',
  ],
  HOTEL_ADMIN: [
    'business.settings.manage', 'branches.manage', 'staff.manage', 'roles.assign',
    'menu.manage', 'orders.read_all', 'orders.read_branch', 'orders.create',
    'orders.update_status', 'orders.discard', 'tables.manage', 'kitchen.read', 'billing.read',
    'billing.create', 'billing.print', 'billing.reprint', 'payments.collect',
    'refunds.approve', 'refunds.approve_limited', 'discounts.approve_limited',
    'inventory.manage', 'inventory.read', 'inventory.adjust_limited',
    'purchases.request', 'purchases.approve', 'finance.read', 'reports.read',
    'reports.shift.read', 'crm.manage', 'shifts.manage', 'branch.dashboard.read',
  ],
  HOTEL_MANAGER: [
    'branch.dashboard.read', 'orders.read_branch', 'orders.update_status', 'orders.discard',
    'tables.manage', 'tables.assign', 'staff.read_branch', 'shifts.manage',
    'kitchen.read', 'inventory.read', 'inventory.adjust_limited',
    'purchases.request', 'discounts.approve_limited', 'refunds.approve_limited',
    'reports.shift.read', 'billing.read',
  ],
  CASHIER: [
    'menu.manage', 'orders.read_branch', 'orders.create', 'orders.add_items', 'orders.transfer_limited',
    'orders.read_kitchen_status', 'orders.request_cancel', 'orders.discard', 'orders.request_bill',
    'billing.read', 'billing.create', 'billing.print', 'billing.reprint', 'payments.collect',
    'cash_shift.open', 'cash_shift.close', 'discounts.apply_limited',
    'refunds.request', 'tables.read_assigned', 'tables.assign', 'tables.manage',
  ],
  WAITER: [
    'tables.read_assigned', 'tables.assign', 'orders.create', 'orders.read_assigned',
    'orders.add_items', 'orders.request_cancel', 'orders.read_kitchen_status',
    'orders.request_bill', 'orders.transfer_limited',
  ],
  KITCHEN_STAFF: [
    'kitchen.tickets.read_station', 'kitchen.ticket.start',
    'kitchen.item.ready', 'kitchen.ticket.complete', 'kitchen.ticket.recall',
  ],
  CUSTOMER: [
    'public.menu.read', 'customer.profile.read_own', 'customer.profile.update_own',
    'customer.orders.create_own', 'customer.orders.read_own',
    'customer.feedback.create', 'customer.loyalty.read_own',
  ],
};

export function defaultPermissionsForRole(role: string): string[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export interface TenantPrincipal {
  userId: string;
  email: string;
  fullName: string;
  platformUser: boolean;
  membershipId: string;
  tenantId: string | null;
  branchId: string | null;
  allowedBranchIds: string[];
  role: string;
  permissions: string[];
}

export function principalHasPermission(p: TenantPrincipal, perm: string): boolean {
  return Array.isArray(p.permissions) && (p.permissions.includes(perm) || p.permissions.includes('*'));
}

export function principalCanAccessBranch(p: TenantPrincipal, targetBranchId?: string | null): boolean {
  if (!targetBranchId || !targetBranchId.trim()) return true;
  if (p.role === ROLES.HOTEL_ADMIN && (!p.allowedBranchIds || p.allowedBranchIds.length === 0)) {
    return true;
  }
  return Array.isArray(p.allowedBranchIds) && p.allowedBranchIds.includes(targetBranchId);
}
