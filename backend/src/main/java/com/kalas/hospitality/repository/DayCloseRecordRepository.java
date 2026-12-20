package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.DayCloseRecord;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface DayCloseRecordRepository extends MongoRepository<DayCloseRecord, String> {
    List<DayCloseRecord> findByTenantIdOrderByClosedAtDesc(String tenantId);
    List<DayCloseRecord> findByTenantIdAndBranchIdOrderByClosedAtDesc(String tenantId, String branchId);
}
