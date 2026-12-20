package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.PurchaseOrder;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface PurchaseOrderRepository extends MongoRepository<PurchaseOrder, String> {
    List<PurchaseOrder> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    List<PurchaseOrder> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    Optional<PurchaseOrder> findByIdAndTenantId(String id, String tenantId);
}
