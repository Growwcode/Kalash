package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.*;
import com.kalas.hospitality.repository.OutboxEventRepository;
import com.kalas.hospitality.repository.SyncCursorRepository;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.PlatformService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/platform")
public class PlatformController {
    private final PlatformService platformService;
    private final TenantAccessGuard guard;
    private final OutboxEventRepository outboxRepo;
    private final SyncCursorRepository cursorRepo;

    public PlatformController(
            PlatformService platformService,
            TenantAccessGuard guard,
            OutboxEventRepository outboxRepo,
            SyncCursorRepository cursorRepo) {
        this.platformService = platformService;
        this.guard = guard;
        this.outboxRepo = outboxRepo;
        this.cursorRepo = cursorRepo;
    }

    @GetMapping("/overview")
    public ApiResponse<Map<String, Object>> overview() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.overview());
    }

    @GetMapping("/tenants")
    public ApiResponse<List<Map<String, Object>>> tenants(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String region) {
        guard.requirePlatformPermission("platform.tenants.read");
        List<Map<String, Object>> list = platformService.listTenants(status, category, region);
        return ApiResponse.paged(list, null, false, list.size());
    }

    @PostMapping("/tenants")
    public ApiResponse<Map<String, Object>> createTenant(@RequestBody PlatformService.CreateTenantRequest req) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.tenants.create");
        return ApiResponse.ok(platformService.createTenant(actor, req));
    }

    @GetMapping("/tenants/{tenantId}")
    public ApiResponse<Map<String, Object>> getTenant(@PathVariable String tenantId) {
        guard.requirePlatformPermission("platform.tenants.read");
        return ApiResponse.ok(platformService.getTenantDetail(tenantId));
    }

    public record ReasonBody(String reason) {}

    @PostMapping("/tenants/{tenantId}/suspend")
    public ApiResponse<Map<String, Object>> suspendTenant(@PathVariable String tenantId, @RequestBody ReasonBody body) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.tenants.suspend");
        return ApiResponse.ok(platformService.suspendTenant(actor, tenantId, body != null ? body.reason() : null));
    }

    @PostMapping("/tenants/{tenantId}/reactivate")
    public ApiResponse<Map<String, Object>> reactivateTenant(@PathVariable String tenantId, @RequestBody(required = false) ReasonBody body) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.tenants.suspend");
        return ApiResponse.ok(platformService.reactivateTenant(actor, tenantId, body != null ? body.reason() : null));
    }

    @GetMapping("/plans")
    public ApiResponse<List<SubscriptionPlan>> plans() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.listPlans());
    }

    @PostMapping("/plans")
    public ApiResponse<SubscriptionPlan> createPlan(@RequestBody SubscriptionPlan plan) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.plans.manage");
        return ApiResponse.ok(platformService.createPlan(actor, plan));
    }

    @PatchMapping("/plans/{planId}")
    public ApiResponse<SubscriptionPlan> updatePlan(@PathVariable String planId, @RequestBody SubscriptionPlan patch) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.plans.manage");
        return ApiResponse.ok(platformService.updatePlan(actor, planId, patch));
    }

    @GetMapping("/subscriptions")
    public ApiResponse<List<Map<String, Object>>> subscriptions() {
        guard.requirePlatformPermission("platform.subscriptions.read");
        return ApiResponse.ok(platformService.listSubscriptions());
    }

    public record ChangePlanBody(String planId, String billingInterval) {}

    @PostMapping("/tenants/{tenantId}/plan")
    public ApiResponse<Subscription> changePlan(@PathVariable String tenantId, @RequestBody ChangePlanBody body) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.plans.manage");
        return ApiResponse.ok(platformService.changeTenantPlan(actor, tenantId, body.planId(), body.billingInterval()));
    }

    @GetMapping("/invoices")
    public ApiResponse<List<Map<String, Object>>> invoices() {
        guard.requirePlatformPermission("platform.subscriptions.read");
        return ApiResponse.ok(platformService.listPlatformInvoices());
    }

    @GetMapping("/users")
    public ApiResponse<List<Map<String, Object>>> platformUsers() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.listPlatformUsers());
    }

    @PostMapping("/users")
    public ApiResponse<Map<String, Object>> createPlatformUser(@RequestBody PlatformService.CreatePlatformUserRequest req) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.settings.manage");
        return ApiResponse.ok(platformService.createPlatformUser(actor, req));
    }

    public record ResetPasswordBody(String newPassword) {}

    @PostMapping("/tenants/{tenantId}/reset-owner-password")
    public ApiResponse<Map<String, Object>> resetOwnerPassword(
            @PathVariable String tenantId,
            @RequestBody ResetPasswordBody body) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.settings.manage");
        return ApiResponse.ok(platformService.resetTenantOwnerPassword(actor, tenantId, body != null ? body.newPassword() : null));
    }

    @GetMapping("/feature-flags")
    public ApiResponse<List<FeatureFlag>> featureFlags() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.listFeatureFlags());
    }

    @PatchMapping("/feature-flags/{flagId}")
    public ApiResponse<FeatureFlag> updateFlag(
            @PathVariable String flagId,
            @RequestParam(required = false) String reason,
            @RequestBody FeatureFlag patch) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.feature_flags.manage");
        return ApiResponse.ok(platformService.updateFeatureFlag(actor, flagId, patch, reason));
    }

    @GetMapping("/support-tickets")
    public ApiResponse<List<Map<String, Object>>> supportTickets() {
        guard.requirePlatformPermission("platform.support.manage");
        return ApiResponse.ok(platformService.listSupportTickets());
    }

    @PostMapping("/support-tickets")
    public ApiResponse<SupportTicket> createSupportTicket(@RequestBody SupportTicket req) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.support.manage");
        return ApiResponse.ok(platformService.createSupportTicket(actor, req));
    }

    public record UpdateTicketBody(String status, String assignedTo, Boolean grantConsent) {}

    @PatchMapping("/support-tickets/{ticketId}")
    public ApiResponse<SupportTicket> updateTicket(@PathVariable String ticketId, @RequestBody UpdateTicketBody body) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.support.manage");
        return ApiResponse.ok(platformService.updateSupportTicket(actor, ticketId, body.status(), body.assignedTo(), body.grantConsent()));
    }

    @GetMapping("/announcements")
    public ApiResponse<List<Announcement>> announcements() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.listAnnouncements());
    }

    @PostMapping("/announcements")
    public ApiResponse<Announcement> publishAnnouncement(@RequestBody Announcement ann) {
        TenantPrincipal actor = guard.requirePlatformPermission("platform.settings.manage");
        return ApiResponse.ok(platformService.publishAnnouncement(actor, ann));
    }

    @GetMapping("/audit-logs")
    public ApiResponse<List<AuditLog>> auditLogs() {
        guard.requirePlatformPermission("platform.audit.read");
        return ApiResponse.ok(platformService.listPlatformAuditLogs());
    }

    @GetMapping("/health")
    public ApiResponse<Map<String, Object>> systemHealth() {
        guard.requirePlatformPermission("platform.dashboard.read");
        return ApiResponse.ok(platformService.systemHealth(outboxRepo, cursorRepo));
    }
}
