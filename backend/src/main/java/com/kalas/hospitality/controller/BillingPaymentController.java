package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.CashShift;
import com.kalas.hospitality.domain.Invoice;
import com.kalas.hospitality.domain.Payment;
import com.kalas.hospitality.domain.RefundRecord;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.BillingPaymentService;
import com.kalas.hospitality.service.IdempotencyService;
import com.kalas.hospitality.service.SyncService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class BillingPaymentController {
    private final BillingPaymentService billingService;
    private final IdempotencyService idempotencyService;
    private final SyncService syncService;
    private final TenantAccessGuard guard;

    public BillingPaymentController(
            BillingPaymentService billingService,
            IdempotencyService idempotencyService,
            SyncService syncService,
            TenantAccessGuard guard) {
        this.billingService = billingService;
        this.idempotencyService = idempotencyService;
        this.syncService = syncService;
        this.guard = guard;
    }

    @GetMapping("/bills")
    public ApiResponse<List<Invoice>> bills(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("billing.read", "billing.create");
        String bId = (allBranches && PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(billingService.listInvoices(actor, bId));
    }

    @PostMapping("/bills")
    public ApiResponse<Invoice> issueBill(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody BillingPaymentService.IssueBillRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("billing.create");
        Invoice inv = idempotencyService.execute(
                actor.tenantId(),
                "ISSUE_BILL:" + req.orderId(),
                idempotencyKey,
                Invoice.class,
                () -> billingService.issueBill(actor, req)
        );
        return ApiResponse.ok(inv);
    }

    @PostMapping("/bills/{invoiceId}/reprint")
    public ApiResponse<Invoice> reprint(@PathVariable String invoiceId) {
        TenantPrincipal actor = guard.requireTenantPermission("billing.reprint");
        return ApiResponse.ok(billingService.reprintInvoice(actor, invoiceId));
    }

    @GetMapping("/payments")
    public ApiResponse<List<Payment>> payments(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("billing.read", "payments.collect");
        String bId = (allBranches && PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(billingService.listPayments(actor, bId));
    }

    @PostMapping("/payments")
    public ApiResponse<Payment> capturePayment(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody BillingPaymentService.CapturePaymentRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("payments.collect");
        String key = idempotencyKey != null ? idempotencyKey : req.idempotencyKey();
        Payment payment = idempotencyService.execute(
                actor.tenantId(),
                "CAPTURE_PAYMENT:" + req.invoiceId(),
                key,
                Payment.class,
                () -> billingService.capturePayment(actor, req)
        );
        return ApiResponse.ok(payment);
    }

    @PostMapping("/payments/batch")
    public ApiResponse<List<Payment>> captureBatchPayments(@RequestBody BillingPaymentService.CaptureBatchPaymentRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("payments.collect");
        return ApiResponse.ok(billingService.captureBatchPayments(actor, req));
    }

    @GetMapping("/refunds")
    public ApiResponse<List<RefundRecord>> refunds(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("billing.read", "refunds.request", "refunds.approve");
        String bId = (allBranches && PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(billingService.listRefunds(actor, bId));
    }

    @PostMapping("/payments/{paymentId}/refund-requests")
    public ApiResponse<RefundRecord> requestRefund(
            @PathVariable String paymentId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody BillingPaymentService.RefundRequestPayload req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("refunds.request", "refunds.approve");
        RefundRecord rec = idempotencyService.execute(
                actor.tenantId(),
                "REFUND_REQ:" + paymentId,
                idempotencyKey,
                RefundRecord.class,
                () -> billingService.requestRefund(actor, paymentId, req)
        );
        return ApiResponse.ok(rec);
    }

    @GetMapping("/cash-shifts")
    public ApiResponse<List<CashShift>> shifts(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("cash_shift.open", "reports.shift.read", "billing.read");
        String bId = (allBranches && PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(billingService.listShifts(actor, bId));
    }

    public record OpenShiftBody(String branchId, long openingFloatMinor) {}

    @PostMapping("/cash-shifts/open")
    public ApiResponse<CashShift> openShift(@RequestBody OpenShiftBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("cash_shift.open");
        String bId = guard.resolveBranchId(actor, body.branchId());
        return ApiResponse.ok(billingService.openShift(actor, bId, body.openingFloatMinor()));
    }

    @PostMapping("/cash-shifts/{shiftId}/movements")
    public ApiResponse<CashShift> addMovement(
            @PathVariable String shiftId,
            @RequestBody BillingPaymentService.CashMovementRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("cash_shift.open");
        return ApiResponse.ok(billingService.addCashMovement(actor, shiftId, req));
    }

    @PostMapping("/cash-shifts/{shiftId}/close")
    public ApiResponse<CashShift> closeShift(
            @PathVariable String shiftId,
            @RequestBody BillingPaymentService.CloseShiftRequest req) {
        TenantPrincipal actor = guard.requireAnyTenantPermission("cash_shift.close", "shifts.manage");
        return ApiResponse.ok(billingService.closeShift(actor, shiftId, req));
    }

    @PostMapping("/pos/checkout")
    public ApiResponse<BillingPaymentService.PosCheckoutResult> posCheckout(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody BillingPaymentService.PosCheckoutRequest req) {
        TenantPrincipal actor = guard.requireTenantPermission("billing.create");
        if (req.orderId() == null || req.orderId().isBlank()) {
            guard.requireTenantPermission("orders.create");
        } else if (req.newItems() != null && !req.newItems().isEmpty()) {
            guard.requireAnyTenantPermission("orders.create", "orders.add_items");
        }
        if (Boolean.TRUE.equals(req.itsPaid())) {
            guard.requireTenantPermission("payments.collect");
        }
        String reqBranch = req.order() != null ? req.order().branchId() : null;
        String bId = guard.resolveBranchId(actor, reqBranch);
        String scope = req.orderId() != null ? "POS_CHECKOUT:" + req.orderId() : "POS_CHECKOUT:NEW";
        BillingPaymentService.PosCheckoutResult result = idempotencyService.execute(
                actor.tenantId(),
                scope,
                idempotencyKey,
                BillingPaymentService.PosCheckoutResult.class,
                () -> billingService.posCheckout(actor, bId, req)
        );
        return ApiResponse.ok(result);
    }

    @GetMapping("/pos/sync-status")
    public ApiResponse<Map<String, Object>> posSyncStatus() {
        guard.requireAnyTenantPermission("payments.collect", "orders.create");
        return ApiResponse.ok(syncService.syncStatus());
    }
}
