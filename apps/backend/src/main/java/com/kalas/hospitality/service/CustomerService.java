package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class CustomerService {
    private final TenantRepository tenantRepo;
    private final BranchRepository branchRepo;
    private final MenuCategoryRepository categoryRepo;
    private final MenuItemRepository menuItemRepo;
    private final OrderRepository orderRepo;
    private final KitchenTicketRepository ticketRepo;
    private final CustomerProfileRepository customerRepo;
    private final FeedbackRecordRepository feedbackRepo;
    private final DiningTableRepository tableRepo;
    private final OrderPricingEngine pricingEngine;
    private final OutboxService outboxService;
    private final TableSeatService tableSeatService;

    public CustomerService(
            TenantRepository tenantRepo,
            BranchRepository branchRepo,
            MenuCategoryRepository categoryRepo,
            MenuItemRepository menuItemRepo,
            OrderRepository orderRepo,
            KitchenTicketRepository ticketRepo,
            CustomerProfileRepository customerRepo,
            FeedbackRecordRepository feedbackRepo,
            DiningTableRepository tableRepo,
            OrderPricingEngine pricingEngine,
            OutboxService outboxService,
            TableSeatService tableSeatService) {
        this.tenantRepo = tenantRepo;
        this.branchRepo = branchRepo;
        this.categoryRepo = categoryRepo;
        this.menuItemRepo = menuItemRepo;
        this.orderRepo = orderRepo;
        this.ticketRepo = ticketRepo;
        this.customerRepo = customerRepo;
        this.feedbackRepo = feedbackRepo;
        this.tableRepo = tableRepo;
        this.pricingEngine = pricingEngine;
        this.outboxService = outboxService;
        this.tableSeatService = tableSeatService;
    }

    public List<Map<String, Object>> discoverRestaurants() {
        Map<String, Tenant> activeTenants = new HashMap<>();
        tenantRepo.findAll().stream()
                .filter(t -> "ACTIVE".equals(t.getStatus()) || "TRIAL".equals(t.getStatus()))
                .forEach(t -> activeTenants.put(t.getId(), t));

        List<Map<String, Object>> result = new ArrayList<>();
        for (Branch b : branchRepo.findByOnlineOrderingEnabledTrue()) {
            Tenant t = activeTenants.get(b.getTenantId());
            if (t == null || !"OPEN".equals(b.getStatus())) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("tenantId", t.getId());
            m.put("tenantName", t.getName());
            m.put("slug", t.getSlug());
            m.put("branchId", b.getId());
            m.put("branchName", b.getName());
            m.put("address", b.getAddress());
            m.put("businessHours", b.getBusinessHours());
            m.put("currency", "INR");
            m.put("deliveryEnabled", b.isDeliveryEnabled());
            m.put("pickupEnabled", b.isPickupEnabled());
            result.add(m);
        }
        return result;
    }

    public Map<String, Object> publicMenu(String slug, String branchId) {
        Tenant tenant = tenantRepo.findBySlug(slug)
                .orElseThrow(() -> ApiException.notFound("RESTAURANT_NOT_FOUND", "Restaurant not found."));
        List<Branch> branches = branchRepo.findByTenantId(tenant.getId());
        Branch selected = branchId != null && !branchId.isBlank()
                ? branches.stream().filter(b -> b.getId().equals(branchId)).findFirst().orElse(branches.getFirst())
                : branches.getFirst();
        List<MenuCategory> categories = categoryRepo.findByTenantIdOrderBySortOrderAsc(tenant.getId());
        List<MenuItem> items = menuItemRepo.findByTenantIdAndAvailableTrue(tenant.getId());

        return Map.of(
                "tenant", Map.of("id", tenant.getId(), "name", tenant.getName(), "slug", tenant.getSlug(), "category", tenant.getCategory()),
                "branches", branches,
                "selectedBranch", selected,
                "categories", categories,
                "items", items
        );
    }

    public record CartQuoteRequest(
            String tenantId,
            String branchId,
            String orderType,
            String couponCode,
            Integer redeemPoints,
            List<OrderPricingEngine.OrderLineInput> items) {}

    public Map<String, Object> quoteCart(CartQuoteRequest req, TenantPrincipal optionalCustomer) {
        Order.OrderTotals totals = computeServerQuote(req, optionalCustomer);
        return pricingEngine.quoteBreakdown(totals, req.couponCode());
    }

    public record CustomerOrderRequest(
            String tenantId,
            String branchId,
            String orderType,
            String tableId,
            List<Integer> chairNumbers,
            String couponCode,
            Integer redeemPoints,
            String customerName,
            String customerPhone,
            String paymentMethod,
            String paymentGatewayToken,
            List<OrderPricingEngine.OrderLineInput> items) {}

    public record CustomerTableBookingRequest(
            String tenantId,
            String branchId,
            String tableId,
            String customerName,
            String customerPhone,
            String reservationTime,
            String reservationStartDate,
            String reservationEndDate,
            String reservationStartTime,
            String reservationEndTime,
            Integer guestCount) {}

    public Map<String, Object> publicTables(String slug, String branchId) {
        return tableSeatService.getPublicTableAvailability(slug, branchId);
    }

    public DiningTable bookTable(CustomerTableBookingRequest req, TenantPrincipal customer) {
        return tableSeatService.bookFullTableForCustomer(
                req.tenantId(),
                req.branchId(),
                req.tableId(),
                req.customerName(),
                req.customerPhone(),
                req.reservationStartDate(),
                req.reservationEndDate(),
                req.reservationStartTime(),
                req.reservationEndTime(),
                req.reservationTime(),
                req.guestCount(),
                customer
        );
    }

    public Order placeCustomerOrder(CustomerOrderRequest req, TenantPrincipal customer) {
        Tenant tenant = tenantRepo.findById(req.tenantId())
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Restaurant not found."));
        if ("SUSPENDED".equals(tenant.getStatus())) {
            throw ApiException.forbidden("RESTAURANT_UNAVAILABLE", "Restaurant is currently not accepting online orders.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(req.branchId(), req.tenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));
        if (!branch.isOnlineOrderingEnabled()) {
            throw ApiException.badRequest("ONLINE_ORDERING_DISABLED", "Online ordering is disabled for this branch.");
        }

        String payMethod = req.paymentMethod() != null ? req.paymentMethod() : "GATEWAY";
        boolean payOfflineAtCounter = List.of("PAY_AT_PICKUP", "PAY_AT_COUNTER", "PAY_AT_TABLE").contains(payMethod);
        if (!payOfflineAtCounter
                && (req.paymentGatewayToken() == null || !req.paymentGatewayToken().startsWith("GW_VERIFIED_"))) {
            throw ApiException.badRequest("PAYMENT_VERIFICATION_FAILED", "Online payment could not be verified server-side.");
        }

        String orderType = req.orderType() != null ? req.orderType() : "ONLINE_PICKUP";
        DiningTable table = null;
        List<Integer> selectedChairs = List.of();
        if ("DINE_IN".equals(orderType) && req.tableId() != null && !req.tableId().isBlank()) {
            table = tableRepo.findByIdAndTenantId(req.tableId(), req.tenantId())
                    .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
            if (!req.branchId().equals(table.getBranchId())) {
                throw ApiException.forbidden("BRANCH_MISMATCH", "Table does not belong to selected branch.");
            }
            selectedChairs = tableSeatService.normalizeAndValidateChairs(table, req.chairNumbers());
            tableSeatService.validateChairAvailability(table, selectedChairs, null, customer, true);
        }

        List<Order.OrderItemSnapshot> snapshots = new ArrayList<>();
        for (OrderPricingEngine.OrderLineInput line : req.items()) {
            MenuItem menuItem = menuItemRepo.findByIdAndTenantId(line.menuItemId(), req.tenantId())
                    .orElseThrow(() -> ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found."));
            snapshots.add(pricingEngine.buildSnapshot(menuItem, line, orderType));
        }

        Order.OrderTotals totals = computeServerQuote(
                new CartQuoteRequest(req.tenantId(), req.branchId(), orderType, req.couponCode(), req.redeemPoints(), req.items()),
                customer
        );

        long seq = orderRepo.countByTenantIdAndBranchId(req.tenantId(), req.branchId()) + 1;
        Order order = new Order();
        order.setTenantId(req.tenantId());
        order.setBranchId(req.branchId());
        order.setOrderNumber(branch.getCode() + "-WEB-" + String.format("%04d", seq));
        order.setOrderType(orderType);
        if (table != null) {
            order.setTableId(table.getId());
            order.setChairNumbers(selectedChairs);
            order.setTableNumber(tableSeatService.formatTableNumber(table, selectedChairs));
            order.setPaxCount(selectedChairs.isEmpty() ? Math.max(1, table.getCapacity()) : selectedChairs.size());
        } else if ("DINE_IN".equals(orderType)) {
            order.setTableNumber("NA");
        }
        order.setCustomerId(customer != null ? customer.userId() : "guest:" + UUID.randomUUID());
        order.setCustomerName(customer != null ? customer.fullName() : (req.customerName() != null ? req.customerName() : "Guest Diner"));
        order.setCustomerPhone(req.customerPhone());
        order.setStatus("CONFIRMED");
        order.setItems(snapshots);
        order.setTotals(totals);
        order.setAppliedCoupon(req.couponCode());
        order.setCreatedBy(customer != null ? customer.userId() : "guest");
        order.setCreatedByName(order.getCustomerName());
        order.setSourceDeviceId("customer-web");
        order = orderRepo.save(order);

        if (table != null) {
            tableSeatService.syncTableOccupancy(req.tenantId(), table, false);
        }

        // Route to kitchen
        long kSeq = ticketRepo.countByTenantIdAndBranchId(req.tenantId(), req.branchId()) + 1;
        KitchenTicket ticket = new KitchenTicket();
        ticket.setTenantId(req.tenantId());
        ticket.setBranchId(req.branchId());
        ticket.setOrderId(order.getId());
        ticket.setOrderNumber(order.getOrderNumber());
        ticket.setTicketNumber("KOT-" + String.format("%04d", kSeq));
        ticket.setRevision(1);
        ticket.setTableNumber(order.getTableNumber());
        ticket.setOrderType(orderType);
        ticket.setStation("MAIN_KITCHEN");
        ticket.setStatus("PENDING");
        ticket.setTargetPrepMinutes(18);
        ticket.setItems(snapshots.stream().map(s -> {
            KitchenTicket.TicketItem ti = new KitchenTicket.TicketItem();
            ti.setLineId(s.getLineId());
            ti.setMenuItemId(s.getMenuItemId());
            ti.setName(s.getNameSnapshot());
            ti.setVariantName(s.getVariantName());
            ti.setQuantity(s.getQuantity());
            ti.setNotes(s.getNotes());
            return ti;
        }).toList());
        ticketRepo.save(ticket);

        if (customer != null) {
            int earnedPoints = (int) (totals.getTotalMinor() / 10_000L);
            int redeemed = req.redeemPoints() != null ? Math.max(0, req.redeemPoints()) : 0;
            customerRepo.findByTenantIdAndUserId(req.tenantId(), customer.userId()).ifPresent(profile -> {
                profile.setLoyaltyPoints(Math.max(0, profile.getLoyaltyPoints() - redeemed) + earnedPoints);
                profile.setTotalOrders(profile.getTotalOrders() + 1);
                profile.setTotalSpentMinor(profile.getTotalSpentMinor() + totals.getTotalMinor());
                customerRepo.save(profile);
            });
        }

        outboxService.recordAndBroadcast(req.tenantId(), req.branchId(), "ORDER", order.getId(), 1, "OrderCreated", "orders",
                Map.of("orderNumber", order.getOrderNumber(), "orderType", orderType));
        outboxService.recordAndBroadcast(req.tenantId(), req.branchId(), "KITCHEN_TICKET", ticket.getId(), 1, "KitchenTicketCreated", "kitchen",
                Map.of("ticketNumber", ticket.getTicketNumber(), "orderNumber", order.getOrderNumber()));
        return order;
    }

    public List<Order> myOrders(TenantPrincipal customer) {
        return orderRepo.findByCustomerIdOrderByCreatedAtDesc(customer.userId());
    }

    public Order myOrderDetail(TenantPrincipal customer, String orderId) {
        Order order = orderRepo.findById(orderId)
                .orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND", "Order not found."));
        if (!customer.userId().equals(order.getCustomerId())) {
            throw ApiException.forbidden("ORDER_ACCESS_DENIED", "You can only access your own orders.");
        }
        return order;
    }

    public CustomerProfile myLoyaltyProfile(TenantPrincipal customer) {
        return customerRepo.findByTenantIdAndUserId(customer.tenantId(), customer.userId())
                .orElseGet(() -> {
                    CustomerProfile p = new CustomerProfile();
                    p.setTenantId(customer.tenantId());
                    p.setUserId(customer.userId());
                    p.setFullName(customer.fullName());
                    p.setEmail(customer.email());
                    p.setLoyaltyPoints(120);
                    return customerRepo.save(p);
                });
    }

    public CustomerProfile updatePreferences(TenantPrincipal customer, boolean marketingOptIn) {
        CustomerProfile p = myLoyaltyProfile(customer);
        p.setMarketingOptIn(marketingOptIn);
        p.touch();
        return customerRepo.save(p);
    }

    public FeedbackRecord submitFeedback(TenantPrincipal customer, FeedbackRecord req) {
        req.setId(UUID.randomUUID().toString());
        req.setCustomerUserId(customer.userId());
        req.setCustomerName(customer.fullName());
        req.setStatus("OPEN");
        req.setCreatedAt(Instant.now());
        return feedbackRepo.save(req);
    }

    public List<CustomerProfile> listCustomersForTenant(String tenantId) {
        return customerRepo.findByTenantId(tenantId);
    }

    public List<FeedbackRecord> listFeedbackForBranch(String tenantId, String branchId) {
        return feedbackRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId);
    }

    public FeedbackRecord resolveFeedback(TenantPrincipal actor, String feedbackId, String resolutionNote) {
        FeedbackRecord f = feedbackRepo.findByIdAndTenantId(feedbackId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("FEEDBACK_NOT_FOUND", "Feedback not found."));
        f.setStatus("RESOLVED");
        f.setResolutionNote(resolutionNote);
        f.touch();
        return feedbackRepo.save(f);
    }

    private Order.OrderTotals computeServerQuote(CartQuoteRequest req, TenantPrincipal customer) {
        if (req.items() == null || req.items().isEmpty()) {
            throw ApiException.badRequest("EMPTY_CART", "Cart is empty.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(req.branchId(), req.tenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));
        String orderType = req.orderType() != null ? req.orderType() : "ONLINE_PICKUP";

        List<Order.OrderItemSnapshot> snaps = new ArrayList<>();
        for (OrderPricingEngine.OrderLineInput line : req.items()) {
            MenuItem mi = menuItemRepo.findByIdAndTenantId(line.menuItemId(), req.tenantId())
                    .orElseThrow(() -> ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found."));
            snaps.add(pricingEngine.buildSnapshot(mi, line, orderType));
        }

        Order.OrderTotals rawTotals = pricingEngine.calculateTotals(snaps, branch, orderType, 0, 0L);
        long couponDiscount = pricingEngine.calculateCouponDiscount(rawTotals.getSubtotalMinor(), req.couponCode());

        long loyaltyDiscount = 0L;
        if (req.redeemPoints() != null && req.redeemPoints() > 0) {
            if (customer == null) {
                throw ApiException.unauthorized("LOGIN_REQUIRED_FOR_LOYALTY", "Sign in to redeem loyalty points.");
            }
            CustomerProfile profile = myLoyaltyProfile(customer);
            if (req.redeemPoints() > profile.getLoyaltyPoints()) {
                throw ApiException.badRequest("INSUFFICIENT_LOYALTY_POINTS", "Requested loyalty points exceed available balance.");
            }
            loyaltyDiscount = req.redeemPoints() * 100L; // 1 point = INR 1.00
        }

        return pricingEngine.calculateTotals(snaps, branch, orderType, 0, couponDiscount + loyaltyDiscount);
    }
}
