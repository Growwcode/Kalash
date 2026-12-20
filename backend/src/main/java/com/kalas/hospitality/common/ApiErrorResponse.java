package com.kalas.hospitality.common;

import java.util.List;

public record ApiErrorResponse(ErrorBody error) {
    public record ErrorDetail(String field, String issue) {}

    public record ErrorBody(String code, String message, String requestId, List<ErrorDetail> details) {}

    public static ApiErrorResponse of(String code, String message, String requestId, List<ErrorDetail> details) {
        return new ApiErrorResponse(new ErrorBody(code, message, requestId, details == null ? List.of() : details));
    }
}
