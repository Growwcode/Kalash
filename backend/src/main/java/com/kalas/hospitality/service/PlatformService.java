package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.*;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class PlatformService {
    private final TenantRepository tenantRepo;
    private final SubscriptionPlanRepository planRepo;
    private final SubscriptionRepository subscriptionRepo;
    private final PlatformInvoiceRepository platformInvoiceRepo;
    private final FeatureFlagRepository flagRepo;
    private final SupportTicketRepository ticketRepo;
    private final AnnouncementRepository announcementRepo;
    private final AuditLogRepository auditRepo;
    private final UserAccountRepository userRepo;
    private final MembershipRepository membershipRepo;
    private final BranchRepository branchRepo;
    private final HotelSettingsRepository hotelRepo;
    private final PasswordEncoder passwordEncoder;
    private final RefreshSessionRepository sessionRepo;
    private final AuditService auditService;
    private final MongoTemplate mongoTemplate;

    public PlatformService(
            TenantRepository tenantRepo,
            SubscriptionPlanRepository planRepo,
            SubscriptionRepository subscriptionRepo,
            PlatformInvoiceRepository platformInvoiceRepo,
            FeatureFlagRepository flagRepo,
            SupportTicketRepository ticketRepo,
            AnnouncementRepository announcementRepo,
            AuditLogRepository auditRepo,
            UserAccountRepository userRepo,
            MembershipRepository membershipRepo,
            BranchRepository branchRepo,
            HotelSettingsRepository hotelRepo,
            PasswordEncoder passwordEncoder,
            RefreshSessionRepository sessionRepo,
            AuditService auditService,
            MongoTemplate mongoTemplate) {
        this.tenantRepo = tenantRepo;
        this.planRepo = planRepo;
        this.subscriptionRepo = subscriptionRepo;
        this.platformInvoiceRepo = platformInvoiceRepo;
        this.flagRepo = flagRepo;
        this.ticketRepo = ticketRepo;
        this.announcementRepo = announcementRepo;
        this.auditRepo = auditRepo;
        this.userRepo = userRepo;
        this.membershipRepo = membershipRepo;
        this.branchRepo = branchRepo;
        this.hotelRepo = hotelRepo;
        this.passwordEncoder = passwordEncoder;
        this.sessionRepo = sessionRepo;
        this.auditService = auditService;
        this.mongoTemplate = mongoTemplate;
    }

    public Map<String, Object> overview() {
        List<Tenant> tenants = tenantRepo.findAll();
        List<Subscription> subs = subscriptionRepo.findAll();
        List<PlatformInvoice> invoices = platformInvoiceRepo.findAll();
        List<SupportTicket> tickets = ticketRepo.findAll();

        long active = tenants.stream().filter(t -> "ACTIVE".equals(t.getStatus())).count();
        long trial = tenants.stream().filter(t -> "TRIAL".equals(t.getStatus())).count();
        long suspended = tenants.stream().filter(t -> "SUSPENDED".equals(t.getStatus())).count();
        long activeSubs = subs.stream().filter(s -> "ACTIVE".equals(s.getStatus()) || "TRIAL".equals(s.getStatus())).count();
        Instant soon = Instant.now().plus(14, ChronoUnit.DAYS);
        long renewalsDue = subs.stream()
                .filter(s -> s.getCurrentPeriodEnd() != null && s.getCurrentPeriodEnd().isBefore(soon))
                .count();
        long estimatedMrr = subs.stream()
                .filter(s -> "ACTIVE".equals(s.getStatus()))
                .mapToLong(s -> "ANNUAL".equals(s.getBillingInterval()) ? s.getAmountMinor() / 12 : s.getAmountMinor())
                .sum();
        long finalizedRevenue = invoices.stream()
                .filter(i -> "PAID".equals(i.getStatus()))
                .mapToLong(PlatformInvoice::getAmountMinor)
                .sum();
        long failedPayments = invoices.stream().filter(i -> "FAILED".equals(i.getStatus())).count();
        long openTickets = tickets.stream().filter(t -> !"RESOLVED".equals(t.getStatus()) && !"CLOSED".equals(t.getStatus())).count();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalTenants", tenants.size());
        result.put("activeTenants", active);
        result.put("trialTenants", trial);
        result.put("suspendedTenants", suspended);
        result.put("activeSubscriptions", activeSubs);
        result.put("renewalsDueSoon", renewalsDue);
        result.put("estimatedMrrMinor", estimatedMrr);
        result.put("finalizedRevenueMinor", finalizedRevenue);
        result.put("failedPaymentsCount", failedPayments);
        result.put("openSupportTickets", openTickets);
        result.put("serviceHealthStatus", isMongoConnected() ? "HEALTHY" : "DEGRADED");
        result.put("currency", "INR");
        return result;
    }

    private boolean isMongoConnected() {
        try {
            mongoTemplate.executeCommand("{ ping: 1 }");
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    public List<Map<String, Object>> listTenants(String status, String category, String region) {
        Map<String, String> planNames = new HashMap<>();
        planRepo.findAll().forEach(p -> planNames.put(p.getId(), p.getName()));
        return tenantRepo.findAll().stream()
                .filter(t -> status == null || status.isBlank() || status.equalsIgnoreCase(t.getStatus()))
                .filter(t -> category == null || category.isBlank() || category.equalsIgnoreCase(t.getCategory()))
                .filter(t -> region == null || region.isBlank() || region.equalsIgnoreCase(t.getRegion()))
                .map(t -> toTenantMap(t, planNames.getOrDefault(t.getPlanId(), "Starter")))
                .toList();
    }

    public Map<String, Object> getTenantDetail(String tenantId) {
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        String planName = planRepo.findById(tenant.getPlanId()).map(SubscriptionPlan::getName).orElse("Custom");
        List<Branch> branches = branchRepo.findByTenantId(tenantId);
        Subscription sub = subscriptionRepo.findByTenantId(tenantId).orElse(null);
        List<SupportTicket> tickets = ticketRepo.findByTenantIdOrderByCreatedAtDesc(tenantId);

        Map<String, Object> detail = new LinkedHashMap<>(toTenantMap(tenant, planName));
        detail.put("branches", branches);
        detail.put("subscription", sub);
        detail.put("supportHistory", tickets);
        return detail;
    }

    public record CreateTenantRequest(
            String name,
            String slug,
            String category,
            String region,
            String ownerName,
            String ownerEmail,
            String ownerPassword,
            String planId,
            String initialBranchName,
            String initialBranchAddress) {}

    public Map<String, Object> createTenant(TenantPrincipal actor, CreateTenantRequest req) {
        if (req.name() == null || req.name().isBlank()) {
            throw ApiException.badRequest("NAME_REQUIRED", "Business name is required.");
        }
        if (req.slug() == null || req.slug().isBlank()) {
            throw ApiException.badRequest("SLUG_REQUIRED", "Business slug is required.");
        }
        if (req.ownerName() == null || req.ownerName().isBlank()) {
            throw ApiException.badRequest("OWNER_NAME_REQUIRED", "Owner name is required.");
        }
        if (req.ownerEmail() == null || req.ownerEmail().isBlank()) {
            throw ApiException.badRequest("OWNER_EMAIL_REQUIRED", "Owner email is required.");
        }
        if (req.ownerPassword() == null || req.ownerPassword().trim().length() < 6) {
            throw ApiException.badRequest("WEAK_PASSWORD", "Owner password is required and must be at least 6 characters.");
        }
        String slug = req.slug().trim().toLowerCase().replaceAll("[^a-z0-9-]+", "-");
        if (tenantRepo.findBySlug(slug).isPresent()) {
            throw ApiException.conflict("TENANT_SLUG_EXISTS", "Tenant slug already exists.");
        }
        String ownerEmail = req.ownerEmail().trim().toLowerCase();
        if (userRepo.findByEmailNormalized(ownerEmail).isPresent()) {
            throw ApiException.conflict("EMAIL_IN_USE", "Owner email is already registered to another account.");
        }
        SubscriptionPlan plan = planRepo.findById(req.planId())
                .orElseThrow(() -> ApiException.badRequest("PLAN_NOT_FOUND", "Invalid subscription plan."));

        Tenant tenant = new Tenant();
        tenant.setName(req.name().trim());
        tenant.setSlug(slug);
        tenant.setCategory(req.category() != null ? req.category() : "RESTAURANT");
        tenant.setRegion(req.region() != null ? req.region() : "IN-SOUTH");
        tenant.setStatus(plan.getTrialDays() > 0 ? "TRIAL" : "ACTIVE");
        tenant.setOwnerEmail(ownerEmail);
        tenant.setOwnerName(req.ownerName().trim());
        tenant.setPlanId(plan.getId());
        tenant.setBranchCount(1);
        tenant.setDeviceCount(0);
        tenant = tenantRepo.save(tenant);

        HotelSettings settings = new HotelSettings();
        settings.setTenantId(tenant.getId());
        settings.setBusinessName(req.name().trim());
        settings.setLegalName(req.name().trim() + " Pvt Ltd");
        settings.setReceiptHeader(req.name().trim());
        settings.setReceiptFooter("Thank you for dining with us!");
        hotelRepo.save(settings);

        Branch branch = new Branch();
        branch.setTenantId(tenant.getId());
        branch.setCode(slug.substring(0, Math.min(4, slug.length())).toUpperCase() + "-01");
        branch.setName(req.initialBranchName() != null && !req.initialBranchName().isBlank() ? req.initialBranchName().trim() : req.name().trim() + " Main");
        branch.setAddress(req.initialBranchAddress() != null && !req.initialBranchAddress().isBlank() ? req.initialBranchAddress().trim() : "Main Street");
        branch.setPhone("+91-90000-00000");
        branch = branchRepo.save(branch);

        UserAccount owner = new UserAccount();
        owner.setEmailNormalized(ownerEmail);
        owner.setFullName(req.ownerName().trim());
        owner.setPasswordHash(passwordEncoder.encode(req.ownerPassword().trim()));
        owner.setPlatformUser(false);
        owner = userRepo.save(owner);

        Membership membership = new Membership();
        membership.setUserId(owner.getId());
        membership.setTenantId(tenant.getId());
        membership.setBranchIds(List.of(branch.getId()));
        membership.setDefaultBranchId(branch.getId());
        membership.setRole(PermissionCatalog.HOTEL_ADMIN);
        membership.setPermissions(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_ADMIN));
        membership.setMaxDiscountPercent(100);
        membership.setMaxRefundMinor(10_000_000);
        membershipRepo.save(membership);

        Subscription sub = new Subscription();
        sub.setTenantId(tenant.getId());
        sub.setPlanId(plan.getId());
        sub.setStatus(plan.getTrialDays() > 0 ? "TRIAL" : "ACTIVE");
        sub.setBillingInterval("MONTHLY");
        sub.setCurrentPeriodStart(Instant.now());
        sub.setCurrentPeriodEnd(Instant.now().plus(plan.getTrialDays() > 0 ? plan.getTrialDays() : 30, ChronoUnit.DAYS));
        sub.setAmountMinor(plan.getMonthlyPriceMinor());
        sub.setCurrency(plan.getCurrency());
        subscriptionRepo.save(sub);

        auditService.record(actor, tenant.getId(), null, "TENANT_CREATED", "Tenant", tenant.getId(), "Tenant onboarding", null, tenant.getName());
        return toTenantMap(tenant, plan.getName());
    }

    public Map<String, Object> suspendTenant(TenantPrincipal actor, String tenantId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw ApiException.badRequest("REASON_REQUIRED", "Suspension reason is required.");
        }
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        String oldStatus = tenant.getStatus();
        tenant.setStatus("SUSPENDED");
        tenant.setSuspensionReason(reason);
        tenant.setUpdatedAt(Instant.now());
        tenant = tenantRepo.save(tenant);
        auditService.record(actor, tenantId, null, "TENANT_SUSPENDED", "Tenant", tenantId, reason, oldStatus, "SUSPENDED");
        return toTenantMap(tenant, null);
    }

    public Map<String, Object> reactivateTenant(TenantPrincipal actor, String tenantId, String reason) {
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        String oldStatus = tenant.getStatus();
        tenant.setStatus("ACTIVE");
        tenant.setSuspensionReason(null);
        tenant.setUpdatedAt(Instant.now());
        tenant = tenantRepo.save(tenant);
        auditService.record(actor, tenantId, null, "TENANT_REACTIVATED", "Tenant", tenantId, reason != null ? reason : "Reactivated", oldStatus, "ACTIVE");
        return toTenantMap(tenant, null);
    }

    public List<SubscriptionPlan> listPlans() {
        return planRepo.findAll();
    }

    public SubscriptionPlan createPlan(TenantPrincipal actor, SubscriptionPlan plan) {
        plan.setId(UUID.randomUUID().toString());
        plan.setCreatedAt(Instant.now());
        plan.setUpdatedAt(Instant.now());
        SubscriptionPlan saved = planRepo.save(plan);
        auditService.record(actor, null, null, "PLAN_CREATED", "SubscriptionPlan", saved.getId(), "Created plan " + saved.getName(), null, saved);
        return saved;
    }

    public SubscriptionPlan updatePlan(TenantPrincipal actor, String planId, SubscriptionPlan update) {
        SubscriptionPlan existing = planRepo.findById(planId)
                .orElseThrow(() -> ApiException.notFound("PLAN_NOT_FOUND", "Plan not found."));
        String oldName = existing.getName();
        if (update.getName() != null) existing.setName(update.getName());
        if (update.getMonthlyPriceMinor() > 0) existing.setMonthlyPriceMinor(update.getMonthlyPriceMinor());
        if (update.getAnnualPriceMinor() > 0) existing.setAnnualPriceMinor(update.getAnnualPriceMinor());
        if (update.getMaxBranches() > 0) existing.setMaxBranches(update.getMaxBranches());
        if (update.getMaxUsers() > 0) existing.setMaxUsers(update.getMaxUsers());
        if (update.getMaxDevices() > 0) existing.setMaxDevices(update.getMaxDevices());
        if (update.getEntitlements() != null && !update.getEntitlements().isEmpty()) {
            existing.setEntitlements(update.getEntitlements());
        }
        existing.setActive(update.isActive());
        existing.setUpdatedAt(Instant.now());
        SubscriptionPlan saved = planRepo.save(existing);
        auditService.record(actor, null, null, "PLAN_UPDATED", "SubscriptionPlan", planId, "Updated plan", oldName, saved.getName());
        return saved;
    }

    public List<Map<String, Object>> listSubscriptions() {
        Map<String, String> tenantNames = new HashMap<>();
        tenantRepo.findAll().forEach(t -> tenantNames.put(t.getId(), t.getName()));
        Map<String, String> planNames = new HashMap<>();
        planRepo.findAll().forEach(p -> planNames.put(p.getId(), p.getName()));
        return subscriptionRepo.findAll().stream().map(s -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", s.getId());
            m.put("tenantId", s.getTenantId());
            m.put("tenantName", tenantNames.getOrDefault(s.getTenantId(), s.getTenantId()));
            m.put("planId", s.getPlanId());
            m.put("planName", planNames.getOrDefault(s.getPlanId(), s.getPlanId()));
            m.put("status", s.getStatus());
            m.put("billingInterval", s.getBillingInterval());
            m.put("currentPeriodStart", s.getCurrentPeriodStart());
            m.put("currentPeriodEnd", s.getCurrentPeriodEnd());
            m.put("amountMinor", s.getAmountMinor());
            m.put("currency", s.getCurrency());
            return m;
        }).toList();
    }

    public Subscription changeTenantPlan(TenantPrincipal actor, String tenantId, String planId, String billingInterval) {
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        SubscriptionPlan plan = planRepo.findById(planId)
                .orElseThrow(() -> ApiException.notFound("PLAN_NOT_FOUND", "Plan not found."));
        String oldPlanId = tenant.getPlanId();
        tenant.setPlanId(planId);
        tenantRepo.save(tenant);

        Subscription sub = subscriptionRepo.findByTenantId(tenantId).orElseGet(Subscription::new);
        sub.setTenantId(tenantId);
        sub.setPlanId(planId);
        sub.setStatus("ACTIVE");
        String interval = billingInterval != null ? billingInterval : "MONTHLY";
        sub.setBillingInterval(interval);
        sub.setAmountMinor("ANNUAL".equals(interval) ? plan.getAnnualPriceMinor() : plan.getMonthlyPriceMinor());
        sub.setCurrentPeriodStart(Instant.now());
        sub.setCurrentPeriodEnd(Instant.now().plus("ANNUAL".equals(interval) ? 365 : 30, ChronoUnit.DAYS));
        sub.setUpdatedAt(Instant.now());
        sub = subscriptionRepo.save(sub);

        auditService.record(actor, tenantId, null, "SUBSCRIPTION_CHANGED", "Subscription", sub.getId(), "Plan changed", oldPlanId, planId);
        return sub;
    }

    public List<Map<String, Object>> listPlatformInvoices() {
        Map<String, String> tenantNames = new HashMap<>();
        tenantRepo.findAll().forEach(t -> tenantNames.put(t.getId(), t.getName()));
        return platformInvoiceRepo.findAll().stream().map(inv -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", inv.getId());
            m.put("tenantId", inv.getTenantId());
            m.put("tenantName", tenantNames.getOrDefault(inv.getTenantId(), inv.getTenantId()));
            m.put("invoiceNumber", inv.getInvoiceNumber());
            m.put("amountMinor", inv.getAmountMinor());
            m.put("currency", inv.getCurrency());
            m.put("status", inv.getStatus());
            m.put("gatewayReference", inv.getGatewayReference());
            m.put("issuedAt", inv.getIssuedAt());
            m.put("paidAt", inv.getPaidAt());
            return m;
        }).toList();
    }

    public record CreatePlatformUserRequest(
            String fullName,
            String email,
            String phone,
            String role,
            String password,
            boolean mfaEnabled
    ) {}

    public List<Map<String, Object>> listPlatformUsers() {
        return userRepo.findAll().stream()
                .filter(UserAccount::isPlatformUser)
                .map(u -> {
                    List<Membership> ms = membershipRepo.findByUserId(u.getId());
                    String role = ms.isEmpty() ? PermissionCatalog.PLATFORM_SUPPORT : ms.getFirst().getRole();
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", u.getId());
                    m.put("email", u.getEmailNormalized());
                    m.put("fullName", u.getFullName());
                    m.put("role", role);
                    m.put("mfaEnabled", u.isMfaEnabled());
                    m.put("status", u.getStatus());
                    return m;
                }).toList();
    }

    public Map<String, Object> createPlatformUser(TenantPrincipal actor, CreatePlatformUserRequest req) {
        List<String> allowedRoles = List.of(
                PermissionCatalog.PLATFORM_OWNER,
                PermissionCatalog.PLATFORM_OPERATIONS,
                PermissionCatalog.PLATFORM_SUPPORT,
                PermissionCatalog.PLATFORM_FINANCE
        );
        if (req == null || req.role() == null || !allowedRoles.contains(req.role())) {
            throw ApiException.badRequest("INVALID_ROLE", "Unsupported platform role.");
        }
        String email = req.email() != null ? req.email().trim().toLowerCase(Locale.ROOT) : "";
        if (email.isBlank() || req.fullName() == null || req.fullName().isBlank()) {
            throw ApiException.badRequest("INVALID_USER_INPUT", "Full name and email are required.");
        }
        if (userRepo.findByEmailNormalized(email).isPresent()) {
            throw ApiException.conflict("EMAIL_EXISTS", "A user with this email already exists.");
        }
        String rawPass = (req.password() == null || req.password().isBlank()) ? "Password123!" : req.password().trim();
        if (rawPass.length() < 6) {
            throw ApiException.badRequest("INVALID_PASSWORD", "Password must be at least 6 characters.");
        }

        UserAccount user = new UserAccount();
        user.setId(UUID.randomUUID().toString());
        user.setEmailNormalized(email);
        user.setFullName(req.fullName().trim());
        user.setPhone(req.phone());
        user.setPasswordHash(passwordEncoder.encode(rawPass));
        user.setPlatformUser(true);
        user.setMfaEnabled(req.mfaEnabled());
        user.setStatus("ACTIVE");
        user = userRepo.save(user);

        Membership m = new Membership();
        m.setId(UUID.randomUUID().toString());
        m.setUserId(user.getId());
        m.setTenantId(null);
        m.setBranchIds(List.of());
        m.setRole(req.role());
        m.setPermissions(PermissionCatalog.defaultPermissionsForRole(req.role()));
        m.setMaxDiscountPercent(PermissionCatalog.PLATFORM_OWNER.equals(req.role()) ? 100 : 0);
        m.setStatus("ACTIVE");
        membershipRepo.save(m);

        auditService.record(actor, null, null, "PLATFORM_USER_CREATED", "UserAccount", user.getId(),
                "Created platform user " + req.role(), null, email);

        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", user.getId());
        dto.put("email", user.getEmailNormalized());
        dto.put("fullName", user.getFullName());
        dto.put("role", m.getRole());
        dto.put("mfaEnabled", user.isMfaEnabled());
        dto.put("status", user.getStatus());
        return dto;
    }

    public Map<String, Object> resetTenantOwnerPassword(TenantPrincipal actor, String tenantId, String newPassword) {
        if (newPassword == null || newPassword.trim().length() < 6) {
            throw ApiException.badRequest("INVALID_PASSWORD", "New password must be at least 6 characters.");
        }
        Tenant tenant = tenantRepo.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        Optional<UserAccount> ownerOpt = tenant.getOwnerEmail() != null
                ? userRepo.findByEmailNormalized(tenant.getOwnerEmail().trim().toLowerCase(Locale.ROOT))
                : Optional.empty();
        if (ownerOpt.isEmpty()) {
            ownerOpt = membershipRepo.findByTenantId(tenantId).stream()
                    .filter(mem -> PermissionCatalog.HOTEL_ADMIN.equals(mem.getRole()))
                    .findFirst()
                    .flatMap(mem -> userRepo.findById(mem.getUserId()));
        }
        UserAccount owner = ownerOpt
                .orElseThrow(() -> ApiException.notFound("OWNER_NOT_FOUND", "Tenant owner account not found."));

        owner.setPasswordHash(passwordEncoder.encode(newPassword.trim()));
        owner.setUpdatedAt(Instant.now());
        userRepo.save(owner);

        sessionRepo.findByUserId(owner.getId()).forEach(s -> {
            s.setRevoked(true);
            sessionRepo.save(s);
        });

        auditService.record(actor, tenantId, null, "TENANT_OWNER_PASSWORD_RESET", "UserAccount", owner.getId(),
                "Super Admin reset tenant owner password", null, owner.getEmailNormalized());
        return Map.of("reset", true, "ownerEmail", owner.getEmailNormalized());
    }

    public List<FeatureFlag> listFeatureFlags() {
        return flagRepo.findAll();
    }

    public FeatureFlag updateFeatureFlag(TenantPrincipal actor, String flagId, FeatureFlag patch, String reason) {
        FeatureFlag flag = flagRepo.findById(flagId)
                .orElseThrow(() -> ApiException.notFound("FLAG_NOT_FOUND", "Feature flag not found."));
        Map<String, Object> oldVal = Map.of(
                "enabledGlobally", flag.isEnabledGlobally(),
                "killSwitchActive", flag.isKillSwitchActive(),
                "rolloutPercent", flag.getRolloutPercent()
        );
        flag.setEnabledGlobally(patch.isEnabledGlobally());
        flag.setKillSwitchActive(patch.isKillSwitchActive());
        if (patch.getRolloutPercent() >= 0 && patch.getRolloutPercent() <= 100) {
            flag.setRolloutPercent(patch.getRolloutPercent());
        }
        if (patch.getEnabledPlans() != null) flag.setEnabledPlans(patch.getEnabledPlans());
        if (patch.getEnabledTenants() != null) flag.setEnabledTenants(patch.getEnabledTenants());
        if (patch.getEnabledRegions() != null) flag.setEnabledRegions(patch.getEnabledRegions());
        flag.setUpdatedBy(actor.email());
        flag.setUpdatedAt(Instant.now());
        FeatureFlag saved = flagRepo.save(flag);

        auditService.record(
                actor,
                null,
                null,
                "FEATURE_FLAG_UPDATED",
                "FeatureFlag",
                saved.getKey(),
                reason != null && !reason.isBlank() ? reason : "Updated flag rollout",
                oldVal,
                Map.of("enabledGlobally", saved.isEnabledGlobally(), "killSwitchActive", saved.isKillSwitchActive(), "rolloutPercent", saved.getRolloutPercent())
        );
        return saved;
    }

    public List<Map<String, Object>> listSupportTickets() {
        Map<String, String> tenantNames = new HashMap<>();
        tenantRepo.findAll().forEach(t -> tenantNames.put(t.getId(), t.getName()));
        return ticketRepo.findAll().stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", t.getId());
            m.put("tenantId", t.getTenantId());
            m.put("tenantName", tenantNames.getOrDefault(t.getTenantId(), t.getTenantId()));
            m.put("subject", t.getSubject());
            m.put("description", t.getDescription());
            m.put("priority", t.getPriority());
            m.put("status", t.getStatus());
            m.put("assignedTo", t.getAssignedTo());
            m.put("supportConsentGranted", t.isSupportConsentGranted());
            m.put("supportConsentExpiresAt", t.getSupportConsentExpiresAt());
            m.put("createdAt", t.getCreatedAt());
            m.put("updatedAt", t.getUpdatedAt());
            return m;
        }).toList();
    }

    public SupportTicket createSupportTicket(TenantPrincipal actor, SupportTicket req) {
        req.setId(UUID.randomUUID().toString());
        if (req.getStatus() == null) req.setStatus("OPEN");
        if (req.getPriority() == null) req.setPriority("MEDIUM");
        req.setCreatedAt(Instant.now());
        req.setUpdatedAt(Instant.now());
        SupportTicket saved = ticketRepo.save(req);
        auditService.record(actor, req.getTenantId(), null, "SUPPORT_TICKET_CREATED", "SupportTicket", saved.getId(), saved.getSubject(), null, saved.getPriority());
        return saved;
    }

    public SupportTicket updateSupportTicket(TenantPrincipal actor, String ticketId, String status, String assignedTo, Boolean grantConsent) {
        SupportTicket ticket = ticketRepo.findById(ticketId)
                .orElseThrow(() -> ApiException.notFound("TICKET_NOT_FOUND", "Support ticket not found."));
        String oldStatus = ticket.getStatus();
        if (status != null) ticket.setStatus(status);
        if (assignedTo != null) ticket.setAssignedTo(assignedTo);
        if (grantConsent != null) {
            ticket.setSupportConsentGranted(grantConsent);
            ticket.setSupportConsentExpiresAt(grantConsent ? Instant.now().plus(2, ChronoUnit.HOURS) : null);
        }
        ticket.setUpdatedAt(Instant.now());
        SupportTicket saved = ticketRepo.save(ticket);
        auditService.record(actor, ticket.getTenantId(), null, "SUPPORT_TICKET_UPDATED", "SupportTicket", ticketId, "Status/consent update", oldStatus, saved.getStatus());
        return saved;
    }

    public List<Announcement> listAnnouncements() {
        return announcementRepo.findAllByOrderByPublishedAtDesc();
    }

    public Announcement publishAnnouncement(TenantPrincipal actor, Announcement ann) {
        ann.setId(UUID.randomUUID().toString());
        ann.setPublishedAt(Instant.now());
        ann.setPublishedBy(actor.email());
        Announcement saved = announcementRepo.save(ann);
        auditService.record(actor, null, null, "ANNOUNCEMENT_PUBLISHED", "Announcement", saved.getId(), saved.getTitle(), null, saved.getSeverity());
        return saved;
    }

    public List<AuditLog> listPlatformAuditLogs() {
        return auditRepo.findTop100ByOrderByCreatedAtDesc();
    }

    public Map<String, Object> systemHealth(OutboxEventRepository outboxRepo, SyncCursorRepository cursorRepo) {
        boolean dbUp = isMongoConnected();
        long pending = outboxRepo.countBySyncStatus("PENDING");
        long failed = outboxRepo.countBySyncStatus("FAILED");
        long totalOutbox = outboxRepo.count();
        double errorRate = totalOutbox > 0 ? Math.round((failed * 10000.0) / totalOutbox) / 100.0 : 0.0;
        double availability = dbUp ? Math.max(0.0, Math.round((100.0 - errorRate) * 100.0) / 100.0) : 0.0;
        return Map.of(
                "status", dbUp ? "UP" : "DEGRADED",
                "apiAvailabilityPercent", availability,
                "databaseStatus", dbUp ? "CONNECTED" : "DISCONNECTED",
                "pendingOutboxEvents", pending,
                "failedOutboxEvents", failed,
                "activeSyncCursors", cursorRepo.count(),
                "errorRatePercent", errorRate,
                "checkedAt", Instant.now().toString()
        );
    }

    private Map<String, Object> toTenantMap(Tenant t, String planName) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", t.getId());
        m.put("name", t.getName());
        m.put("slug", t.getSlug());
        m.put("category", t.getCategory());
        m.put("region", t.getRegion());
        m.put("status", t.getStatus());
        m.put("ownerEmail", t.getOwnerEmail());
        m.put("ownerName", t.getOwnerName());
        m.put("planId", t.getPlanId());
        m.put("planName", planName != null ? planName : t.getPlanId());
        m.put("branchCount", t.getBranchCount());
        m.put("deviceCount", t.getDeviceCount());
        m.put("suspensionReason", t.getSuspensionReason());
        m.put("createdAt", t.getCreatedAt());
        m.put("updatedAt", t.getUpdatedAt());
        return m;
    }
}
