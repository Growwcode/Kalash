import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { ApiException } from './errors.js';

export function getRequestId(req?: Request): string {
  return (req as any)?.requestId || crypto.randomUUID();
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('X-Request-Id');
  const rid = incoming && incoming.trim() ? incoming.trim() : crypto.randomUUID();
  (req as any).requestId = rid;
  res.setHeader('X-Request-Id', rid);
  next();
}

export function sendOk<T>(res: Response, data: T, req?: Request, status = 200): void {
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

export function sendPaged<T>(
  res: Response,
  data: T[],
  nextCursor: string | null,
  hasMore: boolean,
  totalCount: number,
  req?: Request
): void {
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

export function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  req?: Request,
  details: { field: string; issue: string }[] = []
): void {
  res.status(status).json({
    error: {
      code,
      message,
      requestId: getRequestId(req ?? res.req),
      details,
    },
  });
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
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
