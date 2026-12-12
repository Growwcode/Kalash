package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.TableReservation;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface TableReservationRepository extends MongoRepository<TableReservation, String> {
    Optional<TableReservation> findByIdAndTenantId(String id, String tenantId);

    List<TableReservation> findByTenantIdAndBranchIdAndStatusAndEndAtAfterOrderByStartAtAsc(
            String tenantId,
            String branchId,
            String status,
            Instant endAfter
    );

    List<TableReservation> findByTenantIdAndBranchIdAndTableIdAndStatusAndEndAtAfterOrderByStartAtAsc(
            String tenantId,
            String branchId,
            String tableId,
            String status,
            Instant endAfter
    );

    List<TableReservation> findByTenantIdAndBranchIdAndTableIdAndStatus(
            String tenantId,
            String branchId,
            String tableId,
            String status
    );
}
