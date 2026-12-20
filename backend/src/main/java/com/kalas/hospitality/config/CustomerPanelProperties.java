package com.kalas.hospitality.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;

/**
 * Backend-managed runtime configuration for the customer web panel.
 */
@Component
@ConfigurationProperties(prefix = "app.panels.customer")
public class CustomerPanelProperties {
    private String panelId = "customer";
    private String panelName = "Kalas Customer Portal";
    private String wsUrl = "";
    private String allowedRoles = "CUSTOMER";
    private String tokenStorage = "localStorage";
    private int idleTimeoutMinutes = 120;
    private String panelSalt = "897cd8f1884d3d06e7adac06022c82da";
    private Boolean enableDemoLogin;

    public String getPanelId() {
        return panelId;
    }

    public void setPanelId(String panelId) {
        this.panelId = panelId;
    }

    public String getPanelName() {
        return panelName;
    }

    public void setPanelName(String panelName) {
        this.panelName = panelName;
    }

    public String getWsUrl() {
        return wsUrl;
    }

    public void setWsUrl(String wsUrl) {
        this.wsUrl = wsUrl;
    }

    public String getAllowedRoles() {
        return allowedRoles;
    }

    public void setAllowedRoles(String allowedRoles) {
        this.allowedRoles = allowedRoles;
    }

    public List<String> getAllowedRolesList() {
        if (allowedRoles == null || allowedRoles.isBlank()) {
            return List.of("CUSTOMER");
        }
        return Arrays.stream(allowedRoles.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .toList();
    }

    public String getTokenStorage() {
        return "sessionStorage".equals(tokenStorage) ? "sessionStorage" : "localStorage";
    }

    public void setTokenStorage(String tokenStorage) {
        this.tokenStorage = tokenStorage;
    }

    public int getIdleTimeoutMinutes() {
        return idleTimeoutMinutes > 0 ? idleTimeoutMinutes : 120;
    }

    public void setIdleTimeoutMinutes(int idleTimeoutMinutes) {
        this.idleTimeoutMinutes = idleTimeoutMinutes;
    }

    public String getPanelSalt() {
        return (panelSalt == null || panelSalt.isBlank()) ? panelId : panelSalt;
    }

    public void setPanelSalt(String panelSalt) {
        this.panelSalt = panelSalt;
    }

    public Boolean getEnableDemoLogin() {
        return enableDemoLogin;
    }

    public void setEnableDemoLogin(Boolean enableDemoLogin) {
        this.enableDemoLogin = enableDemoLogin;
    }

    public boolean isDemoLoginEnabled(String backendEnv) {
        if (enableDemoLogin != null) {
            return enableDemoLogin;
        }
        return !"production".equalsIgnoreCase(backendEnv);
    }
}
