package com.kalas.hospitality.service;

import com.kalas.hospitality.domain.SequenceCounter;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

/**
 * Lock-free atomic MongoDB sequence generator for order, KOT, and invoice numbers.
 * Avoids slow collection count() scans and eliminates duplicate-key collisions under load.
 */
@Service
public class SequenceCounterService {
    private final MongoTemplate mongoTemplate;
    private final Set<String> seededKeys = ConcurrentHashMap.newKeySet();
    private final ConcurrentHashMap<String, Object> seedLocks = new ConcurrentHashMap<>();

    public SequenceCounterService(MongoTemplate mongoTemplate) {
        this.mongoTemplate = mongoTemplate;
    }

    public long next(String key, LongSupplier baselineSupplier) {
        ensureSeeded(key, baselineSupplier);
        SequenceCounter updated = mongoTemplate.findAndModify(
                Query.query(Criteria.where("_id").is(key)),
                new Update().inc("seq", 1L),
                FindAndModifyOptions.options().returnNew(true).upsert(true),
                SequenceCounter.class
        );
        return updated != null ? updated.getSeq() : Math.max(1L, baselineSupplier.getAsLong() + 1L);
    }

    private void ensureSeeded(String key, LongSupplier baselineSupplier) {
        if (seededKeys.contains(key)) {
            return;
        }
        Object lock = seedLocks.computeIfAbsent(key, k -> new Object());
        synchronized (lock) {
            if (seededKeys.contains(key)) {
                return;
            }
            long baseline = Math.max(0L, baselineSupplier.getAsLong());
            if (baseline > 0L) {
                mongoTemplate.upsert(
                        Query.query(Criteria.where("_id").is(key)),
                        new Update().max("seq", baseline),
                        SequenceCounter.class
                );
            }
            seededKeys.add(key);
        }
    }
}
