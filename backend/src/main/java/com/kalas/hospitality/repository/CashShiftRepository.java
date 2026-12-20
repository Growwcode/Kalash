package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.CashShift;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface CashShiftRepository extends MongoRepository<CashShift, String> {
    List<CashShift> findByTenantIdAndBranchIdOrderByOpenedAtDesc(String tenantId, String branchId);
    List<CashShift> findByTenantIdOrderByOpenedAtDesc(String tenantId);
    Optional<CashShift> findFirstByTenantIdAndBranchIdAndStatus(String tenantId, String branchId, String status);
    Optional<CashShift> findByIdAndTenantId(String id, String tenantId);
}
