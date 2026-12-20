package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.OutboxEvent;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface OutboxEventRepository extends MongoRepository<OutboxEvent, String> {
    List<OutboxEvent> findTop50BySyncStatusOrderBySequenceNumberAsc(String syncStatus);
    long countBySyncStatus(String syncStatus);
}
