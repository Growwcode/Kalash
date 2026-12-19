package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.RefundRecord;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface RefundRecordRepository extends MongoRepository<RefundRecord, String> {
    List<RefundRecord> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    List<RefundRecord> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    Optional<RefundRecord> findByIdAndTenantId(String id, String tenantId);
}
