package com.kalas.hospitality.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kalas.hospitality.domain.IdempotencyRecord;
import com.kalas.hospitality.repository.IdempotencyRecordRepository;
import org.springframework.stereotype.Service;

import java.util.Optional;
import java.util.function.Supplier;

@Service
public class IdempotencyService {
    private final IdempotencyRecordRepository repo;
    private final ObjectMapper objectMapper;

    public IdempotencyService(IdempotencyRecordRepository repo, ObjectMapper objectMapper) {
        this.repo = repo;
        this.objectMapper = objectMapper;
    }

    public <T> T execute(String tenantScope, String operation, String idempotencyKey, Class<T> resultType, Supplier<T> action) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            return action.get();
        }
        String scope = tenantScope != null ? tenantScope : "GLOBAL";
        Optional<IdempotencyRecord> existing = repo.findByTenantIdAndOperationAndIdempotencyKey(scope, operation, idempotencyKey);
        if (existing.isPresent()) {
            try {
                return objectMapper.readValue(existing.get().getResponseJson(), resultType);
            } catch (Exception ignored) {
                // fallback to re-compute if deserialization mismatch
            }
        }
        T result = action.get();
        try {
            IdempotencyRecord record = new IdempotencyRecord();
            record.setTenantId(scope);
            record.setOperation(operation);
            record.setIdempotencyKey(idempotencyKey);
            record.setResponseJson(objectMapper.writeValueAsString(result));
            repo.save(record);
        } catch (Exception ignored) {
            // concurrent duplicate key insert is safe
        }
        return result;
    }
}
