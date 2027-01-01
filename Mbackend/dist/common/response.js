import crypto from 'node:crypto';
import { ApiException } from './errors.js';
export function getRequestId(req) {
    return req?.requestId || crypto.randomUUID();
}
export function requestIdMiddleware(req, res, next) {
    const incoming = req.header('X-Request-Id');
    const rid = incoming && incoming.trim() ? incoming.trim() : crypto.randomUUID();
    req.requestId = rid;
    res.setHeader('X-Request-Id', rid);
    next();
}
export function sendOk(res, data, req, status = 200) {
    res.status(status).json({
        data,
        meta: {
            requestId: getRequestId(req ?? res.req),
            nextCursor: null,
            hasMore: null,
            totalCount: null,
        },
    });
}
export function sendPaged(res, data, nextCursor, hasMore, totalCount, req) {
    res.status(200).json({
        data,
        meta: {
            requestId: getRequestId(req ?? res.req),
            nextCursor,
            hasMore,
            totalCount,
        },
    });
}
export function sendError(res, status, code, message, req, details = []) {
    res.status(status).json({
        error: {
            code,
            message,
            requestId: getRequestId(req ?? res.req),
            details,
        },
    });
}
export function errorHandler(err, req, res, _next) {
    if (err instanceof ApiException) {
        sendError(res, err.status, err.code, err.message, req);
        return;
    }
    if (err?.code === 11000) {
        sendError(res, 409, 'DUPLICATE_KEY', 'A record with the same unique value already exists.', req);
        return;
    }
    if (err?.name === 'MulterError') {
        sendError(res, 400, 'UPLOAD_ERROR', err.message || 'File upload failed.', req);
        return;
    }
    if (err?.type === 'entity.parse.failed') {
        sendError(res, 400, 'INVALID_JSON', 'Invalid JSON request body.', req);
        return;
    }
    console.error(`[ERROR] requestId=${getRequestId(req)}`, err);
    sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected error occurred.', req);
}
//# sourceMappingURL=response.js.map