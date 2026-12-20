package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.DiningTable;
import com.kalas.hospitality.domain.Tenant;
import com.kalas.hospitality.domain.WaiterCall;
import com.kalas.hospitality.repository.BranchRepository;
import com.kalas.hospitality.repository.DiningTableRepository;
import com.kalas.hospitality.repository.TenantRepository;
import com.kalas.hospitality.repository.WaiterCallRepository;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class WaiterCallService {
    private final WaiterCallRepository callRepo;
    private final TenantRepository tenantRepo;
    private final BranchRepository branchRepo;
    private final DiningTableRepository tableRepo;
    private final TableSeatService tableSeatService;
    private final OutboxService outboxService;

    public WaiterCallService(
            WaiterCallRepository callRepo,
            TenantRepository tenantRepo,
            BranchRepository branchRepo,
            DiningTableRepository tableRepo,
            TableSeatService tableSeatService,
            OutboxService outboxService) {
        this.callRepo = callRepo;
        this.tenantRepo = tenantRepo;
        this.branchRepo = branchRepo;
        this.tableRepo = tableRepo;
        this.tableSeatService = tableSeatService;
        this.outboxService = outboxService;
    }

    public record CreateWaiterCallRequest(
            String tenantId,
            String branchId,
            String tableId,
            List<Integer> chairNumbers,
            String customerName,
            String customerPhone,
            String reason,
            String note) {}

    public WaiterCall createCall(CreateWaiterCallRequest req, TenantPrincipal customer) {
        if (req.tenantId() == null || req.tenantId().isBlank() || req.branchId() == null || req.branchId().isBlank()) {
            throw ApiException.badRequest("TENANT_BRANCH_REQUIRED", "Restaurant and branch are required.");
        }
        Tenant tenant = tenantRepo.findById(req.tenantId())
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Restaurant not found."));
        if ("SUSPENDED".equals(tenant.getStatus())) {
            throw ApiException.forbidden("RESTAURANT_UNAVAILABLE", "Restaurant is currently unavailable.");
        }
        Branch branch = branchRepo.findByIdAndTenantId(req.branchId(), req.tenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));

        DiningTable table = null;
        List<Integer> chairs = List.of();
        String tableNumber = "NA";
        String seatLabel = "Table unavailable";
        if (req.tableId() != null && !req.tableId().isBlank()) {
            table = tableRepo.findByIdAndTenantId(req.tableId(), req.tenantId())
                    .orElseThrow(() -> ApiException.notFound("TABLE_NOT_FOUND", "Table not found."));
            if (!req.branchId().equals(table.getBranchId())) {
                throw ApiException.forbidden("BRANCH_MISMATCH", "Table does not belong to selected branch.");
            }
            chairs = tableSeatService.normalizeAndValidateChairs(table, req.chairNumbers());
            tableNumber = tableSeatService.formatTableNumber(table, chairs);
            seatLabel = "Table " + tableNumber;
        }

        WaiterCall call = new WaiterCall();
        call.setTenantId(req.tenantId());
        call.setBranchId(req.branchId());
        if (table != null) {
            call.setTableId(table.getId());
        }
        call.setTableNumber(tableNumber);
        call.setSeatLabel(seatLabel);
        call.setCustomerName(customer != null ? customer.fullName() : (req.customerName() != null ? req.customerName() : "Guest"));
        call.setCustomerPhone(req.customerPhone());
        call.setCustomerId(customer != null ? customer.userId() : null);
        String reason = req.reason() != null && !req.reason().isBlank() ? req.reason().trim() : "ASSISTANCE";
        call.setReason(reason);
        String note = req.note() != null && !req.note().isBlank() ? req.note().trim() : reasonLabel(reason);
        call.setNote(note);
        call.setStatus("OPEN");
        call = callRepo.save(call);

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", call.getId());
        payload.put("tableId", call.getTableId());
        payload.put("tableNumber", call.getTableNumber());
        payload.put("seatLabel", call.getSeatLabel());
        payload.put("customerName", call.getCustomerName());
        payload.put("reason", call.getReason());
        payload.put("note", call.getNote() != null ? call.getNote() : "");
        payload.put("branchName", branch.getName());

        outboxService.recordAndBroadcast(
                req.tenantId(),
                req.branchId(),
                "WAITER_CALL",
                call.getId(),
                1,
                "WaiterCalled",
                "orders",
                payload
        );
        return call;
    }

    public List<WaiterCall> listOpenCalls(TenantPrincipal actor, String branchId) {
        return callRepo.findByTenantIdAndBranchIdAndStatusOrderByCreatedAtDesc(actor.tenantId(), branchId, "OPEN");
    }

    public List<WaiterCall> listRecentCalls(TenantPrincipal actor, String branchId) {
        return callRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
    }

    private static String reasonLabel(String reason) {
        return switch (reason == null ? "" : reason.toUpperCase()) {
            case "WATER" -> "Water / drinks refill";
            case "BILL" -> "Request bill";
            case "CUTLERY" -> "Extra cutlery / napkins";
            case "CLEANUP" -> "Clear table / cleanup";
            case "ORDER_HELP" -> "Help with order / menu";
            case "COMPLAINT" -> "Issue with food or service";
            case "OTHER" -> "Other assistance";
            default -> "General assistance";
        };
    }

    public WaiterCall acknowledge(TenantPrincipal actor, String callId) {
        WaiterCall call = callRepo.findByIdAndTenantId(callId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("WAITER_CALL_NOT_FOUND", "Waiter call not found."));
        if (!actor.canAccessBranch(call.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Cannot acknowledge call for this branch.");
        }
        if (!"OPEN".equals(call.getStatus())) {
            return call;
        }
        call.setStatus("ACKNOWLEDGED");
        call.setAcknowledgedBy(actor.userId());
        call.setAcknowledgedByName(actor.fullName());
        call.setAcknowledgedAt(Instant.now());
        call.touch();
        WaiterCall saved = callRepo.save(call);

        outboxService.recordAndBroadcast(
                actor.tenantId(),
                saved.getBranchId(),
                "WAITER_CALL",
                saved.getId(),
                1,
                "WaiterCallAcknowledged",
                "orders",
                Map.of(
                        "id", saved.getId(),
                        "tableNumber", saved.getTableNumber() != null ? saved.getTableNumber() : "NA",
                        "seatLabel", saved.getSeatLabel() != null ? saved.getSeatLabel() : "",
                        "acknowledgedByName", saved.getAcknowledgedByName() != null ? saved.getAcknowledgedByName() : ""
                )
        );
        return saved;
    }
}
