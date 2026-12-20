package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.SyncCursor;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface SyncCursorRepository extends MongoRepository<SyncCursor, String> {
}
