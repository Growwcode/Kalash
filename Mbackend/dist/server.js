import fs from 'node:fs';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { env, isOriginAllowed } from './config/env.js';
import { Binary } from 'mongodb';
import { closeDb, col, COLLECTIONS, connectDb, pingDb } from './config/db.js';
import { errorHandler, requestIdMiddleware, sendError, sendOk } from './common/response.js';
import { authMiddleware } from './security/authMiddleware.js';
import { authLimiter, globalApiLimiter, guestWriteLimiter, noSqlSanitizeMiddleware, requestLoggerMiddleware, } from './security/hardening.js';
import { attachStompServer, getWsStats } from './ws/stompServer.js';
import { authRouter } from './routes/authRoutes.js';
import { businessRouter } from './routes/businessRoutes.js';
import { orderRouter } from './routes/orderRoutes.js';
import { kitchenRouter } from './routes/kitchenRoutes.js';
import { billingRouter } from './routes/billingRoutes.js';
import { inventoryRouter } from './routes/inventoryRoutes.js';
import { managerRouter } from './routes/managerRoutes.js';
import { customerRouter } from './routes/customerRoutes.js';
import { syncRouter } from './routes/syncRoutes.js';
import { mediaRouter } from './routes/mediaRoutes.js';
const app = express();
app.disable('x-powered-by');
if (env.trustProxy) {
    app.set('trust proxy', 1);
}
app.use(requestIdMiddleware);
app.use(requestLoggerMiddleware);
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
    frameguard: { action: 'deny' },
    hsts: env.nodeEnv === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
}));
app.use(compression({ threshold: 1024 }));
app.use(cors({
    origin: (origin, cb) => {
        if (isOriginAllowed(origin, env.corsAllowedOrigins)) {
            cb(null, true);
            return;
        }
        cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
        'Authorization',
        'Content-Type',
        'Idempotency-Key',
        'X-Request-Id',
        'X-Tenant-Id',
        'X-Branch-Id',
        'X-Device-Id',
        'X-Panel-Id',
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 3600,
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(noSqlSanitizeMiddleware);
// Static uploads directory matching Spring UploadWebConfig (nosniff enforced)
fs.mkdirSync(env.uploadDir, { recursive: true });
app.use('/uploads', express.static(env.uploadDir, {
    maxAge: '7d',
    immutable: true,
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
    },
}));
// Fallback to MongoDB media_files so uploaded images remain visible even across ephemeral restarts
app.use('/uploads', async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
    }
    const cleanRel = req.path.replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) {
        next();
        return;
    }
    try {
        const doc = await col(COLLECTIONS.mediaFiles).findOne({ _id: `/uploads/${cleanRel}` });
        if (!doc || !doc.data) {
            next();
            return;
        }
        const buf = doc.data instanceof Binary ? Buffer.from(doc.data.buffer) : Buffer.from(doc.data);
        res.setHeader('Content-Type', String(doc.contentType || 'image/jpeg'));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        if (req.method === 'HEAD') {
            res.status(200).end();
            return;
        }
        res.status(200).send(buf);
    }
    catch (err) {
        next(err);
    }
});
// Liveness & readiness probes (for Kubernetes / Load Balancers / PM2)
app.get('/actuator/health', (_req, res) => {
    res.json({ status: 'UP', runtime: process.version });
});
app.get('/ready', async (_req, res) => {
    const dbOk = await pingDb();
    if (!dbOk) {
        res.status(503).json({ status: 'DOWN', db: 'disconnected' });
        return;
    }
    res.json({ status: 'READY', db: 'connected', ws: getWsStats(), uptimeSeconds: Math.floor(process.uptime()) });
});
// Rate limiting layers
app.use('/api/v1', globalApiLimiter);
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/otp/request', authLimiter);
app.use('/api/v1/auth/otp/login', authLimiter);
app.use('/api/v1/auth/password/reset-otp', authLimiter);
app.use('/api/v1/auth/customer-register', authLimiter);
app.use('/api/v1/auth/refresh', authLimiter);
app.use('/api/v1/setup/initialize', authLimiter);
app.use('/api/v1/customer/orders/guest', guestWriteLimiter);
app.use('/api/v1/customer/tables/book/guest', guestWriteLimiter);
app.use('/api/v1/customer/waiter-calls/guest', guestWriteLimiter);
// Parse JWT principal on every request (public routes ignore missing tokens)
app.use(authMiddleware);
// Mount all API v1 routers (exact 1:1 parity with Spring Boot controllers)
app.use('/api/v1', authRouter);
app.use('/api/v1', businessRouter);
app.use('/api/v1', orderRouter);
app.use('/api/v1/kitchen', kitchenRouter);
app.use('/api/v1', billingRouter);
app.use('/api/v1', inventoryRouter);
app.use('/api/v1', managerRouter);
app.use('/api/v1', customerRouter);
app.use('/api/v1/sync', syncRouter);
app.use('/api/v1/media', mediaRouter);
app.get('/', (_req, res) => {
    sendOk(res, { service: 'Kalas Hospitality Mbackend (Node.js/Express/MongoDB)', status: 'UP' });
});
// 404 & Error handlers
app.use((req, res) => {
    sendError(res, 404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`, req);
});
app.use(errorHandler);
const server = http.createServer(app);
// Production HTTP server timeouts (prevent slowloris & match ALB/Nginx keep-alive)
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.requestTimeout = 30_000;
attachStompServer(server);
let shuttingDown = false;
async function shutdown(signal) {
    if (shuttingDown)
        return;
    shuttingDown = true;
    console.log(`\n[MBACKEND] Received ${signal}. Draining connections...`);
    const forceExit = setTimeout(() => {
        console.error('[MBACKEND] Forced exit after drain timeout.');
        process.exit(1);
    }, 10_000);
    forceExit.unref();
    server.close(async () => {
        await closeDb();
        clearTimeout(forceExit);
        console.log('[MBACKEND] Clean shutdown complete.');
        process.exit(0);
    });
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
    console.error('[MBACKEND] Unhandled rejection:', reason);
});
process.on('uncaughtException', (err) => {
    console.error('[MBACKEND] Uncaught exception:', err);
    void shutdown('uncaughtException');
});
async function start() {
    await connectDb();
    server.listen(env.port, () => {
        console.log(`[MBACKEND] MongoDB connected & server ready on http://localhost:${env.port}`);
        console.log(`[MBACKEND] WebSocket (STOMP) active on ws://localhost:${env.port}/ws`);
        console.log(JSON.stringify({
            event: 'SERVER_STARTED',
            service: 'kalas-mbackend',
            port: env.port,
            wsPath: '/ws',
            env: env.nodeEnv,
            trustProxy: env.trustProxy,
            runtime: process.version,
        }));
    });
}
start().catch((err) => {
    console.error('[MBACKEND] Failed to start:', err);
    process.exit(1);
});
//# sourceMappingURL=server.js.map