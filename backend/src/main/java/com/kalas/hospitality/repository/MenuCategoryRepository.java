package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.MenuCategory;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface MenuCategoryRepository extends MongoRepository<MenuCategory, String> {
    List<MenuCategory> findByTenantIdOrderBySortOrderAsc(String tenantId);
    Optional<MenuCategory> findByIdAndTenantId(String id, String tenantId);
}
