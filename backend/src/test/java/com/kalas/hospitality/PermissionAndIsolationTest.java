package com.kalas.hospitality;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Tenant;
import com.kalas.hospitality.repository.TenantRepository;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.lang.reflect.Proxy;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class PermissionAndIsolationTest {

    @AfterEach
    void clearContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void blocksSuspendedTenantAndUnauthorizedBranch() {
        Tenant activeTenant = new Tenant();
        activeTenant.setId("tenant-a");
        activeTenant.setStatus("ACTIVE");

        Tenant suspendedTenant = new Tenant();
        suspendedTenant.setId("tenant-b");
        suspendedTenant.setStatus("SUSPENDED");

        Map<String, Tenant> store = Map.of("tenant-a", activeTenant, "tenant-b", suspendedTenant);
        TenantRepository tenantRepo = (TenantRepository) Proxy.newProxyInstance(
                TenantRepository.class.getClassLoader(),
                new Class<?>[]{TenantRepository.class},
                (proxy, method, args) -> {
                    if ("findById".equals(method.getName()) && args != null && args.length == 1) {
                        return Optional.ofNullable(store.get(String.valueOf(args[0])));
                    }
                    return null;
                }
        );

        TenantAccessGuard guard = new TenantAccessGuard(tenantRepo);

        TenantPrincipal branchAWaiter = new TenantPrincipal(
                "u1", "waiter@a.io", "Waiter A", false, "m1",
                "tenant-a", "branch-1", List.of("branch-1"),
                PermissionCatalog.WAITER,
                PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.WAITER)
        );
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(branchAWaiter, null, List.of())
        );

        assertEquals("branch-1", guard.resolveBranchId(branchAWaiter, "branch-1"));

        ApiException branchEx = assertThrows(ApiException.class,
                () -> guard.requireBranchPermission("orders.create", "branch-2"));
        assertEquals("BRANCH_ACCESS_DENIED", branchEx.getCode());

        ApiException platEx = assertThrows(ApiException.class,
                () -> guard.requirePlatformPermission("platform.tenants.read"));
        assertEquals("PLATFORM_ACCESS_REQUIRED", platEx.getCode());

        TenantPrincipal suspendedOwner = new TenantPrincipal(
                "u2", "owner@b.io", "Owner B", false, "m2",
                "tenant-b", "branch-b1", List.of("branch-b1"),
                PermissionCatalog.HOTEL_ADMIN,
                PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.HOTEL_ADMIN)
        );
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(suspendedOwner, null, List.of())
        );
        ApiException suspEx = assertThrows(ApiException.class,
                () -> guard.requireTenantPermission("orders.read_all"));
        assertEquals("TENANT_SUSPENDED", suspEx.getCode());
    }
}
