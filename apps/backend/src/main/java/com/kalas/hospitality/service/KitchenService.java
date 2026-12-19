package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.KitchenStation;
import com.kalas.hospitality.domain.KitchenTicket;
import com.kalas.hospitality.domain.Order;
import com.kalas.hospitality.repository.KitchenStationRepository;
import com.kalas.hospitality.repository.KitchenTicketRepository;
import com.kalas.hospitality.repository.OrderRepository;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@Service
public class KitchenService {
    private final KitchenTicketRepository ticketRepo;
    private final KitchenStationRepository stationRepo;
    private final OrderRepository orderRepo;
    private final OutboxService outboxService;
    private final AuditService auditService;

    public KitchenService(
            KitchenTicketRepository ticketRepo,
            KitchenStationRepository stationRepo,
            OrderRepository orderRepo,
            OutboxService outboxService,
            AuditService auditService) {
        this.ticketRepo = ticketRepo;
        this.stationRepo = stationRepo;
        this.orderRepo = orderRepo;
        this.outboxService = outboxService;
        this.auditService = auditService;
    }

    public List<KitchenTicket> listTickets(TenantPrincipal actor, String branchId, String station) {
        List<KitchenTicket> all = (branchId == null || branchId.isBlank())
                ? ticketRepo.findByTenantIdOrderByCreatedAtAsc(actor.tenantId())
                : ticketRepo.findByTenantIdAndBranchIdOrderByCreatedAtAsc(actor.tenantId(), branchId);
        if (station == null || station.isBlank() || "ALL".equalsIgnoreCase(station)) {
            return all;
        }
        return all.stream().filter(t -> station.equalsIgnoreCase(t.getStation())).toList();
    }

    public List<KitchenStation> listStations(TenantPrincipal actor, String branchId) {
        return stationRepo.findByTenantIdAndBranchId(actor.tenantId(), branchId);
    }

