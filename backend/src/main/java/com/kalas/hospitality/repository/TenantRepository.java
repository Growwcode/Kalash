package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Tenant;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface TenantRepository extends MongoRepository<Tenant, String> {
    Optional<Tenant> findBySlug(String slug);
    List<Tenant> findByStatus(String status);
}
