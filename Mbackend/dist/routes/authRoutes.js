import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { col, COLLECTIONS, toDto } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId, nowIso, sha256Base64Url } from '../common/moneyMath.js';
import { issueAccessToken } from '../security/jwt.js';
import { defaultPermissionsForRole, ROLES } from '../security/permissions.js';
import { currentPrincipal, optionalPrincipal } from '../security/tenantGuard.js';
import { recordAudit } from '../services/auditService.js';
import { publicCache } from '../services/cacheService.js';
import { sendOtpEmail } from '../services/emailService.js';
import { checkLoginLockout, clearLoginFailures, recordLoginFailure, } from '../security/hardening.js';
export const authRouter = Router();
async function toMembershipDto(m) {
    let tenantName = 'Kalas Platform';
    if (m.tenantId) {
        const t = await col(COLLECTIONS.tenants).findOne({ _id: m.tenantId });
        tenantName = t?.name || m.tenantId;
    }
    let branchIds = Array.isArray(m.branchIds) ? m.branchIds : [];
    if (branchIds.length === 0 && m.tenantId) {
        const brs = await col(COLLECTIONS.branches)
            .find({ tenantId: m.tenantId }, { projection: { _id: 1 } })
            .toArray();
        branchIds = brs.map((b) => String(b._id));
    }
    const perms = Array.isArray(m.permissions) && m.permissions.length > 0
        ? m.permissions
        : defaultPermissionsForRole(m.role);
    return {
        id: String(m._id),
        userId: m.userId,
        tenantId: m.tenantId ?? '',
        tenantName,
        branchIds,
        defaultBranchId: m.defaultBranchId ?? '',
        role: m.role,
        permissions: perms,
        maxDiscountPercent: Number(m.maxDiscountPercent ?? 0),
        maxRefundMinor: Number(m.maxRefundMinor ?? 0),
        status: m.status,
    };
}
async function toUserProfileDto(user, activeMembershipId, activeBranchId, memberships) {
    const active = memberships.find((m) => String(m._id) === String(activeMembershipId)) ?? memberships[0];
    const perms = Array.isArray(active.permissions) && active.permissions.length > 0
        ? active.permissions
        : defaultPermissionsForRole(active.role);
    const membershipDtos = await Promise.all(memberships.map(toMembershipDto));
    return {
        id: String(user._id),
        email: user.emailNormalized,
        fullName: user.fullName || '',
        phone: user.phone || '',
        platformUser: Boolean(user.platformUser),
        mfaEnabled: Boolean(user.mfaEnabled),
        activeTenantId: active.tenantId ?? '',
        activeBranchId: activeBranchId ?? '',
        activeRole: active.role,
        permissions: perms,
        memberships: membershipDtos,
    };
}
async function issueTokens(user, selected, allMemberships, deviceId) {
    let activeBranchId = selected.defaultBranchId || null;
    if ((!activeBranchId || !activeBranchId.trim()) && selected.tenantId) {
        const firstBranch = await col(COLLECTIONS.branches).findOne({ tenantId: selected.tenantId });
        if (firstBranch)
            activeBranchId = String(firstBranch._id);
    }
    const accessToken = issueAccessToken(String(user._id), String(user.emailNormalized), String(selected._id), activeBranchId);
    const rawRefresh = `${newId()}.${newId()}`;
    const expiresAt = new Date(Date.now() + env.jwtRefreshTtlDays * 24 * 60 * 60 * 1000);
    await col(COLLECTIONS.sessions).insertOne({
        _id: newId(),
        userId: String(user._id),
        tokenHash: sha256Base64Url(rawRefresh),
        membershipId: String(selected._id),
        activeBranchId,
        deviceId: deviceId || 'web-browser',
        revoked: false,
        expiresAt,
        createdAt: new Date(),
    });
    return {
        accessToken,
        refreshToken: rawRefresh,
        tokenType: 'Bearer',
        expiresInSeconds: env.jwtAccessTtlSeconds,
        mfaRequired: false,
        user: await toUserProfileDto(user, String(selected._id), activeBranchId, allMemberships),
    };
}
// Health
authRouter.get('/health', (_req, res) => {
    sendOk(res, {
        status: 'UP',
        service: 'kalas-mbackend-node',
        nodeMode: env.nodeMode,
        runtime: process.version,
        timestamp: nowIso(),
    });
});
// One-time first-run hotel setup (permanently locked once a hotel exists)
authRouter.get('/setup/status', asyncHandler(async (_req, res) => {
    const tenantCount = await col(COLLECTIONS.tenants).countDocuments();
    sendOk(res, { needsSetup: tenantCount === 0 });
}));
authRouter.post('/setup/initialize', asyncHandler(async (req, res) => {
    const existingCount = await col(COLLECTIONS.tenants).countDocuments();
    if (existingCount > 0) {
        throw ApiException.forbidden('SETUP_ALREADY_COMPLETED', 'Hotel setup is already completed. Please sign in with your Hotel Admin account.');
    }
    const hotelName = String(req.body?.hotelName ?? '').trim();
    const address = String(req.body?.address ?? '').trim();
    const phone = String(req.body?.phone ?? '').trim();
    const ownerName = String(req.body?.ownerName ?? '').trim();
    const ownerEmail = String(req.body?.ownerEmail ?? '').trim().toLowerCase();
    const ownerPassword = String(req.body?.ownerPassword ?? '');
    if (!hotelName)
        throw ApiException.badRequest('NAME_REQUIRED', 'Hotel name is required.');
    if (!ownerName)
        throw ApiException.badRequest('OWNER_NAME_REQUIRED', 'Admin name is required.');
    if (!ownerEmail || !ownerEmail.includes('@')) {
        throw ApiException.badRequest('EMAIL_INVALID', 'A valid admin email is required.');
    }
    if (ownerPassword.length < 6) {
        throw ApiException.badRequest('WEAK_PASSWORD', 'Password must be at least 6 characters.');
    }
    if (await col(COLLECTIONS.users).findOne({ emailNormalized: ownerEmail })) {
        throw ApiException.conflict('EMAIL_IN_USE', 'This email is already registered.');
    }
    const slug = hotelName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'hotel';
    const now = nowIso();
    const tenantId = newId();
    const branchId = newId();
    const userId = newId();
    const membershipId = newId();
    const kitchenStations = ['HOT_KITCHEN', 'COLD_BAR'];
    const tenant = {
        _id: tenantId,
        name: hotelName,
        slug,
        category: 'RESTAURANT',
        region: 'IN',
        status: 'ACTIVE',
        ownerEmail,
        ownerName,
        planId: 'SELF_HOSTED',
        branchCount: 1,
        deviceCount: 0,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.tenants).insertOne(tenant);
    await col(COLLECTIONS.hotels).insertOne({
        _id: newId(),
        tenantId,
        businessName: hotelName,
        legalName: hotelName,
        receiptHeader: hotelName,
        receiptFooter: 'Thank you for dining with us!',
        defaultTaxRateBps: 500,
        serviceChargeBps: 0,
        currency: 'INR',
        createdAt: now,
        updatedAt: now,
    });
    await col(COLLECTIONS.branches).insertOne({
        _id: branchId,
        tenantId,
        code: `${slug.slice(0, 4).toUpperCase()}-01`,
        name: hotelName,
        address: address || 'Main Street',
        phone: phone || '',
        businessHours: '09:00 - 23:00',
        status: 'OPEN',
        taxRateBps: 500,
        serviceChargeBps: 0,
        onlineOrderingEnabled: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        kitchenStations,
        createdAt: now,
        updatedAt: now,
    });
    for (const st of kitchenStations) {
        await col(COLLECTIONS.kitchenStations).insertOne({
            _id: newId(),
            tenantId,
            branchId,
            code: st,
            name: st.replace(/_/g, ' '),
            active: true,
            paused: false,
            createdAt: now,
            updatedAt: now,
        });
    }
    const user = {
        _id: userId,
        emailNormalized: ownerEmail,
        fullName: ownerName,
        phone,
        passwordHash: await bcrypt.hash(ownerPassword, 10),
        status: 'ACTIVE',
        platformUser: false,
        mfaEnabled: false,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.users).insertOne(user);
    const membership = {
        _id: membershipId,
        userId,
        tenantId,
        branchIds: [branchId],
        defaultBranchId: branchId,
        role: ROLES.HOTEL_ADMIN,
        permissions: defaultPermissionsForRole(ROLES.HOTEL_ADMIN),
        maxDiscountPercent: 100,
        maxRefundMinor: 0,
        status: 'ACTIVE',
        onDuty: false,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.memberships).insertOne(membership);
    publicCache.invalidatePrefix('public:');
    const tokens = await issueTokens(user, membership, [membership], 'first-time-setup');
    sendOk(res, { ...tokens, hotelName, slug, branchId }, req);
}));
// Login
authRouter.post('/auth/login', asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const deviceId = req.body?.deviceId ? String(req.body.deviceId) : 'web-browser';
    const preferredRole = req.body?.preferredRole ? String(req.body.preferredRole) : null;
    if (!email || !password) {
        throw ApiException.unauthorized('INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    const lockoutSec = checkLoginLockout(email);
    if (lockoutSec > 0) {
        res.setHeader('Retry-After', String(lockoutSec));
        throw new ApiException(429, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${lockoutSec} seconds.`);
    }
    const user = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (!user) {
        recordLoginFailure(email);
        throw ApiException.unauthorized('INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    if (user.status !== 'ACTIVE')
        throw ApiException.forbidden('USER_DEACTIVATED', 'Account is deactivated.');
    // Support both Spring $2a$ and Node $2b$ bcrypt hashes transparently
    const ok = await bcrypt.compare(password, String(user.passwordHash || ''));
    if (!ok) {
        recordLoginFailure(email);
        throw ApiException.unauthorized('INVALID_CREDENTIALS', 'Invalid email or password.');
    }
    clearLoginFailures(email);
    const memberships = await col(COLLECTIONS.memberships)
        .find({ userId: String(user._id), status: 'ACTIVE' })
        .toArray();
    if (memberships.length === 0) {
        throw ApiException.forbidden('NO_ACTIVE_MEMBERSHIP', 'User has no active tenant or platform membership.');
    }
    const primary = memberships.find((m) => !preferredRole || m.role === preferredRole) ?? memberships[0];
    if (primary.tenantId) {
        const tenant = await col(COLLECTIONS.tenants).findOne({ _id: primary.tenantId });
        if (tenant && (tenant.status === 'SUSPENDED' || tenant.status === 'CLOSED')) {
            throw ApiException.forbidden('TENANT_SUSPENDED', `Business account is currently ${String(tenant.status).toLowerCase()}.`);
        }
    }
    sendOk(res, await issueTokens(user, primary, memberships, deviceId), req);
}));
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
async function ensureHotelAdminOtpAccess(userId) {
    const adminMembership = await col(COLLECTIONS.memberships).findOne({
        userId,
        role: ROLES.HOTEL_ADMIN,
        status: 'ACTIVE',
    });
    if (!adminMembership) {
        throw ApiException.forbidden('OTP_ADMIN_ONLY', 'Email OTP and password reset are available only for Hotel Admin. Contact your Hotel Admin for login credentials.');
    }
}
async function verifyAndConsumeOtp(email, otp, purpose) {
    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
        throw ApiException.badRequest('INVALID_OTP', 'Please enter a valid 6-digit OTP.');
    }
    const record = await col(COLLECTIONS.emailOtps).findOne({ emailNormalized: email, purpose, used: false }, { sort: { createdAt: -1 } });
    if (!record) {
        throw ApiException.unauthorized('OTP_INVALID_OR_EXPIRED', 'Invalid or expired OTP. Please request a new one.');
    }
    if (new Date(record.expiresAt).getTime() < Date.now()) {
        await col(COLLECTIONS.emailOtps).updateOne({ _id: record._id }, { $set: { used: true } });
        throw ApiException.unauthorized('OTP_EXPIRED', 'OTP has expired. Please request a new one.');
    }
    const attempts = Number(record.attempts ?? 0);
    if (attempts >= OTP_MAX_ATTEMPTS) {
        await col(COLLECTIONS.emailOtps).updateOne({ _id: record._id }, { $set: { used: true } });
        throw ApiException.unauthorized('OTP_TOO_MANY_ATTEMPTS', 'Too many wrong attempts. Please request a new OTP.');
    }
    const submittedHash = sha256Base64Url(cleanOtp);
    const storedHash = String(record.otpHash || '');
    const match = submittedHash.length === storedHash.length &&
        crypto.timingSafeEqual(Buffer.from(submittedHash), Buffer.from(storedHash));
    if (!match) {
        const nextAttempts = attempts + 1;
        await col(COLLECTIONS.emailOtps).updateOne({ _id: record._id }, { $set: { attempts: nextAttempts, ...(nextAttempts >= OTP_MAX_ATTEMPTS ? { used: true } : {}) } });
        throw ApiException.unauthorized('OTP_MISMATCH', 'Incorrect OTP. Please try again.');
    }
    await col(COLLECTIONS.emailOtps).updateOne({ _id: record._id }, { $set: { used: true, usedAt: new Date() } });
}
// Request Email OTP (for Login or Password Reset)
authRouter.post('/auth/otp/request', asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const purposeRaw = String(req.body?.purpose ?? 'LOGIN').toUpperCase();
    const purpose = purposeRaw === 'RESET_PASSWORD' ? 'RESET_PASSWORD' : 'LOGIN';
    if (!email || !email.includes('@')) {
        throw ApiException.badRequest('EMAIL_INVALID', 'Please enter a valid email address.');
    }
    const user = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (!user) {
        throw ApiException.notFound('USER_NOT_FOUND', 'No account found with this email.');
    }
    if (user.status !== 'ACTIVE') {
        throw ApiException.forbidden('USER_DEACTIVATED', 'Account is deactivated.');
    }
    await ensureHotelAdminOtpAccess(String(user._id));
    const latest = await col(COLLECTIONS.emailOtps).findOne({ emailNormalized: email, purpose }, { sort: { createdAt: -1 } });
    if (latest) {
        const elapsed = Date.now() - new Date(latest.createdAt).getTime();
        if (elapsed < OTP_RESEND_COOLDOWN_MS) {
            const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
            res.setHeader('Retry-After', String(waitSec));
            throw new ApiException(429, 'OTP_COOLDOWN', `Please wait ${waitSec}s before requesting another OTP.`);
        }
    }
    const otp = String(crypto.randomInt(100000, 1000000));
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
    await col(COLLECTIONS.emailOtps).updateMany({ emailNormalized: email, purpose, used: false }, { $set: { used: true } });
    await col(COLLECTIONS.emailOtps).insertOne({
        _id: newId(),
        emailNormalized: email,
        purpose,
        otpHash: sha256Base64Url(otp),
        attempts: 0,
        used: false,
        expiresAt,
        createdAt: now,
    });
    const delivery = await sendOtpEmail({
        to: email,
        otp,
        purpose,
        recipientName: user.fullName || undefined,
    });
    sendOk(res, { sent: true, delivery: delivery.delivery, expiresInSeconds: 600 }, req);
}));
// Verify OTP & Sign In
authRouter.post('/auth/otp/login', asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const otp = String(req.body?.otp ?? '').trim();
    const deviceId = req.body?.deviceId ? String(req.body.deviceId) : 'web-browser';
    const preferredRole = req.body?.preferredRole ? String(req.body.preferredRole) : null;
    if (!email || !otp) {
        throw ApiException.badRequest('MISSING_FIELDS', 'Email and OTP are required.');
    }
    const user = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (!user) {
        throw ApiException.unauthorized('INVALID_CREDENTIALS', 'Invalid email or OTP.');
    }
    if (user.status !== 'ACTIVE') {
        throw ApiException.forbidden('USER_DEACTIVATED', 'Account is deactivated.');
    }
    await ensureHotelAdminOtpAccess(String(user._id));
    await verifyAndConsumeOtp(email, otp, 'LOGIN');
    clearLoginFailures(email);
    const memberships = await col(COLLECTIONS.memberships)
        .find({ userId: String(user._id), status: 'ACTIVE' })
        .toArray();
    if (memberships.length === 0) {
        throw ApiException.forbidden('NO_ACTIVE_MEMBERSHIP', 'User has no active membership.');
    }
    const primary = memberships.find((m) => !preferredRole || m.role === preferredRole) ?? memberships[0];
    if (primary.tenantId) {
        const tenant = await col(COLLECTIONS.tenants).findOne({ _id: primary.tenantId });
        if (tenant && (tenant.status === 'SUSPENDED' || tenant.status === 'CLOSED')) {
            throw ApiException.forbidden('TENANT_SUSPENDED', `Business account is currently ${String(tenant.status).toLowerCase()}.`);
        }
    }
    sendOk(res, await issueTokens(user, primary, memberships, deviceId), req);
}));
// Reset Password with Email OTP
authRouter.post('/auth/password/reset-otp', asyncHandler(async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const otp = String(req.body?.otp ?? '').trim();
    const newPassword = String(req.body?.newPassword ?? '');
    if (!email || !otp) {
        throw ApiException.badRequest('MISSING_FIELDS', 'Email and OTP are required.');
    }
    if (newPassword.length < 6) {
        throw ApiException.badRequest('WEAK_PASSWORD', 'New password must be at least 6 characters.');
    }
    const user = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (!user) {
        throw ApiException.notFound('USER_NOT_FOUND', 'No account found with this email.');
    }
    if (user.status !== 'ACTIVE') {
        throw ApiException.forbidden('USER_DEACTIVATED', 'Account is deactivated.');
    }
    await ensureHotelAdminOtpAccess(String(user._id));
    await verifyAndConsumeOtp(email, otp, 'RESET_PASSWORD');
    clearLoginFailures(email);
    await col(COLLECTIONS.users).updateOne({ _id: user._id }, { $set: { passwordHash: await bcrypt.hash(newPassword, 10), updatedAt: nowIso() } });
    await col(COLLECTIONS.sessions).updateMany({ userId: String(user._id) }, { $set: { revoked: true } });
    sendOk(res, { reset: true }, req);
}));
// Refresh
authRouter.post('/auth/refresh', asyncHandler(async (req, res) => {
    const refreshToken = String(req.body?.refreshToken ?? '').trim();
    if (!refreshToken)
        throw ApiException.unauthorized('INVALID_REFRESH_TOKEN', 'Refresh token missing.');
    const hash = sha256Base64Url(refreshToken);
    const session = await col(COLLECTIONS.sessions).findOne({ tokenHash: hash });
    if (!session)
        throw ApiException.unauthorized('INVALID_REFRESH_TOKEN', 'Session not found.');
    const expMs = new Date(session.expiresAt).getTime();
    if (session.revoked || expMs < Date.now()) {
        throw ApiException.unauthorized('SESSION_EXPIRED', 'Refresh session expired or revoked.');
    }
    await col(COLLECTIONS.sessions).updateOne({ _id: session._id }, { $set: { revoked: true } });
    const user = await col(COLLECTIONS.users).findOne({ _id: session.userId });
    if (!user)
        throw ApiException.unauthorized('USER_NOT_FOUND', 'User not found.');
    const memberships = await col(COLLECTIONS.memberships)
        .find({ userId: String(user._id), status: 'ACTIVE' })
        .toArray();
    if (memberships.length === 0) {
        throw ApiException.forbidden('NO_ACTIVE_MEMBERSHIP', 'No active membership.');
    }
    const selected = memberships.find((m) => String(m._id) === String(session.membershipId)) ?? memberships[0];
    sendOk(res, await issueTokens(user, selected, memberships, session.deviceId), req);
}));
// Logout
authRouter.post('/auth/logout', asyncHandler(async (req, res) => {
    const principal = optionalPrincipal(req);
    const refreshToken = String(req.body?.refreshToken ?? '').trim();
    if (refreshToken) {
        await col(COLLECTIONS.sessions).updateOne({ tokenHash: sha256Base64Url(refreshToken) }, { $set: { revoked: true } });
    }
    else if (principal) {
        await col(COLLECTIONS.sessions).updateMany({ userId: principal.userId }, { $set: { revoked: true } });
    }
    sendOk(res, { loggedOut: true }, req);
}));
// MFA verify
authRouter.post('/auth/mfa/verify', asyncHandler(async (req, res) => {
    const code = String(req.body?.code ?? '');
    if (!/^\d{6}$/.test(code)) {
        throw ApiException.badRequest('INVALID_MFA_CODE', 'Provide a valid 6-digit verification code.');
    }
    sendOk(res, { verified: true, verifiedAt: nowIso() }, req);
}));
// Customer self-registration
authRouter.post('/auth/customer-register', asyncHandler(async (req, res) => {
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const phone = String(req.body?.phone ?? '').trim();
    const password = String(req.body?.password ?? '');
    const marketingOptIn = Boolean(req.body?.marketingOptIn);
    if (!fullName || !email || password.length < 6) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Name, email, and password (min 6 chars) are required.');
    }
    const existing = await col(COLLECTIONS.users).findOne({ emailNormalized: email });
    if (existing)
        throw ApiException.conflict('EMAIL_EXISTS', 'An account with this email already exists.');
    const now = nowIso();
    const userId = newId();
    const passwordHash = await bcrypt.hash(password, 10);
    const user = {
        _id: userId,
        emailNormalized: email,
        fullName,
        phone,
        passwordHash,
        status: 'ACTIVE',
        platformUser: false,
        mfaEnabled: false,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.users).insertOne(user);
    let tenantId = req.body?.tenantId ? String(req.body.tenantId).trim() : null;
    if (!tenantId) {
        const firstActive = await col(COLLECTIONS.tenants).findOne({ status: 'ACTIVE' });
        tenantId = firstActive ? String(firstActive._id) : null;
    }
    const membership = {
        _id: newId(),
        userId,
        tenantId,
        branchIds: [],
        defaultBranchId: null,
        role: ROLES.CUSTOMER,
        permissions: defaultPermissionsForRole(ROLES.CUSTOMER),
        maxDiscountPercent: 0,
        maxRefundMinor: 0,
        status: 'ACTIVE',
        onDuty: false,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.memberships).insertOne(membership);
    if (tenantId) {
        await col(COLLECTIONS.customers).insertOne({
            _id: newId(),
            tenantId,
            userId,
            fullName,
            email,
            phone,
            marketingOptIn,
            loyaltyPoints: 0,
            visitCount: 0,
            lifetimeSpendMinor: 0,
            createdAt: now,
            updatedAt: now,
        });
    }
    await recordAudit(null, tenantId, null, 'CUSTOMER_REGISTERED', 'UserAccount', userId, 'Self registration', null, email);
    sendOk(res, await issueTokens(user, membership, [membership], 'customer-web'), req);
}));
// Me
authRouter.get('/auth/me', asyncHandler(async (req, res) => {
    const principal = currentPrincipal(req);
    const user = await col(COLLECTIONS.users).findOne({ _id: principal.userId });
    if (!user)
        throw ApiException.notFound('USER_NOT_FOUND', 'User not found.');
    const memberships = await col(COLLECTIONS.memberships)
        .find({ userId: principal.userId, status: 'ACTIVE' })
        .toArray();
    sendOk(res, await toUserProfileDto(user, principal.membershipId, principal.branchId, memberships), req);
}));
// Memberships
authRouter.get('/auth/memberships', asyncHandler(async (req, res) => {
    const principal = currentPrincipal(req);
    const list = await col(COLLECTIONS.memberships).find({ userId: principal.userId }).toArray();
    sendOk(res, await Promise.all(list.map(toMembershipDto)), req);
}));
// Change Password
authRouter.post('/auth/change-password', asyncHandler(async (req, res) => {
    const principal = currentPrincipal(req);
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '').trim();
    if (!currentPassword || newPassword.length < 6) {
        throw ApiException.badRequest('INVALID_PASSWORD', 'New password must be at least 6 characters.');
    }
    const user = await col(COLLECTIONS.users).findOne({ _id: principal.userId });
    if (!user)
        throw ApiException.notFound('USER_NOT_FOUND', 'User not found.');
    const ok = await bcrypt.compare(currentPassword, String(user.passwordHash || ''));
    if (!ok)
        throw ApiException.unauthorized('INVALID_CREDENTIALS', 'Current password is incorrect.');
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await col(COLLECTIONS.users).updateOne({ _id: user._id }, { $set: { passwordHash, updatedAt: nowIso() } });
    await col(COLLECTIONS.sessions).updateMany({ userId: user._id }, { $set: { revoked: true } });
    await recordAudit(principal, principal.tenantId, principal.branchId, 'PASSWORD_CHANGED', 'UserAccount', String(user._id), 'Self-service password change', null, user.emailNormalized);
    sendOk(res, { changed: true }, req);
}));
export { crypto, toDto };
//# sourceMappingURL=authRoutes.js.map