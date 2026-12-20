package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Membership;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface MembershipRepository extends MongoRepository<Membership, String> {
    List<Membership> findByUserId(String userId);
    List<Membership> findByTenantId(String tenantId);
    Optional<Membership> findByIdAndTenantId(String id, String tenantId);
    Optional<Membership> findByUserIdAndTenantId(String userId, String tenantId);
}
