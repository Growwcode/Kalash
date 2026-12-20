package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.ApprovalRequest;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface ApprovalRequestRepository extends MongoRepository<ApprovalRequest, String> {
    List<ApprovalRequest> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    List<ApprovalRequest> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    Optional<ApprovalRequest> findByIdAndTenantId(String id, String tenantId);
}
