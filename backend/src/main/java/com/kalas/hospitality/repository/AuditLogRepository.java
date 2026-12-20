package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.AuditLog;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface AuditLogRepository extends MongoRepository<AuditLog, String> {
    List<AuditLog> findTop100ByOrderByCreatedAtDesc();
    List<AuditLog> findTop100ByTenantIdOrderByCreatedAtDesc(String tenantId);
    List<AuditLog> findTop100ByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
}
