package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.PlatformInvoice;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface PlatformInvoiceRepository extends MongoRepository<PlatformInvoice, String> {
    List<PlatformInvoice> findByTenantIdOrderByIssuedAtDesc(String tenantId);
}
