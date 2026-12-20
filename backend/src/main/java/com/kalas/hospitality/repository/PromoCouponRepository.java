package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.PromoCoupon;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface PromoCouponRepository extends MongoRepository<PromoCoupon, String> {
    List<PromoCoupon> findByTenantIdOrderByCreatedAtDesc(String tenantId);
    Optional<PromoCoupon> findByTenantIdAndCodeIgnoreCase(String tenantId, String code);
    Optional<PromoCoupon> findByIdAndTenantId(String id, String tenantId);
}
