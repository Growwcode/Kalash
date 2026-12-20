package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.config.CustomerPanelProperties;
import com.kalas.hospitality.domain.CustomerProfile;
import com.kalas.hospitality.domain.DiningTable;
import com.kalas.hospitality.domain.FeedbackRecord;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.domain.WaiterCall;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.CustomerService;
import com.kalas.hospitality.service.IdempotencyService;
import com.kalas.hospitality.service.WaiterCallService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class CustomerPublicController {
    private final CustomerService customerService;
    private final WaiterCallService waiterCallService;
    private final IdempotencyService idempotencyService;
    private final TenantAccessGuard guard;
    private final CustomerPanelProperties customerPanelProperties;
    private final String backendEnv;

    public CustomerPublicController(
            CustomerService customerService,
            WaiterCallService waiterCallService,
            IdempotencyService idempotencyService,
            TenantAccessGuard guard,
            CustomerPanelProperties customerPanelProperties,
            @Value("${app.env:development}") String backendEnv) {
        this.customerService = customerService;
        this.waiterCallService = waiterCallService;
        this.idempotencyService = idempotencyService;
        this.guard = guard;
        this.customerPanelProperties = customerPanelProperties;
        this.backendEnv = backendEnv;
    }

    @GetMapping("/public/panel-config/customer")
    public ApiResponse<Map<String, Object>> customerPanelConfig() {
        return ApiResponse.ok(Map.of(
                "panelId", customerPanelProperties.getPanelId(),
                "panelName", customerPanelProperties.getPanelName(),
                "wsUrl", customerPanelProperties.getWsUrl() != null ? customerPanelProperties.getWsUrl() : "",
                "allowedRoles", customerPanelProperties.getAllowedRolesList(),
                "tokenStorage", customerPanelProperties.getTokenStorage(),
                "idleTimeoutMinutes", customerPanelProperties.getIdleTimeoutMinutes(),
                "panelSalt", customerPanelProperties.getPanelSalt(),
                "enableDemoLogin", customerPanelProperties.isDemoLoginEnabled(backendEnv)
        ));
    }

    @GetMapping("/public/restaurants")
    public ApiResponse<List<Map<String, Object>>> restaurants() {
        return ApiResponse.ok(customerService.discoverRestaurants());
    }

    @GetMapping("/public/restaurants/{slug}/menu")
    public ApiResponse<Map<String, Object>> menu(
            @PathVariable String slug,
            @RequestParam(required = false) String branchId) {
        return ApiResponse.ok(customerService.publicMenu(slug, branchId));
    }

    @GetMapping("/public/restaurants/{slug}/tables")
    public ApiResponse<Map<String, Object>> tables(
            @PathVariable String slug,
            @RequestParam(required = false) String branchId) {
        return ApiResponse.ok(customerService.publicTables(slug, branchId));
    }

    @GetMapping("/public/table-qr/{tableId}")
    public ApiResponse<Map<String, Object>> tableQr(@PathVariable String tableId) {
        return ApiResponse.ok(customerService.resolveTableQr(tableId));
    }

    @PostMapping("/customer/tables/book/guest")
    public ApiResponse<DiningTable> bookTableGuest(@RequestBody CustomerService.CustomerTableBookingRequest req) {
        return ApiResponse.ok(customerService.bookTable(req, optionalPrincipal()));
    }

    @PostMapping("/customer/tables/book")
    public ApiResponse<DiningTable> bookTable(@RequestBody CustomerService.CustomerTableBookingRequest req) {
        TenantPrincipal customer = guard.requireTenantPermission("customer.orders.create_own");
        return ApiResponse.ok(customerService.bookTable(req, customer));
    }

    @PostMapping("/customer/cart/quote")
    public ApiResponse<Map<String, Object>> quote(@RequestBody CustomerService.CartQuoteRequest req) {
        return ApiResponse.ok(customerService.quoteCart(req, optionalPrincipal()));
    }

    @PostMapping("/customer/orders/guest")
    public ApiResponse<Order> guestOrder(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody CustomerService.CustomerOrderRequest req) {
        Order order = idempotencyService.execute(
                req.tenantId(),
                "GUEST_ORDER",
                idempotencyKey,
                Order.class,
                () -> customerService.placeCustomerOrder(req, optionalPrincipal())
        );
        return ApiResponse.ok(order);
    }

    @PostMapping("/customer/orders")
    public ApiResponse<Order> customerOrder(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody CustomerService.CustomerOrderRequest req) {
        TenantPrincipal customer = guard.requireTenantPermission("customer.orders.create_own");
        Order order = idempotencyService.execute(
                customer.tenantId(),
                "CUSTOMER_ORDER:" + customer.userId(),
                idempotencyKey,
                Order.class,
                () -> customerService.placeCustomerOrder(req, customer)
        );
        return ApiResponse.ok(order);
    }

    @GetMapping("/customer/orders")
    public ApiResponse<List<Order>> myOrders() {
        TenantPrincipal customer = guard.requireTenantPermission("customer.orders.read_own");
        return ApiResponse.ok(customerService.myOrders(customer));
    }

    @GetMapping("/customer/orders/{orderId}")
    public ApiResponse<Order> myOrder(@PathVariable String orderId) {
        TenantPrincipal customer = guard.requireTenantPermission("customer.orders.read_own");
        return ApiResponse.ok(customerService.myOrderDetail(customer, orderId));
    }

    @GetMapping("/customer/loyalty")
    public ApiResponse<CustomerProfile> loyalty() {
        TenantPrincipal customer = guard.requireTenantPermission("customer.loyalty.read_own");
        return ApiResponse.ok(customerService.myLoyaltyProfile(customer));
    }

    public record PreferencesBody(boolean marketingOptIn) {}

    @PatchMapping("/customer/preferences")
    public ApiResponse<CustomerProfile> updatePreferences(@RequestBody PreferencesBody body) {
        TenantPrincipal customer = guard.requireTenantPermission("customer.profile.update_own");
        return ApiResponse.ok(customerService.updatePreferences(customer, body.marketingOptIn()));
    }

    @PostMapping("/customer/feedback")
    public ApiResponse<FeedbackRecord> submitFeedback(@RequestBody FeedbackRecord feedback) {
        TenantPrincipal customer = guard.requireTenantPermission("customer.feedback.create");
        return ApiResponse.ok(customerService.submitFeedback(customer, feedback));
    }

    @PostMapping("/customer/waiter-calls/guest")
    public ApiResponse<WaiterCall> callWaiterGuest(@RequestBody WaiterCallService.CreateWaiterCallRequest req) {
        return ApiResponse.ok(waiterCallService.createCall(req, optionalPrincipal()));
    }

    @PostMapping("/customer/waiter-calls")
    public ApiResponse<WaiterCall> callWaiter(@RequestBody WaiterCallService.CreateWaiterCallRequest req) {
        TenantPrincipal customer = optionalPrincipal();
        if (customer == null) {
            return ApiResponse.ok(waiterCallService.createCall(req, null));
        }
        return ApiResponse.ok(waiterCallService.createCall(req, customer));
    }

    private TenantPrincipal optionalPrincipal() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof TenantPrincipal p) {
            return p;
        }
        return null;
    }
}