    public KitchenStation updateStationTarget(TenantPrincipal actor, String stationId, int targetPrepMinutes, boolean active) {
        KitchenStation station = stationRepo.findByIdAndTenantId(stationId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("STATION_NOT_FOUND", "Kitchen station not found."));
        if (!actor.canAccessBranch(station.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        station.setTargetPrepMinutes(targetPrepMinutes);
        station.setActive(active);
        station.touch();
        return stationRepo.save(station);
    }

    public KitchenTicket startTicket(TenantPrincipal actor, String ticketId) {
        KitchenTicket ticket = authorizedTicket(actor, ticketId);
        ticket.setStatus("IN_PROGRESS");
        if (ticket.getStartedAt() == null) ticket.setStartedAt(Instant.now());
        ticket.getItems().forEach(i -> {
            if ("PENDING".equals(i.getStatus())) i.setStatus("IN_PROGRESS");
        });
        ticket.touch();
        ticket = ticketRepo.save(ticket);

        syncOrderKitchenState(ticket);
        outboxService.recordAndBroadcast(actor.tenantId(), ticket.getBranchId(), "KITCHEN_TICKET", ticketId, 1, "KitchenTicketStarted", "kitchen",
                Map.of("ticketNumber", ticket.getTicketNumber(), "status", "IN_PROGRESS"));
        return ticket;
    }

    public KitchenTicket markItemReady(TenantPrincipal actor, String ticketId, String lineId) {
        KitchenTicket ticket = authorizedTicket(actor, ticketId);
        boolean found = false;
        for (KitchenTicket.TicketItem item : ticket.getItems()) {
            if (lineId.equals(item.getLineId())) {
                item.setStatus("READY");
                found = true;
            }
        }
        if (!found) {
            throw ApiException.notFound("TICKET_ITEM_NOT_FOUND", "Kitchen item line not found.");
        }
        boolean allReady = ticket.getItems().stream().allMatch(i -> "READY".equals(i.getStatus()));
        ticket.setStatus(allReady ? "READY" : "IN_PROGRESS");
        ticket.touch();
        ticket = ticketRepo.save(ticket);

        syncOrderKitchenState(ticket);
        outboxService.recordAndBroadcast(actor.tenantId(), ticket.getBranchId(), "KITCHEN_TICKET", ticketId, 1, "KitchenItemReady", "orders",
                Map.of("ticketNumber", ticket.getTicketNumber(), "orderId", ticket.getOrderId(), "lineId", lineId, "allReady", allReady));
        return ticket;
    }

    public KitchenTicket completeTicket(TenantPrincipal actor, String ticketId) {
        KitchenTicket ticket = authorizedTicket(actor, ticketId);
        ticket.setStatus("COMPLETED");
        ticket.setCompletedAt(Instant.now());
        ticket.getItems().forEach(i -> i.setStatus("READY"));
        ticket.touch();
        ticket = ticketRepo.save(ticket);

        syncOrderKitchenState(ticket);
        outboxService.recordAndBroadcast(actor.tenantId(), ticket.getBranchId(), "KITCHEN_TICKET", ticketId, 1, "KitchenTicketCompleted", "orders",
                Map.of("ticketNumber", ticket.getTicketNumber(), "orderNumber", ticket.getOrderNumber(), "orderId", ticket.getOrderId()));
        return ticket;
    }

    public KitchenTicket recallTicket(TenantPrincipal actor, String ticketId) {
        KitchenTicket ticket = authorizedTicket(actor, ticketId);
        ticket.setStatus("IN_PROGRESS");
        ticket.setCompletedAt(null);
        ticket.touch();
        ticket = ticketRepo.save(ticket);
        auditService.record(actor, actor.tenantId(), ticket.getBranchId(), "KITCHEN_TICKET_RECALLED", "KitchenTicket", ticketId,
                "Recalled by kitchen", "COMPLETED", "IN_PROGRESS");
        outboxService.recordAndBroadcast(actor.tenantId(), ticket.getBranchId(), "KITCHEN_TICKET", ticketId, 1, "KitchenTicketRecalled", "kitchen",
                Map.of("ticketNumber", ticket.getTicketNumber()));
        return ticket;
    }

    private void syncOrderKitchenState(KitchenTicket ticket) {
        orderRepo.findByIdAndTenantId(ticket.getOrderId(), ticket.getTenantId()).ifPresent(order -> {
            Map<String, String> itemStatuses = new java.util.HashMap<>();
            List<KitchenTicket> orderTickets = ticketRepo.findByTenantIdAndBranchIdAndOrderId(
                    order.getTenantId(), order.getBranchId(), order.getId());
            for (KitchenTicket kt : orderTickets) {
                for (KitchenTicket.TicketItem ti : kt.getItems()) {
                    itemStatuses.put(ti.getLineId(), ti.getStatus());
                }
            }
            for (Order.OrderItemSnapshot snap : order.getItems()) {
                if (itemStatuses.containsKey(snap.getLineId())) {
                    snap.setKitchenStatus(itemStatuses.get(snap.getLineId()));
                }
            }
            boolean allReady = order.getItems().stream().allMatch(i -> "READY".equals(i.getKitchenStatus()));
            boolean anyStarted = order.getItems().stream().anyMatch(i -> !"PENDING".equals(i.getKitchenStatus()));
            if (!List.of("BILLED", "PAID", "CANCELLED", "BILL_REQUESTED", "SERVED").contains(order.getStatus())) {
                if (allReady) order.setStatus("READY");
                else if (anyStarted) order.setStatus("IN_KITCHEN");
            }
            order.touch();
            orderRepo.save(order);
        });
    }

    private KitchenTicket authorizedTicket(TenantPrincipal actor, String ticketId) {
        KitchenTicket ticket = ticketRepo.findByIdAndTenantId(ticketId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("TICKET_NOT_FOUND", "Kitchen ticket not found."));
        if (!actor.canAccessBranch(ticket.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        return ticket;
    }
}
