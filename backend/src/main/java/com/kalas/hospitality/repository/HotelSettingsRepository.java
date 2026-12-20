package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.HotelSettings;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.Optional;

public interface HotelSettingsRepository extends MongoRepository<HotelSettings, String> {
    Optional<HotelSettings> findByTenantId(String tenantId);
}
