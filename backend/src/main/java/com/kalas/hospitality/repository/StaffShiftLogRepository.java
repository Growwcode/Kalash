package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.StaffShiftLog;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface StaffShiftLogRepository extends MongoRepository<StaffShiftLog, String> {
    List<StaffShiftLog> findByTenantIdOrderByClockInAtDesc(String tenantId);
    List<StaffShiftLog> findByTenantIdAndBranchIdOrderByClockInAtDesc(String tenantId, String branchId);
    Optional<StaffShiftLog> findFirstByTenantIdAndMembershipIdAndStatusOrderByClockInAtDesc(
            String tenantId, String membershipId, String status);
}
