package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.DiningTable;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface DiningTableRepository extends MongoRepository<DiningTable, String> {
    List<DiningTable> findByTenantIdOrderByTableNumberAsc(String tenantId);
    List<DiningTable> findByTenantIdAndBranchIdOrderByTableNumberAsc(String tenantId, String branchId);
    Optional<DiningTable> findByIdAndTenantId(String id, String tenantId);
}
