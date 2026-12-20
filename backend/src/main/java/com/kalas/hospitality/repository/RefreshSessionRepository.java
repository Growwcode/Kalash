package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.RefreshSession;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;
import java.util.Optional;

public interface RefreshSessionRepository extends MongoRepository<RefreshSession, String> {
    Optional<RefreshSession> findByTokenHash(String tokenHash);
    List<RefreshSession> findByUserId(String userId);
}
