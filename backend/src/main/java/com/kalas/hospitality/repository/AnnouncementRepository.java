package com.kalas.hospitality.repository;

import com.kalas.hospitality.domain.Announcement;
import org.springframework.data.mongodb.repository.MongoRepository;
import java.util.List;

public interface AnnouncementRepository extends MongoRepository<Announcement, String> {
    List<Announcement> findAllByOrderByPublishedAtDesc();
}
