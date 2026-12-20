package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Ingredient;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface IngredientRepository extends MongoRepository<Ingredient, String> {
    List<Ingredient> findByTenantIdAndBranchIdOrderByNameAsc(String tenantId, String branchId);
    List<Ingredient> findByTenantIdOrderByNameAsc(String tenantId);
    Optional<Ingredient> findByIdAndTenantId(String id, String tenantId);
    List<Ingredient> findByTenantIdAndIdIn(String tenantId, Collection<String> ids);
}
