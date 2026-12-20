package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

@Service
public class BusinessService {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final HotelSettingsRepository hotelRepo;
    private final BranchRepository branchRepo;
    private final MembershipRepository membershipRepo;
    private final UserAccountRepository userRepo;
    private final KitchenStationRepository stationRepo;
    private final OrderRepository orderRepo;
    private final DiningTableRepository tableRepo;
    private final InvoiceRepository invoiceRepo;
    private final PaymentRepository paymentRepo;
    private final RefundRecordRepository refundRepo;
    private final ExpenseRepository expenseRepo;
    private final IngredientRepository ingredientRepo;
    private final PurchaseOrderRepository poRepo;
    private final CashShiftRepository shiftRepo;
    private final AuditLogRepository auditRepo;
    private final KitchenTicketRepository ticketRepo;
    private final RefreshSessionRepository sessionRepo;
    private final PromoCouponRepository couponRepo;
    private final StaffShiftLogRepository staffShiftRepo;
    private final DayCloseRecordRepository dayCloseRepo;
    private final CampaignRecordRepository campaignRepo;
    private final CustomerProfileRepository customerRepo;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public BusinessService(
            HotelSettingsRepository hotelRepo,
            BranchRepository branchRepo,
            MembershipRepository membershipRepo,
            UserAccountRepository userRepo,
            DiningTableRepository tableRepo,
            KitchenStationRepository stationRepo,
            OrderRepository orderRepo,
            InvoiceRepository invoiceRepo,
            PaymentRepository paymentRepo,
            RefundRecordRepository refundRepo,
            ExpenseRepository expenseRepo,
            IngredientRepository ingredientRepo,
            PurchaseOrderRepository poRepo,
            CashShiftRepository shiftRepo,
            AuditLogRepository auditRepo,
            KitchenTicketRepository ticketRepo,
            RefreshSessionRepository sessionRepo,
            PromoCouponRepository couponRepo,
            StaffShiftLogRepository staffShiftRepo,
            DayCloseRecordRepository dayCloseRepo,
            CampaignRecordRepository campaignRepo,
            CustomerProfileRepository customerRepo,
            PasswordEncoder passwordEncoder,
            AuditService auditService) {
        this.hotelRepo = hotelRepo;
        this.branchRepo = branchRepo;
        this.membershipRepo = membershipRepo;
        this.userRepo = userRepo;
        this.tableRepo = tableRepo;
        this.stationRepo = stationRepo;
        this.orderRepo = orderRepo;
        this.invoiceRepo = invoiceRepo;
        this.paymentRepo = paymentRepo;
        this.refundRepo = refundRepo;
        this.expenseRepo = expenseRepo;
        this.ingredientRepo = ingredientRepo;
        this.poRepo = poRepo;
        this.shiftRepo = shiftRepo;
        this.auditRepo = auditRepo;
        this.ticketRepo = ticketRepo;
        this.sessionRepo = sessionRepo;
        this.couponRepo = couponRepo;
        this.staffShiftRepo = staffShiftRepo;
        this.dayCloseRepo = dayCloseRepo;
        this.campaignRepo = campaignRepo;
        this.customerRepo = customerRepo;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    public Map<String, Object> businessDashboard(String tenantId, String branchId) {
        List<Branch> branches = branchRepo.findByTenantId(tenantId);
        List<Order> orders = (branchId != null && !branchId.isBlank())
                ? orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : orderRepo.findByTenantIdOrderByCreatedAtDesc(tenantId);
        List<DiningTable> tables = (branchId != null && !branchId.isBlank())
                ? tableRepo.findByTenantIdAndBranchIdOrderByTableNumberAsc(tenantId, branchId)
                : branches.stream().flatMap(b -> tableRepo.findByTenantIdAndBranchIdOrderByTableNumberAsc(tenantId, b.getId()).stream()).toList();
        List<KitchenTicket> tickets = (branchId != null && !branchId.isBlank())
                ? ticketRepo.findByTenantIdAndBranchIdOrderByCreatedAtAsc(tenantId, branchId)
                : branches.stream().flatMap(b -> ticketRepo.findByTenantIdAndBranchIdOrderByCreatedAtAsc(tenantId, b.getId()).stream()).toList();

        long grossSalesMinor = orders.stream()
                .filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .mapToLong(o -> o.getTotals().getSubtotalMinor())
                .sum();
        long netSalesMinor = orders.stream()
                .filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .mapToLong(o -> o.getTotals().getSubtotalMinor() - o.getTotals().getDiscountMinor())
                .sum();
        long taxCollectedMinor = orders.stream()
                .filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .mapToLong(o -> o.getTotals().getTaxMinor())
                .sum();
        long activeOrders = orders.stream()
                .filter(o -> !List.of("PAID", "CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .count();
        long cancelledOrders = orders.stream().filter(o -> "CANCELLED".equals(o.getStatus())).count();
        long occupiedTables = tables.stream().filter(t -> !"AVAILABLE".equals(t.getStatus())).count();
        long kitchenBacklog = tickets.stream().filter(t -> List.of("PENDING", "IN_PROGRESS").contains(t.getStatus())).count();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("branchCount", branches.size());
        result.put("totalOrders", orders.size());
        result.put("activeOrders", activeOrders);
        result.put("cancelledOrders", cancelledOrders);
        result.put("occupiedTables", occupiedTables);
        result.put("totalTables", tables.size());
        result.put("kitchenBacklog", kitchenBacklog);
        result.put("grossSalesMinor", grossSalesMinor);
        result.put("netSalesMinor", netSalesMinor);
        result.put("taxCollectedMinor", taxCollectedMinor);
        result.put("currency", "INR");
        return result;
    }

    public HotelSettings getSettings(String tenantId) {
        HotelSettings s = hotelRepo.findByTenantId(tenantId)
                .orElseThrow(() -> ApiException.notFound("SETTINGS_NOT_FOUND", "Business settings not found."));
        if (s.getPrinterRoutes() == null || s.getPrinterRoutes().isEmpty()) {
            s.setPrinterRoutes(List.of(
                    new HotelSettings.PrinterRouteConfig("BILLING_DESK", "Front Desk Thermal 80mm", "192.168.1.201", "80mm", true, true),
                    new HotelSettings.PrinterRouteConfig("MAIN_KITCHEN", "Main Kitchen KOT Printer", "192.168.1.202", "80mm", true, true),
                    new HotelSettings.PrinterRouteConfig("TANDOOR", "Tandoor Section KOT", "192.168.1.203", "80mm", true, true),
                    new HotelSettings.PrinterRouteConfig("BEVERAGES", "Bar & Beverage Counter", "192.168.1.204", "58mm", true, false)
            ));
        }
        if (s.getAggregators() == null) {
            s.setAggregators(new HotelSettings.AggregatorConfig());
        }
        return s;
    }

    public HotelSettings updateSettings(TenantPrincipal actor, HotelSettings patch) {
        HotelSettings s = getSettings(actor.tenantId());
        Map<String, Object> oldVal = Map.of(
                "defaultTaxRateBps", s.getDefaultTaxRateBps(),
                "serviceChargeBps", s.getServiceChargeBps(),
                "invoicePrefix", s.getInvoicePrefix()
        );
        if (patch.getBusinessName() != null) s.setBusinessName(patch.getBusinessName());
        if (patch.getLegalName() != null) s.setLegalName(patch.getLegalName());
        if (patch.getTaxId() != null) s.setTaxId(patch.getTaxId());
        if (patch.getCurrency() != null) s.setCurrency(patch.getCurrency());
        if (patch.getTimezone() != null) s.setTimezone(patch.getTimezone());
        if (patch.getDefaultTaxRateBps() >= 0) s.setDefaultTaxRateBps(patch.getDefaultTaxRateBps());
        if (patch.getServiceChargeBps() >= 0) s.setServiceChargeBps(patch.getServiceChargeBps());
        if (patch.getReceiptHeader() != null) s.setReceiptHeader(patch.getReceiptHeader());
        if (patch.getReceiptFooter() != null) s.setReceiptFooter(patch.getReceiptFooter());
        if (patch.getInvoicePrefix() != null) s.setInvoicePrefix(patch.getInvoicePrefix());
        if (patch.getMaxManagerDiscountPercent() >= 0) s.setMaxManagerDiscountPercent(patch.getMaxManagerDiscountPercent());
        if (patch.getMaxManagerRefundMinor() >= 0) s.setMaxManagerRefundMinor(patch.getMaxManagerRefundMinor());
        if (patch.getPrinterRoutes() != null && !patch.getPrinterRoutes().isEmpty()) {
            s.setPrinterRoutes(patch.getPrinterRoutes());
        }
        if (patch.getAggregators() != null) {
            s.setAggregators(patch.getAggregators());
        }
        s.touch();
        HotelSettings saved = hotelRepo.save(s);

        auditService.record(actor, actor.tenantId(), null, "BUSINESS_SETTINGS_UPDATED", "HotelSettings", saved.getId(),
                "Tax/invoice/approval settings updated", oldVal,
                Map.of("defaultTaxRateBps", saved.getDefaultTaxRateBps(), "serviceChargeBps", saved.getServiceChargeBps(), "invoicePrefix", saved.getInvoicePrefix()));
        return saved;
    }

    public List<Branch> listBranches(String tenantId) {
        return branchRepo.findByTenantId(tenantId);
    }

    public Branch createBranch(TenantPrincipal actor, Branch req) {
        req.setId(UUID.randomUUID().toString());
        req.setTenantId(actor.tenantId());
        req.setCreatedAt(Instant.now());
        req.setUpdatedAt(Instant.now());
        Branch saved = branchRepo.save(req);

        // Seed default stations for new branch
        for (String st : saved.getKitchenStations()) {
            KitchenStation ks = new KitchenStation();
            ks.setTenantId(actor.tenantId());
            ks.setBranchId(saved.getId());
            ks.setCode(st);
            ks.setName(st.replace('_', ' '));
            ks.setTargetPrepMinutes(15);
            stationRepo.save(ks);
        }

        auditService.record(actor, actor.tenantId(), saved.getId(), "BRANCH_CREATED", "Branch", saved.getId(), "New branch created", null, saved.getName());
        return saved;
    }

    public Branch updateBranch(TenantPrincipal actor, String branchId, Branch patch) {
        Branch b = branchRepo.findByIdAndTenantId(branchId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("BRANCH_NOT_FOUND", "Branch not found."));
        if (patch.getName() != null) b.setName(patch.getName());
        if (patch.getAddress() != null) b.setAddress(patch.getAddress());
        if (patch.getPhone() != null) b.setPhone(patch.getPhone());
        if (patch.getBusinessHours() != null) b.setBusinessHours(patch.getBusinessHours());
        if (patch.getStatus() != null) b.setStatus(patch.getStatus());
        b.setTaxRateBps(patch.getTaxRateBps());
        b.setServiceChargeBps(patch.getServiceChargeBps());
        b.setOnlineOrderingEnabled(patch.isOnlineOrderingEnabled());
        b.setDeliveryEnabled(patch.isDeliveryEnabled());
        b.setPickupEnabled(patch.isPickupEnabled());
        b.touch();
        Branch saved = branchRepo.save(b);
        auditService.record(actor, actor.tenantId(), branchId, "BRANCH_UPDATED", "Branch", branchId, "Branch configuration updated", null, saved.getName());
        return saved;
    }

    public List<Map<String, Object>> listStaff(String tenantId, String branchFilter) {
        List<Membership> memberships = membershipRepo.findByTenantId(tenantId);
        List<Map<String, Object>> result = new ArrayList<>();
        for (Membership m : memberships) {
            if (PermissionCatalog.CUSTOMER.equals(m.getRole())) continue;
            if (branchFilter != null && !branchFilter.isBlank()
                    && m.getBranchIds() != null && !m.getBranchIds().isEmpty()
                    && !m.getBranchIds().contains(branchFilter)) {
                continue;
            }
            UserAccount user = userRepo.findById(m.getUserId()).orElse(null);
            if (user == null) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", m.getId());
            item.put("userId", user.getId());
            item.put("email", user.getEmailNormalized());
            item.put("fullName", user.getFullName());
            item.put("phone", user.getPhone());
            item.put("role", m.getRole());
            item.put("branchIds", m.getBranchIds());
            item.put("permissions", (m.getPermissions() == null || m.getPermissions().isEmpty())
                    ? PermissionCatalog.defaultPermissionsForRole(m.getRole()) : m.getPermissions());
            item.put("maxDiscountPercent", m.getMaxDiscountPercent());
            item.put("maxRefundMinor", m.getMaxRefundMinor());
            item.put("status", m.getStatus());
            item.put("onDuty", m.isOnDuty());
            result.add(item);
        }
        return result;
    }

    public record InviteStaffRequest(
            String fullName,
            String email,
            String phone,
            String role,
            String password,
            List<String> branchIds,
            int maxDiscountPercent,
            long maxRefundMinor) {}

    public Map<String, Object> inviteStaff(TenantPrincipal actor, InviteStaffRequest req) {
        if (req.fullName() == null || req.fullName().isBlank()) {
            throw ApiException.badRequest("NAME_REQUIRED", "Full name is required.");
        }
        if (req.email() == null || req.email().isBlank()) {
            throw ApiException.badRequest("EMAIL_REQUIRED", "Login email is required.");
        }
        String email = req.email().trim().toLowerCase();
        String role = req.role() != null ? req.role().trim().toUpperCase() : "";
        List<String> allowedRoles = List.of(
                PermissionCatalog.HOTEL_ADMIN,
                PermissionCatalog.HOTEL_MANAGER,
                PermissionCatalog.CASHIER,
                PermissionCatalog.WAITER,
                PermissionCatalog.KITCHEN_STAFF
        );
        if (!allowedRoles.contains(role)) {
            throw ApiException.badRequest("INVALID_ROLE", "Unsupported staff role: " + req.role());
        }
        if (req.password() == null || req.password().trim().length() < 6) {
            throw ApiException.badRequest("WEAK_PASSWORD", "Password is required and must be at least 6 characters.");
        }
        String rawPassword = req.password().trim();

        List<String> requestedBranches = req.branchIds() != null ? req.branchIds() : List.of();
        if (requestedBranches.isEmpty()) {
            throw ApiException.badRequest("BRANCH_REQUIRED", "Assign at least one branch for this account.");
        }
        for (String bid : requestedBranches) {
            branchRepo.findByIdAndTenantId(bid, actor.tenantId())
                    .orElseThrow(() -> ApiException.forbidden("BRANCH_MISMATCH", "Branch does not belong to this hotel."));
        }

        UserAccount existingUser = userRepo.findByEmailNormalized(email).orElse(null);
        if (existingUser != null) {
            if (membershipRepo.findByUserIdAndTenantId(existingUser.getId(), actor.tenantId()).isPresent()) {
                throw ApiException.conflict("STAFF_EXISTS", "A login with this email already exists in this hotel.");
            }
            throw ApiException.conflict("EMAIL_IN_USE", "This email is already registered to another account. Use a unique email for this login.");
        }

        UserAccount user = new UserAccount();
        user.setEmailNormalized(email);
        user.setFullName(req.fullName().trim());
        user.setPhone(req.phone() != null ? req.phone().trim() : null);
        user.setPasswordHash(passwordEncoder.encode(rawPassword));
        user = userRepo.save(user);

        Membership m = new Membership();
        m.setUserId(user.getId());
        m.setTenantId(actor.tenantId());
        m.setBranchIds(requestedBranches);
        m.setDefaultBranchId(requestedBranches.getFirst());
        m.setRole(role);
        m.setPermissions(PermissionCatalog.defaultPermissionsForRole(role));
        m.setMaxDiscountPercent(Math.max(0, req.maxDiscountPercent()));
        m.setMaxRefundMinor(Math.max(0, req.maxRefundMinor()));
        m = membershipRepo.save(m);

        auditService.record(actor, actor.tenantId(), m.getDefaultBranchId(), "STAFF_INVITED", "Membership", m.getId(),
                "Role " + role, null, email);
        return Map.of("id", m.getId(), "userId", user.getId(), "email", email, "fullName", user.getFullName(), "role", m.getRole(), "status", m.getStatus(), "branchIds", m.getBranchIds());
    }

    public void updateStaffMembership(
            TenantPrincipal actor,
            String membershipId,
            String status,
            Boolean onDuty,
            Integer maxDiscountPercent,
            Long maxRefundMinor,
            String role,
            List<String> branchIds) {
        Membership m = membershipRepo.findByIdAndTenantId(membershipId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("STAFF_NOT_FOUND", "Staff membership not found."));
        if (status != null) {
            m.setStatus(status);
            if ("DEACTIVATED".equals(status)) {
                sessionRepo.findByUserId(m.getUserId()).forEach(s -> {
                    s.setRevoked(true);
                    sessionRepo.save(s);
                });
            }
        }
        if (onDuty != null) m.setOnDuty(onDuty);
        if (maxDiscountPercent != null) m.setMaxDiscountPercent(maxDiscountPercent);
        if (maxRefundMinor != null && maxRefundMinor >= 0) m.setMaxRefundMinor(maxRefundMinor);
        if (role != null && !role.isBlank()) {
            List<String> allowedRoles = List.of(
                    PermissionCatalog.HOTEL_ADMIN,
                    PermissionCatalog.HOTEL_MANAGER,
                    PermissionCatalog.CASHIER,
                    PermissionCatalog.WAITER,
                    PermissionCatalog.KITCHEN_STAFF
            );
            if (!allowedRoles.contains(role)) {
                throw ApiException.badRequest("INVALID_ROLE", "Unsupported staff role: " + role);
            }
            m.setRole(role);
            m.setPermissions(PermissionCatalog.defaultPermissionsForRole(role));
        }
        if (branchIds != null) {
            List<String> validBranchIds = branchRepo.findByTenantId(actor.tenantId()).stream()
                    .map(Branch::getId)
                    .toList();
            for (String bid : branchIds) {
                if (!validBranchIds.contains(bid)) {
                    throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Branch does not belong to this hotel.");
                }
            }
            m.setBranchIds(branchIds);
            if (!branchIds.isEmpty() && (m.getDefaultBranchId() == null || !branchIds.contains(m.getDefaultBranchId()))) {
                m.setDefaultBranchId(branchIds.getFirst());
            } else if (branchIds.isEmpty()) {
                m.setDefaultBranchId(null);
            }
        }
        m.setUpdatedAt(Instant.now());
        membershipRepo.save(m);
        auditService.record(actor, actor.tenantId(), m.getDefaultBranchId(), "STAFF_UPDATED", "Membership", membershipId,
                "Staff membership updated", null, Map.of("status", m.getStatus(), "onDuty", m.isOnDuty(), "role", m.getRole()));
    }

    public Map<String, Object> resetStaffPassword(TenantPrincipal actor, String membershipId, String newPassword) {
        if (newPassword == null || newPassword.trim().length() < 6) {
            throw ApiException.badRequest("INVALID_PASSWORD", "New password must be at least 6 characters.");
        }
        Membership m = membershipRepo.findByIdAndTenantId(membershipId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("STAFF_NOT_FOUND", "Staff membership not found."));
        UserAccount u = userRepo.findById(m.getUserId())
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "Staff user account not found."));
        u.setPasswordHash(passwordEncoder.encode(newPassword.trim()));
        u.setUpdatedAt(Instant.now());
        userRepo.save(u);
        sessionRepo.findByUserId(u.getId()).forEach(s -> {
            s.setRevoked(true);
            sessionRepo.save(s);
        });
        auditService.record(actor, actor.tenantId(), m.getDefaultBranchId(), "STAFF_PASSWORD_RESET", "UserAccount", u.getId(),
                "Hotel Admin reset staff password", null, u.getEmailNormalized());
        return Map.of("reset", true, "email", u.getEmailNormalized());
    }

    public Map<String, Object> toggleStaffDuty(TenantPrincipal actor, String membershipId, boolean onDuty) {
        Membership m = membershipRepo.findByIdAndTenantId(membershipId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("STAFF_NOT_FOUND", "Staff membership not found."));
        if (!PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && PermissionCatalog.HOTEL_ADMIN.equals(m.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "Only Hotel Admin can update owner duty status.");
        }
        if (!PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && actor.branchId() != null && !actor.branchId().isBlank()) {
            if (m.getBranchIds() != null && !m.getBranchIds().isEmpty() && !m.getBranchIds().contains(actor.branchId())) {
                throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "Staff member is not assigned to active branch.");
            }
        }
        m.setOnDuty(onDuty);
        m.setUpdatedAt(Instant.now());
        membershipRepo.save(m);
        auditService.record(actor, actor.tenantId(), actor.branchId() != null ? actor.branchId() : m.getDefaultBranchId(),
                "STAFF_DUTY_UPDATED", "Membership", membershipId, "Updated staff shift duty status", null, onDuty);
        return Map.of("id", m.getId(), "onDuty", m.isOnDuty());
    }

