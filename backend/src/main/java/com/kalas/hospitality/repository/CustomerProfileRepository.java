package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.CustomerProfile;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface CustomerProfileRepository extends MongoRepository<CustomerProfile, String> {
    List<CustomerProfile> findByTenantId(String tenantId);
    Optional<CustomerProfile> findByTenantIdAndUserId(String tenantId, String userId);
    Optional<CustomerProfile> findByIdAndTenantId(String id, String tenantId);
}
