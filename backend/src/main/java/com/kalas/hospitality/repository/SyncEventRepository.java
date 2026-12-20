package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.SyncEvent;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface SyncEventRepository extends MongoRepository<SyncEvent, String> {
    Optional<SyncEvent> findByTenantIdAndEventId(String tenantId, String eventId);
    List<SyncEvent> findTop50ByOrderByIngestedAtCloudDesc();
}