    public Map<String, Object> financialAndSalesSummary(String tenantId, String branchId) {
        List<Order> orders = (branchId != null && !branchId.isBlank())
                ? orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : orderRepo.findByTenantIdOrderByCreatedAtDesc(tenantId);
        List<Invoice> invoices = (branchId != null && !branchId.isBlank())
                ? invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(tenantId, b.getId()).stream()).toList();
        List<Payment> payments = (branchId != null && !branchId.isBlank())
                ? paymentRepo.findByTenantIdAndBranchIdOrderByCapturedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> paymentRepo.findByTenantIdAndBranchIdOrderByCapturedAtDesc(tenantId, b.getId()).stream()).toList();
        List<RefundRecord> refunds = (branchId != null && !branchId.isBlank())
                ? refundRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> refundRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, b.getId()).stream()).toList();
        List<Expense> expenses = (branchId != null && !branchId.isBlank())
                ? expenseRepo.findByTenantIdAndBranchIdOrderByIncurredAtDesc(tenantId, branchId)
                : expenseRepo.findByTenantIdOrderByIncurredAtDesc(tenantId);
        List<Ingredient> ingredients = (branchId != null && !branchId.isBlank())
                ? ingredientRepo.findByTenantIdAndBranchIdOrderByNameAsc(tenantId, branchId)
                : ingredientRepo.findByTenantIdOrderByNameAsc(tenantId);
        List<PurchaseOrder> pos = (branchId != null && !branchId.isBlank())
                ? poRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : poRepo.findByTenantIdOrderByCreatedAtDesc(tenantId);
        List<CashShift> shifts = (branchId != null && !branchId.isBlank())
                ? shiftRepo.findByTenantIdAndBranchIdOrderByOpenedAtDesc(tenantId, branchId)
                : shiftRepo.findByTenantIdOrderByOpenedAtDesc(tenantId);

        List<Order> validOrders = orders.stream()
                .filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .toList();
        long grossSales = validOrders.stream().mapToLong(o -> o.getTotals().getSubtotalMinor()).sum();
        long discounts = validOrders.stream().mapToLong(o -> o.getTotals().getDiscountMinor()).sum();
        long taxes = validOrders.stream().mapToLong(o -> o.getTotals().getTaxMinor()).sum();
        long serviceCharges = validOrders.stream().mapToLong(o -> o.getTotals().getServiceChargeMinor()).sum();
        long deliveryFees = validOrders.stream().mapToLong(o -> o.getTotals().getDeliveryFeeMinor()).sum();
        long totalOrderValueMinor = validOrders.stream().mapToLong(o -> o.getTotals().getTotalMinor()).sum();
        long netSales = grossSales - discounts;

        long billedTotalMinor = invoices.stream().mapToLong(Invoice::getTotalMinor).sum();
        long pendingInvoiceBalanceMinor = invoices.stream()
                .filter(inv -> !"REFUNDED".equals(inv.getStatus()) && !"CREDITED".equals(inv.getStatus()))
                .mapToLong(inv -> Math.max(0L, inv.getTotalMinor() - inv.getPaidMinor()))
                .sum();
        long unbilledOrdersMinor = validOrders.stream()
                .filter(o -> !"BILLED".equals(o.getStatus()) && !"PAID".equals(o.getStatus()))
                .mapToLong(o -> o.getTotals().getTotalMinor())
                .sum();
        long pendingReceivablesMinor = pendingInvoiceBalanceMinor + unbilledOrdersMinor;

        Map<String, String> paymentMethodById = new HashMap<>();
        Map<String, Long> byMethod = new LinkedHashMap<>();
        long grossCollected = 0L;
        for (Payment p : payments) {
            if (List.of("CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED").contains(p.getStatus())) {
                grossCollected += p.getAmountMinor();
                String method = p.getMethod() != null ? p.getMethod() : "OTHER";
                paymentMethodById.put(p.getId(), method);
                byMethod.merge(method, p.getAmountMinor(), Long::sum);
            }
        }
        long refundedTotal = 0L;
        for (RefundRecord r : refunds) {
            if ("PROCESSED".equals(r.getStatus()) || "APPROVED".equals(r.getStatus())) {
                refundedTotal += r.getAmountMinor();
                String m = paymentMethodById.get(r.getPaymentId());
                if (m != null) {
                    byMethod.computeIfPresent(m, (k, val) -> Math.max(0L, val - r.getAmountMinor()));
                }
            }
        }
        long collectedPayments = Math.max(0L, grossCollected - refundedTotal);
        long expensesTotal = expenses.stream().mapToLong(Expense::getAmountMinor).sum();
        Map<String, Long> expenseByCat = new LinkedHashMap<>();
        for (Expense ex : expenses) {
            String cat = ex.getCategory() != null && !ex.getCategory().isBlank() ? ex.getCategory().toUpperCase() : "OTHER";
            expenseByCat.merge(cat, ex.getAmountMinor(), Long::sum);
        }

        long receivedPoSpendMinor = pos.stream()
                .filter(po -> "RECEIVED".equals(po.getStatus()))
                .mapToLong(PurchaseOrder::getTotalCostMinor)
                .sum();
        long inventoryValuationMinor = ingredients.stream()
                .mapToLong(i -> Math.round(Math.max(0.0, i.getCurrentQuantity()) * Math.max(0L, i.getUnitCostMinor())))
                .sum();
        long lowStockCount = ingredients.stream().filter(Ingredient::isLowStock).count();

        long openShifts = shifts.stream().filter(s -> "OPEN".equals(s.getStatus())).count();
        long closedShifts = shifts.stream().filter(s -> "CLOSED".equals(s.getStatus())).count();
        long totalOpeningFloat = shifts.stream().mapToLong(CashShift::getOpeningFloatMinor).sum();
        long totalCashSales = shifts.stream().mapToLong(CashShift::getCashSalesMinor).sum();
        long totalCashOut = shifts.stream()
                .flatMap(s -> s.getMovements().stream())
                .filter(mv -> "CASH_OUT".equals(mv.getType()) || "SAFE_DROP".equals(mv.getType()))
                .mapToLong(CashShift.CashMovement::getAmountMinor)
                .sum();
        long totalExpectedCash = shifts.stream().mapToLong(CashShift::getExpectedCashMinor).sum();
        long totalCountedCash = shifts.stream().mapToLong(s -> s.getCountedCashMinor() != null ? s.getCountedCashMinor() : 0L).sum();
        long totalVariance = shifts.stream().mapToLong(s -> s.getVarianceMinor() != null ? s.getVarianceMinor() : 0L).sum();

        Map<String, Object> cashShiftSummary = new LinkedHashMap<>();
        cashShiftSummary.put("totalShifts", shifts.size());
        cashShiftSummary.put("openShifts", openShifts);
        cashShiftSummary.put("closedShifts", closedShifts);
        cashShiftSummary.put("openingFloatMinor", totalOpeningFloat);
        cashShiftSummary.put("cashSalesMinor", totalCashSales);
        cashShiftSummary.put("cashOutMinor", totalCashOut);
        cashShiftSummary.put("expectedCashMinor", totalExpectedCash);
        cashShiftSummary.put("countedCashMinor", totalCountedCash);
        cashShiftSummary.put("varianceMinor", totalVariance);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("grossSalesMinor", grossSales);
        out.put("discountsMinor", discounts);
        out.put("netSalesMinor", netSales);
        out.put("taxCollectedMinor", taxes);
        out.put("serviceChargeMinor", serviceCharges);
        out.put("deliveryFeeMinor", deliveryFees);
        out.put("totalOrderValueMinor", totalOrderValueMinor);
        out.put("billedTotalMinor", billedTotalMinor);
        out.put("pendingInvoiceBalanceMinor", pendingInvoiceBalanceMinor);
        out.put("unbilledOrdersMinor", unbilledOrdersMinor);
        out.put("pendingReceivablesMinor", pendingReceivablesMinor);
        out.put("grossCollectedPaymentsMinor", grossCollected);
        out.put("collectedPaymentsMinor", collectedPayments);
        out.put("refundsMinor", refundedTotal);
        out.put("recordedExpensesMinor", expensesTotal);
        out.put("receivedPoSpendMinor", receivedPoSpendMinor);
        out.put("operatingContributionNote", "Net sales (gross sales minus discounts) minus refunds and recorded branch expenses");
        out.put("operatingSurplusMinor", netSales - refundedTotal - expensesTotal);
        out.put("invoiceCount", invoices.size());
        out.put("orderCount", validOrders.size());
        out.put("paymentMethodBreakdown", byMethod);
        out.put("expenseCategoryBreakdown", expenseByCat);
        out.put("inventoryValuationMinor", inventoryValuationMinor);
        out.put("lowStockCount", lowStockCount);
        out.put("ingredientCount", ingredients.size());
        out.put("cashShiftSummary", cashShiftSummary);
        out.put("currency", "INR");
        return out;
    }

    public List<AuditLog> listAuditLogs(String tenantId, String branchId) {
        if (branchId != null && !branchId.isBlank()) {
            return auditRepo.findTop100ByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId);
        }
        return auditRepo.findTop100ByTenantIdOrderByCreatedAtDesc(tenantId);
    }

    /* === Coupons & Promotional Offers === */
    public List<PromoCoupon> listCoupons(String tenantId) {
        List<PromoCoupon> existing = couponRepo.findByTenantIdOrderByCreatedAtDesc(tenantId);
        if (!existing.isEmpty()) {
            return existing;
        }
        PromoCoupon welcome = new PromoCoupon();
        welcome.setTenantId(tenantId);
        welcome.setCode("WELCOME10");
        welcome.setTitle("10% First Order Welcome");
        welcome.setDescription("Flat 10% discount on any online or takeaway order");
        welcome.setDiscountType("PERCENT");
        welcome.setPercentOff(10);
        welcome.setMinOrderMinor(0L);
        welcome.setActive(true);

        PromoCoupon feast = new PromoCoupon();
        feast.setTenantId(tenantId);
        feast.setCode("FEAST100");
        feast.setTitle("Rs 100 Off Feast");
        feast.setDescription("Save Rs 100 on bills of Rs 500 or above");
        feast.setDiscountType("FLAT");
        feast.setFlatOffMinor(10000L);
        feast.setMinOrderMinor(50000L);
        feast.setActive(true);

        return couponRepo.saveAll(List.of(welcome, feast));
    }

    public PromoCoupon saveCoupon(TenantPrincipal actor, String couponId, PromoCoupon req) {
        if (req.getCode() == null || req.getCode().isBlank()) {
            throw ApiException.badRequest("COUPON_CODE_REQUIRED", "Coupon code is required.");
        }
        String code = req.getCode().trim().toUpperCase().replaceAll("\\s+", "");
        PromoCoupon target;
        if (couponId != null && !couponId.isBlank()) {
            target = couponRepo.findByIdAndTenantId(couponId, actor.tenantId())
                    .orElseThrow(() -> ApiException.notFound("COUPON_NOT_FOUND", "Coupon not found."));
        } else {
            if (couponRepo.findByTenantIdAndCodeIgnoreCase(actor.tenantId(), code).isPresent()) {
                throw ApiException.conflict("DUPLICATE_COUPON", "Coupon code '" + code + "' already exists.");
            }
            target = new PromoCoupon();
            target.setTenantId(actor.tenantId());
        }
        target.setCode(code);
        target.setTitle(req.getTitle() != null && !req.getTitle().isBlank() ? req.getTitle().trim() : code);
        target.setDescription(req.getDescription() != null ? req.getDescription().trim() : "");
        target.setDiscountType("FLAT".equalsIgnoreCase(req.getDiscountType()) ? "FLAT" : "PERCENT");
        target.setPercentOff(Math.max(0, Math.min(100, req.getPercentOff())));
        target.setFlatOffMinor(Math.max(0L, req.getFlatOffMinor()));
        target.setMinOrderMinor(Math.max(0L, req.getMinOrderMinor()));
        target.setMaxDiscountMinor(Math.max(0L, req.getMaxDiscountMinor()));
        target.setValidFrom(req.getValidFrom());
        target.setValidUntil(req.getValidUntil());
        target.setHappyHourOnly(req.isHappyHourOnly());
        if (req.getHappyHourStart() != null) target.setHappyHourStart(req.getHappyHourStart());
        if (req.getHappyHourEnd() != null) target.setHappyHourEnd(req.getHappyHourEnd());
        target.setActive(req.isActive());
        target.touch();

        PromoCoupon saved = couponRepo.save(target);
        auditService.record(actor, actor.tenantId(), null, couponId != null ? "COUPON_UPDATED" : "COUPON_CREATED",
                "PromoCoupon", saved.getId(), "Coupon " + saved.getCode(), null, saved.isActive());
        return saved;
    }

    public Map<String, Object> deleteCoupon(TenantPrincipal actor, String couponId) {
        PromoCoupon existing = couponRepo.findByIdAndTenantId(couponId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("COUPON_NOT_FOUND", "Coupon not found."));
        couponRepo.delete(existing);
        auditService.record(actor, actor.tenantId(), null, "COUPON_DELETED", "PromoCoupon", couponId,
                "Deleted coupon " + existing.getCode(), existing.getCode(), null);
        return Map.of("deleted", true, "id", couponId);
    }

    /* === Guest Promo Campaigns === */
    public List<CampaignRecord> listCampaigns(String tenantId) {
        return campaignRepo.findByTenantIdOrderBySentAtDesc(tenantId);
    }

    public CampaignRecord launchCampaign(TenantPrincipal actor, CampaignRecord req) {
        if (req.getTitle() == null || req.getTitle().isBlank() || req.getMessage() == null || req.getMessage().isBlank()) {
            throw ApiException.badRequest("CAMPAIGN_INVALID", "Campaign title and message are required.");
        }
        String tier = req.getTargetTier() != null && !req.getTargetTier().isBlank() ? req.getTargetTier().trim().toUpperCase() : "ALL";
        List<CustomerProfile> guests = customerRepo.findByTenantId(actor.tenantId());
        int optedInReach = (int) guests.stream()
                .filter(CustomerProfile::isMarketingOptIn)
                .filter(g -> "ALL".equals(tier) || tier.equalsIgnoreCase(g.getTier()))
                .count();

        CampaignRecord rec = new CampaignRecord();
        rec.setTenantId(actor.tenantId());
        rec.setTitle(req.getTitle().trim());
        rec.setChannel(req.getChannel() != null && !req.getChannel().isBlank() ? req.getChannel().trim().toUpperCase() : "WHATSAPP");
        rec.setTargetTier(tier);
        rec.setCouponCode(req.getCouponCode() != null ? req.getCouponCode().trim().toUpperCase() : "");
        rec.setMessage(req.getMessage().trim());
        rec.setRecipientCount(optedInReach);
        rec.setSentByEmail(actor.email());
        rec.setSentAt(Instant.now());

        CampaignRecord saved = campaignRepo.save(rec);
        auditService.record(actor, actor.tenantId(), null, "CAMPAIGN_LAUNCHED", "Campaign", saved.getId(),
                saved.getChannel() + " -> " + optedInReach + " guest(s)", null, saved.getTitle());
        return saved;
    }

    /* === Staff Shift Roster & Attendance Clock === */
    public List<StaffShiftLog> listStaffShifts(String tenantId, String branchId) {
        if (branchId != null && !branchId.isBlank()) {
            return staffShiftRepo.findByTenantIdAndBranchIdOrderByClockInAtDesc(tenantId, branchId);
        }
        return staffShiftRepo.findByTenantIdOrderByClockInAtDesc(tenantId);
    }

    public StaffShiftLog clockStaffShift(
            TenantPrincipal actor,
            String membershipId,
            String action,
            String branchId,
            String shiftLabel,
            String scheduledStart,
            String scheduledEnd,
            String notes) {
        Membership m = membershipRepo.findByIdAndTenantId(membershipId, actor.tenantId())
                .orElseThrow(() -> ApiException.notFound("STAFF_NOT_FOUND", "Staff membership not found."));
        UserAccount u = userRepo.findById(m.getUserId())
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "Staff user account not found."));
        String targetBranch = (branchId != null && !branchId.isBlank()) ? branchId : m.getDefaultBranchId();
        String op = action != null ? action.trim().toUpperCase() : "CLOCK_IN";

        if ("CLOCK_OUT".equals(op)) {
            StaffShiftLog activeLog = staffShiftRepo
                    .findFirstByTenantIdAndMembershipIdAndStatusOrderByClockInAtDesc(actor.tenantId(), membershipId, "CLOCKED_IN")
                    .orElseGet(() -> {
                        StaffShiftLog fallback = new StaffShiftLog();
                        fallback.setTenantId(actor.tenantId());
                        fallback.setBranchId(targetBranch);
                        fallback.setMembershipId(membershipId);
                        fallback.setStaffName(u.getFullName());
                        fallback.setStaffRole(m.getRole());
                        fallback.setClockInAt(Instant.now().minusSeconds(60));
                        return fallback;
                    });
            Instant now = Instant.now();
            activeLog.setClockOutAt(now);
            long mins = Math.max(1L, Duration.between(activeLog.getClockInAt(), now).toMinutes());
            activeLog.setDurationMinutes(mins);
            activeLog.setStatus("CLOCKED_OUT");
            if (notes != null && !notes.isBlank()) activeLog.setNotes(notes.trim());
            activeLog.touch();
            m.setOnDuty(false);
            m.setUpdatedAt(now);
            membershipRepo.save(m);
            StaffShiftLog saved = staffShiftRepo.save(activeLog);
            auditService.record(actor, actor.tenantId(), targetBranch, "STAFF_CLOCK_OUT", "StaffShiftLog", saved.getId(),
                    u.getFullName() + " worked " + mins + " min(s)", null, saved.getShiftLabel());
            return saved;
        }

        // CLOCK_IN: close stale open log if present cleanly, or reuse if open
        Optional<StaffShiftLog> alreadyOpen = staffShiftRepo
                .findFirstByTenantIdAndMembershipIdAndStatusOrderByClockInAtDesc(actor.tenantId(), membershipId, "CLOCKED_IN");
        if (alreadyOpen.isPresent()) {
            StaffShiftLog open = alreadyOpen.get();
            if (shiftLabel != null && !shiftLabel.isBlank()) open.setShiftLabel(shiftLabel.trim().toUpperCase());
            if (scheduledStart != null && !scheduledStart.isBlank()) open.setScheduledStart(scheduledStart);
            if (scheduledEnd != null && !scheduledEnd.isBlank()) open.setScheduledEnd(scheduledEnd);
            m.setOnDuty(true);
            membershipRepo.save(m);
            return staffShiftRepo.save(open);
        }

        StaffShiftLog log = new StaffShiftLog();
        log.setTenantId(actor.tenantId());
        log.setBranchId(targetBranch);
        log.setMembershipId(membershipId);
        log.setStaffName(u.getFullName());
        log.setStaffRole(m.getRole());
        log.setShiftLabel(shiftLabel != null && !shiftLabel.isBlank() ? shiftLabel.trim().toUpperCase() : "FULL_DAY");
        log.setScheduledStart(scheduledStart != null && !scheduledStart.isBlank() ? scheduledStart : "09:00");
        log.setScheduledEnd(scheduledEnd != null && !scheduledEnd.isBlank() ? scheduledEnd : "21:00");
        log.setClockInAt(Instant.now());
        log.setStatus("CLOCKED_IN");
        log.setNotes(notes);
        StaffShiftLog saved = staffShiftRepo.save(log);

        m.setOnDuty(true);
        m.setUpdatedAt(Instant.now());
        membershipRepo.save(m);

        auditService.record(actor, actor.tenantId(), targetBranch, "STAFF_CLOCK_IN", "StaffShiftLog", saved.getId(),
                u.getFullName() + " clocked in (" + saved.getShiftLabel() + ")", null, saved.getScheduledStart() + "-" + saved.getScheduledEnd());
        return saved;
    }

    /* === Daily Business Z-Report, Day Close & GSTR-1 === */
    public Map<String, Object> buildZReport(String tenantId, String branchId, String dateStr) {
        LocalDate targetDate = (dateStr != null && !dateStr.isBlank()) ? LocalDate.parse(dateStr) : LocalDate.now(IST);

        List<Order> orders = ((branchId != null && !branchId.isBlank())
                ? orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : orderRepo.findByTenantIdOrderByCreatedAtDesc(tenantId))
                .stream()
                .filter(o -> o.getCreatedAt() != null && o.getCreatedAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();
        List<Invoice> invoices = ((branchId != null && !branchId.isBlank())
                ? invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> invoiceRepo.findByTenantIdAndBranchIdOrderByIssuedAtDesc(tenantId, b.getId()).stream()).toList())
                .stream()
                .filter(i -> i.getIssuedAt() != null && i.getIssuedAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();
        List<Payment> payments = ((branchId != null && !branchId.isBlank())
                ? paymentRepo.findByTenantIdAndBranchIdOrderByCapturedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> paymentRepo.findByTenantIdAndBranchIdOrderByCapturedAtDesc(tenantId, b.getId()).stream()).toList())
                .stream()
                .filter(p -> p.getCapturedAt() != null && p.getCapturedAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();
        List<RefundRecord> refunds = ((branchId != null && !branchId.isBlank())
                ? refundRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : branchRepo.findByTenantId(tenantId).stream().flatMap(b -> refundRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, b.getId()).stream()).toList())
                .stream()
                .filter(r -> r.getCreatedAt() != null && r.getCreatedAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();
        List<Expense> expenses = ((branchId != null && !branchId.isBlank())
                ? expenseRepo.findByTenantIdAndBranchIdOrderByIncurredAtDesc(tenantId, branchId)
                : expenseRepo.findByTenantIdOrderByIncurredAtDesc(tenantId))
                .stream()
                .filter(e -> e.getIncurredAt() != null && e.getIncurredAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();
        List<CashShift> shifts = ((branchId != null && !branchId.isBlank())
                ? shiftRepo.findByTenantIdAndBranchIdOrderByOpenedAtDesc(tenantId, branchId)
                : shiftRepo.findByTenantIdOrderByOpenedAtDesc(tenantId))
                .stream()
                .filter(s -> s.getOpenedAt() != null && s.getOpenedAt().atZone(IST).toLocalDate().equals(targetDate))
                .toList();

        List<Order> valid = orders.stream().filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus())).toList();
        int cancelledCount = (int) orders.stream().filter(o -> "CANCELLED".equals(o.getStatus())).count();
        long gross = valid.stream().mapToLong(o -> o.getTotals().getSubtotalMinor()).sum();
        long discounts = valid.stream().mapToLong(o -> o.getTotals().getDiscountMinor()).sum();
        long net = gross - discounts;
        long tax = valid.stream().mapToLong(o -> o.getTotals().getTaxMinor()).sum();
        long svc = valid.stream().mapToLong(o -> o.getTotals().getServiceChargeMinor()).sum();

        long cash = 0L, upi = 0L, card = 0L, other = 0L;
        for (Payment p : payments) {
            if (!List.of("CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED").contains(p.getStatus())) continue;
            String m = p.getMethod() != null ? p.getMethod().toUpperCase() : "OTHER";
            switch (m) {
                case "CASH" -> cash += p.getAmountMinor();
                case "UPI" -> upi += p.getAmountMinor();
                case "CARD" -> card += p.getAmountMinor();
                default -> other += p.getAmountMinor();
            }
        }
        long refundSum = refunds.stream()
                .filter(r -> "PROCESSED".equals(r.getStatus()) || "APPROVED".equals(r.getStatus()))
                .mapToLong(RefundRecord::getAmountMinor)
                .sum();
        long expenseSum = expenses.stream().mapToLong(Expense::getAmountMinor).sum();
        long varianceSum = shifts.stream().mapToLong(s -> s.getVarianceMinor() != null ? s.getVarianceMinor() : 0L).sum();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("businessDate", targetDate.toString());
        out.put("branchId", branchId);
        out.put("grossSalesMinor", gross);
        out.put("discountsMinor", discounts);
        out.put("netSalesMinor", net);
        out.put("taxMinor", tax);
        out.put("cgstMinor", tax / 2);
        out.put("sgstMinor", tax - (tax / 2));
        out.put("serviceChargeMinor", svc);
        out.put("cashCollectedMinor", cash);
        out.put("upiCollectedMinor", upi);
        out.put("cardCollectedMinor", card);
        out.put("otherCollectedMinor", other);
        out.put("totalCollectedMinor", Math.max(0L, cash + upi + card + other - refundSum));
        out.put("refundsMinor", refundSum);
        out.put("expensesMinor", expenseSum);
        out.put("varianceMinor", varianceSum);
        out.put("ordersCount", valid.size());
        out.put("cancelledCount", cancelledCount);
        out.put("invoicesCount", invoices.size());
        out.put("currency", "INR");
        return out;
    }

    public DayCloseRecord closeDayZReport(TenantPrincipal actor, String branchId, String dateStr, String notes) {
        Map<String, Object> z = buildZReport(actor.tenantId(), branchId, dateStr);
        DayCloseRecord rec = new DayCloseRecord();
        rec.setTenantId(actor.tenantId());
        rec.setBranchId(branchId);
        rec.setBusinessDate((String) z.get("businessDate"));
        rec.setGrossSalesMinor(((Number) z.get("grossSalesMinor")).longValue());
        rec.setDiscountsMinor(((Number) z.get("discountsMinor")).longValue());
        rec.setNetSalesMinor(((Number) z.get("netSalesMinor")).longValue());
        rec.setTaxMinor(((Number) z.get("taxMinor")).longValue());
        rec.setServiceChargeMinor(((Number) z.get("serviceChargeMinor")).longValue());
        rec.setCashCollectedMinor(((Number) z.get("cashCollectedMinor")).longValue());
        rec.setUpiCollectedMinor(((Number) z.get("upiCollectedMinor")).longValue());
        rec.setCardCollectedMinor(((Number) z.get("cardCollectedMinor")).longValue());
        rec.setOtherCollectedMinor(((Number) z.get("otherCollectedMinor")).longValue());
        rec.setTotalCollectedMinor(((Number) z.get("totalCollectedMinor")).longValue());
        rec.setRefundsMinor(((Number) z.get("refundsMinor")).longValue());
        rec.setExpensesMinor(((Number) z.get("expensesMinor")).longValue());
        rec.setVarianceMinor(((Number) z.get("varianceMinor")).longValue());
        rec.setOrdersCount(((Number) z.get("ordersCount")).intValue());
        rec.setCancelledCount(((Number) z.get("cancelledCount")).intValue());
        rec.setInvoicesCount(((Number) z.get("invoicesCount")).intValue());
        rec.setClosedByEmail(actor.email());
        rec.setClosedAt(Instant.now());
        rec.setNotes(notes);
        DayCloseRecord saved = dayCloseRepo.save(rec);
        auditService.record(actor, actor.tenantId(), branchId, "DAY_Z_REPORT_CLOSED", "DayCloseRecord", saved.getId(),
                "Z-Report closed for " + saved.getBusinessDate(), null, saved.getTotalCollectedMinor());
        return saved;
    }

    public List<DayCloseRecord> listDayCloses(String tenantId, String branchId) {
        if (branchId != null && !branchId.isBlank()) {
            return dayCloseRepo.findByTenantIdAndBranchIdOrderByClosedAtDesc(tenantId, branchId);
        }
        return dayCloseRepo.findByTenantIdOrderByClosedAtDesc(tenantId);
    }

    public Map<String, Object> buildGstr1Summary(String tenantId, String branchId, String fromDateStr, String toDateStr) {
        LocalDate from = (fromDateStr != null && !fromDateStr.isBlank()) ? LocalDate.parse(fromDateStr) : null;
        LocalDate to = (toDateStr != null && !toDateStr.isBlank()) ? LocalDate.parse(toDateStr) : null;

        Map<String, Integer> branchTaxBps = new HashMap<>();
        for (Branch b : branchRepo.findByTenantId(tenantId)) {
            branchTaxBps.put(b.getId(), b.getTaxRateBps() > 0 ? b.getTaxRateBps() : 500);
        }

        List<Order> orders = ((branchId != null && !branchId.isBlank())
                ? orderRepo.findByTenantIdAndBranchIdOrderByCreatedAtDesc(tenantId, branchId)
                : orderRepo.findByTenantIdOrderByCreatedAtDesc(tenantId))
                .stream()
                .filter(o -> !List.of("CANCELLED", "DRAFT", "HOLD").contains(o.getStatus()))
                .filter(o -> {
                    if (o.getCreatedAt() == null) return true;
                    LocalDate d = o.getCreatedAt().atZone(IST).toLocalDate();
                    if (from != null && d.isBefore(from)) return false;
                    return to == null || !d.isAfter(to);
                })
                .toList();

        Map<Integer, long[]> slabs = new TreeMap<>(); // bps -> [taxableMinor, taxMinor, orderHits]
        for (Order o : orders) {
            long gross = o.getTotals() != null ? o.getTotals().getSubtotalMinor() : 0L;
            long discount = o.getTotals() != null ? o.getTotals().getDiscountMinor() : 0L;
            long discountedSub = Math.max(0L, gross - discount);
            int fallbackBps = branchTaxBps.getOrDefault(o.getBranchId(), 500);
            Set<Integer> seenInOrder = new HashSet<>();
            for (Order.OrderItemSnapshot item : o.getItems()) {
                long lineGross = (item.getUnitPriceMinor() + item.getModifierTotalMinor()) * item.getQuantity();
                long lineNet = gross > 0 ? Math.round((double) lineGross * discountedSub / gross) : 0L;
                int bps = item.getTaxRateBps() > 0 ? item.getTaxRateBps() : fallbackBps;
                long lineTax = com.kalas.hospitality.common.MoneyMath.applyBasisPoints(lineNet, bps);
                long[] acc = slabs.computeIfAbsent(bps, k -> new long[3]);
                acc[0] += lineNet;
                acc[1] += lineTax;
                if (seenInOrder.add(bps)) acc[2] += 1;
            }
        }

        List<Map<String, Object>> slabRows = new ArrayList<>();
        long totalTaxable = 0L, totalTax = 0L;
        for (var e : slabs.entrySet()) {
            long taxable = e.getValue()[0];
            long tax = e.getValue()[1];
            totalTaxable += taxable;
            totalTax += tax;
            slabRows.add(Map.of(
                    "rateBps", e.getKey(),
                    "ratePercent", e.getKey() / 100.0,
                    "orderCount", e.getValue()[2],
                    "taxableMinor", taxable,
                    "cgstMinor", tax / 2,
                    "sgstMinor", tax - (tax / 2),
                    "totalTaxMinor", tax,
                    "grossInclusiveMinor", taxable + tax
            ));
        }

        HotelSettings hs = getSettings(tenantId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("gstin", hs.getTaxId() != null ? hs.getTaxId() : "");
        out.put("legalName", hs.getLegalName() != null ? hs.getLegalName() : hs.getBusinessName());
        out.put("orderCount", orders.size());
        out.put("totalTaxableMinor", totalTaxable);
        out.put("totalCgstMinor", totalTax / 2);
        out.put("totalSgstMinor", totalTax - (totalTax / 2));
        out.put("totalTaxMinor", totalTax);
        out.put("slabs", slabRows);
        out.put("currency", hs.getCurrency() != null ? hs.getCurrency() : "INR");
        return out;
    }
}
