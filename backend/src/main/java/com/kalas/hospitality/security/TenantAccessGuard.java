package com.kalas.hospitality.security;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Tenant;
import com.kalas.hospitality.repository.TenantRepository;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

@Component
public class TenantAccessGuard {
    private final TenantRepository tenantRepository;

    public TenantAccessGuard(TenantRepository tenantRepository) {
        this.tenantRepository = tenantRepository;
    }

    public TenantPrincipal currentPrincipal() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof TenantPrincipal principal)) {
            throw ApiException.unauthorized("UNAUTHORIZED", "Authentication required.");
        }
        return principal;
    }

    public TenantPrincipal requirePlatformPermission(String permission) {
        TenantPrincipal p = currentPrincipal();
        if (!p.platformUser()) {
            throw ApiException.forbidden("PLATFORM_ACCESS_REQUIRED", "Platform administrator privileges are required.");
        }
        if (!p.hasPermission(permission)) {
            throw ApiException.forbidden("PERMISSION_DENIED", "Missing permission: " + permission);
        }
        return p;
    }

    public TenantPrincipal requireTenantPermission(String permission) {
        return requireAnyTenantPermission(permission);
    }

    public TenantPrincipal requireAnyTenantPermission(String... permissions) {
        TenantPrincipal p = currentPrincipal();
        if (p.tenantId() == null || p.tenantId().isBlank()) {
            throw ApiException.forbidden("TENANT_CONTEXT_REQUIRED", "A tenant membership is required.");
        }
        boolean matched = false;
        for (String perm : permissions) {
            if (p.hasPermission(perm)) {
                matched = true;
                break;
            }
        }
        if (!matched) {
            throw ApiException.forbidden("PERMISSION_DENIED", "Missing required permission.");
        }
        ensureTenantActive(p.tenantId());
        return p;
    }

    public TenantPrincipal requireBranchPermission(String permission, String branchId) {
        TenantPrincipal p = requireTenantPermission(permission);
        String resolvedBranch = (branchId != null && !branchId.isBlank()) ? branchId : p.branchId();
        if (resolvedBranch == null || resolvedBranch.isBlank()) {
            throw ApiException.badRequest("BRANCH_REQUIRED", "Branch context is required.");
        }
        if (!p.canAccessBranch(resolvedBranch)) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "User is not authorized for branch " + resolvedBranch);
        }
        return p;
    }

    public String resolveBranchId(TenantPrincipal p, String requestedBranchId) {
        String branchId = (requestedBranchId != null && !requestedBranchId.isBlank()) ? requestedBranchId : p.branchId();
        if (branchId == null || branchId.isBlank()) {
            throw ApiException.badRequest("BRANCH_REQUIRED", "Branch context is required.");
        }
        if (!p.canAccessBranch(branchId)) {
            throw ApiException.forbidden("BRANCH_ACCESS_DENIED", "User is not authorized for branch " + branchId);
        }
        return branchId;
    }

    public void ensureTenantActive(String tenantId) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> ApiException.notFound("TENANT_NOT_FOUND", "Tenant not found."));
        if ("SUSPENDED".equals(tenant.getStatus()) || "CLOSED".equals(tenant.getStatus())) {
            throw ApiException.forbidden("TENANT_SUSPENDED", "Tenant account is currently " + tenant.getStatus().toLowerCase() + ".");
        }
    }
}
