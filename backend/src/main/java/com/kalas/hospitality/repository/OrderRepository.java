package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Order;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface OrderRepository extends MongoRepository<Order, String> {
    List<Order> findByTenantIdAndBranchIdOrderByCreatedAtDesc(String tenantId, String branchId);
    List<Order> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    List<Order> findByTenantIdAndBranchIdAndStatusInOrderByCreatedAtDesc(String tenantId, String branchId, List<String> statuses);
    List<Order> findByTenantIdAndBranchIdAndTableIdAndStatusNotIn(String tenantId, String branchId, String tableId, List<String> excludedStatuses);
    List<Order> findByTenantIdAndCustomerIdOrderByCreatedAtDesc(String tenantId, String customerId);
    List<Order> findByCustomerIdOrderByCreatedAtDesc(String customerId);
    Optional<Order> findByIdAndTenantId(String id, String tenantId);
    long countByTenantIdAndBranchId(String tenantId, String branchId);
}
