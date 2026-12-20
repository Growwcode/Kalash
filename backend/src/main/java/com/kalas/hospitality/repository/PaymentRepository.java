package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Payment;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends MongoRepository<Payment, String> {
    List<Payment> findByTenantIdOrderByCapturedAtDesc(String tenantId);
    List<Payment> findByTenantIdAndBranchIdOrderByCapturedAtDesc(String tenantId, String branchId);
    List<Payment> findByInvoiceIdAndTenantId(String invoiceId, String tenantId);
    Optional<Payment> findByIdAndTenantId(String id, String tenantId);
}
