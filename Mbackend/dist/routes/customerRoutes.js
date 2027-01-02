import { Router } from 'express';
import { col, COLLECTIONS, toDto, toDtoList } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { applyPercent, newId, nowIso } from '../common/moneyMath.js';
import { resolveTableSectionName } from '../common/tableDisplay.js';
import { assertNoReservationOverlap, buildReservationDoc, isReservationImminent, isReservationUpcoming, toReservationSummaryDto, } from '../common/reservations.js';
import { requireTenantPermission } from '../security/tenantGuard.js';
import { buildOrderItemSnapshot, calculateTotals } from '../services/pricingEngine.js';
import { nextSequence } from '../services/sequenceService.js';
import { recordAndBroadcast } from '../services/outboxService.js';
import { publicCache } from '../services/cacheService.js';
export const customerRouter = Router();
customerRouter.get('/public/app-config', (_req, res) => {
    sendOk(res, {
        customerPortalUrl: env.customerPortalUrl,
    });
});
customerRouter.get('/public/panel-config/customer', (_req, res) => {
    sendOk(res, {
        panelId: env.customerPanel.panelId,
        panelName: env.customerPanel.panelName,
        wsUrl: env.customerPanel.wsUrl,
        customerPortalUrl: env.customerPortalUrl,
        allowedRoles: env.customerPanel.allowedRoles,
        tokenStorage: env.customerPanel.tokenStorage,
        idleTimeoutMinutes: env.customerPanel.idleTimeoutMinutes,
        panelSalt: env.customerPanel.panelSalt,
        enableDemoLogin: env.customerPanel.enableDemoLogin,
    });
});
function buildWebsiteConfig(hotel, branch, businessName) {
    const rawWebsite = (hotel?.website && typeof hotel.website === 'object') ? hotel.website : {};
    return {
        templateStyle: ['forest', 'classic', 'bistro', 'dark'].includes(String(rawWebsite.templateStyle))
            ? String(rawWebsite.templateStyle)
            : 'forest',
        primaryBgColor: String(rawWebsite.primaryBgColor || ''),
        surfaceBgColor: String(rawWebsite.surfaceBgColor || ''),
        accentColor: String(rawWebsite.accentColor || ''),
        textColor: String(rawWebsite.textColor || ''),
        headline: String(rawWebsite.headline || businessName),
        tagline: String(rawWebsite.tagline || hotel?.receiptHeader || ''),
        aboutText: String(rawWebsite.aboutText || ''),
        logoImageUrl: String(rawWebsite.logoImageUrl || ''),
        heroImageUrl: String(rawWebsite.heroImageUrl || ''),
        experienceTitle: String(rawWebsite.experienceTitle || 'More Than Just a Meal'),
        experienceText: String(rawWebsite.experienceText || rawWebsite.aboutText || ''),
        experienceImageUrl: String(rawWebsite.experienceImageUrl || ''),
        experienceSecondaryImageUrl: String(rawWebsite.experienceSecondaryImageUrl || ''),
        galleryImageUrls: Array.isArray(rawWebsite.galleryImageUrls)
            ? rawWebsite.galleryImageUrls.map((u) => String(u ?? '').trim()).filter(Boolean)
            : [],
        ctaLabel: String(rawWebsite.ctaLabel || 'Explore Menu'),
        badgeText: String(rawWebsite.badgeText || ''),
        highlights: String(rawWebsite.highlights || ''),
        address: String(rawWebsite.address || branch?.address || ''),
        phone: String(rawWebsite.phone || branch?.phone || ''),
        email: String(rawWebsite.email || ''),
        businessHours: String(rawWebsite.businessHours || branch?.businessHours || '09:00 - 23:00'),
        showPopularMenu: rawWebsite.showPopularMenu !== false,
    };
}
customerRouter.get('/public/restaurants', asyncHandler(async (req, res) => {
    const cached = publicCache.get('public:restaurants');
    if (cached) {
        sendOk(res, cached, req);
        return;
    }
    const tenants = await col(COLLECTIONS.tenants).find({ status: { $in: ['ACTIVE', 'TRIAL'] } }).toArray();
    const result = [];
    for (const t of tenants) {
        const [branches, hotel] = await Promise.all([
            col(COLLECTIONS.branches).find({ tenantId: String(t._id), status: { $in: ['OPEN', 'ACTIVE'] } }).toArray(),
            col(COLLECTIONS.hotels).findOne({ tenantId: String(t._id) }),
        ]);
        const businessName = String(hotel?.businessName || t.name || 'Restaurant').trim();
        for (const b of branches) {
            const website = buildWebsiteConfig(hotel, b, businessName);
            result.push({
                tenantId: String(t._id),
                tenantName: businessName,
                slug: t.slug,
                branchId: String(b._id),
                branchName: b.name,
                address: website.address,
                businessHours: website.businessHours,
                phone: website.phone,
                currency: hotel?.currency || 'INR',
                deliveryEnabled: b.deliveryEnabled !== false,
                pickupEnabled: b.pickupEnabled !== false,
                website,
            });
        }
    }
    publicCache.set('public:restaurants', result, 30_000);
    sendOk(res, result, req);
}));
customerRouter.get('/public/website', asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const slugParam = String(req.query.slug ?? '').trim();
    const cacheKey = `public:website:${slugParam || 'default'}`;
    const cached = publicCache.get(cacheKey);
    if (cached) {
        sendOk(res, cached, req);
        return;
    }
    let tenant = slugParam
        ? await col(COLLECTIONS.tenants).findOne({ slug: slugParam, status: { $in: ['ACTIVE', 'TRIAL'] } })
        : null;
    if (!tenant && !slugParam) {
        const activeTenants = await col(COLLECTIONS.tenants)
            .find({ status: { $in: ['ACTIVE', 'TRIAL'] } })
            .toArray();
        const activeById = new Map(activeTenants.map((t) => [String(t._id), t]));
        const latestHotel = await col(COLLECTIONS.hotels)
            .find({ tenantId: { $in: Array.from(activeById.keys()) } })
            .sort({ updatedAt: -1 })
            .limit(1)
            .next();
        tenant = (latestHotel ? activeById.get(String(latestHotel.tenantId)) : undefined) ?? activeTenants[0] ?? null;
    }
    if (!tenant) {
        throw ApiException.notFound('RESTAURANT_NOT_FOUND', 'No active hotel website is available.');
    }
    const tenantId = String(tenant._id);
    const [hotel, branches, categories, items] = await Promise.all([
        col(COLLECTIONS.hotels).findOne({ tenantId }),
        col(COLLECTIONS.branches).find({ tenantId, status: { $in: ['OPEN', 'ACTIVE'] } }).toArray(),
        col(COLLECTIONS.menuCategories).find({ tenantId, active: { $ne: false } }).sort({ sortOrder: 1 }).toArray(),
        col(COLLECTIONS.menuItems).find({ tenantId }).toArray(),
    ]);
    const primaryBranch = branches[0] ?? null;
    const businessName = String(hotel?.businessName || tenant.name || 'Restaurant').trim();
    const website = buildWebsiteConfig(hotel, primaryBranch, businessName);
    const categoryDtos = toDtoList(categories);
    const categoryNameMap = new Map(categoryDtos.map((c) => [String(c.id), String(c.name || '')]));
    const itemDtos = toDtoList(items).map((item) => ({
        ...item,
        categoryName: item.categoryName || categoryNameMap.get(String(item.categoryId)) || '',
    }));
    const payload = {
        tenantId,
        tenantName: businessName,
        slug: tenant.slug,
        branchId: primaryBranch ? String(primaryBranch._id) : '',
        branchName: primaryBranch?.name ?? '',
        address: website.address,
        businessHours: website.businessHours,
        phone: website.phone,
        currency: hotel?.currency || 'INR',
        deliveryEnabled: primaryBranch?.deliveryEnabled !== false,
        pickupEnabled: primaryBranch?.pickupEnabled !== false,
        website,
        branches: branches.map((b) => ({
            tenantId,
            tenantName: businessName,
            slug: tenant.slug,
            branchId: String(b._id),
            branchName: b.name,
            address: b.address || website.address,
            businessHours: b.businessHours || website.businessHours,
            phone: b.phone || website.phone,
            currency: hotel?.currency || 'INR',
            deliveryEnabled: b.deliveryEnabled !== false,
            pickupEnabled: b.pickupEnabled !== false,
            website,
        })),
        categories: categoryDtos,
        items: itemDtos,
    };
    publicCache.set(cacheKey, payload, 20_000);
    sendOk(res, payload, req);
}));
customerRouter.get('/public/restaurants/:slug/menu', asyncHandler(async (req, res) => {
    const slug = String(req.params.slug);
    const cacheKey = `public:menu:${slug}`;
    const cached = publicCache.get(cacheKey);
    if (cached) {
        sendOk(res, cached, req);
        return;
    }
    const tenant = await col(COLLECTIONS.tenants).findOne({ slug });
    if (!tenant || tenant.status === 'SUSPENDED') {
        throw ApiException.notFound('RESTAURANT_NOT_FOUND', 'Restaurant not found or unavailable.');
    }
    const [categories, items] = await Promise.all([
        col(COLLECTIONS.menuCategories).find({ tenantId: String(tenant._id), active: { $ne: false } }).sort({ sortOrder: 1 }).toArray(),
        col(COLLECTIONS.menuItems).find({ tenantId: String(tenant._id) }).toArray(),
    ]);
    const payload = {
        tenantId: String(tenant._id),
        tenantName: tenant.name,
        slug: tenant.slug,
        categories: toDtoList(categories),
        items: toDtoList(items),
    };
    publicCache.set(cacheKey, payload, 20_000);
    sendOk(res, payload, req);
}));
customerRouter.get('/public/restaurants/:slug/tables', asyncHandler(async (req, res) => {
    const tenant = await col(COLLECTIONS.tenants).findOne({ slug: String(req.params.slug) });
    if (!tenant || tenant.status === 'SUSPENDED') {
        throw ApiException.notFound('RESTAURANT_NOT_FOUND', 'Restaurant not found.');
    }
    const branches = await col(COLLECTIONS.branches).find({ tenantId: String(tenant._id) }).toArray();
    if (branches.length === 0) {
        sendOk(res, { sections: [], tables: [], branchId: '' }, req);
        return;
    }
    const requestedBranch = req.query.branchId ? String(req.query.branchId) : '';
    const selected = requestedBranch
        ? branches.find((b) => String(b._id) === requestedBranch) ?? branches[0]
        : branches[0];
    const branchId = String(selected._id);
    const [sections, tables, activeOrders, upcomingRes] = await Promise.all([
        col(COLLECTIONS.floorSections).find({ tenantId: String(tenant._id), branchId }).toArray(),
        col(COLLECTIONS.tables).find({ tenantId: String(tenant._id), branchId }).sort({ tableNumber: 1 }).toArray(),
        col(COLLECTIONS.orders).find({
            tenantId: String(tenant._id),
            branchId,
            status: { $in: ['DRAFT', 'CONFIRMED', 'IN_KITCHEN', 'READY', 'SERVED', 'BILL_REQUESTED', 'BILLED'] },
        }).toArray(),
        col(COLLECTIONS.tableReservations).find({
            tenantId: String(tenant._id),
            branchId,
            status: 'CONFIRMED',
        }).toArray(),
    ]);
    const nowMs = Date.now();
    const imminentMs = nowMs + 30 * 60 * 1000;
    const ordersByTable = new Map();
    for (const o of activeOrders) {
        if (!o.tableId)
            continue;
        const arr = ordersByTable.get(o.tableId) ?? [];
        arr.push(o);
        ordersByTable.set(o.tableId, arr);
    }
    const resByTable = new Map();
    for (const r of upcomingRes) {
        if (!r.tableId)
            continue;
        if (!isReservationUpcoming(r, nowMs))
            continue;
        const arr = resByTable.get(r.tableId) ?? [];
        arr.push(r);
        resByTable.set(r.tableId, arr);
    }
    const sectionNameById = new Map();
    for (const s of sections) {
        sectionNameById.set(String(s._id), String(s.name ?? '').trim());
    }
    const tableDtos = tables.map((t) => {
        const cap = Math.max(1, Number(t.capacity ?? 4));
        const active = ordersByTable.get(String(t._id)) ?? [];
        const fullOccupied = active.some((o) => !Array.isArray(o.chairNumbers) || o.chairNumbers.length === 0);
        const occupiedSet = new Set();
        if (fullOccupied) {
            for (let i = 1; i <= cap; i++)
                occupiedSet.add(i);
        }
        else {
            for (const o of active) {
                for (const c of o.chairNumbers || []) {
                    if (c >= 1 && c <= cap)
                        occupiedSet.add(c);
                }
            }
        }
        const upcoming = resByTable.get(String(t._id)) ?? [];
        let hasImminentReservation = upcoming.some((r) => {
            const sMs = r.startAt ? new Date(r.startAt).getTime() : 0;
            const eMs = r.endAt ? new Date(r.endAt).getTime() : 0;
            return sMs > 0 && eMs > 0 && sMs < imminentMs && eMs > nowMs;
        });
        if (t.status === 'RESERVED' && active.length === 0 && upcoming.length === 0) {
            hasImminentReservation = true;
        }
        const freeChairs = [];
        if (!hasImminentReservation && !fullOccupied) {
            for (let i = 1; i <= cap; i++) {
                if (!occupiedSet.has(i))
                    freeChairs.push(i);
            }
        }
        return {
            id: String(t._id),
            sectionId: t.sectionId ?? null,
            sectionName: (t.sectionId ? sectionNameById.get(String(t.sectionId)) : null) || t.sectionName || null,
            tableNumber: t.tableNumber,
            capacity: cap,
            status: t.status,
            reservationTime: t.reservationTime ?? null,
            reservationStartDate: t.reservationStartDate ?? null,
            reservationEndDate: t.reservationEndDate ?? null,
            reservationStartTime: t.reservationStartTime ?? null,
            reservationEndTime: t.reservationEndTime ?? null,
            upcomingReservations: upcoming
                .map((r) => toReservationSummaryDto(r))
                .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()),
            canInstantDineIn: !hasImminentReservation && !fullOccupied && freeChairs.length > 0,
            fullTableOccupied: fullOccupied,
            occupiedChairs: Array.from(occupiedSet).sort((a, b) => a - b),
            freeChairs,
        };
    });
    sendOk(res, { sections: toDtoList(sections), tables: tableDtos, branchId }, req);
}));
function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function assertBranchOrderGeofence(branch, fallbackName, rawLat, rawLng) {
    const radiusMeters = Math.max(10, Number(branch?.qrRadiusMeters ?? 50));
    const hasBranchCoords = typeof branch?.latitude === 'number' &&
        typeof branch?.longitude === 'number' &&
        Number.isFinite(branch.latitude) &&
        Number.isFinite(branch.longitude);
    if (!hasBranchCoords) {
        throw ApiException.forbidden('RESTAURANT_LOCATION_NOT_CONFIGURED', `${branch?.name || fallbackName} location coordinates are not configured yet. Please ask Hotel Admin to set the restaurant location in Settings.`);
    }
    const userLat = rawLat !== undefined && rawLat !== null && rawLat !== '' ? Number(rawLat) : NaN;
    const userLng = rawLng !== undefined && rawLng !== null && rawLng !== '' ? Number(rawLng) : NaN;
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
        throw ApiException.forbidden('LOCATION_REQUIRED', `Please allow location access to verify you are within ${radiusMeters}m of ${branch.name || fallbackName} before placing your order.`);
    }
    const distanceMeters = haversineDistanceMeters(userLat, userLng, branch.latitude, branch.longitude);
    if (distanceMeters > radiusMeters) {
        throw ApiException.forbidden('OUTSIDE_RESTAURANT_RADIUS', `You are ${Math.round(distanceMeters)}m away from ${branch.name || fallbackName}. Please order from inside the restaurant (within ${radiusMeters}m).`);
    }
}
customerRouter.get('/public/table-qr/:tableId', asyncHandler(async (req, res) => {
    const table = await col(COLLECTIONS.tables).findOne({ _id: req.params.tableId });
    if (!table)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table QR is invalid or expired.');
    const tenant = await col(COLLECTIONS.tenants).findOne({ _id: table.tenantId });
    if (!tenant || tenant.status === 'SUSPENDED') {
        throw ApiException.forbidden('RESTAURANT_UNAVAILABLE', 'Restaurant is currently unavailable.');
    }
    const [branch, hotel, section] = await Promise.all([
        col(COLLECTIONS.branches).findOne({ _id: table.branchId, tenantId: table.tenantId }),
        col(COLLECTIONS.hotels).findOne({ tenantId: table.tenantId }),
        table.sectionId
            ? col(COLLECTIONS.floorSections).findOne({ _id: table.sectionId, tenantId: table.tenantId })
            : Promise.resolve(null),
    ]);
    const businessName = String(hotel?.businessName || tenant.name || 'Restaurant').trim();
    const website = buildWebsiteConfig(hotel, branch, businessName);
    sendOk(res, {
        tenantId: String(tenant._id),
        tenantName: businessName,
        slug: tenant.slug,
        branchId: String(branch?._id ?? table.branchId),
        branchName: branch?.name ?? '',
        address: website.address,
        businessHours: website.businessHours,
        phone: website.phone,
        currency: hotel?.currency || 'INR',
        deliveryEnabled: branch?.deliveryEnabled !== false,
        pickupEnabled: branch?.pickupEnabled !== false,
        website,
        tableId: String(table._id),
        tableNumber: table.tableNumber,
        sectionName: section?.name ?? table.sectionName ?? '',
        capacity: table.capacity,
        status: table.status,
        qrGeofenceEnabled: Boolean(branch?.qrGeofenceEnabled),
        qrRadiusMeters: Number(branch?.qrRadiusMeters ?? 50),
        qrSessionTtlMinutes: 120,
    }, req);
}));
customerRouter.get('/public/table-qr/:tableId/session', asyncHandler(async (req, res) => {
    const tableId = String(req.params.tableId ?? '').trim();
    const table = await col(COLLECTIONS.tables).findOne({ _id: tableId });
    if (!table) {
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table QR is invalid or expired.');
    }
    const orderIdsParam = String(req.query.orderIds ?? '').trim();
    const trackedIds = orderIdsParam
        ? orderIdsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
    const openStatuses = { $nin: ['BILLED', 'PAID', 'CANCELLED', 'DRAFT', 'HOLD'] };
    const tableActiveOrders = await col(COLLECTIONS.orders)
        .find({
        tenantId: table.tenantId,
        tableId: String(table._id),
        status: openStatuses,
    })
        .sort({ createdAt: 1 })
        .toArray();
    const mergedMap = new Map();
    for (const ord of tableActiveOrders) {
        mergedMap.set(String(ord._id), ord);
    }
    let trackedBilledOrPaid = false;
    if (trackedIds.length > 0) {
        const trackedDocs = await col(COLLECTIONS.orders)
            .find({ tenantId: table.tenantId, _id: { $in: trackedIds } })
            .sort({ createdAt: 1 })
            .toArray();
        for (const ord of trackedDocs) {
            if (['BILLED', 'PAID'].includes(String(ord.status))) {
                trackedBilledOrPaid = true;
            }
            else if (!['CANCELLED', 'DRAFT', 'HOLD'].includes(String(ord.status))) {
                mergedMap.set(String(ord._id), ord);
            }
        }
    }
    const activeOrders = Array.from(mergedMap.values()).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const billGenerated = activeOrders.length === 0 && trackedBilledOrPaid;
    let activeWaiterCall = null;
    let activeBillRequest = null;
    if (!billGenerated) {
        const calls = await col(COLLECTIONS.waiterCalls)
            .find({
            tenantId: table.tenantId,
            tableId: String(table._id),
            status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
        })
            .sort({ createdAt: -1 })
            .toArray();
        activeWaiterCall = calls.find((c) => c.reason !== 'BILL_REQUEST') ?? null;
        activeBillRequest = calls.find((c) => c.reason === 'BILL_REQUEST') ?? null;
        if (!activeBillRequest && activeOrders.length > 0) {
            const earliestOrderAt = activeOrders[0]?.createdAt;
            if (earliestOrderAt) {
                activeBillRequest = await col(COLLECTIONS.waiterCalls).findOne({
                    tenantId: table.tenantId,
                    tableId: String(table._id),
                    reason: 'BILL_REQUEST',
                    status: { $in: ['ACKNOWLEDGED', 'COMPLETED', 'CLOSED'] },
                    createdAt: { $gte: String(earliestOrderAt) },
                }, { sort: { createdAt: -1 } });
            }
        }
    }
    sendOk(res, {
        activeOrders: toDtoList(activeOrders),
        activeWaiterCall: toDto(activeWaiterCall),
        activeBillRequest: toDto(activeBillRequest),
        billGenerated,
    }, req);
}));
async function resolveTenantCouponDiscount(tenantId, subtotalMinor, rawCoupon) {
    if (!rawCoupon || !rawCoupon.trim()) {
        return { discountMinor: 0, couponId: null, code: null };
    }
    const code = rawCoupon.trim().toUpperCase();
    const coupon = await col(COLLECTIONS.promoCoupons).findOne({
        tenantId,
        code,
        active: { $ne: false },
    });
    if (!coupon) {
        throw ApiException.badRequest('INVALID_COUPON', 'Coupon code is invalid or expired.');
    }
    const minOrderMinor = Number(coupon.minOrderMinor ?? 0);
    if (subtotalMinor < minOrderMinor) {
        throw ApiException.badRequest('COUPON_MIN_NOT_MET', `Minimum order amount of ₹${(minOrderMinor / 100).toFixed(2)} required for ${code}.`);
    }
    const dtype = String(coupon.discountType ?? 'PERCENT').toUpperCase();
    const val = Number(coupon.value ?? 0);
    const rawDiscount = dtype === 'PERCENT' ? applyPercent(subtotalMinor, Math.min(100, Math.max(0, val))) : Math.max(0, Math.round(val));
    return {
        discountMinor: Math.min(subtotalMinor, rawDiscount),
        couponId: String(coupon._id),
        code,
    };
}
async function quoteCart(body, preloadedBranch) {
    const tenantId = String(body?.tenantId ?? '');
    const branchId = String(body?.branchId ?? '');
    const orderType = String(body?.orderType ?? 'DINE_IN');
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    const uniqueItemIds = Array.from(new Set(rawItems.map((line) => String(line?.menuItemId ?? '')).filter(Boolean)));
    const [branch, itemDocs] = await Promise.all([
        preloadedBranch !== undefined
            ? Promise.resolve(preloadedBranch)
            : branchId
                ? col(COLLECTIONS.branches).findOne({ _id: branchId, tenantId })
                : Promise.resolve(null),
        uniqueItemIds.length > 0
            ? col(COLLECTIONS.menuItems)
                .find({ _id: { $in: uniqueItemIds }, tenantId })
                .toArray()
            : Promise.resolve([]),
    ]);
    const itemMap = new Map();
    for (const doc of itemDocs) {
        itemMap.set(String(doc._id), doc);
    }
    const snapshots = [];
    for (const line of rawItems) {
        const item = itemMap.get(String(line?.menuItemId ?? ''));
        if (!item)
            throw ApiException.badRequest('ITEM_NOT_FOUND', `Menu item ${line.menuItemId} not found.`);
        snapshots.push(buildOrderItemSnapshot(item, line, orderType));
    }
    const rawTotals = calculateTotals(snapshots, branch, orderType, 0, 0);
    const coupon = await resolveTenantCouponDiscount(tenantId, rawTotals.subtotalMinor, body?.couponCode);
    const totals = calculateTotals(snapshots, branch, orderType, 0, coupon.discountMinor);
    return { totals, snapshots, coupon };
}
customerRouter.post('/customer/cart/quote', asyncHandler(async (req, res) => {
    const { totals, coupon } = await quoteCart(req.body);
    sendOk(res, { ...totals, appliedCoupon: coupon.code ?? '' }, req);
}));
async function placeCustomerOrder(body, customerId, customerName) {
    const tenantId = String(body?.tenantId ?? '');
    const branchId = String(body?.branchId ?? '');
    const rawOrderType = String(body?.orderType ?? 'DINE_IN').toUpperCase();
    const isTakeAway = rawOrderType === 'TAKEAWAY';
    const rawItems = Array.isArray(body?.items) ? body.items : [];
    if (rawItems.length === 0) {
        throw ApiException.badRequest('ITEMS_REQUIRED', 'Please add at least one item to your order.');
    }
    const tableId = isTakeAway ? '' : String(body?.tableId ?? '').trim();
    const [tenant, branch, table] = await Promise.all([
        col(COLLECTIONS.tenants).findOne({ _id: tenantId }),
        branchId ? col(COLLECTIONS.branches).findOne({ _id: branchId, tenantId }) : Promise.resolve(null),
        !isTakeAway && tableId ? col(COLLECTIONS.tables).findOne({ _id: tableId, tenantId }) : Promise.resolve(null),
    ]);
    if (!tenant || tenant.status === 'SUSPENDED') {
        throw ApiException.forbidden('RESTAURANT_UNAVAILABLE', 'Restaurant is currently unavailable.');
    }
    assertBranchOrderGeofence(branch, tenant.name, body?.lat, body?.lng);
    if (!isTakeAway && !table) {
        throw ApiException.badRequest('TABLE_REQUIRED', 'Please scan your table QR code before placing an order.');
    }
    const [{ totals, snapshots, coupon }, seq] = await Promise.all([
        quoteCart({ ...body, items: rawItems }, branch),
        nextSequence(`ORD:${tenantId}:${branchId}`, async () => col(COLLECTIONS.orders).countDocuments({ tenantId, branchId })),
    ]);
    const now = nowIso();
    const orderType = isTakeAway ? 'TAKEAWAY' : rawOrderType === 'DINE_IN' || table ? 'DINE_IN' : rawOrderType;
    const chairNumbers = orderType === 'DINE_IN' && Array.isArray(body?.chairNumbers)
        ? Array.from(new Set(body.chairNumbers
            .map((n) => Math.trunc(Number(n)))
            .filter((n) => Number.isFinite(n) && n > 0))).sort((a, b) => a - b)
        : [];
    const sectionName = await resolveTableSectionName(tenantId, table);
    const order = {
        _id: newId(),
        tenantId,
        branchId,
        orderNumber: `ORD-${String(seq).padStart(4, '0')}`,
        orderType,
        tableId: table ? String(table._id) : null,
        tableNumber: table?.tableNumber ?? null,
        sectionName,
        chairNumbers,
        customerId,
        customerName: body?.customerName || customerName || 'Guest',
        customerPhone: body?.customerPhone || '',
        deliveryAddress: body?.deliveryAddress || '',
        status: 'PENDING_WAITER',
        paymentMethod: String(body?.paymentMethod ?? (isTakeAway ? 'PAY_AT_COUNTER' : 'PAY_AT_COUNTER')),
        items: snapshots,
        totals,
        appliedCoupon: coupon.code,
        createdBy: customerId ?? 'guest',
        createdByName: body?.customerName || customerName || 'Guest',
        revision: 1,
        kotCount: 0,
        version: 1,
        orderNote: body?.notes ?? body?.orderNote ?? '',
        createdAt: now,
        updatedAt: now,
    };
    await col(COLLECTIONS.orders).insertOne(order);
    const postInsertTasks = [
        recordAndBroadcast(tenantId, branchId, 'Order', order._id, 1, 'OrderCreated', 'orders', toDto(order)),
    ];
    if (table && table.status === 'AVAILABLE') {
        postInsertTasks.push(col(COLLECTIONS.tables).updateOne({ _id: table._id }, { $set: { status: 'OCCUPIED', activeOrderId: order._id, updatedAt: now } }));
    }
    if (coupon.couponId) {
        postInsertTasks.push(col(COLLECTIONS.promoCoupons).updateOne({ _id: coupon.couponId }, { $inc: { usageCount: 1 } }));
    }
    await Promise.all(postInsertTasks);
    return toDto(order);
}
customerRouter.get('/public/orders/:orderId/status', asyncHandler(async (req, res) => {
    const order = await col(COLLECTIONS.orders).findOne({ _id: String(req.params.orderId) });
    if (!order) {
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    }
    const tickets = await col(COLLECTIONS.kitchenTickets)
        .find({ tenantId: order.tenantId, orderId: String(order._id), status: { $ne: 'CANCELLED' } })
        .toArray();
    let kitchenStatus = null;
    if (tickets.length > 0) {
        const statuses = tickets.map((t) => String(t.status));
        if (statuses.every((s) => s === 'SERVED'))
            kitchenStatus = 'SERVED';
        else if (statuses.every((s) => ['READY', 'COMPLETED', 'SERVED'].includes(s)))
            kitchenStatus = 'READY';
        else if (statuses.some((s) => ['IN_PROGRESS', 'READY', 'COMPLETED', 'SERVED'].includes(s)))
            kitchenStatus = 'IN_KITCHEN';
        else
            kitchenStatus = 'PENDING';
    }
    const dto = toDto(order);
    sendOk(res, { ...dto, kitchenStatus }, req);
}));
customerRouter.post('/customer/orders/guest', asyncHandler(async (req, res) => {
    sendOk(res, await placeCustomerOrder(req.body, null, String(req.body?.customerName ?? 'Guest')), req);
}));
customerRouter.post('/customer/orders', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.orders.create_own');
    sendOk(res, await placeCustomerOrder({ ...req.body, tenantId: req.body?.tenantId || actor.tenantId }, actor.userId, actor.fullName), req);
}));
customerRouter.get('/customer/orders', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.orders.read_own');
    const list = await col(COLLECTIONS.orders).find({ customerId: actor.userId }).sort({ createdAt: -1 }).toArray();
    sendOk(res, toDtoList(list), req);
}));
customerRouter.get('/customer/orders/:orderId', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.orders.read_own');
    const order = await col(COLLECTIONS.orders).findOne({ _id: req.params.orderId });
    if (!order)
        throw ApiException.notFound('ORDER_NOT_FOUND', 'Order not found.');
    if (order.customerId !== actor.userId) {
        throw ApiException.forbidden('ORDER_ACCESS_DENIED', 'You can only access your own orders.');
    }
    sendOk(res, toDto(order), req);
}));
customerRouter.get('/customer/loyalty', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.loyalty.read_own');
    let profile = await col(COLLECTIONS.customers).findOne({ tenantId: actor.tenantId, userId: actor.userId });
    if (!profile) {
        profile = {
            _id: newId(),
            tenantId: actor.tenantId,
            userId: actor.userId,
            fullName: actor.fullName,
            email: actor.email,
            loyaltyPoints: 0,
            visitCount: 0,
            lifetimeSpendMinor: 0,
            marketingOptIn: false,
            createdAt: nowIso(),
        };
        await col(COLLECTIONS.customers).insertOne(profile);
    }
    sendOk(res, toDto(profile), req);
}));
customerRouter.patch('/customer/preferences', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.profile.update_own');
    await col(COLLECTIONS.customers).updateOne({ tenantId: actor.tenantId, userId: actor.userId }, { $set: { marketingOptIn: Boolean(req.body?.marketingOptIn), updatedAt: nowIso() } });
    sendOk(res, toDto(await col(COLLECTIONS.customers).findOne({ tenantId: actor.tenantId, userId: actor.userId })), req);
}));
customerRouter.post('/customer/feedback', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.feedback.create');
    const doc = {
        _id: newId(),
        tenantId: req.body?.tenantId || actor.tenantId,
        branchId: req.body?.branchId || actor.branchId || '',
        orderId: req.body?.orderId ?? null,
        customerId: actor.userId,
        customerName: actor.fullName,
        rating: Math.max(1, Math.min(5, Number(req.body?.rating ?? 5))),
        comment: String(req.body?.comment ?? ''),
        status: 'OPEN',
        createdAt: nowIso(),
    };
    await col(COLLECTIONS.feedback).insertOne(doc);
    sendOk(res, toDto(doc), req);
}));
async function createBooking(body, customerId) {
    const tableId = String(body?.tableId ?? '');
    const table = await col(COLLECTIONS.tables).findOne({ _id: tableId });
    if (!table)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table not found.');
    const sectionName = await resolveTableSectionName(String(table.tenantId), table);
    const doc = buildReservationDoc({
        table,
        body: body ?? {},
        source: 'CUSTOMER',
        customerId,
        createdBy: customerId,
        createdByName: String(body?.customerName ?? body?.guestName ?? 'Guest'),
        sectionName,
    });
    await assertNoReservationOverlap(doc.tenantId, doc.tableId, doc.startAt, doc.endAt);
    await col(COLLECTIONS.tableReservations).insertOne(doc);
    // If the booking is active/starting within 2 hours and the table is AVAILABLE, mark it RESERVED immediately
    if (table.status === 'AVAILABLE' && isReservationImminent(doc.startAt, doc.endAt)) {
        const patch = {
            status: 'RESERVED',
            reservationName: doc.customerName,
            reservationPhone: doc.customerPhone,
            reservationTime: doc.slotLabel,
            reservationStartDate: doc.startDate,
            reservationEndDate: doc.endDate,
            reservationStartTime: doc.startTime,
            reservationEndTime: doc.endTime,
            updatedAt: nowIso(),
        };
        await col(COLLECTIONS.tables).updateOne({ _id: table._id }, { $set: patch });
    }
    const dto = toReservationSummaryDto(doc);
    await recordAndBroadcast(doc.tenantId, doc.branchId, 'Reservation', doc._id, 1, 'ReservationCreated', 'orders', dto);
    return dto;
}
customerRouter.post('/customer/tables/book/guest', asyncHandler(async (req, res) => {
    sendOk(res, await createBooking(req.body, null), req);
}));
customerRouter.post('/customer/tables/book', asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'customer.orders.create_own');
    sendOk(res, await createBooking(req.body, actor.userId), req);
}));
async function createWaiterCall(body) {
    const table = await col(COLLECTIONS.tables).findOne({ _id: String(body?.tableId ?? '') });
    if (!table)
        throw ApiException.notFound('TABLE_NOT_FOUND', 'Table not found.');
    const reason = String(body?.reason ?? 'ASSISTANCE').toUpperCase() === 'BILL_REQUEST' ? 'BILL_REQUEST' : 'ASSISTANCE';
    const chairNumbers = Array.isArray(body?.chairNumbers)
        ? body.chairNumbers.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0)
        : [];
    const seatLabel = chairNumbers.length > 0
        ? `${table.tableNumber} (${chairNumbers.map((c) => `C${c}`).join(', ')})`
        : String(table.tableNumber ?? '');
    const now = nowIso();
    let orderId = body?.orderId ? String(body.orderId) : null;
    let orderNumber = null;
    let totalMinor = null;
    if (reason === 'BILL_REQUEST') {
        const activeOrders = await col(COLLECTIONS.orders).find({
            tenantId: table.tenantId,
            tableId: String(table._id),
            status: { $nin: ['BILLED', 'PAID', 'CANCELLED', 'DRAFT', 'HOLD'] },
        }).sort({ createdAt: 1 }).toArray();
        const earliestOrderAt = activeOrders[0]?.createdAt ? String(activeOrders[0].createdAt) : null;
        const existing = await col(COLLECTIONS.waiterCalls).findOne({
            tenantId: table.tenantId,
            tableId: String(table._id),
            reason: 'BILL_REQUEST',
            $or: [
                { status: { $in: ['OPEN', 'ACKNOWLEDGED'] } },
                ...(earliestOrderAt
                    ? [{ status: { $in: ['COMPLETED', 'CLOSED'] }, createdAt: { $gte: earliestOrderAt } }]
                    : []),
            ],
        }, { sort: { createdAt: -1 } });
        if (existing) {
            if (['ACKNOWLEDGED', 'COMPLETED', 'CLOSED'].includes(String(existing.status))) {
                throw ApiException.conflict('BILL_REQUEST_ALREADY_ACCEPTED', 'Your bill request has already been accepted by the waiter.');
            }
            const elapsedMs = Date.now() - new Date(existing.createdAt).getTime();
            if (Number.isFinite(elapsedMs) && elapsedMs < 60_000) {
                return toDto(existing);
            }
            await col(COLLECTIONS.waiterCalls).updateOne({ _id: existing._id }, { $set: { createdAt: now, updatedAt: now } });
            const refreshed = toDto(await col(COLLECTIONS.waiterCalls).findOne({ _id: existing._id }));
            await recordAndBroadcast(table.tenantId, table.branchId, 'WaiterCall', String(existing._id), 2, 'BillRequested', 'orders', refreshed);
            return refreshed;
        }
        const latestOrder = activeOrders[activeOrders.length - 1];
        const matchedOrder = orderId
            ? activeOrders.find((o) => String(o._id) === orderId) ?? latestOrder
            : latestOrder;
        if (matchedOrder) {
            orderId = String(matchedOrder._id);
            orderNumber = String(matchedOrder.orderNumber ?? '');
            totalMinor = Number(matchedOrder.totals?.totalMinor ?? 0);
            await col(COLLECTIONS.orders).updateMany({
                tenantId: table.tenantId,
                _id: { $in: activeOrders.map((o) => o._id) },
                status: { $nin: ['BILLED', 'PAID', 'CANCELLED'] },
            }, { $set: { status: 'BILL_REQUESTED', updatedAt: now }, $inc: { version: 1 } });
        }
        await col(COLLECTIONS.tables).updateOne({ _id: table._id, tenantId: table.tenantId }, { $set: { status: 'BILL_REQUESTED', updatedAt: now } });
    }
    const sectionName = await resolveTableSectionName(table.tenantId, table);
    const doc = {
        _id: newId(),
        tenantId: table.tenantId,
        branchId: table.branchId,
        tableId: String(table._id),
        tableNumber: table.tableNumber,
        sectionName,
        chairNumbers,
        seatLabel,
        customerName: String(body?.customerName ?? 'Guest'),
        reason,
        orderId,
        orderNumber,
        totalMinor,
        note: String(body?.note ??
            (reason === 'BILL_REQUEST'
                ? `${seatLabel} requested the bill`
                : `${seatLabel} is calling you`)),
        status: 'OPEN',
        createdAt: now,
    };
    await col(COLLECTIONS.waiterCalls).insertOne(doc);
    const dto = toDto(doc);
    await recordAndBroadcast(table.tenantId, table.branchId, 'WaiterCall', doc._id, 1, reason === 'BILL_REQUEST' ? 'BillRequested' : 'WaiterCallCreated', 'orders', dto);
    return dto;
}
customerRouter.post('/customer/waiter-calls/guest', asyncHandler(async (req, res) => {
    sendOk(res, await createWaiterCall(req.body), req);
}));
customerRouter.post('/customer/waiter-calls', asyncHandler(async (req, res) => {
    sendOk(res, await createWaiterCall(req.body), req);
}));
//# sourceMappingURL=customerRoutes.js.map