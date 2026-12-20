package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Branch;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface BranchRepository extends MongoRepository<Branch, String> {
    List<Branch> findByTenantId(String tenantId);
    Optional<Branch> findByIdAndTenantId(String id, String tenantId);
    List<Branch> findByOnlineOrderingEnabledTrue();
}
