import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk, sendPaged } from '../common/response.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { defaultPermissionsForRole, PLATFORM_ROLES, ROLES } from '../security/permissions.js';
import { requirePlatformPermission } from '../security/tenantGuard.js';
import { recordAudit } from '../services/auditService.js';
import { publicCache } from '../services/cacheService.js';
export const platformRouter = Router();
platformRouter.get('/overview', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    const [tenants, branches, plans, subs, invoices, tickets] = await Promise.all([
        col(COLLECTIONS.tenants).find({}).toArray(),
        col(COLLECTIONS.branches).find({}).toArray(),
        col(COLLECTIONS.subscriptionPlans).find({}).toArray(),
        col(COLLECTIONS.subscriptions).find({}).toArray(),
        col(COLLECTIONS.platformInvoices).find({}).toArray(),
        col(COLLECTIONS.supportTickets).find({ status: { $ne: 'RESOLVED' } }).toArray(),
    ]);
    const mrrMinor = subs
        .filter((s) => s.status === 'ACTIVE' || s.status === 'TRIAL')
        .reduce((sum, s) => sum + Number(s.amountMinor ?? 0), 0);
    sendOk(res, {
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'ACTIVE').length,
        trialTenants: tenants.filter((t) => t.status === 'TRIAL').length,
        suspendedTenants: tenants.filter((t) => t.status === 'SUSPENDED').length,
        totalBranches: branches.length,
        totalPlans: plans.length,
        openTicketsCount: tickets.length,
        mrrMinor,
        totalInvoicedMinor: invoices.reduce((s, i) => s + Number(i.amountMinor ?? 0), 0),
        currency: 'INR',
    }, req);
}));
platformRouter.get('/tenants', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.tenants.read');
    const filter = {};
    if (req.query.status)
        filter.status = String(req.query.status);
    if (req.query.category)
        filter.category = String(req.query.category);
    if (req.query.region)
        filter.region = String(req.query.region);
    const [tenants, plans] = await Promise.all([
        col(COLLECTIONS.tenants).find(filter).sort({ createdAt: -1 }).toArray(),
        col(COLLECTIONS.subscriptionPlans).find({}).toArray(),
    ]);
    const planMap = new Map(plans.map((p) => [String(p._id), p.name]));
    const dtos = tenants.map((t) => ({
        ...toDto(t),
        planName: planMap.get(t.planId) || t.planId || '',
    }));
    sendPaged(res, dtos, null, false, dtos.length, req);
}));
platformRouter.post('/tenants', asyncHandler(async (req, res) => {
    const actor = requirePlatformPermission(req, 'platform.tenants.create');
    const name = String(req.body?.name ?? '').trim();
    const slugRaw = String(req.body?.slug ?? '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const ownerName = String(req.body?.ownerName ?? '').trim();
    const ownerEmail = String(req.body?.ownerEmail ?? '').trim().toLowerCase();
    const ownerPassword = String(req.body?.ownerPassword ?? '').trim();
    const planId = String(req.body?.planId ?? '');
    if (!name)
        throw ApiException.badRequest('NAME_REQUIRED', 'Business name is required.');
    if (!slugRaw)
        throw ApiException.badRequest('SLUG_REQUIRED', 'Business slug is required.');
    if (!ownerName)
        throw ApiException.badRequest('OWNER_NAME_REQUIRED', 'Owner name is required.');
    if (!ownerEmail)
        throw ApiException.badRequest('OWNER_EMAIL_REQUIRED', 'Owner email is required.');
    if (ownerPassword.length < 6) {
        throw ApiException.badRequest('WEAK_PASSWORD', 'Owner password is required and must be at least 6 characters.');
    }
    if (await col(COLLECTIONS.tenants).findOne({ slug: slugRaw })) {
        throw ApiException.conflict('TENANT_SLUG_EXISTS', 'Tenant slug already exists.');
    }
    if (await col(COLLECTIONS.users).findOne({ emailNormalized: ownerEmail })) {
        throw ApiException.conflict('EMAIL_IN_USE', 'Owner email is already registered to another account.');
    }
    const plan = await col(COLLECTIONS.subscriptionPlans).findOne({ _id: planId });
    if (!plan)
        throw ApiException.badRequest('PLAN_NOT_FOUND', 'Invalid subscription plan.');
    const now = nowIso();
    const tenantId = newId();
    const branchId = newId();
    const userId = newId();
    const membershipId = newId();
    const tenant = {
        _id: tenantId,
        name,
        slug: slugRaw,
        category: req.body?.category || 'RESTAURANT',
        region: req.body?.region || 'IN-SOUTH',
        status: Number(plan.trialDays ?? 0) > 0 ? 'TRIAL' : 'ACTIVE',
        ownerEmail,
        ownerName,
        planId: String(plan._id),
        branchCount: 1,
        deviceCount: 0,
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.tenants).insertOne(tenant);
    await col(COLLECTIONS.hotels).insertOne({
        _id: newId(),
        tenantId,
        businessName: name,
        legalName: `${name} Pvt Ltd`,
        receiptHeader: name,
        receiptFooter: 'Thank you for dining with us!',
        currency: 'INR',
        createdAt: now,
        updatedAt: now,
    });
    await col(COLLECTIONS.branches).insertOne({
        _id: branchId,
        tenantId,
        code: `${slugRaw.slice(0, 4).toUpperCase()}-01`,
        name: req.body?.initialBranchName?.trim() || `${name} Main`,
        address: req.body?.initialBranchAddress?.trim() || 'Main Street',
        phone: '+91-90000-00000',
        businessHours: '09:00 - 23:00',
        status: 'OPEN',
        taxRateBps: 500,
        serviceChargeBps: 0,
        onlineOrderingEnabled: true,
        deliveryEnabled: true,
        pickupEnabled: true,
        kitchenStations: ['HOT_KITCHEN', 'COLD_BAR'],
        createdAt: now,
        updatedAt: now,
    });
    await col(COLLECTIONS.users).insertOne({
        _id: userId,
        emailNormalized: ownerEmail,
        fullName: ownerName,
        passwordHash: await bcrypt.hash(ownerPassword, 10),
        status: 'ACTIVE',
        platformUser: false,
        mfaEnabled: false,
        createdAt: now,
        updatedAt: now,
    });
    await col(COLLECTIONS.memberships).insertOne({
        _id: membershipId,
        userId,
        tenantId,
        branchIds: [branchId],
        defaultBranchId: branchId,
        role: ROLES.HOTEL_ADMIN,
        permissions: defaultPermissionsForRole(ROLES.HOTEL_ADMIN),
        maxDiscountPercent: 100,
        maxRefundMinor: 10_000_000,
        status: 'ACTIVE',
        onDuty: false,
        createdAt: now,
        updatedAt: now,
    });
    const periodDays = Number(plan.trialDays ?? 0) > 0 ? Number(plan.trialDays) : 30;
    await col(COLLECTIONS.subscriptions).insertOne({
        _id: newId(),
        tenantId,
        planId: String(plan._id),
        status: Number(plan.trialDays ?? 0) > 0 ? 'TRIAL' : 'ACTIVE',
        billingInterval: 'MONTHLY',
        currentPeriodStart: now,
        currentPeriodEnd: new Date(Date.now() + periodDays * 86400_000).toISOString(),
        amountMinor: Number(plan.monthlyPriceMinor ?? 0),
        currency: plan.currency || 'INR',
        createdAt: now,
    });
    await recordAudit(actor, tenantId, null, 'TENANT_CREATED', 'Tenant', tenantId, 'Tenant onboarding', null, name);
    publicCache.invalidatePrefix('public:');
    sendOk(res, { ...toDto(tenant), branchId, ownerUserId: userId }, req);
}));
platformRouter.get('/tenants/:tenantId', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.tenants.read');
    const tenant = await col(COLLECTIONS.tenants).findOne({ _id: req.params.tenantId });
    if (!tenant)
        throw ApiException.notFound('TENANT_NOT_FOUND', 'Tenant not found.');
    const branches = await col(COLLECTIONS.branches).find({ tenantId: String(tenant._id) }).toArray();
    sendOk(res, { ...toDto(tenant), branches: toDtoList(branches) }, req);
}));
platformRouter.post('/tenants/:tenantId/suspend', asyncHandler(async (req, res) => {
    const actor = requirePlatformPermission(req, 'platform.tenants.suspend');
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason)
        throw ApiException.badRequest('REASON_REQUIRED', 'Mandatory suspension reason is required.');
    const tenant = await col(COLLECTIONS.tenants).findOne({ _id: req.params.tenantId });
    if (!tenant)
        throw ApiException.notFound('TENANT_NOT_FOUND', 'Tenant not found.');
    await col(COLLECTIONS.tenants).updateOne({ _id: tenant._id }, { $set: { status: 'SUSPENDED', suspensionReason: reason, updatedAt: nowIso() } });
    await recordAudit(actor, String(tenant._id), null, 'TENANT_SUSPENDED', 'Tenant', String(tenant._id), reason);
    publicCache.invalidatePrefix('public:');
    sendOk(res, toDto(await col(COLLECTIONS.tenants).findOne({ _id: tenant._id })), req);
}));
platformRouter.post('/tenants/:tenantId/reactivate', asyncHandler(async (req, res) => {
    const actor = requirePlatformPermission(req, 'platform.tenants.suspend');
    const tenant = await col(COLLECTIONS.tenants).findOne({ _id: req.params.tenantId });
    if (!tenant)
        throw ApiException.notFound('TENANT_NOT_FOUND', 'Tenant not found.');
    await col(COLLECTIONS.tenants).updateOne({ _id: tenant._id }, { $set: { status: 'ACTIVE', suspensionReason: null, updatedAt: nowIso() } });
    await recordAudit(actor, String(tenant._id), null, 'TENANT_REACTIVATED', 'Tenant', String(tenant._id), req.body?.reason || 'Reactivated');
    publicCache.invalidatePrefix('public:');
    sendOk(res, toDto(await col(COLLECTIONS.tenants).findOne({ _id: tenant._id })), req);
}));
platformRouter.post('/tenants/:tenantId/reset-owner-password', asyncHandler(async (req, res) => {
    const actor = requirePlatformPermission(req, 'platform.settings.manage');
    const newPassword = String(req.body?.newPassword ?? '').trim();
    if (newPassword.length < 6)
        throw ApiException.badRequest('INVALID_PASSWORD', 'New password must be at least 6 characters.');
    const tenant = await col(COLLECTIONS.tenants).findOne({ _id: req.params.tenantId });
    if (!tenant)
        throw ApiException.notFound('TENANT_NOT_FOUND', 'Tenant not found.');
    const owner = await col(COLLECTIONS.users).findOne({ emailNormalized: String(tenant.ownerEmail).toLowerCase() });
    if (!owner)
        throw ApiException.notFound('OWNER_NOT_FOUND', 'Owner user not found.');
    await col(COLLECTIONS.users).updateOne({ _id: owner._id }, { $set: { passwordHash: await bcrypt.hash(newPassword, 10), updatedAt: nowIso() } });
    await col(COLLECTIONS.sessions).updateMany({ userId: owner._id }, { $set: { revoked: true } });
    await recordAudit(actor, String(tenant._id), null, 'OWNER_PASSWORD_RESET', 'UserAccount', String(owner._id), 'Platform admin reset');
    sendOk(res, { reset: true, email: owner.emailNormalized }, req);
}));
// Plans & Subscriptions
platformRouter.get('/plans', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    const list = await col(COLLECTIONS.subscriptionPlans).find({}).toArray();
    sendOk(res, toDtoList(list), req);
}));
platformRouter.post('/plans', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.plans.manage');
    const doc = { ...req.body, _id: newId(), currency: req.body?.currency || 'INR', createdAt: nowIso() };
    delete doc.id;
    await col(COLLECTIONS.subscriptionPlans).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
platformRouter.patch('/plans/:planId', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.plans.manage');
    const patch = { ...req.body, updatedAt: nowIso() };
    delete patch._id;
    delete patch.id;
    await col(COLLECTIONS.subscriptionPlans).updateOne({ _id: req.params.planId }, { $set: patch });
    sendOk(res, toDto(await col(COLLECTIONS.subscriptionPlans).findOne({ _id: req.params.planId })), req);
}));
platformRouter.get('/subscriptions', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.subscriptions.read');
    const list = await col(COLLECTIONS.subscriptions).find({}).toArray();
    sendOk(res, toDtoList(list), req);
}));
platformRouter.post('/tenants/:tenantId/plan', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.plans.manage');
    const plan = await col(COLLECTIONS.subscriptionPlans).findOne({ _id: String(req.body?.planId ?? '') });
    if (!plan)
        throw ApiException.badRequest('PLAN_NOT_FOUND', 'Plan not found.');
    await col(COLLECTIONS.tenants).updateOne({ _id: req.params.tenantId }, { $set: { planId: String(plan._id) } });
    const existing = await col(COLLECTIONS.subscriptions).findOne({ tenantId: req.params.tenantId });
    if (existing) {
        await col(COLLECTIONS.subscriptions).updateOne({ _id: existing._id }, { $set: { planId: String(plan._id), billingInterval: req.body?.billingInterval || 'MONTHLY', amountMinor: plan.monthlyPriceMinor } });
        sendOk(res, toDto(await col(COLLECTIONS.subscriptions).findOne({ _id: existing._id })), req);
    }
    else {
        const doc = {
            _id: newId(),
            tenantId: req.params.tenantId,
            planId: String(plan._id),
            status: 'ACTIVE',
            billingInterval: req.body?.billingInterval || 'MONTHLY',
            amountMinor: plan.monthlyPriceMinor,
            currency: plan.currency || 'INR',
            createdAt: nowIso(),
        };
        await col(COLLECTIONS.subscriptions).insertOne(doc);
        sendOk(res, toDto(doc), req);
    }
}));
platformRouter.get('/invoices', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.subscriptions.read');
    const list = await col(COLLECTIONS.platformInvoices).find({}).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
platformRouter.get('/users', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    const users = await col(COLLECTIONS.users).find({ platformUser: true }).toArray();
    const out = [];
    for (const u of users) {
        const m = await col(COLLECTIONS.memberships).findOne({ userId: String(u._id) });
        out.push({
            id: String(u._id),
            email: u.emailNormalized,
            fullName: u.fullName,
            role: m?.role ?? ROLES.PLATFORM_OWNER,
            status: u.status,
            mfaEnabled: Boolean(u.mfaEnabled),
        });
    }
    sendOk(res, out, req);
}));
platformRouter.post('/users', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.settings.manage');
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const fullName = String(req.body?.fullName ?? '').trim();
    const role = String(req.body?.role ?? ROLES.PLATFORM_SUPPORT);
    const rawPassword = String(req.body?.password ?? '').trim();
    if (!PLATFORM_ROLES.includes(role))
        throw ApiException.badRequest('INVALID_ROLE', 'Invalid platform role.');
    if (rawPassword.length < 6)
        throw ApiException.badRequest('WEAK_PASSWORD', 'Password must be at least 6 characters.');
    if (await col(COLLECTIONS.users).findOne({ emailNormalized: email })) {
        throw ApiException.conflict('EMAIL_EXISTS', 'Email already registered.');
    }
    const now = nowIso();
    const userId = newId();
    await col(COLLECTIONS.users).insertOne({
        _id: userId,
        emailNormalized: email,
        fullName,
        passwordHash: await bcrypt.hash(rawPassword, 10),
        status: 'ACTIVE',
        platformUser: true,
        mfaEnabled: false,
        createdAt: now,
        updatedAt: now,
    });
    await col(COLLECTIONS.memberships).insertOne({
        _id: newId(),
        userId,
        tenantId: null,
        branchIds: [],
        role,
        permissions: defaultPermissionsForRole(role),
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
    });
    sendOk(res, { id: userId, email, fullName, role, status: 'ACTIVE' }, req);
}));
// Feature flags, Support Tickets, Announcements, Audit, Health
platformRouter.get('/feature-flags', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    sendOk(res, toDtoList(await col(COLLECTIONS.featureFlags).find({}).toArray()), req);
}));
platformRouter.patch('/feature-flags/:flagId', asyncHandler(async (req, res) => {
    const actor = requirePlatformPermission(req, 'platform.feature_flags.manage');
    const patch = { ...req.body, updatedAt: nowIso() };
    delete patch._id;
    delete patch.id;
    await col(COLLECTIONS.featureFlags).updateOne({ _id: req.params.flagId }, { $set: patch });
    await recordAudit(actor, null, null, 'FLAG_UPDATED', 'FeatureFlag', String(req.params.flagId), req.query.reason ? String(req.query.reason) : null);
    sendOk(res, toDto(await col(COLLECTIONS.featureFlags).findOne({ _id: req.params.flagId })), req);
}));
platformRouter.get('/support-tickets', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.support.manage');
    sendOk(res, toDtoList(await col(COLLECTIONS.supportTickets).find({}).sort({ createdAt: -1 }).toArray()), req);
}));
platformRouter.post('/support-tickets', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.support.manage');
    const doc = { ...req.body, _id: newId(), status: req.body?.status || 'OPEN', createdAt: nowIso(), updatedAt: nowIso() };
    delete doc.id;
    await col(COLLECTIONS.supportTickets).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
platformRouter.patch('/support-tickets/:ticketId', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.support.manage');
    const patch = { updatedAt: nowIso() };
    if (req.body?.status !== undefined)
        patch.status = req.body.status;
    if (req.body?.assignedTo !== undefined)
        patch.assignedTo = req.body.assignedTo;
    if (req.body?.grantConsent !== undefined)
        patch.consentGranted = Boolean(req.body.grantConsent);
    await col(COLLECTIONS.supportTickets).updateOne({ _id: req.params.ticketId }, { $set: patch });
    sendOk(res, toDto(await col(COLLECTIONS.supportTickets).findOne({ _id: req.params.ticketId })), req);
}));
platformRouter.get('/announcements', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    sendOk(res, toDtoList(await col(COLLECTIONS.announcements).find({}).sort({ createdAt: -1 }).toArray()), req);
}));
platformRouter.post('/announcements', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.settings.manage');
    const doc = { ...req.body, _id: newId(), publishedAt: nowIso(), createdAt: nowIso() };
    delete doc.id;
    await col(COLLECTIONS.announcements).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
platformRouter.get('/audit-logs', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.audit.read');
    sendOk(res, toDtoList(await col(COLLECTIONS.auditLogs).find({}).sort({ createdAt: -1 }).limit(200).toArray()), req);
}));
platformRouter.get('/health', asyncHandler(async (req, res) => {
    requirePlatformPermission(req, 'platform.dashboard.read');
    const [outboxPending, cursor] = await Promise.all([
        col(COLLECTIONS.outboxEvents).countDocuments({ syncStatus: 'PENDING' }),
        col(COLLECTIONS.syncCursors).findOne({ _id: 'edge-cloud-cursor' }),
    ]);
    sendOk(res, {
        status: 'UP',
        runtime: `Node.js ${process.version}`,
        memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        uptimeSeconds: Math.floor(process.uptime()),
        outboxPending,
        syncCursorPosition: Number(cursor?.cursorPosition ?? 0),
        timestamp: nowIso(),
    }, req);
}));
//# sourceMappingURL=platformRoutes.js.map