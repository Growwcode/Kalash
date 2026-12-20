package com.kalas.hospitality.controller;

import com.kalas.hospitality.common.ApiResponse;
import com.kalas.hospitality.security.TenantAccessGuard;
import com.kalas.hospitality.security.TenantPrincipal;
import com.kalas.hospitality.service.AuthService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class AuthController {
    private final AuthService authService;
    private final TenantAccessGuard guard;
    private final String nodeMode;

    public AuthController(
            AuthService authService,
            TenantAccessGuard guard,
            @Value("${app.node-mode:CLOUD}") String nodeMode) {
        this.authService = authService;
        this.guard = guard;
        this.nodeMode = nodeMode;
    }

    @GetMapping("/health")
    public ApiResponse<Map<String, Object>> health() {
        return ApiResponse.ok(Map.of(
                "status", "UP",
                "nodeMode", nodeMode,
                "timestamp", Instant.now().toString()
        ));
    }

    @PostMapping("/auth/login")
    public ApiResponse<Map<String, Object>> login(@RequestBody AuthService.LoginRequest request) {
        return ApiResponse.ok(authService.login(request));
    }

    @PostMapping("/auth/refresh")
    public ApiResponse<Map<String, Object>> refresh(@RequestBody AuthService.RefreshRequest request) {
        return ApiResponse.ok(authService.refresh(request));
    }

    @PostMapping("/auth/logout")
    public ApiResponse<Map<String, Object>> logout(@RequestBody(required = false) AuthService.RefreshRequest request) {
        TenantPrincipal principal = null;
        try {
            principal = guard.currentPrincipal();
        } catch (Exception ignored) {}
        authService.logout(principal, request);
        return ApiResponse.ok(Map.of("loggedOut", true));
    }

    @PostMapping("/auth/mfa/verify")
    public ApiResponse<Map<String, Object>> verifyMfa(@RequestBody AuthService.MfaVerifyRequest request) {
        return ApiResponse.ok(authService.verifyMfa(request));
    }

    @PostMapping("/auth/customer-register")
    public ApiResponse<Map<String, Object>> registerCustomer(@RequestBody AuthService.CustomerRegisterRequest request) {
        return ApiResponse.ok(authService.registerCustomer(request));
    }

    @GetMapping("/auth/me")
    public ApiResponse<Map<String, Object>> me() {
        return ApiResponse.ok(authService.me(guard.currentPrincipal()));
    }

    @GetMapping("/auth/memberships")
    public ApiResponse<List<Map<String, Object>>> memberships() {
        return ApiResponse.ok(authService.memberships(guard.currentPrincipal()));
    }

    @PostMapping("/auth/change-password")
    public ApiResponse<Map<String, Object>> changePassword(@RequestBody AuthService.ChangePasswordRequest request) {
        return ApiResponse.ok(authService.changePassword(guard.currentPrincipal(), request));
    }
}
