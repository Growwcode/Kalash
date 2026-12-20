package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.FloorSection;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface FloorSectionRepository extends MongoRepository<FloorSection, String> {
    List<FloorSection> findByTenantId(String tenantId);
    List<FloorSection> findByTenantIdAndBranchId(String tenantId, String branchId);
    Optional<FloorSection> findByIdAndTenantId(String id, String tenantId);
}
