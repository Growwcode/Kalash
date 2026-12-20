package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.IdempotencyRecord;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Optional;

public interface IdempotencyRecordRepository extends MongoRepository<IdempotencyRecord, String> {
    Optional<IdempotencyRecord> findByTenantIdAndOperationAndIdempotencyKey(String tenantId, String operation, String idempotencyKey);
}
