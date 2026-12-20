package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.KitchenTicket;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface KitchenTicketRepository extends MongoRepository<KitchenTicket, String> {
    List<KitchenTicket> findByTenantIdOrderByCreatedAtAsc(String tenantId);
    List<KitchenTicket> findByTenantIdAndBranchIdOrderByCreatedAtAsc(String tenantId, String branchId);
    List<KitchenTicket> findByTenantIdAndBranchIdAndOrderId(String tenantId, String branchId, String orderId);
    Optional<KitchenTicket> findByIdAndTenantId(String id, String tenantId);
    long countByTenantIdAndBranchId(String tenantId, String branchId);
}
