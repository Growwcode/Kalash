package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.MenuItem;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MenuItemRepository extends MongoRepository<MenuItem, String> {
    List<MenuItem> findByTenantId(String tenantId);
    Optional<MenuItem> findByIdAndTenantId(String id, String tenantId);
    List<MenuItem> findByTenantIdAndIdIn(String tenantId, Collection<String> ids);
    List<MenuItem> findByTenantIdAndAvailableTrue(String tenantId);
}
