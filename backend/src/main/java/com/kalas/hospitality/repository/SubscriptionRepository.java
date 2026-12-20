package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Subscription;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface SubscriptionRepository extends MongoRepository<Subscription, String> {
    Optional<Subscription> findByTenantId(String tenantId);
    List<Subscription> findByStatus(String status);
}
