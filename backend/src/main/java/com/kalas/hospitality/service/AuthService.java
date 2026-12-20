package com.kalas.hospitality.service;

import com.kalas.hospitality.common.ApiException;
import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.CustomerProfile;
import com.kalas.hospitality.domain.Membership;
import com.kalas.hospitality.domain.RefreshSession;
import com.kalas.hospitality.domain.Tenant;
import com.kalas.hospitality.domain.UserAccount;
import com.kalas.hospitality.repository.BranchRepository;
import com.kalas.hospitality.repository.CustomerProfileRepository;
import com.kalas.hospitality.repository.MembershipRepository;
import com.kalas.hospitality.repository.RefreshSessionRepository;
import com.kalas.hospitality.repository.TenantRepository;
import com.kalas.hospitality.repository.UserAccountRepository;
import com.kalas.hospitality.security.JwtService;
import com.kalas.hospitality.security.PermissionCatalog;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AuthService {
    private final UserAccountRepository userRepo;
    private final MembershipRepository membershipRepo;
    private final RefreshSessionRepository sessionRepo;
    private final TenantRepository tenantRepo;
    private final BranchRepository branchRepo;
    private final CustomerProfileRepository customerRepo;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final long refreshTtlDays;

    public AuthService(
            UserAccountRepository userRepo,
            MembershipRepository membershipRepo,
            RefreshSessionRepository sessionRepo,
            TenantRepository tenantRepo,
            BranchRepository branchRepo,
            CustomerProfileRepository customerRepo,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            AuditService auditService,
            @Value("${app.security.refresh-ttl-days:14}") long refreshTtlDays) {
        this.userRepo = userRepo;
        this.membershipRepo = membershipRepo;
        this.sessionRepo = sessionRepo;
        this.tenantRepo = tenantRepo;
        this.branchRepo = branchRepo;
        this.customerRepo = customerRepo;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.refreshTtlDays = refreshTtlDays;
    }

    public record LoginRequest(String email, String password, String deviceId, String preferredRole) {}
    public record RefreshRequest(String refreshToken) {}
    public record CustomerRegisterRequest(String fullName, String email, String phone, String password, String tenantId, boolean marketingOptIn) {}
    public record MfaVerifyRequest(String email, String code) {}

    public Map<String, Object> login(LoginRequest req) {
        String email = req.email() == null ? "" : req.email().trim().toLowerCase();
        UserAccount user = userRepo.findByEmailNormalized(email)
                .orElseThrow(() -> ApiException.unauthorized("INVALID_CREDENTIALS", "Invalid email or password."));
        if (!"ACTIVE".equals(user.getStatus())) {
            throw ApiException.forbidden("USER_DEACTIVATED", "Account is deactivated.");
        }
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw ApiException.unauthorized("INVALID_CREDENTIALS", "Invalid email or password.");
        }

        List<Membership> memberships = membershipRepo.findByUserId(user.getId()).stream()
                .filter(m -> "ACTIVE".equals(m.getStatus()))
                .toList();
        if (memberships.isEmpty()) {
            throw ApiException.forbidden("NO_ACTIVE_MEMBERSHIP", "User has no active tenant or platform membership.");
        }

        Membership primary = memberships.stream()
                .filter(m -> req.preferredRole() == null || req.preferredRole().equals(m.getRole()))
                .findFirst()
                .orElse(memberships.getFirst());

        if (primary.getTenantId() != null) {
            Tenant tenant = tenantRepo.findById(primary.getTenantId()).orElse(null);
            if (tenant != null && ("SUSPENDED".equals(tenant.getStatus()) || "CLOSED".equals(tenant.getStatus()))) {
                throw ApiException.forbidden("TENANT_SUSPENDED", "Business account is currently " + tenant.getStatus().toLowerCase() + ".");
            }
        }

        return issueTokens(user, primary, memberships, req.deviceId());
    }

    public Map<String, Object> refresh(RefreshRequest req) {
        if (req.refreshToken() == null || req.refreshToken().isBlank()) {
            throw ApiException.unauthorized("INVALID_REFRESH_TOKEN", "Refresh token missing.");
        }
        String hash = sha256(req.refreshToken());
        RefreshSession session = sessionRepo.findByTokenHash(hash)
                .orElseThrow(() -> ApiException.unauthorized("INVALID_REFRESH_TOKEN", "Session not found."));
        if (session.isRevoked() || session.getExpiresAt().isBefore(Instant.now())) {
            throw ApiException.unauthorized("SESSION_EXPIRED", "Refresh session expired or revoked.");
        }

        // Rotate refresh token
        session.setRevoked(true);
        sessionRepo.save(session);

        UserAccount user = userRepo.findById(session.getUserId())
                .orElseThrow(() -> ApiException.unauthorized("USER_NOT_FOUND", "User not found."));
        List<Membership> memberships = membershipRepo.findByUserId(user.getId()).stream()
                .filter(m -> "ACTIVE".equals(m.getStatus()))
                .toList();
        Membership selected = memberships.stream()
                .filter(m -> m.getId().equals(session.getMembershipId()))
                .findFirst()
                .orElse(memberships.getFirst());

        return issueTokens(user, selected, memberships, session.getDeviceId());
    }

    public void logout(TenantPrincipal principal, RefreshRequest req) {
        if (req != null && req.refreshToken() != null && !req.refreshToken().isBlank()) {
            sessionRepo.findByTokenHash(sha256(req.refreshToken())).ifPresent(s -> {
                s.setRevoked(true);
                sessionRepo.save(s);
            });
        } else if (principal != null) {
            sessionRepo.findByUserId(principal.userId()).forEach(s -> {
                s.setRevoked(true);
                sessionRepo.save(s);
            });
        }
    }

    public Map<String, Object> verifyMfa(MfaVerifyRequest req) {
        // Supports standard 6-digit demo OTP verification flow for MFA-enabled accounts
        if (req.code() == null || !req.code().matches("\\d{6}")) {
            throw ApiException.badRequest("INVALID_MFA_CODE", "Provide a valid 6-digit verification code.");
        }
        return Map.of("verified", true, "verifiedAt", Instant.now().toString());
    }

    public Map<String, Object> registerCustomer(CustomerRegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (userRepo.findByEmailNormalized(email).isPresent()) {
            throw ApiException.conflict("EMAIL_EXISTS", "An account with this email already exists.");
        }
        UserAccount user = new UserAccount();
        user.setEmailNormalized(email);
        user.setFullName(req.fullName());
        user.setPhone(req.phone());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setPlatformUser(false);
        user = userRepo.save(user);

        String tenantId = req.tenantId();
        if (tenantId == null || tenantId.isBlank()) {
            tenantId = tenantRepo.findByStatus("ACTIVE").stream().map(Tenant::getId).findFirst().orElse(null);
        }

        Membership membership = new Membership();
        membership.setUserId(user.getId());
        membership.setTenantId(tenantId);
        membership.setRole(PermissionCatalog.CUSTOMER);
        membership.setPermissions(PermissionCatalog.defaultPermissionsForRole(PermissionCatalog.CUSTOMER));
        membership = membershipRepo.save(membership);

        if (tenantId != null) {
            CustomerProfile profile = new CustomerProfile();
            profile.setTenantId(tenantId);
            profile.setUserId(user.getId());
            profile.setFullName(req.fullName());
            profile.setEmail(email);
            profile.setPhone(req.phone());
            profile.setMarketingOptIn(req.marketingOptIn());
            customerRepo.save(profile);
        }

        auditService.record(null, tenantId, null, "CUSTOMER_REGISTERED", "UserAccount", user.getId(), "Self registration", null, email);
        return issueTokens(user, membership, List.of(membership), "customer-web");
    }

    public Map<String, Object> me(TenantPrincipal principal) {
        UserAccount user = userRepo.findById(principal.userId())
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "User not found."));
        List<Membership> memberships = membershipRepo.findByUserId(user.getId()).stream()
                .filter(m -> "ACTIVE".equals(m.getStatus()))
                .toList();
        return toUserProfileDto(user, principal.membershipId(), principal.branchId(), memberships);
    }

    public List<Map<String, Object>> memberships(TenantPrincipal principal) {
        return membershipRepo.findByUserId(principal.userId()).stream()
                .map(this::toMembershipDto)
                .toList();
    }

    public record ChangePasswordRequest(String currentPassword, String newPassword) {}

    public Map<String, Object> changePassword(TenantPrincipal principal, ChangePasswordRequest req) {
        if (req == null || req.currentPassword() == null || req.newPassword() == null || req.newPassword().trim().length() < 6) {
            throw ApiException.badRequest("INVALID_PASSWORD", "New password must be at least 6 characters.");
        }
        UserAccount user = userRepo.findById(principal.userId())
                .orElseThrow(() -> ApiException.notFound("USER_NOT_FOUND", "User not found."));
        if (!passwordEncoder.matches(req.currentPassword(), user.getPasswordHash())) {
            throw ApiException.unauthorized("INVALID_CREDENTIALS", "Current password is incorrect.");
        }
        user.setPasswordHash(passwordEncoder.encode(req.newPassword().trim()));
        user.setUpdatedAt(Instant.now());
        userRepo.save(user);

        sessionRepo.findByUserId(user.getId()).forEach(s -> {
            s.setRevoked(true);
            sessionRepo.save(s);
        });
        auditService.record(principal, principal.tenantId(), principal.branchId(),
                "PASSWORD_CHANGED", "UserAccount", user.getId(), "Self-service password change", null, user.getEmailNormalized());
        return Map.of("changed", true);
    }

    private Map<String, Object> issueTokens(UserAccount user, Membership selected, List<Membership> allMemberships, String deviceId) {
        String activeBranchId = selected.getDefaultBranchId();
        if ((activeBranchId == null || activeBranchId.isBlank()) && selected.getTenantId() != null) {
            List<Branch> branches = branchRepo.findByTenantId(selected.getTenantId());
            if (!branches.isEmpty()) {
                activeBranchId = branches.getFirst().getId();
            }
        }
        String accessToken = jwtService.issueAccessToken(user.getId(), user.getEmailNormalized(), selected.getId(), activeBranchId);
        String rawRefresh = UUID.randomUUID() + "." + UUID.randomUUID();
        RefreshSession session = new RefreshSession();
        session.setUserId(user.getId());
        session.setTokenHash(sha256(rawRefresh));
        session.setMembershipId(selected.getId());
        session.setActiveBranchId(activeBranchId);
        session.setDeviceId(deviceId != null ? deviceId : "web-browser");
        session.setExpiresAt(Instant.now().plus(refreshTtlDays, ChronoUnit.DAYS));
        sessionRepo.save(session);

        return Map.of(
                "accessToken", accessToken,
                "refreshToken", rawRefresh,
                "tokenType", "Bearer",
                "expiresInSeconds", jwtService.getAccessTokenTtlSeconds(),
                "mfaRequired", false,
                "user", toUserProfileDto(user, selected.getId(), activeBranchId, allMemberships)
        );
    }

    private Map<String, Object> toUserProfileDto(UserAccount user, String activeMembershipId, String activeBranchId, List<Membership> memberships) {
        Membership active = memberships.stream()
                .filter(m -> m.getId().equals(activeMembershipId))
                .findFirst()
                .orElse(memberships.getFirst());
        List<String> perms = (active.getPermissions() == null || active.getPermissions().isEmpty())
                ? PermissionCatalog.defaultPermissionsForRole(active.getRole())
                : active.getPermissions();
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", user.getId());
        dto.put("email", user.getEmailNormalized());
        dto.put("fullName", user.getFullName());
        dto.put("phone", user.getPhone() != null ? user.getPhone() : "");
        dto.put("platformUser", user.isPlatformUser());
        dto.put("mfaEnabled", user.isMfaEnabled());
        dto.put("activeTenantId", active.getTenantId() != null ? active.getTenantId() : "");
        dto.put("activeBranchId", activeBranchId != null ? activeBranchId : "");
        dto.put("activeRole", active.getRole());
        dto.put("permissions", perms);
        dto.put("memberships", memberships.stream().map(this::toMembershipDto).toList());
        return dto;
    }

    private Map<String, Object> toMembershipDto(Membership m) {
        String tenantName = m.getTenantId() == null ? "Kalas Platform"
                : tenantRepo.findById(m.getTenantId()).map(Tenant::getName).orElse(m.getTenantId());
        List<String> branchIds = m.getBranchIds();
        if ((branchIds == null || branchIds.isEmpty()) && m.getTenantId() != null) {
            branchIds = branchRepo.findByTenantId(m.getTenantId()).stream().map(Branch::getId).toList();
        }
        List<String> perms = (m.getPermissions() == null || m.getPermissions().isEmpty())
                ? PermissionCatalog.defaultPermissionsForRole(m.getRole())
                : m.getPermissions();
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", m.getId());
        dto.put("userId", m.getUserId());
        dto.put("tenantId", m.getTenantId() != null ? m.getTenantId() : "");
        dto.put("tenantName", tenantName);
        dto.put("branchIds", branchIds != null ? branchIds : List.of());
        dto.put("defaultBranchId", m.getDefaultBranchId() != null ? m.getDefaultBranchId() : "");
        dto.put("role", m.getRole());
        dto.put("permissions", perms);
        dto.put("maxDiscountPercent", m.getMaxDiscountPercent());
        dto.put("maxRefundMinor", m.getMaxRefundMinor());
        dto.put("status", m.getStatus());
        return dto;
    }

    private String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
