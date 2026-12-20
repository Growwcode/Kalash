package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class OrderService {
    private final OrderRepository orderRepo;
    private final BranchRepository branchRepo;
    private final MenuItemRepository menuItemRepo;
    private final DiningTableRepository tableRepo;
    private final KitchenTicketRepository ticketRepo;
    private final KitchenStationRepository stationRepo;
    private final ApprovalRequestRepository approvalRepo;
    private final RecipeRepository recipeRepo;
    private final IngredientRepository ingredientRepo;
    private final StockMovementRepository stockMovementRepo;
    private final OrderPricingEngine pricingEngine;
    private final OutboxService outboxService;
    private final AuditService auditService;
    private final TableSeatService tableSeatService;
    private final SequenceCounterService counterService;

    public OrderService(
            OrderRepository orderRepo,
            BranchRepository branchRepo,
            MenuItemRepository menuItemRepo,
            DiningTableRepository tableRepo,
            KitchenTicketRepository ticketRepo,
            KitchenStationRepository stationRepo,
            ApprovalRequestRepository approvalRepo,
            RecipeRepository recipeRepo,
            IngredientRepository ingredientRepo,
            StockMovementRepository stockMovementRepo,
            OrderPricingEngine pricingEngine,
            OutboxService outboxService,
            AuditService auditService,
            TableSeatService tableSeatService) {
        this(
                orderRepo, branchRepo, menuItemRepo, tableRepo, ticketRepo, stationRepo,
                approvalRepo, recipeRepo, ingredientRepo, stockMovementRepo,
                pricingEngine, outboxService, auditService, tableSeatService, null
        );
    }

    @Autowired
    public OrderService(
            OrderRepository orderRepo,
            BranchRepository branchRepo,
            MenuItemRepository menuItemRepo,
            DiningTableRepository tableRepo,
            KitchenTicketRepository ticketRepo,
            KitchenStationRepository stationRepo,
            ApprovalRequestRepository approvalRepo,
            RecipeRepository recipeRepo,
            IngredientRepository ingredientRepo,
            StockMovementRepository stockMovementRepo,
            OrderPricingEngine pricingEngine,
            OutboxService outboxService,
            AuditService auditService,
            TableSeatService tableSeatService,
            SequenceCounterService counterService) {
        this.orderRepo = orderRepo;
        this.branchRepo = branchRepo;
        this.menuItemRepo = menuItemRepo;
        this.tableRepo = tableRepo;
        this.ticketRepo = ticketRepo;
        this.stationRepo = stationRepo;
        this.approvalRepo = approvalRepo;
        this.recipeRepo = recipeRepo;
        this.ingredientRepo = ingredientRepo;
        this.stockMovementRepo = stockMovementRepo;
        this.pricingEngine = pricingEngine;
        this.outboxService = outboxService;
        this.auditService = auditService;
        this.tableSeatService = tableSeatService;
        this.counterService = counterService;
    }

    private String allocateOrderNumber(String tenantId, String branchId, String branchCode) {
        String key = "ORDER:" + tenantId + ":" + branchId;
        long seq = counterService != null
                ? counterService.next(key, () -> orderRepo.countByTenantIdAndBranchId(tenantId, branchId))
                : orderRepo.countByTenantIdAndBranchId(tenantId, branchId) + 1;
        return branchCode + "-" + String.format("%04d", seq);
    }

    private String allocateTicketNumber(String tenantId, String branchId) {
        String key = "KOT:" + tenantId + ":" + branchId;
        long seq = counterService != null
                ? counterService.next(key, () -> ticketRepo.countByTenantIdAndBranchId(tenantId, branchId))
                : ticketRepo.countByTenantIdAndBranchId(tenantId, branchId) + 1;
        return "KOT-" + String.format("%04d", seq);
    }

    public record CreateOrderRequest(
            String branchId,
            String orderType,
            String tableId,
            List<Integer> chairNumbers,
            String customerName,
            boolean saveAsDraft,
            Boolean saveAsHold,
            Integer paxCount,
            String orderNote,
            String customerPhone,
            String deliveryAddress,
            String assignedWaiterId,
            String assignedWaiterName,
            Boolean complimentary,
            Boolean loyaltyApplied,
            Boolean sendFeedbackSms,
            Boolean bogoApplied,
            Integer discountPercent,
            String discountReason,
            String sourceDeviceId,
            Boolean sendToKitchen,
            List<OrderPricingEngine.OrderLineInput> items) {}

    public record AddOrderItemsRequest(List<OrderPricingEngine.OrderLineInput> items, Boolean sendToKitchen) {}

    public Order createOrder(TenantPrincipal actor, String branchId, CreateOrderRequest req) {
        if (req.items() == null || req.items().isEmpty()) {
            throw ApiException.badRequest("EMPTY_ORDER", "Order must contain at least one item.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(branchId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));
        String orderType = req.orderType() != null ? req.orderType() : "DINE_IN";

        DiningTable table = null;
        List<Integer> selectedChairs = List.of();
        boolean isHold = Boolean.TRUE.equals(req.saveAsHold());
        if ("DINE_IN".equals(orderType) && req.tableId() != null && !req.tableId().isBlank()) {
            table = tableRepo.findByIdAndTenantId(req.tableId(), actor.tenantId())
                    .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
            if (!branchId.equals(table.getBranchId())) {
                throw ApiException.forbidden("BRANCH_MISMATCH", "Table does not belong to selected branch.");
            }
            selectedChairs = tableSeatService.normalizeAndValidateChairs(table, req.chairNumbers());
            if (!req.saveAsDraft() && !isHold) {
                tableSeatService.validateChairAvailability(table, selectedChairs, null, null, false);
            }
        }

        List<Order.OrderItemSnapshot> snapshots = buildSnapshots(actor.tenantId(), req.items(), orderType);
        boolean isComplimentary = Boolean.TRUE.equals(req.complimentary());
        boolean isBogo = Boolean.TRUE.equals(req.bogoApplied());
        int discountPct = req.discountPercent() != null ? Math.max(0, req.discountPercent()) : 0;
        long extraDiscount = isBogo ? computeBogoDiscount(snapshots) : 0L;
        Order.OrderTotals totals = isComplimentary
                ? complimentaryTotals(snapshots)
                : pricingEngine.calculateTotals(snapshots, branch, orderType, discountPct, extraDiscount);

        String orderNum = allocateOrderNumber(actor.tenantId(), branchId, branch.getCode());

        Order order = new Order();
        order.setTenantId(actor.tenantId());
        order.setBranchId(branchId);
        order.setOrderNumber(orderNum);
        order.setOrderType(orderType);
        if (table != null) {
            order.setTableId(table.getId());
            order.setChairNumbers(selectedChairs);
            order.setTableNumber(tableSeatService.formatTableNumber(table, selectedChairs));
        } else if ("DINE_IN".equals(orderType)) {
            order.setChairNumbers(List.of());
            order.setTableNumber("NA");
        }
        order.setCustomerName(req.customerName());
        order.setCustomerPhone(req.customerPhone());
        order.setDeliveryAddress(req.deliveryAddress());
        order.setPaxCount(req.paxCount());
        order.setOrderNote(req.orderNote());
        order.setAssignedWaiterId(req.assignedWaiterId());
        order.setAssignedWaiterName(req.assignedWaiterName());
        order.setComplimentary(isComplimentary);
        order.setBogoApplied(isBogo);
        order.setLoyaltyApplied(req.loyaltyApplied() == null || req.loyaltyApplied());
        order.setSendFeedbackSms(req.sendFeedbackSms() == null || req.sendFeedbackSms());
        order.setStatus(isHold ? "HOLD" : (req.saveAsDraft() ? "DRAFT" : "CONFIRMED"));
        order.setItems(snapshots);
        order.setTotals(totals);
        order.setDiscountPercentApplied(discountPct);
        order.setDiscountReason(isComplimentary ? "Complimentary" : (isBogo ? "BOGO Offer" : req.discountReason()));
        order.setCreatedBy(actor.userId());
        order.setCreatedByName(actor.fullName());
        order.setSourceDeviceId(req.sourceDeviceId() != null ? req.sourceDeviceId() : "web");
        boolean shouldDispatchKot = req.sendToKitchen() == null || Boolean.TRUE.equals(req.sendToKitchen());
        order.setRevision(1);
        order.setKotCount(!req.saveAsDraft() && !isHold && shouldDispatchKot ? 1 : 0);
        order = orderRepo.save(order);

        if (!isHold && table != null) {
            if (!req.saveAsDraft() && req.assignedWaiterName() != null) {
                table.setAssignedWaiterId(req.assignedWaiterId());
                table.setAssignedWaiterName(req.assignedWaiterName());
            }
            tableSeatService.syncTableOccupancy(actor.tenantId(), table, false);
        }
        if (!req.saveAsDraft() && !isHold) {
            if (shouldDispatchKot) {
                dispatchKitchenTickets(order, snapshots);
            }
            deductRecipeIngredients(order, snapshots, actor.email());
        }
        outboxService.recordAndBroadcast(
                actor.tenantId(), branchId, "ORDER", order.getId(), 1, "OrderCreated", "orders",
                Map.of("orderNumber", order.getOrderNumber(), "status", order.getStatus(), "totalMinor", order.getTotals().getTotalMinor())
        );
        return order;
    }

    public Order updateOrderDetails(TenantPrincipal actor, String orderId, CreateOrderRequest req) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (List.of("PAID", "CANCELLED", "BILLED").contains(order.getStatus())) {
            throw ApiException.badRequest("ORDER_CLOSED", "Cannot modify a " + order.getStatus().toLowerCase() + " order.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(order.getBranchId(), actor.tenantId()).orElse(null);
        String orderType = req.orderType() != null ? req.orderType() : order.getOrderType();
        order.setOrderType(orderType);
        boolean dispatchNow = !Boolean.TRUE.equals(req.saveAsHold()) && !req.saveAsDraft();
        if ("DINE_IN".equals(orderType) && req.tableId() != null && !req.tableId().isBlank()) {
            DiningTable reqTable = tableRepo.findByIdAndTenantId(req.tableId(), actor.tenantId())
                    .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
            List<Integer> chairs = tableSeatService.normalizeAndValidateChairs(reqTable, req.chairNumbers());
            if (dispatchNow) {
                tableSeatService.validateChairAvailability(reqTable, chairs, order.getId(), null, false);
            }
            order.setTableId(reqTable.getId());
            order.setChairNumbers(chairs);
            order.setTableNumber(tableSeatService.formatTableNumber(reqTable, chairs));
        } else if (order.getTableId() == null) {
            order.setChairNumbers(List.of());
            order.setTableNumber("DINE_IN".equals(orderType) ? "NA" : null);
        }

        if (req.customerName() != null) order.setCustomerName(req.customerName());
        if (req.customerPhone() != null) order.setCustomerPhone(req.customerPhone());
        if (req.deliveryAddress() != null) order.setDeliveryAddress(req.deliveryAddress());
        if (req.paxCount() != null) order.setPaxCount(req.paxCount());
        if (req.orderNote() != null) order.setOrderNote(req.orderNote());
        if (req.assignedWaiterName() != null) {
            order.setAssignedWaiterId(req.assignedWaiterId());
            order.setAssignedWaiterName(req.assignedWaiterName());
        }
        if (req.complimentary() != null) order.setComplimentary(req.complimentary());
        if (req.bogoApplied() != null) order.setBogoApplied(req.bogoApplied());
        if (req.loyaltyApplied() != null) order.setLoyaltyApplied(req.loyaltyApplied());
        if (req.sendFeedbackSms() != null) order.setSendFeedbackSms(req.sendFeedbackSms());

        List<Order.OrderItemSnapshot> snapshots = (req.items() != null && !req.items().isEmpty())
                ? buildSnapshots(actor.tenantId(), req.items(), orderType)
                : order.getItems();
        order.setItems(snapshots);

        int discountPct = req.discountPercent() != null ? Math.max(0, req.discountPercent()) : order.getDiscountPercentApplied();
        order.setDiscountPercentApplied(discountPct);
        if (req.discountReason() != null) order.setDiscountReason(req.discountReason());
        long extraDiscount = order.isBogoApplied() ? computeBogoDiscount(snapshots) : 0L;
        order.setTotals(order.isComplimentary()
                ? complimentaryTotals(snapshots)
                : pricingEngine.calculateTotals(snapshots, branch, orderType, discountPct, extraDiscount));

        boolean shouldDispatchKot = req.sendToKitchen() == null || Boolean.TRUE.equals(req.sendToKitchen());
        boolean wasInactive = "HOLD".equals(order.getStatus()) || "DRAFT".equals(order.getStatus());
        if (Boolean.TRUE.equals(req.saveAsHold())) {
            order.setStatus("HOLD");
        } else if (dispatchNow && wasInactive) {
            if (order.getTableId() != null) {
                List<Integer> checkChairs = order.getChairNumbers();
                String checkOrderId = order.getId();
                tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                        .ifPresent(t -> tableSeatService.validateChairAvailability(t, checkChairs, checkOrderId, null, false));
            }
            order.setStatus("CONFIRMED");
            if (shouldDispatchKot) {
                order.setKotCount(order.getKotCount() + 1);
            }
        }
        order.setRevision(order.getRevision() + 1);
        order.touch();
        Order savedOrder = orderRepo.save(order);

        if (dispatchNow && wasInactive) {
            if (savedOrder.getTableId() != null) {
                tableRepo.findByIdAndTenantId(savedOrder.getTableId(), actor.tenantId())
                        .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
            }
            if (shouldDispatchKot) {
                dispatchKitchenTickets(savedOrder, snapshots);
            }
            deductRecipeIngredients(savedOrder, snapshots, actor.email());
        }
        outboxService.recordAndBroadcast(actor.tenantId(), savedOrder.getBranchId(), "ORDER", savedOrder.getId(), savedOrder.getRevision(),
                "OrderUpdated", "orders", Map.of("orderNumber", savedOrder.getOrderNumber(), "status", savedOrder.getStatus()));
        return savedOrder;
    }

    public Order discardHoldOrder(TenantPrincipal actor, String orderId) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (!"HOLD".equals(order.getStatus()) && !"DRAFT".equals(order.getStatus())) {
            throw ApiException.badRequest("NOT_HOLD_ORDER", "Only Hold or Draft orders can be discarded directly.");
        }
        order.setStatus("CANCELLED");
        order.touch();
        order = orderRepo.save(order);
        auditService.record(actor, actor.tenantId(), order.getBranchId(), "HOLD_ORDER_DISCARDED", "Order", orderId, "Discarded Hold/Draft bill", "HOLD", "CANCELLED");
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(),
                "OrderUpdated", "orders", Map.of("orderNumber", order.getOrderNumber(), "status", order.getStatus()));
        return order;
    }

    /**
     * Allows Cashiers, Managers, and Owners to directly discard/cancel unpaid orders even after
     * kitchen preparation has begun, restoring deducted stock, cancelling open KOTs, and freeing seats.
     */
    public Order discardActiveOrder(TenantPrincipal actor, String orderId, String reason) {
        Order order = getAuthorizedOrder(actor, orderId);
        String oldStatus = order.getStatus();
        if ("CANCELLED".equals(oldStatus)) {
            return order;
        }
        if ("BILLED".equals(oldStatus) || "PAID".equals(oldStatus)) {
            throw ApiException.badRequest(
                    "ORDER_ALREADY_BILLED",
                    "Billed or paid orders cannot be discarded directly. Issue a refund or credit note instead."
            );
        }
        String cleanReason = (reason != null && !reason.isBlank()) ? reason.trim() : "Customer cancelled at counter";
        order.setStatus("CANCELLED");
        order.setRevision(order.getRevision() + 1);
        order.touch();
        order = orderRepo.save(order);

        restoreRecipeIngredientsIfDeducted(order, actor.email());
        cancelOpenKitchenTickets(order);
        if (order.getTableId() != null) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }
        auditService.record(actor, actor.tenantId(), order.getBranchId(), "ORDER_DISCARDED", "Order", orderId,
                cleanReason, oldStatus, "CANCELLED");
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(),
                "OrderStatusChanged", "orders", Map.of("orderNumber", order.getOrderNumber(), "status", "CANCELLED"));
        return order;
    }

    /**
     * Cancels/discards a single item (or part of its quantity) from an active or kitchen order,
     * recalculates order totals, removes/updates kitchen tickets, and auto-cancels the full order
     * if the removed item was the last remaining item.
     */
    public Order removeOrderItem(
            TenantPrincipal actor,
            String orderId,
            String lineId,
            Integer quantityToRemove,
            String reason) {
        Order order = getAuthorizedOrder(actor, orderId);
        String oldStatus = order.getStatus();
        if ("BILLED".equals(oldStatus) || "PAID".equals(oldStatus) || "CANCELLED".equals(oldStatus)) {
            throw ApiException.badRequest(
                    "ORDER_CLOSED",
                    "Items cannot be removed from a " + oldStatus.toLowerCase() + " order."
            );
        }

        List<Order.OrderItemSnapshot> currentItems = order.getItems() != null ? order.getItems() : List.of();
        Order.OrderItemSnapshot target = currentItems.stream()
                .filter(i -> Objects.equals(lineId, i.getLineId()))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("ORDER_LINE_NOT_FOUND", "Order item not found."));

        int removeQty = (quantityToRemove == null || quantityToRemove >= target.getQuantity())
                ? target.getQuantity()
                : Math.max(1, quantityToRemove);
        int remainingQty = target.getQuantity() - removeQty;

        List<Order.OrderItemSnapshot> updatedItems = new ArrayList<>();
        for (Order.OrderItemSnapshot snap : currentItems) {
            if (!Objects.equals(lineId, snap.getLineId())) {
                updatedItems.add(snap);
            } else if (remainingQty > 0) {
                snap.setQuantity(remainingQty);
                updatedItems.add(snap);
            }
        }

        String cleanReason = (reason != null && !reason.isBlank())
                ? reason.trim()
                : "Cancelled item: " + target.getNameSnapshot();

        if (updatedItems.isEmpty()) {
            return discardActiveOrder(actor, orderId, cleanReason);
        }

        Branch branch = branchRepo.findByIdAndTenantId(order.getBranchId(), actor.tenantId()).orElse(null);
        order.setItems(updatedItems);
        order.setTotals(recalculateOrderTotals(order, branch, updatedItems));
        order.setRevision(order.getRevision() + 1);
        order.touch();
        order = orderRepo.save(order);

        if (!"DRAFT".equals(oldStatus) && !"HOLD".equals(oldStatus)) {
            restoreSingleItemRecipeIngredients(order, target, removeQty, actor.email());
            syncKitchenTicketsAfterItemRemoval(order, target, remainingQty, removeQty);
        }
        if (order.getTableId() != null) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }
        auditService.record(actor, actor.tenantId(), order.getBranchId(), "ORDER_ITEM_CANCELLED", "Order", orderId,
                cleanReason + " (qty -" + removeQty + ")", oldStatus, order.getStatus());
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(),
                "OrderUpdated", "orders", Map.of("orderNumber", order.getOrderNumber(), "status", order.getStatus()));
        return order;
    }

    private Order.OrderTotals recalculateOrderTotals(
            Order order,
            Branch branch,
            List<Order.OrderItemSnapshot> items) {
        if (order.isComplimentary()) {
            return complimentaryTotals(items);
        }
        long extraDiscount = order.isBogoApplied() ? computeBogoDiscount(items) : 0L;
        return pricingEngine.calculateTotals(items, branch, order.getOrderType(), order.getDiscountPercentApplied(), extraDiscount);
    }

    private List<Order.OrderItemSnapshot> buildSnapshots(String tenantId, List<OrderPricingEngine.OrderLineInput> inputs, String orderType) {
        Set<String> itemIds = inputs.stream()
                .map(OrderPricingEngine.OrderLineInput::menuItemId)
                .collect(Collectors.toSet());
        Map<String, MenuItem> byId = menuItemRepo.findByTenantIdAndIdIn(tenantId, itemIds).stream()
                .collect(Collectors.toMap(MenuItem::getId, m -> m, (a, b) -> a));
        List<Order.OrderItemSnapshot> snapshots = new ArrayList<>(inputs.size());
        for (OrderPricingEngine.OrderLineInput line : inputs) {
            MenuItem menuItem = byId.get(line.menuItemId());
            if (menuItem == null) {
                throw ApiException.notFound("MENU_ITEM_NOT_FOUND", "Menu item not found: " + line.menuItemId());
            }
            snapshots.add(pricingEngine.buildSnapshot(menuItem, line, orderType));
        }
        return snapshots;
    }

    private long computeBogoDiscount(List<Order.OrderItemSnapshot> items) {
        int totalQty = items.stream().mapToInt(Order.OrderItemSnapshot::getQuantity).sum();
        if (totalQty < 2) return 0L;
        return items.stream()
                .mapToLong(i -> i.getUnitPriceMinor() + i.getModifierTotalMinor())
                .min()
                .orElse(0L);
    }

    private Order.OrderTotals complimentaryTotals(List<Order.OrderItemSnapshot> items) {
        long subtotal = items.stream()
                .mapToLong(i -> (i.getUnitPriceMinor() + i.getModifierTotalMinor()) * i.getQuantity())
                .sum();
        Order.OrderTotals totals = new Order.OrderTotals();
        totals.setSubtotalMinor(subtotal);
        totals.setDiscountMinor(subtotal);
        totals.setServiceChargeMinor(0L);
        totals.setDeliveryFeeMinor(0L);
        totals.setTaxMinor(0L);
        totals.setTotalMinor(0L);
        totals.setCurrency("INR");
        return totals;
    }

    public Order confirmDraft(TenantPrincipal actor, String orderId) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (!"DRAFT".equals(order.getStatus())) {
            throw ApiException.badRequest("ORDER_NOT_DRAFT", "Only draft orders can be confirmed.");
        }
        if (order.getTableId() != null) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.validateChairAvailability(t, order.getChairNumbers(), order.getId(), null, false));
        }
        order.setStatus("CONFIRMED");
        order.touch();
        Order savedOrder = orderRepo.save(order);

        if (savedOrder.getTableId() != null) {
            tableRepo.findByIdAndTenantId(savedOrder.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }
        dispatchKitchenTickets(savedOrder, savedOrder.getItems());
        deductRecipeIngredients(savedOrder, savedOrder.getItems(), actor.email());
        outboxService.recordAndBroadcast(actor.tenantId(), savedOrder.getBranchId(), "ORDER", savedOrder.getId(), 1, "OrderCreated", "orders",
                Map.of("orderNumber", savedOrder.getOrderNumber(), "status", savedOrder.getStatus()));
        return savedOrder;
    }

    /**
     * Waiter/manager/owner confirms a customer order and dispatches kitchen tickets.
     */
    public Order acceptPendingOrder(TenantPrincipal actor, String orderId) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (!"PENDING_WAITER".equals(order.getStatus())) {
            throw ApiException.badRequest("ORDER_NOT_PENDING", "Only customer orders awaiting confirmation can be sent to kitchen.");
        }
        if (order.getTableId() != null) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.validateChairAvailability(t, order.getChairNumbers(), order.getId(), null, false));
        }
        order.setStatus("CONFIRMED");
        if (order.getAssignedWaiterId() == null || order.getAssignedWaiterId().isBlank()) {
            order.setAssignedWaiterId(actor.userId());
            order.setAssignedWaiterName(actor.fullName());
        }
        order.setRevision(order.getRevision() + 1);
        order.touch();
        Order savedOrder = orderRepo.save(order);

        if (savedOrder.getTableId() != null) {
            tableRepo.findByIdAndTenantId(savedOrder.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }
        dispatchKitchenTickets(savedOrder, savedOrder.getItems());
        deductRecipeIngredients(savedOrder, savedOrder.getItems(), actor.email());
        auditService.record(actor, actor.tenantId(), savedOrder.getBranchId(), "ORDER_ACCEPTED_TO_KITCHEN", "Order",
                savedOrder.getId(), "Customer order confirmed and sent to kitchen", "PENDING_WAITER", "CONFIRMED");
        outboxService.recordAndBroadcast(actor.tenantId(), savedOrder.getBranchId(), "ORDER", savedOrder.getId(), savedOrder.getRevision(),
                "OrderAccepted", "orders",
                Map.of(
                        "orderNumber", savedOrder.getOrderNumber(),
                        "status", savedOrder.getStatus(),
                        "tableNumber", savedOrder.getTableNumber() != null ? savedOrder.getTableNumber() : "",
                        "acceptedBy", actor.fullName() != null ? actor.fullName() : actor.userId()
                ));
        return savedOrder;
    }

    public Order addItems(TenantPrincipal actor, String orderId, AddOrderItemsRequest req) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (List.of("PAID", "CANCELLED", "BILLED").contains(order.getStatus())) {
            throw ApiException.badRequest("ORDER_CLOSED", "Cannot add items to a " + order.getStatus().toLowerCase() + " order.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(order.getBranchId(), actor.tenantId()).orElse(null);
        List<Order.OrderItemSnapshot> added = buildSnapshots(actor.tenantId(), req.items(), order.getOrderType());

        List<Order.OrderItemSnapshot> combined = new ArrayList<>(order.getItems());
        combined.addAll(added);
        order.setItems(combined);
        order.setRevision(order.getRevision() + 1);
        order.setTotals(pricingEngine.calculateTotals(combined, branch, order.getOrderType(), order.getDiscountPercentApplied(), 0L));
        boolean shouldDispatchKot = req.sendToKitchen() == null || Boolean.TRUE.equals(req.sendToKitchen());
        if (shouldDispatchKot && ("READY".equals(order.getStatus()) || "SERVED".equals(order.getStatus()))) {
            order.setStatus("IN_KITCHEN");
        }
        order.touch();
        order = orderRepo.save(order);

        if (!List.of("DRAFT", "HOLD", "PENDING_WAITER").contains(order.getStatus())) {
            if (shouldDispatchKot) {
                dispatchKitchenTickets(order, added);
            }
            deductRecipeIngredients(order, added, actor.email());
            outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(), "OrderItemAdded", "orders",
                    Map.of("orderNumber", order.getOrderNumber(), "revision", order.getRevision()));
        } else {
            outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(), "OrderUpdated", "orders",
                    Map.of("orderNumber", order.getOrderNumber(), "status", order.getStatus(), "revision", order.getRevision()));
        }
        return order;
    }

    public Order sendOrderToKitchen(TenantPrincipal actor, String orderId) {
        Order order = getAuthorizedOrder(actor, orderId);
        if (List.of("CANCELLED", "HOLD", "DRAFT").contains(order.getStatus())) {
            throw ApiException.badRequest("ORDER_NOT_ELIGIBLE", "Order cannot be sent to kitchen in status " + order.getStatus() + ".");
        }
        if (order.getItems() == null || order.getItems().isEmpty()) {
            throw ApiException.badRequest("EMPTY_ORDER", "Order must contain at least one item.");
        }
        if (order.getKotCount() > 0) {
            return order;
        }
        order.setKotCount(1);
        order.setRevision(order.getRevision() + 1);
        order.touch();
        Order savedOrder = orderRepo.save(order);
        dispatchKitchenTickets(savedOrder, savedOrder.getItems());
        outboxService.recordAndBroadcast(actor.tenantId(), savedOrder.getBranchId(), "ORDER", savedOrder.getId(), savedOrder.getRevision(),
                "OrderUpdated", "orders", Map.of("orderNumber", savedOrder.getOrderNumber(), "status", savedOrder.getStatus()));
        return savedOrder;
    }

    public Order updateStatus(TenantPrincipal actor, String orderId, String newStatus, String reason) {
        Order order = getAuthorizedOrder(actor, orderId);
        String oldStatus = order.getStatus();
        order.setStatus(newStatus);
        order.touch();
        order = orderRepo.save(order);

        if ("CANCELLED".equals(newStatus) && !"CANCELLED".equals(oldStatus)) {
            restoreRecipeIngredientsIfDeducted(order, actor.email());
            cancelOpenKitchenTickets(order);
            if (order.getTableId() != null) {
                tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                        .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
            }
        }
        auditService.record(actor, actor.tenantId(), order.getBranchId(), "ORDER_STATUS_UPDATED", "Order", orderId,
                reason != null ? reason : "Status transition", oldStatus, newStatus);
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", orderId, order.getRevision(), "OrderStatusChanged", "orders",
                Map.of("orderNumber", order.getOrderNumber(), "status", newStatus));
        return order;
    }

    public Order requestBill(TenantPrincipal actor, String orderId) {
        Order order = getAuthorizedOrder(actor, orderId);
        order.setStatus("BILL_REQUESTED");
        order.touch();
        order = orderRepo.save(order);

        if (order.getTableId() != null) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", orderId, order.getRevision(), "BillRequested", "orders",
                Map.of("orderNumber", order.getOrderNumber(), "tableNumber", order.getTableNumber() != null ? order.getTableNumber() : ""));
        return order;
    }

    public ApprovalRequest requestCancel(TenantPrincipal actor, String orderId, String reason) {
        Order order = getAuthorizedOrder(actor, orderId);
        ApprovalRequest req = new ApprovalRequest();
        req.setTenantId(actor.tenantId());
        req.setBranchId(order.getBranchId());
        req.setType("VOID_ORDER");
        req.setTargetId(order.getId());
        req.setTargetLabel("Order " + order.getOrderNumber());
        req.setAmountMinor(order.getTotals().getTotalMinor());
        req.setReason(reason != null && !reason.isBlank() ? reason : "Customer requested cancellation");
        req.setRequestedBy(actor.userId());
        req.setRequestedByName(actor.fullName());
        ApprovalRequest saved = approvalRepo.save(req);
        auditService.record(actor, actor.tenantId(), order.getBranchId(), "ORDER_CANCEL_REQUESTED", "Order", orderId, req.getReason(), order.getStatus(), "PENDING_CANCEL");
        return saved;
    }

    public Order transferTable(TenantPrincipal actor, String orderId, String targetTableId, String reason) {
        return transferTable(actor, orderId, targetTableId, null, reason);
    }

    public Order transferTable(
            TenantPrincipal actor,
            String orderId,
            String targetTableId,
            List<Integer> targetChairNumbers,
            String reason) {
        Order order = getAuthorizedOrder(actor, orderId);
        DiningTable target = tableRepo.findByIdAndTenantId(targetTableId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Target table not found."));
        if (!order.getBranchId().equals(target.getBranchId())) {
            throw ApiException.forbidden("BRANCH_MISMATCH", "Cannot transfer across branches.");
        }
        List<Integer> chairs = tableSeatService.normalizeAndValidateChairs(target, targetChairNumbers);
        tableSeatService.validateChairAvailability(target, chairs, order.getId(), null, false);

        String oldTableId = order.getTableId();
        String oldTableNumber = order.getTableNumber();

        order.setTableId(target.getId());
        order.setChairNumbers(chairs);
        order.setTableNumber(tableSeatService.formatTableNumber(target, chairs));
        order.setRevision(order.getRevision() + 1);
        order.touch();
        order = orderRepo.save(order);

        updateKitchenTicketTables(order);

        if (oldTableId != null && !oldTableId.equals(target.getId())) {
            tableRepo.findByIdAndTenantId(oldTableId, actor.tenantId())
                    .ifPresent(oldTable -> tableSeatService.syncTableOccupancy(actor.tenantId(), oldTable, false));
        }
        tableSeatService.syncTableOccupancy(actor.tenantId(), target, false);

        auditService.record(actor, actor.tenantId(), order.getBranchId(), "TABLE_TRANSFERRED", "Order", orderId,
                reason != null ? reason : "Table transfer", oldTableNumber, order.getTableNumber());
        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "ORDER", order.getId(), order.getRevision(),
                "OrderUpdated", "orders", Map.of("orderNumber", order.getOrderNumber(), "status", order.getStatus()));
        return order;
    }

    public Order moveItemsOrOrder(
            TenantPrincipal actor,
            String sourceOrderId,
            String targetTableId,
            List<String> lineIds,
            String reason) {
        return moveItemsOrOrder(actor, sourceOrderId, targetTableId, lineIds, null, null, reason);
    }

    public Order moveItemsOrOrder(
            TenantPrincipal actor,
            String sourceOrderId,
            String targetTableId,
            List<String> lineIds,
            String targetOrderId,
            List<Integer> targetChairNumbers,
            String reason) {
        if (lineIds == null || lineIds.isEmpty()) {
            return transferTable(actor, sourceOrderId, targetTableId, targetChairNumbers, reason);
        }
        Order source = getAuthorizedOrder(actor, sourceOrderId);
        if (List.of("PAID", "CANCELLED", "BILLED").contains(source.getStatus())) {
            throw ApiException.badRequest("ORDER_CLOSED", "Cannot move items from a " + source.getStatus().toLowerCase() + " order.");
        }
        DiningTable targetTable = tableRepo.findByIdAndTenantId(targetTableId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Target table not found."));
        if (!source.getBranchId().equals(targetTable.getBranchId())) {
            throw ApiException.forbidden("BRANCH_MISMATCH", "Cannot move items across branches.");
        }
        List<Order.OrderItemSnapshot> toMove = source.getItems().stream()
                .filter(i -> lineIds.contains(i.getLineId()))
                .map(i -> copyItemSnapshot(i))
                .toList();
        if (toMove.isEmpty()) {
            throw ApiException.badRequest("NO_ITEMS_SELECTED", "No matching items selected to move.");
        }

        Order targetOrder = null;
        if (targetOrderId != null && !targetOrderId.isBlank()) {
            targetOrder = getAuthorizedOrder(actor, targetOrderId);
            if (!targetTable.getId().equals(targetOrder.getTableId())
                    || List.of("PAID", "CANCELLED", "BILLED", "HOLD", "DRAFT").contains(targetOrder.getStatus())) {
                throw ApiException.badRequest("INVALID_TARGET_ORDER", "Selected destination bill is not active on the target table.");
            }
        } else if (targetChairNumbers == null || targetChairNumbers.isEmpty()) {
            List<Order> targetActives = tableSeatService.getActiveOrdersOnTable(actor.tenantId(), source.getBranchId(), targetTable.getId())
                    .stream()
                    .filter(o -> !o.getId().equals(source.getId()) && !List.of("PAID", "CANCELLED", "BILLED", "HOLD", "DRAFT").contains(o.getStatus()))
                    .toList();
            if (!targetActives.isEmpty()) {
                targetOrder = targetActives.getFirst();
            }
        }

        if (toMove.size() == source.getItems().size() && targetOrder == null) {
            return transferTable(actor, sourceOrderId, targetTableId, targetChairNumbers, reason);
        }

        Branch branch = branchRepo.findByIdAndTenantId(source.getBranchId(), actor.tenantId()).orElse(null);
        List<Order.OrderItemSnapshot> remaining = new ArrayList<>(source.getItems().stream()
                .filter(i -> !lineIds.contains(i.getLineId()))
                .toList());
        if (remaining.isEmpty()) {
            source.setStatus("CANCELLED");
            source.setItems(List.of());
            source.setTotals(pricingEngine.calculateTotals(List.of(), branch, source.getOrderType(), 0, 0L));
        } else {
            source.setItems(remaining);
            source.setTotals(recalculateOrderTotals(source, branch, remaining));
        }
        source.setRevision(source.getRevision() + 1);
        source.touch();
        orderRepo.save(source);
        if (remaining.isEmpty() && source.getTableId() != null) {
            tableRepo.findByIdAndTenantId(source.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }

        if (targetOrder != null) {
            List<Order.OrderItemSnapshot> merged = new ArrayList<>(targetOrder.getItems());
            merged.addAll(toMove);
            targetOrder.setItems(merged);
            targetOrder.setRevision(targetOrder.getRevision() + 1);
            targetOrder.setTotals(recalculateOrderTotals(targetOrder, branch, merged));
            targetOrder.touch();
            targetOrder = orderRepo.save(targetOrder);
        } else {
            List<Integer> destChairs = tableSeatService.normalizeAndValidateChairs(targetTable, targetChairNumbers);
            tableSeatService.validateChairAvailability(targetTable, destChairs, null, null, false);
            String orderNum = allocateOrderNumber(actor.tenantId(), source.getBranchId(), branch != null ? branch.getCode() : "BR");
            targetOrder = new Order();
            targetOrder.setTenantId(actor.tenantId());
            targetOrder.setBranchId(source.getBranchId());
            targetOrder.setOrderNumber(orderNum);
            targetOrder.setOrderType("DINE_IN");
            targetOrder.setTableId(targetTable.getId());
            targetOrder.setChairNumbers(destChairs);
            targetOrder.setTableNumber(tableSeatService.formatTableNumber(targetTable, destChairs));
            targetOrder.setStatus("CONFIRMED");
            targetOrder.setItems(new ArrayList<>(toMove));
            targetOrder.setTotals(pricingEngine.calculateTotals(toMove, branch, "DINE_IN", 0, 0L));
            targetOrder.setCreatedBy(actor.userId());
            targetOrder.setCreatedByName(actor.fullName());
            targetOrder.setKotCount(1);
            targetOrder = orderRepo.save(targetOrder);
            tableSeatService.syncTableOccupancy(actor.tenantId(), targetTable, false);
        }

        moveKitchenTicketItems(source, targetOrder, lineIds);

        auditService.record(actor, actor.tenantId(), source.getBranchId(), "ORDER_ITEMS_MOVED", "Order", sourceOrderId,
                reason != null ? reason : "Moved items to table " + targetOrder.getTableNumber(), source.getTableNumber(), targetOrder.getTableNumber());
        outboxService.recordAndBroadcast(actor.tenantId(), source.getBranchId(), "ORDER", source.getId(), source.getRevision(), "OrderUpdated", "orders",
                Map.of("orderNumber", source.getOrderNumber(), "status", source.getStatus()));
        outboxService.recordAndBroadcast(actor.tenantId(), source.getBranchId(), "ORDER", targetOrder.getId(), targetOrder.getRevision(), "OrderUpdated", "orders",
                Map.of("orderNumber", targetOrder.getOrderNumber(), "status", targetOrder.getStatus()));
        return targetOrder;
    }

    private Order.OrderItemSnapshot copyItemSnapshot(Order.OrderItemSnapshot src) {
        Order.OrderItemSnapshot copy = new Order.OrderItemSnapshot();
        copy.setLineId(src.getLineId());
        copy.setMenuItemId(src.getMenuItemId());
        copy.setNameSnapshot(src.getNameSnapshot());
        copy.setVariantName(src.getVariantName());
        copy.setQuantity(src.getQuantity());
        copy.setUnitPriceMinor(src.getUnitPriceMinor());
        copy.setModifierTotalMinor(src.getModifierTotalMinor());
        copy.setModifiers(src.getModifiers() != null ? new ArrayList<>(src.getModifiers()) : List.of());
        copy.setStation(src.getStation());
        copy.setNotes(src.getNotes());
        copy.setKitchenStatus(src.getKitchenStatus());
        copy.setTaxRateBps(src.getTaxRateBps());
        return copy;
    }

    private void updateKitchenTicketTables(Order order) {
        for (KitchenTicket kt : ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                order.getTenantId(), order.getBranchId(), order.getId())) {
            if ("CANCELLED".equals(kt.getStatus())) continue;
            kt.setTableNumber(order.getTableNumber());
            kt.setRevision(kt.getRevision() + 1);
            kt.touch();
            KitchenTicket savedKt = ticketRepo.save(kt);
            outboxService.recordAndBroadcast(
                    order.getTenantId(), order.getBranchId(), "KITCHEN_TICKET", savedKt.getId(),
                    savedKt.getRevision(), "KitchenTicketUpdated", "kitchen",
                    Map.of("ticketNumber", savedKt.getTicketNumber(), "tableNumber", savedKt.getTableNumber() != null ? savedKt.getTableNumber() : "")
            );
        }
    }

    private void moveKitchenTicketItems(Order source, Order targetOrder, List<String> movedLineIds) {
        List<KitchenTicket> sourceTickets = ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                source.getTenantId(), source.getBranchId(), source.getId());
        Map<String, List<KitchenTicket.TicketItem>> movedByStation = new LinkedHashMap<>();

        for (KitchenTicket kt : sourceTickets) {
            if ("COMPLETED".equals(kt.getStatus()) || "CANCELLED".equals(kt.getStatus())) continue;
            List<KitchenTicket.TicketItem> keep = new ArrayList<>();
            boolean changed = false;
            for (KitchenTicket.TicketItem ti : kt.getItems()) {
                if (ti.getLineId() != null && movedLineIds.contains(ti.getLineId())) {
                    changed = true;
                    String station = kt.getStation() != null ? kt.getStation() : "MAIN_KITCHEN";
                    movedByStation.computeIfAbsent(station, k -> new ArrayList<>()).add(ti);
                } else {
                    keep.add(ti);
                }
            }
            if (!changed) continue;
            kt.setItems(keep);
            kt.setRevision(kt.getRevision() + 1);
            kt.touch();
            if (keep.isEmpty()) {
                kt.setStatus("CANCELLED");
                KitchenTicket saved = ticketRepo.save(kt);
                outboxService.recordAndBroadcast(
                        source.getTenantId(), source.getBranchId(), "KITCHEN_TICKET", saved.getId(),
                        saved.getRevision(), "KitchenTicketCancelled", "kitchen",
                        Map.of("ticketNumber", saved.getTicketNumber(), "orderNumber", source.getOrderNumber(), "status", "CANCELLED")
                );
            } else {
                KitchenTicket saved = ticketRepo.save(kt);
                outboxService.recordAndBroadcast(
                        source.getTenantId(), source.getBranchId(), "KITCHEN_TICKET", saved.getId(),
                        saved.getRevision(), "KitchenTicketUpdated", "kitchen",
                        Map.of("ticketNumber", saved.getTicketNumber(), "orderNumber", source.getOrderNumber())
                );
            }
        }

        if (movedByStation.isEmpty()) return;

        List<KitchenTicket> targetExisting = ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                targetOrder.getTenantId(), targetOrder.getBranchId(), targetOrder.getId());
        Map<String, Integer> stationTargets = new HashMap<>();
        stationRepo.findByTenantIdAndBranchId(targetOrder.getTenantId(), targetOrder.getBranchId())
                .forEach(s -> stationTargets.put(s.getCode(), s.getTargetPrepMinutes()));

        for (Map.Entry<String, List<KitchenTicket.TicketItem>> entry : movedByStation.entrySet()) {
            KitchenTicket matchingOpen = targetExisting.stream()
                    .filter(t -> entry.getKey().equals(t.getStation()) && !"COMPLETED".equals(t.getStatus()) && !"CANCELLED".equals(t.getStatus()))
                    .findFirst()
                    .orElse(null);
            if (matchingOpen != null) {
                List<KitchenTicket.TicketItem> merged = new ArrayList<>(matchingOpen.getItems());
                merged.addAll(entry.getValue());
                matchingOpen.setItems(merged);
                matchingOpen.setTableNumber(targetOrder.getTableNumber());
                matchingOpen.setRevision(matchingOpen.getRevision() + 1);
                matchingOpen.touch();
                KitchenTicket saved = ticketRepo.save(matchingOpen);
                outboxService.recordAndBroadcast(
                        targetOrder.getTenantId(), targetOrder.getBranchId(), "KITCHEN_TICKET", saved.getId(),
                        saved.getRevision(), "KitchenTicketUpdated", "kitchen",
                        Map.of("ticketNumber", saved.getTicketNumber(), "orderNumber", targetOrder.getOrderNumber())
                );
            } else {
                KitchenTicket created = new KitchenTicket();
                created.setTenantId(targetOrder.getTenantId());
                created.setBranchId(targetOrder.getBranchId());
                created.setOrderId(targetOrder.getId());
                created.setOrderNumber(targetOrder.getOrderNumber());
                created.setTicketNumber(allocateTicketNumber(targetOrder.getTenantId(), targetOrder.getBranchId()));
                created.setRevision(targetOrder.getRevision());
                created.setTableNumber(targetOrder.getTableNumber());
                created.setOrderType(targetOrder.getOrderType());
                created.setStation(entry.getKey());
                created.setStatus("PENDING");
                created.setTargetPrepMinutes(stationTargets.getOrDefault(entry.getKey(), 15));
                created.setItems(new ArrayList<>(entry.getValue()));
                KitchenTicket saved = ticketRepo.save(created);
                outboxService.recordAndBroadcast(
                        targetOrder.getTenantId(), targetOrder.getBranchId(), "KITCHEN_TICKET", saved.getId(),
                        saved.getRevision(), "KitchenTicketCreated", "kitchen",
                        Map.of("ticketNumber", saved.getTicketNumber(), "station", saved.getStation(), "orderNumber", targetOrder.getOrderNumber())
                );
            }
        }
    }

    public List<Order> listOrders(TenantPrincipal actor, String branchId, boolean assignedOnly, List<String> statuses) {
        List<Order> all = (branchId == null || branchId.isBlank())
                ? orderRepo.findByTenantIdOrderByCreatedAtDesc(actor.tenantId())
                : orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
        return all.stream()
                .filter(o -> !assignedOnly || actor.userId().equals(o.getCreatedBy()))
                .filter(o -> statuses == null || statuses.isEmpty() || statuses.contains(o.getStatus()))
                .toList();
    }

    public Order getAuthorizedOrder(TenantPrincipal actor, String orderId) {
        Order order = orderRepo.findByIdAndTenantId(orderId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND", "Order not found."));
        if (!actor.canAccessBranch(order.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "You do not have access to this branch order.");
        }
        return order;
    }

    private void syncKitchenTicketsAfterItemRemoval(
            Order order,
            Order.OrderItemSnapshot target,
            int remainingQty,
            int removeQty) {
        List<KitchenTicket> tickets = ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                order.getTenantId(), order.getBranchId(), order.getId());
        int toDeduct = removeQty;
        for (KitchenTicket kt : tickets) {
            if ("COMPLETED".equals(kt.getStatus()) || "CANCELLED".equals(kt.getStatus())) {
                continue;
            }
            if (toDeduct <= 0) break;
            List<KitchenTicket.TicketItem> nextItems = new ArrayList<>();
            boolean changed = false;
            for (KitchenTicket.TicketItem ti : kt.getItems()) {
                boolean matches = Objects.equals(target.getLineId(), ti.getLineId())
                        || (ti.getLineId() == null
                                && Objects.equals(target.getNameSnapshot(), ti.getName())
                                && Objects.equals(target.getVariantName(), ti.getVariantName()));
                if (matches && toDeduct > 0) {
                    changed = true;
                    int nextItemQty = ti.getQuantity() - toDeduct;
                    toDeduct = Math.max(0, toDeduct - ti.getQuantity());
                    if (nextItemQty > 0) {
                        ti.setQuantity(nextItemQty);
                        nextItems.add(ti);
                    }
                } else {
                    nextItems.add(ti);
                }
            }
            if (!changed) continue;
            kt.setItems(nextItems);
            kt.setRevision(kt.getRevision() + 1);
            kt.touch();
            if (nextItems.isEmpty()) {
                kt.setStatus("CANCELLED");
                KitchenTicket savedKt = ticketRepo.save(kt);
                outboxService.recordAndBroadcast(
                        order.getTenantId(), order.getBranchId(), "KITCHEN_TICKET", savedKt.getId(),
                        savedKt.getRevision(), "KitchenTicketCancelled", "kitchen",
                        Map.of(
                                "ticketNumber", savedKt.getTicketNumber(),
                                "station", savedKt.getStation() != null ? savedKt.getStation() : "MAIN_KITCHEN",
                                "orderNumber", order.getOrderNumber(),
                                "status", "CANCELLED"
                        )
                );
            } else {
                KitchenTicket savedKt = ticketRepo.save(kt);
                outboxService.recordAndBroadcast(
                        order.getTenantId(), order.getBranchId(), "KITCHEN_TICKET", savedKt.getId(),
                        savedKt.getRevision(), "KitchenTicketUpdated", "kitchen",
                        Map.of(
                                "ticketNumber", savedKt.getTicketNumber(),
                                "station", savedKt.getStation() != null ? savedKt.getStation() : "MAIN_KITCHEN",
                                "orderNumber", order.getOrderNumber(),
                                "removedLineId", target.getLineId() != null ? target.getLineId() : "",
                                "remainingQty", remainingQty
                        )
                );
            }
        }
    }

    private void cancelOpenKitchenTickets(Order order) {
        List<KitchenTicket> openTickets = ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                order.getTenantId(), order.getBranchId(), order.getId());
        for (KitchenTicket kt : openTickets) {
            if (!"COMPLETED".equals(kt.getStatus()) && !"CANCELLED".equals(kt.getStatus())) {
                kt.setStatus("CANCELLED");
                kt.touch();
                KitchenTicket savedKt = ticketRepo.save(kt);
                outboxService.recordAndBroadcast(
                        order.getTenantId(), order.getBranchId(), "KITCHEN_TICKET", savedKt.getId(),
                        savedKt.getRevision(), "KitchenTicketCancelled", "kitchen",
                        Map.of(
                                "ticketNumber", savedKt.getTicketNumber(),
                                "station", savedKt.getStation() != null ? savedKt.getStation() : "MAIN_KITCHEN",
                                "orderNumber", order.getOrderNumber(),
                                "status", "CANCELLED"
                        )
                );
            }
        }
    }

    private void dispatchKitchenTickets(Order order, List<Order.OrderItemSnapshot> itemsToRoute) {
        Map<String, List<Order.OrderItemSnapshot>> byStation = itemsToRoute.stream()
                .collect(Collectors.groupingBy(i -> i.getStation() != null ? i.getStation() : "MAIN_KITCHEN"));
        Map<String, Integer> stationTargets = new HashMap<>();
        stationRepo.findByTenantIdAndBranchId(order.getTenantId(), order.getBranchId())
                .forEach(s -> stationTargets.put(s.getCode(), s.getTargetPrepMinutes()));

        List<KitchenTicket> toSave = new ArrayList<>(byStation.size());
        for (Map.Entry<String, List<Order.OrderItemSnapshot>> entry : byStation.entrySet()) {
            KitchenTicket ticket = new KitchenTicket();
            ticket.setTenantId(order.getTenantId());
            ticket.setBranchId(order.getBranchId());
            ticket.setOrderId(order.getId());
            ticket.setOrderNumber(order.getOrderNumber());
            ticket.setTicketNumber(allocateTicketNumber(order.getTenantId(), order.getBranchId()));
            ticket.setRevision(order.getRevision());
            ticket.setTableNumber(order.getTableNumber());
            ticket.setOrderType(order.getOrderType());
            ticket.setStation(entry.getKey());
            ticket.setStatus("PENDING");
            ticket.setTargetPrepMinutes(stationTargets.getOrDefault(entry.getKey(), 15));

            List<KitchenTicket.TicketItem> tItems = entry.getValue().stream().map(snap -> {
                KitchenTicket.TicketItem ti = new KitchenTicket.TicketItem();
                ti.setLineId(snap.getLineId());
                ti.setMenuItemId(snap.getMenuItemId());
                ti.setName(snap.getNameSnapshot());
                ti.setVariantName(snap.getVariantName());
                ti.setQuantity(snap.getQuantity());
                ti.setModifiers(snap.getModifiers().stream().map(Order.ModifierSnapshot::getName).toList());
                ti.setNotes(snap.getNotes());
                ti.setStatus("PENDING");
                return ti;
            }).toList();
            ticket.setItems(tItems);
            toSave.add(ticket);
        }

        for (KitchenTicket savedTicket : ticketRepo.saveAll(toSave)) {
            outboxService.recordAndBroadcast(
                    order.getTenantId(), order.getBranchId(), "KITCHEN_TICKET", savedTicket.getId(), 1, "KitchenTicketCreated", "kitchen",
                    Map.of("ticketNumber", savedTicket.getTicketNumber(), "station", savedTicket.getStation(), "orderNumber", order.getOrderNumber())
            );
        }
    }

    private void deductRecipeIngredients(Order order, List<Order.OrderItemSnapshot> items, String actorEmail) {
        if (items == null || items.isEmpty()) return;
        Set<String> menuItemIds = items.stream()
                .map(Order.OrderItemSnapshot::getMenuItemId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (menuItemIds.isEmpty()) return;

        List<Recipe> recipes = recipeRepo.findByTenantIdAndMenuItemIdIn(order.getTenantId(), menuItemIds);
        if (recipes == null || recipes.isEmpty()) return;

        Map<String, Recipe> recipeByItem = recipes.stream()
                .collect(Collectors.toMap(Recipe::getMenuItemId, r -> r, (a, b) -> a));
        Set<String> ingredientIds = new HashSet<>();
        for (Order.OrderItemSnapshot item : items) {
            Recipe recipe = recipeByItem.get(item.getMenuItemId());
            if (recipe == null || recipe.getLines() == null) continue;
            for (Recipe.RecipeLine line : recipe.getLines()) {
                if (line.getIngredientId() != null) ingredientIds.add(line.getIngredientId());
            }
        }
        if (ingredientIds.isEmpty()) return;

        Map<String, Ingredient> ingById = ingredientRepo.findByTenantIdAndIdIn(order.getTenantId(), ingredientIds).stream()
                .filter(ing -> order.getBranchId().equals(ing.getBranchId()))
                .collect(Collectors.toMap(Ingredient::getId, ing -> ing, (a, b) -> a));
        if (ingById.isEmpty()) return;

        Map<String, Ingredient> dirtyIngredients = new LinkedHashMap<>();
        List<StockMovement> movements = new ArrayList<>();
        for (Order.OrderItemSnapshot item : items) {
            Recipe recipe = recipeByItem.get(item.getMenuItemId());
            if (recipe == null || recipe.getLines() == null) continue;
            for (Recipe.RecipeLine line : recipe.getLines()) {
                Ingredient ing = ingById.get(line.getIngredientId());
                if (ing == null) continue;
                double deduction = line.getQuantityPerServing() * item.getQuantity();
                ing.setCurrentQuantity(Math.max(0.0, ing.getCurrentQuantity() - deduction));
                ing.touch();
                dirtyIngredients.put(ing.getId(), ing);

                StockMovement mv = new StockMovement();
                mv.setTenantId(order.getTenantId());
                mv.setBranchId(order.getBranchId());
                mv.setIngredientId(ing.getId());
                mv.setIngredientName(ing.getName());
                mv.setMovementType("ORDER_DEDUCTION");
                mv.setDeltaQuantity(-deduction);
                mv.setUnit(ing.getUnit());
                mv.setReferenceId(order.getOrderNumber());
                mv.setReason("Auto deduction for " + item.getNameSnapshot());
                mv.setRecordedBy(actorEmail);
                movements.add(mv);
            }
        }
        if (!dirtyIngredients.isEmpty()) {
            ingredientRepo.saveAll(dirtyIngredients.values());
        }
        if (!movements.isEmpty()) {
            stockMovementRepo.saveAll(movements);
        }
    }

    private void restoreSingleItemRecipeIngredients(
            Order order,
            Order.OrderItemSnapshot item,
            int removedQty,
            String actorEmail) {
        if (order == null || item == null || removedQty <= 0 || order.getOrderNumber() == null) return;
        recipeRepo.findByTenantIdAndMenuItemId(order.getTenantId(), item.getMenuItemId()).ifPresent(recipe -> {
            for (Recipe.RecipeLine line : recipe.getLines()) {
                ingredientRepo.findByIdAndTenantId(line.getIngredientId(), order.getTenantId()).ifPresent(ing -> {
                    if (!order.getBranchId().equals(ing.getBranchId())) return;
                    double restoreQty = line.getQuantityPerServing() * removedQty;
                    if (restoreQty <= 0) return;
                    ing.setCurrentQuantity(ing.getCurrentQuantity() + restoreQty);
                    ing.touch();
                    ingredientRepo.save(ing);

                    StockMovement mv = new StockMovement();
                    mv.setTenantId(order.getTenantId());
                    mv.setBranchId(order.getBranchId());
                    mv.setIngredientId(ing.getId());
                    mv.setIngredientName(ing.getName());
                    mv.setMovementType("ITEM_CANCEL_RESTORE");
                    mv.setDeltaQuantity(restoreQty);
                    mv.setUnit(ing.getUnit());
                    mv.setReferenceId(order.getOrderNumber());
                    mv.setReason("Stock restored on item cancel: " + item.getNameSnapshot());
                    mv.setRecordedBy(actorEmail);
                    stockMovementRepo.save(mv);
                });
            }
        });
    }

    public void restoreRecipeIngredientsIfDeducted(Order order, String actorEmail) {
        if (order == null || order.getOrderNumber() == null) return;
        if (stockMovementRepo.existsByTenantIdAndReferenceIdAndMovementType(
                order.getTenantId(), order.getOrderNumber(), "VOID_RESTORE")) {
            return;
        }
        Map<String, Double> alreadyRestored = new HashMap<>();
        for (StockMovement prev : stockMovementRepo.findByTenantIdAndReferenceIdAndMovementType(
                order.getTenantId(), order.getOrderNumber(), "ITEM_CANCEL_RESTORE")) {
            alreadyRestored.merge(prev.getIngredientId(), Math.abs(prev.getDeltaQuantity()), Double::sum);
        }
        Map<String, Double> deductedTotals = new HashMap<>();
        for (StockMovement d : stockMovementRepo.findByTenantIdAndReferenceIdAndMovementType(
                order.getTenantId(), order.getOrderNumber(), "ORDER_DEDUCTION")) {
            deductedTotals.merge(d.getIngredientId(), Math.abs(d.getDeltaQuantity()), Double::sum);
        }
        for (Map.Entry<String, Double> entry : deductedTotals.entrySet()) {
            double remainingToRestore = entry.getValue() - alreadyRestored.getOrDefault(entry.getKey(), 0.0);
            if (remainingToRestore <= 0.00001) continue;
            ingredientRepo.findByIdAndTenantId(entry.getKey(), order.getTenantId()).ifPresent(ing -> {
                ing.setCurrentQuantity(ing.getCurrentQuantity() + remainingToRestore);
                ing.touch();
                ingredientRepo.save(ing);

                StockMovement mv = new StockMovement();
                mv.setTenantId(order.getTenantId());
                mv.setBranchId(order.getBranchId());
                mv.setIngredientId(ing.getId());
                mv.setIngredientName(ing.getName());
                mv.setMovementType("VOID_RESTORE");
                mv.setDeltaQuantity(remainingToRestore);
                mv.setUnit(ing.getUnit());
                mv.setReferenceId(order.getOrderNumber());
                mv.setReason("Stock restored on cancelled order " + order.getOrderNumber());
                mv.setRecordedBy(actorEmail);
                stockMovementRepo.save(mv);
            });
        }
    }
}
