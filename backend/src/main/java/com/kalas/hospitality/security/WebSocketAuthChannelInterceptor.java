package com.kalas.hospitality.security;

import io.jsonwebtoken.Claims;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class WebSocketAuthChannelInterceptor implements ChannelInterceptor {
    private static final Pattern BRANCH_TOPIC = Pattern.compile("^/topic/branches/([^/]+)/(orders|kitchen)$");
    private final JwtService jwtService;
    private final JwtAuthFilter jwtAuthFilter;

    public WebSocketAuthChannelInterceptor(JwtService jwtService, JwtAuthFilter jwtAuthFilter) {
        this.jwtService = jwtService;
        this.jwtAuthFilter = jwtAuthFilter;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null) {
            return message;
        }

        if (StompCommand.CONNECT.equals(accessor.getCommand())) {
            String authHeader = accessor.getFirstNativeHeader("Authorization");
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                try {
                    Claims claims = jwtService.parseClaims(authHeader.substring(7).trim());
                    Optional<TenantPrincipal> principalOpt = jwtAuthFilter.resolvePrincipal(
                            claims.getSubject(),
                            claims.get("membershipId", String.class),
                            claims.get("branchId", String.class),
                            accessor.getFirstNativeHeader("X-Tenant-Id"),
                            accessor.getFirstNativeHeader("X-Branch-Id")
                    );
                    principalOpt.ifPresent(principal -> {
                        List<SimpleGrantedAuthority> auths = principal.permissions().stream()
                                .map(SimpleGrantedAuthority::new)
                                .toList();
                        accessor.setUser(new UsernamePasswordAuthenticationToken(principal, null, auths));
                    });
                } catch (Exception ignored) {
                    throw new AccessDeniedException("Invalid WebSocket authentication token.");
                }
            }
        } else if (StompCommand.SUBSCRIBE.equals(accessor.getCommand())) {
            String destination = accessor.getDestination();
            if (destination != null) {
                Matcher matcher = BRANCH_TOPIC.matcher(destination);
                if (matcher.matches()) {
                    if (!(accessor.getUser() instanceof UsernamePasswordAuthenticationToken token)
                            || !(token.getPrincipal() instanceof TenantPrincipal principal)) {
                        throw new AccessDeniedException("Authentication required to subscribe to branch topics.");
                    }
                    String targetBranchId = matcher.group(1);
                    if (!principal.canAccessBranch(targetBranchId)) {
                        throw new AccessDeniedException("Cross-branch WebSocket subscription denied.");
                    }
                }
            }
        }
        return message;
    }
}
