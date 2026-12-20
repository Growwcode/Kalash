package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Supplier;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface SupplierRepository extends MongoRepository<Supplier, String> {
    List<Supplier> findByTenantIdOrderByNameAsc(String tenantId);
    Optional<Supplier> findByIdAndTenantId(String id, String tenantId);
}
