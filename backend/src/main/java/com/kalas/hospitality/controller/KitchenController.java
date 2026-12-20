package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.KitchenStation;
import com.kalas.hospitality.domain.KitchenTicket;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.KitchenService;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/kitchen")
public class KitchenController {
    private final KitchenService kitchenService;
    private final TenantAccessGuard guard;

    public KitchenController(KitchenService kitchenService, TenantAccessGuard guard) {
        this.kitchenService = kitchenService;
        this.guard = guard;
    }

    @GetMapping("/tickets")
    public ApiResponse<List<KitchenTicket>> tickets(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches,
            @RequestParam(required = false) String station) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.tickets.read_station", "kitchen.read", "orders.read_kitchen_status");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(kitchenService.listTickets(actor, bId, station));
    }

    @GetMapping("/stations")
    public ApiResponse<List<KitchenStation>> stations(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.tickets.read_station", "kitchen.read", "orders.read_kitchen_status");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(kitchenService.listStations(actor, bId));
    }

    public record UpdateStationBody(int targetPrepMinutes, boolean active) {}

    @PatchMapping("/stations/{stationId}")
    public ApiResponse<KitchenStation> updateStation(@PathVariable String stationId, @RequestBody UpdateStationBody body) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.station.manage_limited", "kitchen.read", "branches.manage");
        return ApiResponse.ok(kitchenService.updateStationTarget(actor, stationId, body.targetPrepMinutes(), body.active()));
    }

    @PostMapping("/tickets/{ticketId}/start")
    public ApiResponse<KitchenTicket> start(@PathVariable String ticketId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.ticket.start", "kitchen.read", "orders.update_status");
        return ApiResponse.ok(kitchenService.startTicket(actor, ticketId));
    }

    @PostMapping("/items/{ticketId}/{lineId}/ready")
    public ApiResponse<KitchenTicket> markItemReady(@PathVariable String ticketId, @PathVariable String lineId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.item.ready", "kitchen.read", "orders.update_status");
        return ApiResponse.ok(kitchenService.markItemReady(actor, ticketId, lineId));
    }

    @PostMapping("/tickets/{ticketId}/complete")
    public ApiResponse<KitchenTicket> complete(@PathVariable String ticketId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.ticket.complete", "kitchen.read", "orders.update_status");
        return ApiResponse.ok(kitchenService.completeTicket(actor, ticketId));
    }

    @PostMapping("/tickets/{ticketId}/recall")
    public ApiResponse<KitchenTicket> recall(@PathVariable String ticketId) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("kitchen.ticket.recall", "kitchen.read", "orders.update_status");
        return ApiResponse.ok(kitchenService.recallTicket(actor, ticketId));
    }
}
