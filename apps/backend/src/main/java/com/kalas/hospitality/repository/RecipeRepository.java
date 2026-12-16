package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Recipe;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RecipeRepository extends MongoRepository<Recipe, String> {
    List<Recipe> findByTenantId(String tenantId);
    Optional<Recipe> findByTenantIdAndMenuItemId(String tenantId, String menuItemId);
    List<Recipe> findByTenantIdAndMenuItemIdIn(String tenantId, Collection<String> menuItemIds);
}
