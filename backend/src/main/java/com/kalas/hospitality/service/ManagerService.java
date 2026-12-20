package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.ApprovalRequest;
import com.kalas.hospitality.domain.FeedbackRecord;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

/**
 * Dedicated application service for the Hotel Manager panel (/manager),
 * coordinating branch operations, approval decisions within owner limits,
 * and customer issue resolution.
 */
@Service
public class ManagerService {
    private final BusinessService businessService;
    private final InventoryProcurementService inventoryService;
    private final CustomerService customerService;

    public ManagerService(
            BusinessService businessService,
            InventoryProcurementService inventoryService,
            CustomerService customerService) {
        this.businessService = businessService;
        this.inventoryService = inventoryService;
        this.customerService = customerService;
    }

    public Map<String, Object> branchOperationsDashboard(TenantPrincipal actor, String branchId) {
        return businessService.businessDashboard(actor.tenantId(), branchId);
    }

    public List<ApprovalRequest> listBranchApprovals(TenantPrincipal actor, String branchId) {
        return inventoryService.listApprovals(actor, branchId);
    }

    public ApprovalRequest decideApproval(TenantPrincipal actor, String approvalId, boolean approve, String note) {
        return inventoryService.decideApproval(actor, approvalId, approve, note);
    }

    public List<FeedbackRecord> listBranchIssues(TenantPrincipal actor, String branchId) {
        return customerService.listFeedbackForBranch(actor.tenantId(), branchId);
    }

    public FeedbackRecord resolveIssue(TenantPrincipal actor, String feedbackId, String resolutionNote) {
        return customerService.resolveFeedback(actor, feedbackId, resolutionNote);
    }
}
