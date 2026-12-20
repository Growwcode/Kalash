package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.SupportTicket;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface SupportTicketRepository extends MongoRepository<SupportTicket, String> {
    List<SupportTicket> findByTenantIdOrderByCreatedAtDesc(String tenantId);
}
