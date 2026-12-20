package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Invoice;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface InvoiceRepository extends MongoRepository<Invoice, String> {
    List<Invoice> findByTenantIdOrderByIssuedAtDesc(String tenantId);
    List<Invoice> findByTenantIdAndBranchIdOrderByIssuedAtDesc(String tenantId, String branchId);
    Optional<Invoice> findByIdAndTenantId(String id, String tenantId);
    Optional<Invoice> findByOrderIdAndTenantId(String orderId, String tenantId);
    long countByTenantIdAndBranchId(String tenantId, String branchId);
}
