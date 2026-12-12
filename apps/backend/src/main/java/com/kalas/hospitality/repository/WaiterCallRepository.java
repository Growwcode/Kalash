package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.WaiterCall;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface WaiterCallRepository extends MongoRepository<WaiterCall, String> {
    List<WaiterCall> findByTenantIdAndBranchIdAndStatusOrderByCreatedAtDesc(String tenantId, String branchId, String status);
    List<WaiterCall> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    Optional<WaiterCall> findByIdAndTenantId(String id, String tenantId);
}
