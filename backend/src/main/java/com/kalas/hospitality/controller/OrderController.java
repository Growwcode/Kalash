package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.ApprovalRequest;
import com.kalas.hospitality.domain.DiningTable;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.domain.WaiterCall;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.IdempotencyService;
import com.kalas.hospitality.service.MenuTableService;
import com.kalas.hospitality.service.OrderService;
import com.kalas.hospitality.service.WaiterCallService;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
public class OrderController {
    private final OrderService orderService;
    private final MenuTableService menuTableService;
    private final WaiterCallService waiterCallService;
    private final IdempotencyService idempotencyService;
    private final TenantAccessGuard guard;

    public OrderController(
            OrderService orderService,
            MenuTableService menuTableService,
            WaiterCallService waiterCallService,
            IdempotencyService idempotencyService,
            TenantAccessGuard guard) {
        this.orderService = orderService;
        this.menuTableService = menuTableService;
        this.waiterCallService = waiterCallService;
        this.idempotencyService = idempotencyService;
        this.guard = guard;
    }

    @PostMapping("/orders")
    public ApiResponse<Order> createOrder(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody OrderService.CreateOrderRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.create");
        String bId = guard.resolveBranchId(actor, req.branchId());
        Order created = idempotencyService.execute(
                actor.tenantId(),
                "CREATE_ORDER",
                idempotencyKey,
                Order.class,
                () -> orderService.createOrder(actor, bId, req)
        );
        return ApiResponse.ok(created);
    }

    @PutMapping("/orders/{orderId}")
    public ApiResponse<Order> updateOrderDetails(
            @PathVariable String orderId,
            @RequestBody OrderService.CreateOrderRequest req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.create", "orders.add_items");
        return ApiResponse.ok(orderService.updateOrderDetails(actor, orderId, req));
    }

    @DeleteMapping("/orders/{orderId}/hold")
    public ApiResponse<Order> discardHold(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.create");
        return ApiResponse.ok(orderService.discardHoldOrder(actor, orderId));
    }

    public record DiscardOrderBody(String reason) {}

    @PostMapping("/orders/{orderId}/discard")
    public ApiResponse<Order> discardOrder(
            @PathVariable String orderId,
            @RequestBody(required = false) DiscardOrderBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.discard", "orders.update_status");
        return ApiResponse.ok(orderService.discardActiveOrder(actor, orderId, body != null ? body.reason() : null));
    }

    public record CancelOrderItemBody(Integer quantity, String reason) {}

    @PostMapping("/orders/{orderId}/items/{lineId}/cancel")
    public ApiResponse<Order> cancelOrderItem(
            @PathVariable String orderId,
            @PathVariable String lineId,
            @RequestBody(required = false) CancelOrderItemBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.discard", "orders.update_status");
        Integer qty = body != null ? body.quantity() : null;
        String reason = body != null ? body.reason() : null;
        return ApiResponse.ok(orderService.removeOrderItem(actor, orderId, lineId, qty, reason));
    }

    @PostMapping("/orders/{orderId}/confirm")
    public ApiResponse<Order> confirmDraft(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.create");
        return ApiResponse.ok(orderService.confirmDraft(actor, orderId));
    }

    @PostMapping("/orders/{orderId}/accept-to-kitchen")
    public ApiResponse<Order> acceptToKitchen(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.create", "orders.update_status");
        return ApiResponse.ok(orderService.acceptPendingOrder(actor, orderId));
    }

    @PostMapping("/orders/{orderId}/items")
    public ApiResponse<Order> addItems(
            @PathVariable String orderId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody OrderService.AddOrderItemsRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.add_items");
        Order updated = idempotencyService.execute(
                actor.tenantId(),
                "ADD_ITEMS:" + orderId,
                idempotencyKey,
                Order.class,
                () -> orderService.addItems(actor, orderId, req)
        );
        return ApiResponse.ok(updated);
    }

    @PostMapping("/orders/{orderId}/kot")
    public ApiResponse<Order> sendToKitchen(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.create", "orders.add_items");
        return ApiResponse.ok(orderService.sendOrderToKitchen(actor, orderId));
    }

