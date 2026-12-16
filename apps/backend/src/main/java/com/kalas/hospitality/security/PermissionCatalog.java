package com.kalas.hospitality.security;

import java.util.List;
import java.util.Map;

public final class PermissionCatalog {
    private PermissionCatalog() {}

    public static final String PLATFORM_OWNER = "PLATFORM_OWNER";
    public static final String PLATFORM_OPERATIONS = "PLATFORM_OPERATIONS";
    public static final String PLATFORM_SUPPORT = "PLATFORM_SUPPORT";
    public static final String PLATFORM_FINANCE = "PLATFORM_FINANCE";
    public static final String HOTEL_ADMIN = "HOTEL_ADMIN";
    public static final String HOTEL_MANAGER = "HOTEL_MANAGER";
    public static final String CASHIER = "CASHIER";
    public static final String WAITER = "WAITER";
    public static final String KITCHEN_STAFF = "KITCHEN_STAFF";
    public static final String CUSTOMER = "CUSTOMER";

    private static final Map<String, List<String>> ROLE_PERMISSIONS = Map.ofEntries(
            Map.entry(PLATFORM_OWNER, List.of(
                    "platform.dashboard.read", "platform.tenants.read", "platform.tenants.create",
                    "platform.tenants.suspend", "platform.plans.manage", "platform.subscriptions.read",
                    "platform.feature_flags.manage", "platform.support.manage", "platform.audit.read",
                    "platform.settings.manage"
            )),
            Map.entry(PLATFORM_OPERATIONS, List.of(
                    "platform.dashboard.read", "platform.tenants.read", "platform.tenants.create",
                    "platform.feature_flags.manage", "platform.audit.read"
            )),
            Map.entry(PLATFORM_SUPPORT, List.of(
                    "platform.dashboard.read", "platform.tenants.read", "platform.support.manage",
                    "platform.audit.read"
            )),
            Map.entry(PLATFORM_FINANCE, List.of(
                    "platform.dashboard.read", "platform.tenants.read", "platform.subscriptions.read",
                    "platform.audit.read"
            )),
            Map.entry(HOTEL_ADMIN, List.of(
                    "business.settings.manage", "branches.manage", "staff.manage", "roles.assign",
                    "menu.manage", "orders.read_all", "orders.read_branch", "orders.create",
                    "orders.update_status", "orders.discard", "tables.manage", "kitchen.read", "billing.read",
                    "billing.create", "billing.print", "billing.reprint", "payments.collect",
                    "refunds.approve", "refunds.approve_limited", "discounts.approve_limited",
                    "inventory.manage", "inventory.read", "inventory.adjust_limited",
                    "purchases.request", "purchases.approve", "finance.read", "reports.read",
                    "reports.shift.read", "crm.manage", "shifts.manage", "branch.dashboard.read"
            )),
            Map.entry(HOTEL_MANAGER, List.of(
                    "branch.dashboard.read", "orders.read_branch", "orders.update_status", "orders.discard",
                    "tables.manage", "tables.assign", "staff.read_branch", "shifts.manage",
                    "kitchen.read", "inventory.read", "inventory.adjust_limited",
                    "purchases.request", "discounts.approve_limited", "refunds.approve_limited",
                    "reports.shift.read", "billing.read"
            )),
            Map.entry(CASHIER, List.of(
                    "menu.manage", "orders.read_branch", "orders.create", "orders.add_items", "orders.transfer_limited",
                    "orders.read_kitchen_status", "orders.request_cancel", "orders.discard", "orders.request_bill",
                    "billing.read", "billing.create", "billing.print", "billing.reprint", "payments.collect",
                    "cash_shift.open", "cash_shift.close", "discounts.apply_limited",
                    "refunds.request", "tables.read_assigned", "tables.assign", "tables.manage"
            )),
            Map.entry(WAITER, List.of(
                    "tables.read_assigned", "tables.assign", "orders.create", "orders.read_assigned",
                    "orders.add_items", "orders.request_cancel", "orders.read_kitchen_status",
                    "orders.request_bill", "orders.transfer_limited"
            )),
            Map.entry(KITCHEN_STAFF, List.of(
                    "kitchen.tickets.read_station", "kitchen.ticket.start",
                    "kitchen.item.ready", "kitchen.ticket.complete", "kitchen.ticket.recall"
            )),
            Map.entry(CUSTOMER, List.of(
                    "public.menu.read", "customer.profile.read_own", "customer.profile.update_own",
                    "customer.orders.create_own", "customer.orders.read_own",
                    "customer.feedback.create", "customer.loyalty.read_own"
            ))
    );

    public static List<String> defaultPermissionsForRole(String role) {
        return ROLE_PERMISSIONS.getOrDefault(role, List.of());
    }
}
