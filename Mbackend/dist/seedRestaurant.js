import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import bcrypt from 'bcryptjs';
import { Binary } from 'mongodb';
import { col, COLLECTIONS, connectDb, closeDb } from './config/db.js';
import { publicCache } from './services/cacheService.js';
import { env } from './config/env.js';
import { newId, nowIso } from './common/moneyMath.js';
import { defaultPermissionsForRole, ROLES } from './security/permissions.js';
const require = createRequire(path.resolve(process.cwd(), '../management/package.json'));
const QRCode = require('qrcode');
const TENANT_SLUG = 'saffron-courtyard';
const TENANT_NAME = 'Saffron Courtyard';
const BRANCH_NAME = 'Main Dining Hall';
const DEFAULT_PASSWORD = process.env.SEED_PASSWORD || 'Pass@1234';
const CUSTOMER_PORTAL_URL = (process.env.SEED_CUSTOMER_URL || 'http://localhost:5177').replace(/\/+$/, '');
function isSupportedImageBuffer(buf) {
    if (buf.length < 12)
        return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
        return 'jpg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a)
        return 'png';
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
        return 'webp';
    }
    return null;
}
async function downloadDishImage(candidates, targetDir, slugName, tenantId) {
    for (const wikiFile of candidates) {
        const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(wikiFile)}?width=480`;
        try {
            const resp = await fetch(url, {
                headers: {
                    'User-Agent': 'KalasRestaurantSeed/1.0 (https://localhost; dev@kalas.local)',
                    Accept: 'image/*',
                },
                redirect: 'follow',
            });
            if (!resp.ok)
                continue;
            const arr = await resp.arrayBuffer();
            const buf = Buffer.from(arr);
            const ext = isSupportedImageBuffer(buf);
            if (!ext)
                continue;
            const cleanCdnUrl = (resp.url || url).split('?')[0];
            // Verify direct CDN URL also works with standard browser headers
            let browserOk = false;
            try {
                const probe = await fetch(cleanCdnUrl, {
                    method: 'HEAD',
                    headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://order.growwcode.com/' },
                });
                browserOk = probe.ok;
            }
            catch {
                browserOk = false;
            }
            const filename = `${slugName}.${ext}`;
            fs.writeFileSync(path.join(targetDir, filename), buf);
            const localUrl = `/uploads/${tenantId}/menu/${filename}`;
            await col(COLLECTIONS.mediaFiles).updateOne({ _id: localUrl }, {
                $set: {
                    tenantId,
                    contentType: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
                    data: new Binary(buf),
                    updatedAt: new Date(),
                },
                $setOnInsert: { createdAt: new Date() },
            }, { upsert: true });
            return { localUrl, cdnUrl: browserOk ? cleanCdnUrl : localUrl };
        }
        catch {
            // try next candidate
        }
    }
    return null;
}
async function upsertUserAndMembership(opts) {
    const now = nowIso();
    const emailNormalized = opts.email.trim().toLowerCase();
    let user = await col(COLLECTIONS.users).findOne({ emailNormalized });
    if (!user) {
        const userId = newId();
        user = {
            _id: userId,
            emailNormalized,
            fullName: opts.fullName,
            phone: opts.phone,
            passwordHash: opts.passwordHash,
            status: 'ACTIVE',
            platformUser: false,
            mfaEnabled: false,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.users).insertOne(user);
    }
    else {
        await col(COLLECTIONS.users).updateOne({ _id: user._id }, {
            $set: {
                fullName: opts.fullName,
                phone: opts.phone,
                passwordHash: opts.passwordHash,
                status: 'ACTIVE',
                updatedAt: now,
            },
        });
    }
    const userId = String(user._id);
    const existingMem = await col(COLLECTIONS.memberships).findOne({
        userId,
        tenantId: opts.tenantId,
    });
    if (!existingMem) {
        await col(COLLECTIONS.memberships).insertOne({
            _id: newId(),
            userId,
            tenantId: opts.tenantId,
            branchIds: [opts.branchId],
            defaultBranchId: opts.branchId,
            role: opts.role,
            permissions: defaultPermissionsForRole(opts.role),
            maxDiscountPercent: opts.maxDiscountPercent ?? 0,
            maxRefundMinor: opts.maxRefundMinor ?? 0,
            status: 'ACTIVE',
            onDuty: opts.role !== ROLES.CUSTOMER,
            createdAt: now,
            updatedAt: now,
        });
    }
    else {
        await col(COLLECTIONS.memberships).updateOne({ _id: existingMem._id }, {
            $set: {
                branchIds: [opts.branchId],
                defaultBranchId: opts.branchId,
                role: opts.role,
                permissions: defaultPermissionsForRole(opts.role),
                maxDiscountPercent: opts.maxDiscountPercent ?? 0,
                maxRefundMinor: opts.maxRefundMinor ?? 0,
                status: 'ACTIVE',
                updatedAt: now,
            },
        });
    }
    return { userId, email: emailNormalized, fullName: opts.fullName, role: opts.role };
}
async function run() {
    await connectDb();
    const now = nowIso();
    const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
    // 1. Tenant
    let tenant = await col(COLLECTIONS.tenants).findOne({ slug: TENANT_SLUG });
    if (!tenant) {
        const tenantId = newId();
        tenant = {
            _id: tenantId,
            name: TENANT_NAME,
            slug: TENANT_SLUG,
            category: 'RESTAURANT',
            region: 'IN',
            status: 'ACTIVE',
            ownerEmail: 'admin@saffron.local',
            ownerName: 'Arjun Mehta',
            planId: 'PRO',
            branchCount: 1,
            deviceCount: 0,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.tenants).insertOne(tenant);
    }
    else {
        await col(COLLECTIONS.tenants).updateOne({ _id: tenant._id }, { $set: { name: TENANT_NAME, status: 'ACTIVE', updatedAt: now } });
    }
    const tenantId = String(tenant._id);
    // 2. Hotel Settings
    await col(COLLECTIONS.hotels).updateOne({ tenantId }, {
        $set: {
            tenantId,
            businessName: TENANT_NAME,
            legalName: 'Saffron Courtyard Hospitality Pvt. Ltd.',
            gstNumber: '29AABCS1429B1Z5',
            receiptHeader: TENANT_NAME,
            receiptFooter: 'Thank you for dining at Saffron Courtyard! Visit again.',
            defaultTaxRateBps: 500,
            serviceChargeBps: 0,
            currency: 'INR',
            updatedAt: now,
        },
        $setOnInsert: { _id: newId(), createdAt: now },
    }, { upsert: true });
    // 3. Branch & Kitchen Stations
    const kitchenStations = ['MAIN_KITCHEN', 'TANDOOR', 'BEVERAGES', 'DESSERTS'];
    let branch = await col(COLLECTIONS.branches).findOne({ tenantId, code: 'SAFF-01' });
    if (!branch) {
        const branchId = newId();
        branch = {
            _id: branchId,
            tenantId,
            code: 'SAFF-01',
            name: BRANCH_NAME,
            address: '14 MG Road, Indiranagar, Bengaluru 560038',
            phone: '+91 98765 43210',
            businessHours: '11:00 - 23:30',
            status: 'OPEN',
            taxRateBps: 500,
            serviceChargeBps: 0,
            onlineOrderingEnabled: true,
            deliveryEnabled: true,
            pickupEnabled: true,
            latitude: 12.9784,
            longitude: 77.6408,
            qrRadiusMeters: 50,
            qrGeofenceEnabled: true,
            kitchenStations,
            createdAt: now,
            updatedAt: now,
        };
        await col(COLLECTIONS.branches).insertOne(branch);
    }
    else {
        await col(COLLECTIONS.branches).updateOne({ _id: branch._id }, {
            $set: {
                name: BRANCH_NAME,
                status: 'OPEN',
                qrRadiusMeters: 50,
                qrGeofenceEnabled: true,
                kitchenStations,
                updatedAt: now,
            },
        });
    }
    const branchId = String(branch._id);
    for (const st of kitchenStations) {
        await col(COLLECTIONS.kitchenStations).updateOne({ tenantId, branchId, code: st }, {
            $set: {
                tenantId,
                branchId,
                code: st,
                name: st.replace(/_/g, ' '),
                targetPrepMinutes: 15,
                active: true,
                paused: false,
                updatedAt: now,
            },
            $setOnInsert: { _id: newId(), createdAt: now },
        }, { upsert: true });
    }
    // 4. All Roles Logins
    const roleSeeds = [
        {
            email: 'admin@saffron.local',
            fullName: 'Arjun Mehta',
            phone: '+91 98000 10001',
            role: ROLES.HOTEL_ADMIN,
            maxDiscountPercent: 100,
            maxRefundMinor: 1000000,
        },
        {
            email: 'manager@saffron.local',
            fullName: 'Priya Nair',
            phone: '+91 98000 10002',
            role: ROLES.HOTEL_MANAGER,
            maxDiscountPercent: 50,
            maxRefundMinor: 500000,
        },
        {
            email: 'cashier@saffron.local',
            fullName: 'Karan Verma',
            phone: '+91 98000 10003',
            role: ROLES.CASHIER,
            maxDiscountPercent: 20,
            maxRefundMinor: 100000,
        },
        {
            email: 'waiter@saffron.local',
            fullName: 'Rohan Das',
            phone: '+91 98000 10004',
            role: ROLES.WAITER,
        },
        {
            email: 'kitchen@saffron.local',
            fullName: 'Chef Vikram',
            phone: '+91 98000 10005',
            role: ROLES.KITCHEN_STAFF,
        },
        {
            email: 'customer@saffron.local',
            fullName: 'Ananya Rao',
            phone: '+91 98000 10006',
            role: ROLES.CUSTOMER,
        },
    ];
    const seededAccounts = [];
    for (const r of roleSeeds) {
        seededAccounts.push(await upsertUserAndMembership({
            ...r,
            tenantId,
            branchId,
            passwordHash,
        }));
    }
    const customerUser = seededAccounts.find((a) => a.role === ROLES.CUSTOMER);
    if (customerUser) {
        await col(COLLECTIONS.customers).updateOne({ tenantId, userId: customerUser.userId }, {
            $set: {
                tenantId,
                userId: customerUser.userId,
                fullName: customerUser.fullName,
                email: customerUser.email,
                phone: '+91 98000 10006',
                loyaltyPoints: 250,
                updatedAt: now,
            },
            $setOnInsert: { _id: newId(), createdAt: now },
        }, { upsert: true });
    }
    // 5. Floor Sections & Tables
    const sectionSpecs = [
        { name: 'AC Hall', code: 'AC_HALL', sortOrder: 1, tables: [{ num: '1', cap: 4 }, { num: '2', cap: 4 }, { num: '3', cap: 6 }, { num: '4', cap: 4 }] },
        { name: 'Garden Patio', code: 'GARDEN', sortOrder: 2, tables: [{ num: '5', cap: 4 }, { num: '6', cap: 6 }, { num: '7', cap: 4 }] },
        { name: 'VIP Lounge', code: 'VIP', sortOrder: 3, tables: [{ num: '8', cap: 8 }, { num: '9', cap: 6 }] },
    ];
    const seededTables = [];
    for (const secSpec of sectionSpecs) {
        let sec = await col(COLLECTIONS.floorSections).findOne({ tenantId, branchId, code: secSpec.code });
        if (!sec) {
            sec = {
                _id: newId(),
                tenantId,
                branchId,
                name: secSpec.name,
                code: secSpec.code,
                sortOrder: secSpec.sortOrder,
                active: true,
                createdAt: now,
                updatedAt: now,
            };
            await col(COLLECTIONS.floorSections).insertOne(sec);
        }
        const sectionId = String(sec._id);
        for (const tblSpec of secSpec.tables) {
            let tbl = await col(COLLECTIONS.tables).findOne({
                tenantId,
                branchId,
                tableNumber: tblSpec.num,
            });
            if (!tbl) {
                tbl = {
                    _id: newId(),
                    tenantId,
                    branchId,
                    sectionId,
                    sectionName: secSpec.name,
                    tableNumber: tblSpec.num,
                    capacity: tblSpec.cap,
                    status: 'AVAILABLE',
                    assignedWaiterId: null,
                    assignedWaiterName: null,
                    activeOrderId: null,
                    createdAt: now,
                    updatedAt: now,
                };
                await col(COLLECTIONS.tables).insertOne(tbl);
            }
            else {
                await col(COLLECTIONS.tables).updateOne({ _id: tbl._id }, {
                    $set: {
                        sectionId,
                        sectionName: secSpec.name,
                        capacity: tblSpec.cap,
                        updatedAt: now,
                    },
                });
            }
            seededTables.push({
                id: String(tbl._id),
                tableNumber: tblSpec.num,
                sectionName: secSpec.name,
                capacity: tblSpec.cap,
            });
        }
    }
    // 6. Categories & Menu Items + Verified Local Food Images
    const uploadMenuDir = path.join(env.uploadDir, tenantId, 'menu');
    fs.mkdirSync(uploadMenuDir, { recursive: true });
    const categorySpecs = [
        { name: 'Starters', sortOrder: 1 },
        { name: 'Main Course', sortOrder: 2 },
        { name: 'Biryani & Rice', sortOrder: 3 },
        { name: 'Breads', sortOrder: 4 },
        { name: 'Drinks & Desserts', sortOrder: 5 },
    ];
    const categoryIdByName = new Map();
    for (const catSpec of categorySpecs) {
        let cat = await col(COLLECTIONS.menuCategories).findOne({ tenantId, name: catSpec.name });
        if (!cat) {
            cat = {
                _id: newId(),
                tenantId,
                name: catSpec.name,
                description: '',
                sortOrder: catSpec.sortOrder,
                active: true,
                createdAt: now,
                updatedAt: now,
            };
            await col(COLLECTIONS.menuCategories).insertOne(cat);
        }
        categoryIdByName.set(catSpec.name, String(cat._id));
    }
    const menuSpecs = [
        {
            category: 'Starters',
            slug: 'paneer-tikka',
            name: 'Paneer Tikka',
            shortCode: 'PNT',
            description: 'Char-grilled cottage cheese marinated in spiced yogurt & bell peppers.',
            priceMinor: 26000,
            dietaryType: 'VEG',
            station: 'TANDOOR',
            favorite: true,
            prepTimeMinutes: 15,
            wikiFiles: ['Paneer_tikka.jpg'],
            variants: [
                { id: newId(), name: 'Half (4 pcs)', priceDeltaMinor: 0 },
                { id: newId(), name: 'Full (8 pcs)', priceDeltaMinor: 16000 },
            ],
            addonGroups: [],
        },
        {
            category: 'Starters',
            slug: 'tandoori-chicken',
            name: 'Tandoori Chicken',
            shortCode: 'CHT',
            description: 'Classic smoky clay-oven roasted chicken with mint chutney.',
            priceMinor: 34000,
            dietaryType: 'NON_VEG',
            station: 'TANDOOR',
            favorite: true,
            prepTimeMinutes: 20,
            wikiFiles: ['Tandoori_Chicken.jpg'],
            variants: [
                { id: newId(), name: 'Half', priceDeltaMinor: 0 },
                { id: newId(), name: 'Full', priceDeltaMinor: 24000 },
            ],
            addonGroups: [],
        },
        {
            category: 'Starters',
            slug: 'veg-spring-rolls',
            name: 'Crispy Veg Spring Rolls',
            shortCode: 'VSR',
            description: 'Golden fried crispy rolls stuffed with seasoned julienne veggies.',
            priceMinor: 19000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: false,
            prepTimeMinutes: 12,
            wikiFiles: ['Veg_spring_roll.jpg', 'VegetableSpringRolls.JPG'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Starters',
            slug: 'masala-papad',
            name: 'Masala Papad',
            shortCode: 'MPD',
            description: 'Roasted papad topped with spiced onions, tomatoes, coriander & lemon.',
            priceMinor: 8000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: false,
            prepTimeMinutes: 5,
            wikiFiles: ['Masala_paapad.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Main Course',
            slug: 'paneer-butter-masala',
            name: 'Paneer Butter Masala',
            shortCode: 'PBM',
            description: 'Soft paneer cubes simmered in velvety tomato-cashew butter gravy.',
            priceMinor: 29000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: true,
            prepTimeMinutes: 18,
            wikiFiles: ['Paneer_butter_masala.jpg'],
            variants: [],
            addonGroups: [
                {
                    id: newId(),
                    name: 'Extras',
                    minSelect: 0,
                    maxSelect: 2,
                    options: [
                        { id: newId(), name: 'Extra Butter Topping', priceMinor: 3500, available: true },
                        { id: newId(), name: 'Extra Fresh Cream', priceMinor: 3000, available: true },
                    ],
                },
            ],
        },
        {
            category: 'Main Course',
            slug: 'dal-makhani',
            name: 'Dal Makhani',
            shortCode: 'DLM',
            description: '24-hour slow-cooked black lentils finished with cream and white butter.',
            priceMinor: 24000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: true,
            prepTimeMinutes: 15,
            wikiFiles: ['Dal_Makhani.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Main Course',
            slug: 'butter-chicken',
            name: 'Butter Chicken',
            shortCode: 'BTC',
            description: 'Tandoori chicken tikka folded into rich spiced makhani tomato gravy.',
            priceMinor: 36000,
            dietaryType: 'NON_VEG',
            station: 'MAIN_KITCHEN',
            favorite: true,
            prepTimeMinutes: 18,
            wikiFiles: ['Butter-chicken.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Biryani & Rice',
            slug: 'chicken-biryani',
            name: 'Hyderabadi Chicken Biryani',
            shortCode: 'HCB',
            description: 'Fragrant saffron basmati rice layered with spiced chicken, served with raita.',
            priceMinor: 34000,
            dietaryType: 'NON_VEG',
            station: 'MAIN_KITCHEN',
            favorite: true,
            prepTimeMinutes: 20,
            wikiFiles: ['Chicken_biryani_02-06-2015_(India).jpg'],
            variants: [],
            addonGroups: [
                {
                    id: newId(),
                    name: 'Addons',
                    minSelect: 0,
                    maxSelect: 2,
                    options: [
                        { id: newId(), name: 'Extra Burhani Raita', priceMinor: 4000, available: true },
                        { id: newId(), name: 'Boiled Egg', priceMinor: 3000, available: true },
                    ],
                },
            ],
        },
        {
            category: 'Biryani & Rice',
            slug: 'veg-dum-biryani',
            name: 'Subz Dum Biryani',
            shortCode: 'SDB',
            description: 'Aromatic dum-cooked basmati rice with garden vegetables and mint.',
            priceMinor: 27000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: false,
            prepTimeMinutes: 18,
            wikiFiles: ['Veg-Biryani.jpg', 'Veg_Biryani.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Biryani & Rice',
            slug: 'jeera-rice',
            name: 'Jeera Rice',
            shortCode: 'JRC',
            description: 'Steamed long-grain basmati rice tempered with roasted cumin and ghee.',
            priceMinor: 16000,
            dietaryType: 'VEG',
            station: 'MAIN_KITCHEN',
            favorite: false,
            prepTimeMinutes: 10,
            wikiFiles: ['Jeera_Rice_-_Indian_Cumin-Flavoured_Rice.jpg', 'Jeera-rice.JPG', 'Jeera_rice.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Breads',
            slug: 'garlic-naan',
            name: 'Garlic Naan',
            shortCode: 'GNN',
            description: 'Crisp tandoori naan brushed with roasted garlic butter & coriander.',
            priceMinor: 7500,
            dietaryType: 'VEG',
            station: 'TANDOOR',
            favorite: false,
            prepTimeMinutes: 8,
            wikiFiles: ['Garlic_Naan.JPG'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Breads',
            slug: 'butter-naan',
            name: 'Butter Naan',
            shortCode: 'BNN',
            description: 'Soft leavened flatbread baked in tandoor and glazed with butter.',
            priceMinor: 6000,
            dietaryType: 'VEG',
            station: 'TANDOOR',
            favorite: false,
            prepTimeMinutes: 8,
            wikiFiles: ['Butter_naan_and_butter_chicken.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Drinks & Desserts',
            slug: 'sweet-lassi',
            name: 'Sweet Punjabi Lassi',
            shortCode: 'LSS',
            description: 'Chilled churned yogurt drink topped with cardamom & malai.',
            priceMinor: 13000,
            dietaryType: 'VEG',
            station: 'BEVERAGES',
            favorite: false,
            prepTimeMinutes: 5,
            wikiFiles: ['Lassi-MB53.jpg'],
            variants: [],
            addonGroups: [],
        },
        {
            category: 'Drinks & Desserts',
            slug: 'gulab-jamun',
            name: 'Gulab Jamun (2 pcs)',
            shortCode: 'GLJ',
            description: 'Warm melt-in-mouth khoya dumplings soaked in rose-cardamom syrup.',
            priceMinor: 11000,
            dietaryType: 'VEG',
            station: 'DESSERTS',
            favorite: true,
            prepTimeMinutes: 5,
            wikiFiles: ['Gulab_Jamun.jpg'],
            variants: [],
            addonGroups: [],
        },
    ];
    const imageReport = [];
    for (const item of menuSpecs) {
        const categoryId = categoryIdByName.get(item.category);
        const imgInfo = await downloadDishImage(item.wikiFiles, uploadMenuDir, item.slug, tenantId);
        const imageUrl = imgInfo ? imgInfo.cdnUrl : '';
        imageReport.push({ name: item.name, imageUrl, ok: Boolean(imgInfo) });
        const existingItem = await col(COLLECTIONS.menuItems).findOne({
            tenantId,
            name: item.name,
        });
        const doc = {
            tenantId,
            categoryId,
            categoryName: item.category,
            name: item.name,
            shortCode: item.shortCode,
            description: item.description,
            imageUrl,
            basePriceMinor: item.priceMinor,
            takeawayPriceMinor: item.priceMinor,
            deliveryPriceMinor: item.priceMinor,
            currency: 'INR',
            taxRateBps: 500,
            station: item.station,
            dietaryType: item.dietaryType,
            vegetarian: item.dietaryType === 'VEG',
            favorite: item.favorite,
            available: true,
            prepTimeMinutes: item.prepTimeMinutes,
            variants: item.variants,
            modifiers: [],
            addonGroups: item.addonGroups,
            includedItems: [],
            updatedAt: now,
        };
        if (existingItem) {
            await col(COLLECTIONS.menuItems).updateOne({ _id: existingItem._id }, { $set: doc });
        }
        else {
            await col(COLLECTIONS.menuItems).insertOne({
                _id: newId(),
                ...doc,
                createdAt: now,
            });
        }
    }
    // 7. Promo Coupon
    await col(COLLECTIONS.promoCoupons).updateOne({ tenantId, code: 'WELCOME10' }, {
        $set: {
            tenantId,
            code: 'WELCOME10',
            discountPercent: 10,
            maxDiscountMinor: 25000,
            minOrderMinor: 30000,
            active: true,
            updatedAt: now,
        },
        $setOnInsert: { _id: newId(), usageCount: 0, createdAt: now },
    }, { upsert: true });
    // 8. Sample Inventory Ingredients
    const ingSpecs = [
        { name: 'Fresh Paneer', unit: 'kg', currentStock: 18, reorderLevel: 5, costMinor: 32000 },
        { name: 'Chicken Cuts', unit: 'kg', currentStock: 25, reorderLevel: 8, costMinor: 24000 },
        { name: 'Aged Basmati Rice', unit: 'kg', currentStock: 45, reorderLevel: 12, costMinor: 11000 },
        { name: 'White Butter', unit: 'kg', currentStock: 10, reorderLevel: 3, costMinor: 52000 },
        { name: 'Refined Flour (Maida)', unit: 'kg', currentStock: 30, reorderLevel: 10, costMinor: 4500 },
    ];
    for (const ing of ingSpecs) {
        await col(COLLECTIONS.ingredients).updateOne({ tenantId, branchId, name: ing.name }, {
            $set: {
                tenantId,
                branchId,
                name: ing.name,
                unit: ing.unit,
                currentStock: ing.currentStock,
                currentQuantity: ing.currentStock,
                reorderLevel: ing.reorderLevel,
                reorderThreshold: ing.reorderLevel,
                costPerUnitMinor: ing.costMinor,
                updatedAt: now,
            },
            $setOnInsert: { _id: newId(), createdAt: now },
        }, { upsert: true });
    }
    // 9. Generate Table QR PNGs + Printable HTML Sheet
    const qrOutDir = path.resolve(process.cwd(), '..', 'generated-table-qrs', TENANT_SLUG);
    fs.mkdirSync(qrOutDir, { recursive: true });
    const qrRows = [];
    for (const tbl of seededTables) {
        const scanUrl = `${CUSTOMER_PORTAL_URL}/home?table=${encodeURIComponent(tbl.id)}`;
        const pngFile = `table-${tbl.tableNumber}.png`;
        const pngPath = path.join(qrOutDir, pngFile);
        await QRCode.toFile(pngPath, scanUrl, { width: 420, margin: 2 });
        const dataUrl = await QRCode.toDataURL(scanUrl, { width: 260, margin: 1 });
        qrRows.push({
            tableNumber: tbl.tableNumber,
            sectionName: tbl.sectionName,
            capacity: tbl.capacity,
            tableId: tbl.id,
            url: scanUrl,
            pngPath,
            dataUrl,
        });
    }
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${TENANT_NAME} — Table QR Codes</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
    .btn { background: #d92b2b; color: #fff; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 700; cursor: pointer; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 16px; }
    .card { background: #fff; border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 16px; text-align: center; page-break-inside: avoid; }
    .brand { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #d92b2b; }
    .tbl { font-size: 22px; font-weight: 800; margin: 4px 0; }
    .sec { font-size: 13px; color: #475569; margin-bottom: 10px; }
    img { width: 200px; height: 200px; display: block; margin: 0 auto 10px; }
    .url { font-family: monospace; font-size: 10px; color: #64748b; word-break: break-all; }
    @media print { .no-print { display: none; } body { background: #fff; margin: 8px; } }
  </style>
</head>
<body>
  <div class="top">
    <div>
      <h1 style="margin:0;font-size:22px">${TENANT_NAME} (${BRANCH_NAME}) — Table QR Sheet</h1>
      <div style="color:#64748b;font-size:13px;margin-top:4px">Scan any QR with phone camera or Customer portal scanner</div>
    </div>
    <button class="btn no-print" onclick="window.print()">Print QR Cards</button>
  </div>
  <div class="grid">
    ${qrRows
        .map((r) => `<div class="card">
      <div class="brand">${TENANT_NAME}</div>
      <div class="tbl">Table ${r.tableNumber}</div>
      <div class="sec">${r.sectionName} · ${r.capacity} Chairs</div>
      <img src="table-${r.tableNumber}.png" alt="Table ${r.tableNumber} QR" />
      <div class="url">${r.url}</div>
    </div>`)
        .join('\n')}
  </div>
</body>
</html>`;
    const htmlPath = path.join(qrOutDir, 'index.html');
    fs.writeFileSync(htmlPath, html, 'utf8');
    console.log(JSON.stringify({
        tenant: { id: tenantId, name: TENANT_NAME, slug: TENANT_SLUG },
        branch: { id: branchId, name: BRANCH_NAME },
        passwordForAllRoles: DEFAULT_PASSWORD,
        accounts: seededAccounts,
        tablesCount: seededTables.length,
        menuCount: imageReport.length,
        missingImages: imageReport.filter((x) => !x.ok).map((x) => x.name),
        images: imageReport,
        qrDirectory: qrOutDir,
        qrSheetHtml: htmlPath,
        tables: qrRows.map(({ dataUrl: _omit, ...rest }) => rest),
    }, null, 2));
    publicCache.invalidatePrefix('public:');
    await closeDb();
}
run().catch(async (err) => {
    console.error(err);
    await closeDb().catch(() => { });
    process.exit(1);
});
//# sourceMappingURL=seedRestaurant.js.map