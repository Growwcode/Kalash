package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.Year;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class BillingPaymentService {
    private final OrderRepository orderRepo;
    private final BranchRepository branchRepo;
    private final HotelSettingsRepository hotelRepo;
    private final InvoiceRepository invoiceRepo;
    private final PaymentRepository paymentRepo;
    private final RefundRecordRepository refundRepo;
    private final CashShiftRepository shiftRepo;
    private final DiningTableRepository tableRepo;
    private final MembershipRepository membershipRepo;
    private final ApprovalRequestRepository approvalRepo;
    private final OrderPricingEngine pricingEngine;
    private final OutboxService outboxService;
    private final AuditService auditService;
    private final TableSeatService tableSeatService;
    private final SequenceCounterService counterService;
    private final OrderService orderService;

    public BillingPaymentService(
            OrderRepository orderRepo,
            BranchRepository branchRepo,
            HotelSettingsRepository hotelRepo,
            InvoiceRepository invoiceRepo,
            PaymentRepository paymentRepo,
            RefundRecordRepository refundRepo,
            CashShiftRepository shiftRepo,
            DiningTableRepository tableRepo,
            MembershipRepository membershipRepo,
            ApprovalRequestRepository approvalRepo,
            OrderPricingEngine pricingEngine,
            OutboxService outboxService,
            AuditService auditService,
            TableSeatService tableSeatService) {
        this(
                orderRepo, branchRepo, hotelRepo, invoiceRepo, paymentRepo, refundRepo,
                shiftRepo, tableRepo, membershipRepo, approvalRepo, pricingEngine,
                outboxService, auditService, tableSeatService, null, null
        );
    }

    @Autowired
    public BillingPaymentService(
            OrderRepository orderRepo,
            BranchRepository branchRepo,
            HotelSettingsRepository hotelRepo,
            InvoiceRepository invoiceRepo,
            PaymentRepository paymentRepo,
            RefundRecordRepository refundRepo,
            CashShiftRepository shiftRepo,
            DiningTableRepository tableRepo,
            MembershipRepository membershipRepo,
            ApprovalRequestRepository approvalRepo,
            OrderPricingEngine pricingEngine,
            OutboxService outboxService,
            AuditService auditService,
            TableSeatService tableSeatService,
            SequenceCounterService counterService,
            OrderService orderService) {
        this.orderRepo = orderRepo;
        this.branchRepo = branchRepo;
        this.hotelRepo = hotelRepo;
        this.invoiceRepo = invoiceRepo;
        this.paymentRepo = paymentRepo;
        this.refundRepo = refundRepo;
        this.shiftRepo = shiftRepo;
        this.tableRepo = tableRepo;
        this.membershipRepo = membershipRepo;
        this.approvalRepo = approvalRepo;
        this.pricingEngine = pricingEngine;
        this.outboxService = outboxService;
        this.auditService = auditService;
        this.tableSeatService = tableSeatService;
        this.counterService = counterService;
        this.orderService = orderService;
    }

    private String allocateInvoiceNumber(String tenantId, String branchId, String prefix, String branchCode) {
        String key = "INV:" + tenantId + ":" + branchId;
        long seq = counterService != null
                ? counterService.next(key, () -> invoiceRepo.countByTenantIdAndBranchId(tenantId, branchId))
                : invoiceRepo.countByTenantIdAndBranchId(tenantId, branchId) + 1;
        return prefix + "-" + branchCode + "-" + Year.now().getValue() + "-" + String.format("%05d", seq);
    }

    public record IssueBillRequest(
            String orderId,
            Integer discountPercent,
            String discountReason,
            Boolean complimentary,
            Boolean bogoApplied,
            Boolean loyaltyApplied,
            Boolean sendFeedbackSms) {}
    public record CapturePaymentRequest(
            String invoiceId,
            String method,
            long amountMinor,
            String providerReference,
            String idempotencyKey,
            Boolean keepTablePaid) {}
    public record BatchTenderItem(String method, long amountMinor, String providerReference) {}
    public record CaptureBatchPaymentRequest(String invoiceId, List<BatchTenderItem> tenders, Boolean keepTablePaid) {}
    public record RefundRequestPayload(long amountMinor, String reason) {}
    public record CashMovementRequest(String type, long amountMinor, String reason) {}
    public record CloseShiftRequest(long countedCashMinor, String notes) {}
    public record PosCheckoutRequest(
            String orderId,
            String orderStatus,
            OrderService.CreateOrderRequest order,
            List<OrderPricingEngine.OrderLineInput> newItems,
            Integer discountPercent,
            String discountReason,
            Boolean complimentary,
            Boolean bogoApplied,
            Boolean loyaltyApplied,
            Boolean sendFeedbackSms,
            String payMode,
            Boolean itsPaid) {}
    public record PosCheckoutResult(Order order, Invoice invoice, Payment payment) {}

    public PosCheckoutResult posCheckout(TenantPrincipal actor, String branchId, PosCheckoutRequest req) {
        if (orderService == null) {
            throw ApiException.badRequest("CHECKOUT_UNAVAILABLE", "Order service unavailable.");
        }
        Order targetOrder;
        boolean hasNewItems = req.newItems() != null && !req.newItems().isEmpty();
        if (req.orderId() != null && !req.orderId().isBlank()) {
            boolean wasHoldOrDraft = "HOLD".equals(req.orderStatus()) || "DRAFT".equals(req.orderStatus());
            if (hasNewItems && wasHoldOrDraft && req.order() != null) {
                targetOrder = orderService.updateOrderDetails(actor, req.orderId(), req.order());
            } else if (hasNewItems && !"BILLED".equals(req.orderStatus()) && !"PAID".equals(req.orderStatus()) && !"CANCELLED".equals(req.orderStatus())) {
                targetOrder = orderService.addItems(actor, req.orderId(), new OrderService.AddOrderItemsRequest(req.newItems(), false));
            } else {
                targetOrder = orderService.getAuthorizedOrder(actor, req.orderId());
            }
        } else {
            if (req.order() == null) {
                throw ApiException.badRequest("EMPTY_ORDER", "Order details are required.");
            }
            targetOrder = orderService.createOrder(actor, branchId, req.order());
        }

        Invoice invoice = issueBillForOrder(
                actor,
                targetOrder,
                new IssueBillRequest(
                        targetOrder.getId(),
                        req.discountPercent(),
                        req.discountReason(),
                        req.complimentary(),
                        req.bogoApplied(),
                        req.loyaltyApplied(),
                        req.sendFeedbackSms()
                )
        );

        Payment payment = null;
        String mode = req.payMode() != null ? req.payMode() : "CASH";
        if (Boolean.TRUE.equals(req.itsPaid())
                && !"DUE".equals(mode)
                && !"PART".equals(mode)
                && !"PAID".equals(invoice.getStatus())) {
            long remaining = Math.max(0L, invoice.getTotalMinor() - invoice.getPaidMinor());
            if (remaining > 0) {
                String method = switch (mode) {
                    case "UPI" -> "UPI";
                    case "CARD" -> "CARD";
                    case "OTHER" -> "OTHER";
                    default -> "CASH";
                };
                payment = capturePaymentForInvoice(
                        actor,
                        invoice,
                        targetOrder,
                        new CapturePaymentRequest(invoice.getId(), method, remaining, null, null, false)
                );
            }
        }

        return new PosCheckoutResult(targetOrder, invoice, payment);
    }

    public Invoice issueBill(TenantPrincipal actor, IssueBillRequest req) {
        Order order = orderRepo.findByIdAndTenantId(req.orderId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("ORDER_NOT_FOUND", "Order not found."));
        if (!actor.canAccessBranch(order.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        return issueBillForOrder(actor, order, req);
    }

    private Invoice issueBillForOrder(TenantPrincipal actor, Order order, IssueBillRequest req) {
        // Return existing invoice if already issued (invoices are immutable!)
        var existing = invoiceRepo.findByOrderIdAndTenantId(order.getId(), actor.tenantId());
        if (existing.isPresent()) {
            return existing.get();
        }

        if (req.complimentary() != null) order.setComplimentary(req.complimentary());
        if (req.bogoApplied() != null) order.setBogoApplied(req.bogoApplied());
        if (req.loyaltyApplied() != null) order.setLoyaltyApplied(req.loyaltyApplied());
        if (req.sendFeedbackSms() != null) order.setSendFeedbackSms(req.sendFeedbackSms());

        Branch branch = branchRepo.findByIdAndTenantId(order.getBranchId(), actor.tenantId()).orElse(null);
        if (order.isComplimentary()) {
            long sub = order.getTotals().getSubtotalMinor();
            Order.OrderTotals comp = new Order.OrderTotals();
            comp.setSubtotalMinor(sub);
            comp.setDiscountMinor(sub);
            comp.setServiceChargeMinor(0L);
            comp.setDeliveryFeeMinor(0L);
            comp.setTaxMinor(0L);
            comp.setTotalMinor(0L);
            comp.setCurrency("INR");
            order.setTotals(comp);
            order.setDiscountReason("Complimentary");
        } else if ((req.discountPercent() != null && req.discountPercent() > 0) || Boolean.TRUE.equals(req.bogoApplied()) || order.isBogoApplied()) {
            int pct = req.discountPercent() != null ? Math.max(0, req.discountPercent()) : order.getDiscountPercentApplied();
            if (req.discountPercent() != null && req.discountPercent() > 0) {
                Membership m = membershipRepo.findById(actor.membershipId()).orElse(null);
                int maxDiscount = m != null ? m.getMaxDiscountPercent() : 0;
                if (!PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && req.discountPercent() > maxDiscount) {
                    ApprovalRequest approval = new ApprovalRequest();
                    approval.setTenantId(actor.tenantId());
                    approval.setBranchId(order.getBranchId());
                    approval.setType("DISCOUNT");
                    approval.setTargetId(order.getId());
                    approval.setTargetLabel("Order " + order.getOrderNumber() + " (" + req.discountPercent() + "% discount)");
                    approval.setRequestedPercent(req.discountPercent());
                    approval.setAmountMinor(order.getTotals().getSubtotalMinor() * req.discountPercent() / 100);
                    approval.setReason(req.discountReason() != null ? req.discountReason() : "Requested POS discount");
                    approval.setRequestedBy(actor.userId());
                    approval.setRequestedByName(actor.fullName());
                    approvalRepo.save(approval);
                    throw ApiException.forbidden("DISCOUNT_APPROVAL_REQUIRED",
                            "Discount " + req.discountPercent() + "% exceeds your limit (" + maxDiscount + "%). Approval request sent to manager.");
                }
            }
            order.setDiscountPercentApplied(pct);
            order.setDiscountReason(req.discountReason() != null ? req.discountReason() : (order.isBogoApplied() ? "BOGO Offer" : order.getDiscountReason()));
            long extra = order.isBogoApplied() ? computeBogoDiscount(order.getItems()) : 0L;
            order.setTotals(pricingEngine.calculateTotals(order.getItems(), branch, order.getOrderType(), pct, extra));
        }

        HotelSettings settings = hotelRepo.findByTenantId(actor.tenantId()).orElse(null);
        String prefix = settings != null && settings.getInvoicePrefix() != null ? settings.getInvoicePrefix() : "INV";
        String branchCode = branch != null ? branch.getCode() : "BR";
        String invNumber = allocateInvoiceNumber(actor.tenantId(), order.getBranchId(), prefix, branchCode);

        Invoice invoice = new Invoice();
        invoice.setTenantId(actor.tenantId());
        invoice.setBranchId(order.getBranchId());
        invoice.setOrderId(order.getId());
        invoice.setOrderNumber(order.getOrderNumber());
        invoice.setInvoiceNumber(invNumber);
        invoice.setTableNumber(order.getTableNumber());
        invoice.setOrderType(order.getOrderType());
        invoice.setCustomerName(order.getCustomerName());
        invoice.setPaxCount(order.getPaxCount());
        invoice.setComplimentary(order.isComplimentary());
        invoice.setImmutable(true);
        invoice.setSubtotalMinor(order.getTotals().getSubtotalMinor());
        invoice.setDiscountMinor(order.getTotals().getDiscountMinor());
        invoice.setServiceChargeMinor(order.getTotals().getServiceChargeMinor());
        invoice.setTaxMinor(order.getTotals().getTaxMinor());
        invoice.setTotalMinor(order.getTotals().getTotalMinor());
        invoice.setPaidMinor(0L);
        invoice.setCurrency(order.getTotals().getCurrency());
        invoice.setStatus(order.isComplimentary() ? "PAID" : "ISSUED");
        invoice.setIssuedBy(actor.email());
        invoice.setIssuedAt(Instant.now());
        invoice.setItems(order.getItems());
        invoice = invoiceRepo.save(invoice);

        order.setStatus(order.isComplimentary() ? "PAID" : "BILLED");
        order.touch();
        orderRepo.save(order);

        if (order.getTableId() != null && order.isComplimentary()) {
            tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                    .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, false));
        }

        outboxService.recordAndBroadcast(actor.tenantId(), order.getBranchId(), "INVOICE", invoice.getId(), 1, "InvoiceIssued", "orders",
                Map.of("invoiceNumber", invoice.getInvoiceNumber(), "orderNumber", order.getOrderNumber(), "totalMinor", invoice.getTotalMinor()));
        return invoice;
    }

    private long computeBogoDiscount(List<Order.OrderItemSnapshot> items) {
        int totalQty = items.stream().mapToInt(Order.OrderItemSnapshot::getQuantity).sum();
        if (totalQty < 2) return 0L;
        return items.stream()
                .mapToLong(i -> i.getUnitPriceMinor() + i.getModifierTotalMinor())
                .min()
                .orElse(0L);
    }

    public Invoice reprintInvoice(TenantPrincipal actor, String invoiceId) {
        Invoice inv = invoiceRepo.findByIdAndTenantId(invoiceId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("INVOICE_NOT_FOUND", "Invoice not found."));
        if (!actor.canAccessBranch(inv.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        inv.setReprintCount(inv.getReprintCount() + 1);
        inv.touch();
        inv = invoiceRepo.save(inv);
        auditService.record(actor, actor.tenantId(), inv.getBranchId(), "INVOICE_REPRINTED", "Invoice", invoiceId,
                "Duplicate reprint #" + inv.getReprintCount(), inv.getReprintCount() - 1, inv.getReprintCount());
        return inv;
    }

    public Payment capturePayment(TenantPrincipal actor, CapturePaymentRequest req) {
        if (req.amountMinor() <= 0) {
            throw ApiException.badRequest("INVALID_AMOUNT", "Payment amount must be positive.");
        }
        Invoice invoice = invoiceRepo.findByIdAndTenantId(req.invoiceId(), actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("INVOICE_NOT_FOUND", "Invoice not found."));
        if (!actor.canAccessBranch(invoice.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        return capturePaymentForInvoice(actor, invoice, null, req);
    }

    private Payment capturePaymentForInvoice(
            TenantPrincipal actor,
            Invoice invoice,
            Order preloadedOrder,
            CapturePaymentRequest req) {
        if (req.amountMinor() <= 0) {
            throw ApiException.badRequest("INVALID_AMOUNT", "Payment amount must be positive.");
        }
        if ("PAID".equals(invoice.getStatus())) {
            throw ApiException.conflict("INVOICE_ALREADY_PAID", "Invoice is already fully paid.");
        }

        long remaining = invoice.getTotalMinor() - invoice.getPaidMinor();
        long capturedAmount = Math.min(req.amountMinor(), remaining);

        Payment payment = new Payment();
        payment.setTenantId(actor.tenantId());
        payment.setBranchId(invoice.getBranchId());
        payment.setInvoiceId(invoice.getId());
        payment.setOrderId(invoice.getOrderId());
        payment.setMethod(req.method() != null ? req.method() : "CASH");
        payment.setAmountMinor(capturedAmount);
        payment.setCurrency(invoice.getCurrency());
        payment.setStatus("CAPTURED");
        payment.setProviderReference(req.providerReference() != null && !req.providerReference().isBlank()
                ? req.providerReference() : "TXN-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        payment.setIdempotencyKey(req.idempotencyKey());
        payment.setCapturedBy(actor.email());
        payment.setCapturedAt(Instant.now());
        payment = paymentRepo.save(payment);

        long newPaid = invoice.getPaidMinor() + capturedAmount;
        invoice.setPaidMinor(newPaid);
        invoice.setStatus(newPaid >= invoice.getTotalMinor() ? "PAID" : "PARTIALLY_PAID");
        invoice.touch();
        invoiceRepo.save(invoice);

        if ("CASH".equals(payment.getMethod())) {
            shiftRepo.findFirstByTenantIdAndBranchIdAndStatus(actor.tenantId(), invoice.getBranchId(), "OPEN")
                    .ifPresent(shift -> {
                        shift.setCashSalesMinor(shift.getCashSalesMinor() + capturedAmount);
                        shift.setExpectedCashMinor(shift.getExpectedCashMinor() + capturedAmount);
                        CashShift.CashMovement mv = new CashShift.CashMovement();
                        mv.setId(UUID.randomUUID().toString());
                        mv.setType("PAYMENT");
                        mv.setAmountMinor(capturedAmount);
                        mv.setReason("Invoice " + invoice.getInvoiceNumber());
                        mv.setRecordedBy(actor.email());
                        shift.getMovements().add(mv);
                        shiftRepo.save(shift);
                    });
        }

        if ("PAID".equals(invoice.getStatus())) {
            Order order = preloadedOrder != null
                    ? preloadedOrder
                    : orderRepo.findByIdAndTenantId(invoice.getOrderId(), actor.tenantId()).orElse(null);
            if (order != null) {
                order.setStatus("PAID");
                order.touch();
                orderRepo.save(order);
                if (order.getTableId() != null) {
                    tableRepo.findByIdAndTenantId(order.getTableId(), actor.tenantId())
                            .ifPresent(t -> tableSeatService.syncTableOccupancy(actor.tenantId(), t, Boolean.TRUE.equals(req.keepTablePaid())));
                }
            }
        }

        outboxService.recordAndBroadcast(actor.tenantId(), invoice.getBranchId(), "PAYMENT", payment.getId(), 1, "PaymentCaptured", "orders",
                Map.of("invoiceId", invoice.getId(), "invoiceNumber", invoice.getInvoiceNumber(), "method", payment.getMethod(), "amountMinor", capturedAmount));
        return payment;
    }

    public List<Payment> captureBatchPayments(TenantPrincipal actor, CaptureBatchPaymentRequest req) {
        if (req.tenders() == null || req.tenders().isEmpty()) {
            throw ApiException.badRequest("NO_TENDERS", "At least one payment tender is required.");
        }
        java.util.ArrayList<Payment> captured = new java.util.ArrayList<>();
        for (int i = 0; i < req.tenders().size(); i++) {
            BatchTenderItem t = req.tenders().get(i);
            if ("DUE".equalsIgnoreCase(t.method()) || t.amountMinor() <= 0) {
                continue; // DUE balances intentionally stay open on the invoice
            }
            boolean isLast = (i == req.tenders().size() - 1);
            Payment p = capturePayment(actor, new CapturePaymentRequest(
                    req.invoiceId(),
                    t.method(),
                    t.amountMinor(),
                    t.providerReference(),
                    "BATCH-" + req.invoiceId() + "-" + i + "-" + UUID.randomUUID().toString().substring(0, 6),
                    isLast ? req.keepTablePaid() : Boolean.TRUE
            ));
            captured.add(p);
        }
        return captured;
    }

    public RefundRecord requestRefund(TenantPrincipal actor, String paymentId, RefundRequestPayload req) {
        Payment payment = paymentRepo.findByIdAndTenantId(paymentId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("PAYMENT_NOT_FOUND", "Payment not found."));
        if (!actor.canAccessBranch(payment.getBranchId())) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Unauthorized branch.");
        }
        if (req.amountMinor() <= 0 || req.amountMinor() > payment.getAmountMinor()) {
            throw ApiException.badRequest("INVALID_REFUND_AMOUNT", "Refund amount exceeds original payment.");
        }

        RefundRecord refund = new RefundRecord();
        refund.setTenantId(actor.tenantId());
        refund.setBranchId(payment.getBranchId());
        refund.setPaymentId(paymentId);
        refund.setInvoiceId(payment.getInvoiceId());
        refund.setAmountMinor(req.amountMinor());
        refund.setReason(req.reason() != null && !req.reason().isBlank() ? req.reason() : "Customer refund request");
        refund.setStatus("PENDING");
        refund.setRequestedBy(actor.email());
        refund = refundRepo.save(refund);

        ApprovalRequest approval = new ApprovalRequest();
        approval.setTenantId(actor.tenantId());
        approval.setBranchId(payment.getBranchId());
        approval.setType("REFUND");
        approval.setTargetId(refund.getId());
        approval.setTargetLabel("Refund " + payment.getProviderReference());
        approval.setAmountMinor(req.amountMinor());
        approval.setReason(refund.getReason());
        approval.setRequestedBy(actor.userId());
        approval.setRequestedByName(actor.fullName());
        approvalRepo.save(approval);

        auditService.record(actor, actor.tenantId(), payment.getBranchId(), "REFUND_REQUESTED", "RefundRecord", refund.getId(), refund.getReason(), null, req.amountMinor());
        return refund;
    }

    public List<Invoice> listInvoices(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return invoiceRepo.findByTenantIdOrderByIssuedAtDesc(actor.tenantId());
        }
        return invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(actor.tenantId(), branchId);
    }

    public List<Payment> listPayments(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return paymentRepo.findByTenantIdOrderByCapturedAtDesc(actor.tenantId());
        }
        return paymentRepo.findByTenantIdAndBranchIdOrderByCapturedAtDesc(actor.tenantId(), branchId);
    }

    public List<RefundRecord> listRefunds(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return refundRepo.findByTenantIdOrderByCreatedAtDesc(actor.tenantId());
        }
        return refundRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(actor.tenantId(), branchId);
    }

    public CashShift openShift(TenantPrincipal actor, String branchId, long openingFloatMinor) {
        if (shiftRepo.findFirstByTenantIdAndBranchIdAndStatus(actor.tenantId(), branchId, "OPEN").isPresent()) {
            throw ApiException.conflict("SHIFT_ALREADY_OPEN", "An active cash shift is already open for this branch.");
        }
        CashShift shift = new CashShift();
        shift.setTenantId(actor.tenantId());
        shift.setBranchId(branchId);
        shift.setCashierId(actor.userId());
        shift.setCashierName(actor.fullName());
        shift.setStatus("OPEN");
        shift.setOpeningFloatMinor(openingFloatMinor);
        shift.setExpectedCashMinor(openingFloatMinor);

        CashShift.CashMovement openMove = new CashShift.CashMovement();
        openMove.setId(UUID.randomUUID().toString());
        openMove.setType("OPENING_FLOAT");
        openMove.setAmountMinor(openingFloatMinor);
        openMove.setReason("Shift opening float");
        openMove.setRecordedBy(actor.email());
        shift.getMovements().add(openMove);
        shift = shiftRepo.save(shift);
        auditService.record(actor, actor.tenantId(), branchId, "CASH_SHIFT_OPENED", "CashShift", shift.getId(), "Opening float", null, openingFloatMinor);
        return shift;
    }

    public CashShift addCashMovement(TenantPrincipal actor, String shiftId, CashMovementRequest req) {
        if (req.amountMinor() <= 0) {
            throw ApiException.badRequest("INVALID_CASH_MOVEMENT", "Cash movement amount must be positive.");
        }
        CashShift shift = shiftRepo.findByIdAndTenantId(shiftId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("SHIFT_NOT_FOUND", "Cash shift not found."));
        if (!"OPEN".equals(shift.getStatus())) {
            throw ApiException.badRequest("SHIFT_CLOSED", "Cannot modify a closed shift.");
        }
        CashShift.CashMovement mv = new CashShift.CashMovement();
        mv.setId(UUID.randomUUID().toString());
        mv.setType(req.type());
        mv.setAmountMinor(req.amountMinor());
        mv.setReason(req.reason());
        mv.setRecordedBy(actor.email());
        shift.getMovements().add(mv);

        long delta = ("CASH_OUT".equals(req.type()) || "SAFE_DROP".equals(req.type())) ? -req.amountMinor() : req.amountMinor();
        shift.setExpectedCashMinor(shift.getExpectedCashMinor() + delta);
        shift.touch();
        return shiftRepo.save(shift);
    }

    public CashShift closeShift(TenantPrincipal actor, String shiftId, CloseShiftRequest req) {
        CashShift shift = shiftRepo.findByIdAndTenantId(shiftId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("SHIFT_NOT_FOUND", "Cash shift not found."));
        if (!"OPEN".equals(shift.getStatus())) {
            throw ApiException.conflict("SHIFT_ALREADY_CLOSED", "Shift is already closed.");
        }
        shift.setStatus("CLOSED");
        shift.setCountedCashMinor(req.countedCashMinor());
        shift.setVarianceMinor(req.countedCashMinor() - shift.getExpectedCashMinor());
        shift.setCloseNotes(req.notes());
        shift.setClosedAt(Instant.now());
        shift.touch();
        shift = shiftRepo.save(shift);
        auditService.record(actor, actor.tenantId(), shift.getBranchId(), "CASH_SHIFT_CLOSED", "CashShift", shiftId,
                req.notes() != null ? req.notes() : "Shift reconciled", shift.getExpectedCashMinor(), shift.getCountedCashMinor());
        return shift;
    }

    public List<CashShift> listShifts(TenantPrincipal actor, String branchId) {
        if (branchId == null || branchId.isBlank()) {
            return shiftRepo.findByTenantIdOrderByOpenedAtDesc(actor.tenantId());
        }
        return shiftRepo.findByTenantIdAndBranchIdOrderByOpenedAtDesc(actor.tenantId(), branchId);
    }
}
