package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.SubscriptionPlan;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Optional;

public interface SubscriptionPlanRepository extends MongoRepository<SubscriptionPlan, String> {
    Optional<SubscriptionPlan> findByCode(String code);
}
