package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.FeedbackRecord;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface FeedbackRecordRepository extends MongoRepository<FeedbackRecord, String> {
    List<FeedbackRecord> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    List<FeedbackRecord> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    Optional<FeedbackRecord> findByIdAndTenantId(String id, String tenantId);
}
