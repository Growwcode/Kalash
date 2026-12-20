package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.AuditLog;
import com.kalas.hospitality.repository.AuditLogRepository;
import com.kalas.hospitality.security.TenantPrincipal;
import org.springframework.stereotype.Service;

@Service
public class AuditService {
    private final AuditLogRepository auditRepo;

    public AuditService(AuditLogRepository auditRepo) {
        this.auditRepo = auditRepo;
    }

    public void record(
            TenantPrincipal actor,
            String tenantId,
            String branchId,
            String action,
            String resourceType,
            String resourceId,
            String reason,
            Object oldValue,
            Object newValue) {
        AuditLog log = new AuditLog();
        log.setTenantId(tenantId != null ? tenantId : (actor != null ? actor.tenantId() : null));
        log.setBranchId(branchId);
        if (actor != null) {
            log.setActorUserId(actor.userId());
            log.setActorEmail(actor.email());
            log.setActorRole(actor.role());
        } else {
            log.setActorUserId("system");
            log.setActorEmail("system@kalas.io");
            log.setActorRole("SYSTEM");
        }
        log.setAction(action);
        log.setResourceType(resourceType);
        log.setResourceId(resourceId);
        log.setReason(reason);
        log.setOldValue(oldValue);
        log.setNewValue(newValue);
        auditRepo.save(log);
    }
}
