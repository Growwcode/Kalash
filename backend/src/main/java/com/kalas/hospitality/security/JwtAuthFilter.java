package com.kalas.hospitality.security;

import com.kalas.hospitality.domain.Branch;
import com.kalas.hospitality.domain.Membership;
import com.kalas.hospitality.domain.UserAccount;
import com.kalas.hospitality.repository.BranchRepository;
import com.kalas.hospitality.repository.MembershipRepository;
import com.kalas.hospitality.repository.UserAccountRepository;
import io.jsonwebtoken.Claims;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

@Component
public class JwtAuthFilter extends OncePerRequestFilter {
    private final JwtService jwtService;
    private final UserAccountRepository userRepo;
    private final MembershipRepository membershipRepo;
    private final BranchRepository branchRepo;

    public JwtAuthFilter(
            JwtService jwtService,
            UserAccountRepository userRepo,
            MembershipRepository membershipRepo,
            BranchRepository branchRepo) {
        this.jwtService = jwtService;
        this.userRepo = userRepo;
        this.membershipRepo = membershipRepo;
        this.branchRepo = branchRepo;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring(7).trim();
            try {
                Claims claims = jwtService.parseClaims(token);
                String userId = claims.getSubject();
                String claimMembershipId = claims.get("membershipId", String.class);
                String claimBranchId = claims.get("branchId", String.class);

                String requestedTenantId = request.getHeader("X-Tenant-Id");
                String requestedBranchId = request.getHeader("X-Branch-Id");

                Optional<TenantPrincipal> principalOpt = resolvePrincipal(
                        userId, claimMembershipId, claimBranchId, requestedTenantId, requestedBranchId
                );
                if (principalOpt.isPresent()) {
                    TenantPrincipal principal = principalOpt.get();
                    List<SimpleGrantedAuthority> authorities = principal.permissions().stream()
                            .map(SimpleGrantedAuthority::new)
                            .toList();
                    var auth = new UsernamePasswordAuthenticationToken(principal, null, authorities);
                    SecurityContextHolder.getContext().setAuthentication(auth);
                }
            } catch (Exception ignored) {
                SecurityContextHolder.clearContext();
            }
        }
        filterChain.doFilter(request, response);
    }

    public Optional<TenantPrincipal> resolvePrincipal(
            String userId,
            String membershipId,
            String claimBranchId,
            String requestedTenantId,
            String requestedBranchId) {
        Optional<UserAccount> userOpt = userRepo.findById(userId);
        if (userOpt.isEmpty() || !"ACTIVE".equals(userOpt.get().getStatus())) {
            return Optional.empty();
        }
        UserAccount user = userOpt.get();
        List<Membership> memberships = membershipRepo.findByUserId(user.getId()).stream()
                .filter(m -> "ACTIVE".equals(m.getStatus()))
                .toList();
        if (memberships.isEmpty()) {
            return Optional.empty();
        }

        Membership selected = null;
        if (requestedTenantId != null && !requestedTenantId.isBlank()) {
            selected = memberships.stream()
                    .filter(m -> requestedTenantId.equals(m.getTenantId()))
                    .findFirst()
                    .orElse(null);
            if (selected == null) {
                return Optional.empty(); // Requested tenant is not in user's memberships!
            }
        } else if (membershipId != null && !membershipId.isBlank()) {
            selected = memberships.stream()
                    .filter(m -> membershipId.equals(m.getId()))
                    .findFirst()
                    .orElse(memberships.getFirst());
        } else {
            selected = memberships.getFirst();
        }

        List<String> allowedBranches = selected.getBranchIds();
        if ((allowedBranches == null || allowedBranches.isEmpty()) && selected.getTenantId() != null) {
            allowedBranches = branchRepo.findByTenantId(selected.getTenantId()).stream()
                    .map(Branch::getId)
                    .toList();
        }

        String activeBranchId = selected.getDefaultBranchId();
        if (claimBranchId != null && !claimBranchId.isBlank() && allowedBranches.contains(claimBranchId)) {
            activeBranchId = claimBranchId;
        }
        if (requestedBranchId != null && !requestedBranchId.isBlank()) {
            if (!allowedBranches.contains(requestedBranchId) && !PermissionCatalog.HOTEL_ADMIN.equals(selected.getRole())) {
                return Optional.empty(); // User does not belong to requested branch!
            }
            if (selected.getTenantId() != null && branchRepo.findByIdAndTenantId(requestedBranchId, selected.getTenantId()).isEmpty()) {
                return Optional.empty(); // Requested branch does not belong to active tenant!
            }
            activeBranchId = requestedBranchId;
        }
        if ((activeBranchId == null || activeBranchId.isBlank()) && allowedBranches != null && !allowedBranches.isEmpty()) {
            activeBranchId = allowedBranches.getFirst();
        }

        List<String> permissions = (selected.getPermissions() == null || selected.getPermissions().isEmpty())
                ? PermissionCatalog.defaultPermissionsForRole(selected.getRole())
                : selected.getPermissions();

        return Optional.of(new TenantPrincipal(
                user.getId(),
                user.getEmailNormalized(),
                user.getFullName(),
                user.isPlatformUser(),
                selected.getId(),
                selected.getTenantId(),
                activeBranchId,
                allowedBranches != null ? allowedBranches : List.of(),
                selected.getRole(),
                permissions
        ));
    }
}
