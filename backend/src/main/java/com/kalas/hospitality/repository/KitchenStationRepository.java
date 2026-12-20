package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.KitchenStation;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface KitchenStationRepository extends MongoRepository<KitchenStation, String> {
    List<KitchenStation> findByTenantIdAndBranchId(String tenantId, String branchId);
    Optional<KitchenStation> findByIdAndTenantId(String id, String tenantId);
}
