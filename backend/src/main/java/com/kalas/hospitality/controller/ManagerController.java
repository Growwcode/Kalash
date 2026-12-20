package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.domain.ApprovalRequest;
import com.kalas.hospitality.domain.CustomerProfile;
import com.kalas.hospitality.domain.FeedbackRecord;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.CustomerService;
import com.kalas.hospitality.service.ManagerService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class ManagerController {
    private final ManagerService managerService;
    private final CustomerService customerService;
    private final TenantAccessGuard guard;

    public ManagerController(
            ManagerService managerService,
            CustomerService customerService,
            TenantAccessGuard guard) {
        this.managerService = managerService;
        this.customerService = customerService;
        this.guard = guard;
    }

    @GetMapping("/manager/dashboard")
    public ApiResponse<Map<String, Object>> managerDashboard(@RequestParam(required = false) String branchId) {
        TenantPrincipal actor = guard.requireTenantPermission("branch.dashboard.read");
        String bId = guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(managerService.branchOperationsDashboard(actor, bId));
    }

    @GetMapping("/approvals")
    public ApiResponse<List<ApprovalRequest>> approvals(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireTenantPermission("branch.dashboard.read");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(managerService.listBranchApprovals(actor, bId));
    }

    public record ApprovalDecisionBody(boolean approve, String note) {}

    @PostMapping("/approvals/{approvalId}/decision")
    public ApiResponse<ApprovalRequest> decideApproval(@PathVariable String approvalId, @RequestBody ApprovalDecisionBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("discounts.approve_limited");
        return ApiResponse.ok(managerService.decideApproval(actor, approvalId, body.approve(), body.note()));
    }

    @GetMapping("/customers")
    public ApiResponse<List<CustomerProfile>> customers() {
        TenantPrincipal actor = guard.requireTenantPermission("crm.manage");
        return ApiResponse.ok(customerService.listCustomersForTenant(actor.tenantId()));
    }

    @GetMapping("/feedback")
    public ApiResponse<List<FeedbackRecord>> branchFeedback(
            @RequestParam(required = false) String branchId,
            @RequestParam(required = false, defaultValue = "false") boolean allBranches) {
        TenantPrincipal actor = guard.requireTenantPermission("branch.dashboard.read");
        String bId = (allBranches && com.kalas.hospitality.security.PermissionCatalog.HOTEL_ADMIN.equals(actor.role()) && (branchId == null || branchId.isBlank()))
                ? null
                : guard.resolveBranchId(actor, branchId);
        return ApiResponse.ok(managerService.listBranchIssues(actor, bId));
    }

    public record ResolveFeedbackBody(String resolutionNote) {}

    @PostMapping("/feedback/{feedbackId}/resolve")
    public ApiResponse<FeedbackRecord> resolveFeedback(@PathVariable String feedbackId, @RequestBody ResolveFeedbackBody body) {
        TenantPrincipal actor = guard.requireTenantPermission("branch.dashboard.read");
        return ApiResponse.ok(managerService.resolveIssue(actor, feedbackId, body.resolutionNote()));
    }
}
