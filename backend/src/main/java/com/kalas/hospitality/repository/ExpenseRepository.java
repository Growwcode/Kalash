package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Expense;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface ExpenseRepository extends MongoRepository<Expense, String> {
    List<Expense> findByTenantIdAndBranchIdOrderByIncurredAtDesc(String tenantId, String branchId);
    List<Expense> findByTenantIdOrderByIncurredAtDesc(String tenantId);
    boolean existsByTenantIdAndReferenceId(String tenantId, String referenceId);
}
