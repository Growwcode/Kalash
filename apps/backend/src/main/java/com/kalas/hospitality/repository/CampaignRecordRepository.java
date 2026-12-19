package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.CampaignRecord;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface CampaignRecordRepository extends MongoRepository<CampaignRecord, String> {
    List<CampaignRecord> findByTenantIdOrderBySentAtDesc(String tenantId);
}
