package com.kalas.hospitality.common;

import org.slf4j.MDC;
import java.util.UUID;

public record ApiResponse<T>(T data, Meta meta) {
    public record Meta(String requestId, String nextCursor, Boolean hasMore, Long totalCount) {
        public static Meta simple() {
            return new Meta(currentRequestId(), null, null, null);
        }

        public static Meta paged(String nextCursor, boolean hasMore, long totalCount) {
            return new Meta(currentRequestId(), nextCursor, hasMore, totalCount);
        }

        private static String currentRequestId() {
            String rid = MDC.get("requestId");
            return rid != null ? rid : UUID.randomUUID().toString();
        }
    }

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(data, Meta.simple());
    }

    public static <T> ApiResponse<T> paged(T data, String nextCursor, boolean hasMore, long totalCount) {
        return new ApiResponse<>(data, Meta.paged(nextCursor, hasMore, totalCount));
    }
}
