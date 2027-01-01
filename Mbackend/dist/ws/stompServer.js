import { WebSocketServer, WebSocket } from 'ws';
import { env, isOriginAllowed } from '../config/env.js';
import { parseAccessToken } from '../security/jwt.js';
import { resolvePrincipal } from '../security/authMiddleware.js';
import { principalCanAccessBranch } from '../security/permissions.js';
const clients = new Set();
const MAX_SUBS_PER_CLIENT = 16;
const MAX_CONNECTIONS_PER_IP = 40;
const MAX_GLOBAL_CONNECTIONS = Number(process.env.WS_MAX_CONNECTIONS || 5000);
function parseStompFrame(raw) {
    const cleaned = raw.replace(/\r\n/g, '\n').replace(/^\n+/, '');
    if (!cleaned)
        return null;
    const splitIdx = cleaned.indexOf('\n\n');
    const headerPart = splitIdx >= 0 ? cleaned.slice(0, splitIdx) : cleaned;
    const body = splitIdx >= 0 ? cleaned.slice(splitIdx + 2) : '';
    const lines = headerPart.split('\n');
    const command = lines[0]?.trim().toUpperCase();
    if (!command)
        return null;
    const headers = {};
    for (let i = 1; i < lines.length; i++) {
        const idx = lines[i].indexOf(':');
        if (idx > 0) {
            headers[lines[i].slice(0, idx).trim()] = lines[i].slice(idx + 1).trim();
        }
    }
    return { command, headers, body };
}
function formatStompFrame(command, headers, body = '') {
    const headerLines = Object.entries(headers).map(([k, v]) => `${k}:${v}`);
    return `${command}\n${headerLines.join('\n')}\n\n${body}\0`;
}
export function getWsStats() {
    return { activeConnections: clients.size };
}
export function attachStompServer(server) {
    const wss = new WebSocketServer({
        server,
        path: '/ws',
        maxPayload: 64 * 1024, // 64KB frame limit
        verifyClient: (info, cb) => {
            if (clients.size >= MAX_GLOBAL_CONNECTIONS) {
                cb(false, 503, 'Too many WebSocket connections');
                return;
            }
            const origin = info.origin;
            if (origin && env.nodeEnv === 'production' && !isOriginAllowed(origin, env.corsAllowedOrigins)) {
                cb(false, 403, 'Origin not allowed');
                return;
            }
            cb(true);
        },
    });
    // Heartbeat every 30s to reap dead connections & prevent memory leaks
    const heartbeat = setInterval(() => {
        for (const client of clients) {
            if (!client.isAlive) {
                client.ws.terminate();
                clients.delete(client);
                continue;
            }
            client.isAlive = false;
            try {
                client.ws.ping();
            }
            catch {
                client.ws.terminate();
                clients.delete(client);
            }
        }
    }, 30_000);
    heartbeat.unref();
    wss.on('close', () => clearInterval(heartbeat));
    wss.on('connection', (ws, req) => {
        const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
        let perIpCount = 0;
        for (const c of clients) {
            if (c.ip === ip)
                perIpCount++;
        }
        if (perIpCount >= MAX_CONNECTIONS_PER_IP) {
            ws.close(1008, 'Connection limit exceeded');
            return;
        }
        const client = {
            ws,
            ip,
            isAlive: true,
            principal: null,
            isGuest: false,
            connected: false,
            subscriptions: new Map(),
        };
        clients.add(client);
        // Require CONNECT auth within 10 seconds
        const authTimer = setTimeout(() => {
            if (!client.connected) {
                ws.close(1008, 'Auth timeout');
            }
        }, 10_000);
        authTimer.unref();
        ws.on('pong', () => {
            client.isAlive = true;
        });
        ws.on('message', async (data) => {
            client.isAlive = true;
            const text = data.toString('utf8');
            const frames = text.split('\0').filter((f) => f.trim().length > 0);
            for (const raw of frames) {
                const frame = parseStompFrame(raw);
                if (!frame)
                    continue;
                if (frame.command === 'CONNECT' || frame.command === 'STOMP') {
                    const authHeader = frame.headers.Authorization || frame.headers.authorization || '';
                    const guestHeader = frame.headers['X-Guest-Session'] || frame.headers['x-guest-session'] || '';
                    const reqTenant = frame.headers['X-Tenant-Id'] || frame.headers['x-tenant-id'] || null;
                    const reqBranch = frame.headers['X-Branch-Id'] || frame.headers['x-branch-id'] || null;
                    if (!authHeader.startsWith('Bearer ')) {
                        if (guestHeader === '1' || guestHeader.toLowerCase() === 'true') {
                            client.principal = null;
                            client.isGuest = true;
                            client.connected = true;
                            clearTimeout(authTimer);
                            ws.send(formatStompFrame('CONNECTED', { version: '1.2', 'heart-beat': '0,0' }));
                            continue;
                        }
                        ws.send(formatStompFrame('ERROR', { message: 'Missing Bearer token' }));
                        ws.close();
                        return;
                    }
                    try {
                        const claims = parseAccessToken(authHeader.slice(7).trim());
                        const principal = await resolvePrincipal(claims.sub, claims.membershipId, claims.branchId, reqTenant, reqBranch);
                        if (!principal) {
                            ws.send(formatStompFrame('ERROR', { message: 'Invalid session' }));
                            ws.close();
                            return;
                        }
                        client.principal = principal;
                        client.isGuest = false;
                        client.connected = true;
                        clearTimeout(authTimer);
                        ws.send(formatStompFrame('CONNECTED', { version: '1.2', 'heart-beat': '0,0' }));
                    }
                    catch {
                        ws.send(formatStompFrame('ERROR', { message: 'Unauthorized' }));
                        ws.close();
                        return;
                    }
                }
                else if (frame.command === 'SUBSCRIBE') {
                    if (!client.connected || (!client.principal && !client.isGuest))
                        continue;
                    if (client.subscriptions.size >= MAX_SUBS_PER_CLIENT) {
                        ws.send(formatStompFrame('ERROR', { message: 'Subscription limit exceeded' }));
                        continue;
                    }
                    const id = frame.headers.id || `sub-${client.subscriptions.size}`;
                    const dest = frame.headers.destination || '';
                    const isPublicTable = /^\/topic\/public\/tables\/[a-zA-Z0-9_-]{8,}$/.test(dest);
                    const isPublicOrder = /^\/topic\/public\/orders\/[a-zA-Z0-9_-]{8,}$/.test(dest);
                    const isPublicWebsite = /^\/topic\/public\/website\/[a-zA-Z0-9_-]{8,}$/.test(dest);
                    if (!client.principal) {
                        if (!isPublicTable && !isPublicOrder && !isPublicWebsite) {
                            ws.send(formatStompFrame('ERROR', { message: 'Guest subscription forbidden' }));
                            continue;
                        }
                    }
                    else {
                        // Enforce strict tenant/branch isolation on staff topic subscription
                        const m = dest.match(/^\/topic\/branches\/([^/]+)\//);
                        if (m) {
                            const branchId = m[1];
                            if (!client.principal.platformUser && !principalCanAccessBranch(client.principal, branchId)) {
                                ws.send(formatStompFrame('ERROR', { message: 'Branch subscription forbidden' }));
                                continue;
                            }
                        }
                    }
                    client.subscriptions.set(id, dest);
                }
                else if (frame.command === 'UNSUBSCRIBE') {
                    if (frame.headers.id)
                        client.subscriptions.delete(frame.headers.id);
                }
                else if (frame.command === 'DISCONNECT') {
                    ws.close();
                }
            }
        });
        ws.on('close', () => {
            clearTimeout(authTimer);
            clients.delete(client);
        });
        ws.on('error', () => {
            clearTimeout(authTimer);
            clients.delete(client);
        });
    });
    return wss;
}
export function broadcastTopic(destination, payload) {
    const body = JSON.stringify(payload);
    for (const client of clients) {
        if (!client.connected || client.ws.readyState !== WebSocket.OPEN)
            continue;
        for (const [subId, dest] of client.subscriptions.entries()) {
            if (dest === destination) {
                try {
                    client.ws.send(formatStompFrame('MESSAGE', {
                        subscription: subId,
                        destination,
                        'content-type': 'application/json',
                        'message-id': `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    }, body));
                }
                catch {
                    // ignore send errors
                }
            }
        }
    }
}
//# sourceMappingURL=stompServer.js.map