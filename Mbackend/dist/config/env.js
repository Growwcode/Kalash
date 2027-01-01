import dotenv from 'dotenv';
import path from 'node:path';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
function parseAllowedOrigins(raw) {
    const fallback = 'http://localhost:5171,http://localhost:5172,http://localhost:5173,http://localhost:5174,http://localhost:5175,http://localhost:5176,http://localhost:5177';
    return (raw || fallback)
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
}
export function isOriginAllowed(origin, allowedOrigins) {
    if (!origin)
        return true;
    const normalized = origin.trim().replace(/\/+$/, '');
    return allowedOrigins.some((entry) => {
        if (entry === '*')
            return true;
        if (entry.includes('*')) {
            const escaped = entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]+');
            return new RegExp(`^${escaped}$`, 'i').test(normalized);
        }
        return entry === normalized;
    });
}
const DEFAULT_DEV_SECRET = 'kalas-hospitality-dev-secret-key-change-in-production-2026-32bytes';
const rawSecret = process.env.JWT_SECRET || DEFAULT_DEV_SECRET;
const nodeEnv = process.env.BACKEND_ENV || process.env.NODE_ENV || 'development';
if (nodeEnv === 'production' && (rawSecret === DEFAULT_DEV_SECRET || rawSecret.length < 32)) {
    console.error('[FATAL] In production, JWT_SECRET must be explicitly set and at least 32 characters long.');
    process.exit(1);
}
const jwtSecret = rawSecret.length >= 32
    ? rawSecret
    : (rawSecret + '00000000000000000000000000000000').slice(0, 32);
export const env = {
    port: Number(process.env.SERVER_PORT || process.env.PORT || 8080),
    nodeEnv,
    nodeMode: process.env.APP_NODE_MODE || 'CLOUD',
    trustProxy: process.env.TRUST_PROXY === 'true' || process.env.TRUST_PROXY === '1' || nodeEnv === 'production',
    mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/kalas',
    mongoDatabase: process.env.MONGODB_DATABASE || undefined,
    jwtSecret,
    jwtAccessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS || 3600),
    jwtRefreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS || 14),
    corsAllowedOrigins: parseAllowedOrigins(process.env.CORS_ALLOWED_ORIGINS),
    customerPortalUrl: (process.env.CUSTOMER_PORTAL_URL || '').trim().replace(/\/+$/, ''),
    uploadDir: path.resolve(process.cwd(), process.env.APP_UPLOAD_DIR || 'uploads'),
    smtp: {
        host: process.env.SMTP_HOST || '',
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true' || process.env.SMTP_PORT === '465',
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || '',
        from: process.env.SMTP_FROM || process.env.SMTP_USER || 'no-reply@kalas.local',
    },
    customerPanel: {
        panelId: process.env.APP_CUSTOMER_PANEL_ID || 'customer',
        panelName: process.env.APP_CUSTOMER_PANEL_NAME || 'Kalas Customer Portal',
        wsUrl: process.env.APP_CUSTOMER_WS_URL || '',
        allowedRoles: (process.env.APP_CUSTOMER_ALLOWED_ROLES || 'CUSTOMER')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        tokenStorage: process.env.APP_CUSTOMER_TOKEN_STORAGE || 'localStorage',
        idleTimeoutMinutes: Number(process.env.APP_CUSTOMER_IDLE_TIMEOUT_MINUTES || 120),
        panelSalt: process.env.APP_CUSTOMER_PANEL_SALT || '897cd8f1884d3d06e7adac06022c82da',
        enableDemoLogin: (process.env.APP_CUSTOMER_ENABLE_DEMO_LOGIN ?? '') === 'true',
    },
};
//# sourceMappingURL=env.js.map