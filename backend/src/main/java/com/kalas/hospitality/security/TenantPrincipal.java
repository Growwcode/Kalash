package com.kalas.hospitality.security;

import java.util.List;

public record TenantPrincipal(
        String userId,
        String email,
        String fullName,
        boolean platformUser,
        String membershipId,
        String tenantId,
        String branchId,
        List<String> allowedBranchIds,
        String role,
        List<String> permissions
) {
    public boolean hasPermission(String perm) {
        return permissions != null && (permissions.contains(perm) || permissions.contains("*"));
    }

    public boolean canAccessBranch(String targetBranchId) {
        if (targetBranchId == null || targetBranchId.isBlank()) {
            return true;
        }
        if (PermissionCatalog.HOTEL_ADMIN.equals(role) && (allowedBranchIds == null || allowedBranchIds.isEmpty())) {
            return true;
        }
        return allowedBranchIds != null && allowedBranchIds.contains(targetBranchId);
    }
}