    public record MoveItemsBody(
            String targetTableId,
            List<String> lineIds,
            String targetOrderId,
            List<Integer> targetChairNumbers,
            String reason) {}

    @PostMapping("/orders/{orderId}/move-items")
    public ApiResponse<Order> moveItems(@PathVariable String orderId, @RequestBody MoveItemsBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.transfer_limited", "orders.update_status");
        return ApiResponse.ok(orderService.moveItemsOrOrder(
                actor, orderId, body.targetTableId(), body.lineIds(),
                body.targetOrderId(), body.targetChairNumbers(), body.reason()
        ));
    }

    @GetMapping({"/orders/live", "/orders/active"})
    public ApiResponse<List<Order>> activeOrders(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.read_branch");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(orderService.listOrders(actor, bId, false,
                List.of("DRAFT", "HOLD", "PENDING_WAITER", "CONFIRMED", "IN_KITCHEN", "READY", "SERVED", "BILL_REQUESTED", "BILLED")));
    }

    @GetMapping("/orders")
    public ApiResponse<List<Order>> allOrders(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.read_branch");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(orderService.listOrders(actor, bId, false, null));
    }

    @GetMapping("/orders/assigned")
    public ApiResponse<List<Order>> assignedOrders(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.read_assigned");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(orderService.listOrders(actor, bId, false, null));
    }

    @GetMapping("/orders/{orderId}")
    public ApiResponse<Order> orderDetail(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.read_assigned", "orders.read_branch", "orders.read_all");
        return ApiResponse.ok(orderService.getAuthorizedOrder(actor, orderId));
    }

    public record UpdateOrderStatusBody(String status, String reason) {}

    @PatchMapping("/orders/{orderId}/status")
    public ApiResponse<Order> updateStatus(@PathVariable String orderId, @RequestBody UpdateOrderStatusBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.update_status", "orders.read_kitchen_status");
        return ApiResponse.ok(orderService.updateStatus(actor, orderId, body.status(), body.reason()));
    }

    @PostMapping("/orders/{orderId}/bill-requests")
    public ApiResponse<Order> requestBill(@PathVariable String orderId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.request_bill", "orders.update_status");
        return ApiResponse.ok(orderService.requestBill(actor, orderId));
    }

    public record CancelReasonBody(String reason) {}

    @PostMapping("/orders/{orderId}/cancel-requests")
    public ApiResponse<ApprovalRequest> requestCancel(@PathVariable String orderId, @RequestBody CancelReasonBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("orders.request_cancel");
        return ApiResponse.ok(orderService.requestCancel(actor, orderId, body != null ? body.reason() : null));
    }

    public record TransferTableBody(String targetTableId, List<Integer> targetChairNumbers, String reason) {}

    @PostMapping("/orders/{orderId}/transfer-table")
    public ApiResponse<Order> transferTable(@PathVariable String orderId, @RequestBody TransferTableBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("orders.transfer_limited", "orders.update_status");
        return ApiResponse.ok(orderService.transferTable(actor, orderId, body.targetTableId(), body.targetChairNumbers(), body.reason()));
    }

    @GetMapping("/waiter/tables")
    public ApiResponse<List<DiningTable>> waiterTables(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("tables.read_assigned");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(menuTableService.listTables(actor.tenantId(), bId));
    }

    @GetMapping("/waiter/calls")
    public ApiResponse<List<WaiterCall>> openWaiterCalls(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission(
                "orders.read_assigned", "orders.read_branch", "orders.read_all", "tables.read_assigned");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(waiterCallService.listOpenCalls(actor, bId));
    }

    @PostMapping("/waiter/calls/{callId}/ack")
    public ApiResponse<WaiterCall> acknowledgeWaiterCall(@PathVariable String callId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission(
                "orders.create", "orders.update_status", "tables.read_assigned");
        return ApiResponse.ok(waiterCallService.acknowledge(actor, callId));
    }
}
