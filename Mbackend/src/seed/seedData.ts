import bcrypt from 'bcryptjs';
import { col, COLLECTIONS } from '../config/db.js';
import { newId, nowIso } from '../common/moneyMath.js';
import { defaultPermissionsForRole, ROLES } from '../security/permissions.js';

/**
 * Ensures baseline subscription plans and platform owner exist when the database is empty.
 * Leaves existing Spring Boot / MongoDB documents completely intact.
 */
export async function ensureBaselineSeed(): Promise<void> {
  const planCount = await col(COLLECTIONS.subscriptionPlans).countDocuments({});
  if (planCount === 0) {
    const now = nowIso();
    await col(COLLECTIONS.subscriptionPlans).insertMany([
      {
        _id: 'plan-starter',
        code: 'STARTER',
        name: 'Starter Dining',
        monthlyPriceMinor: 299900,
        annualPriceMinor: 2999000,
        currency: 'INR',
        trialDays: 14,
        maxBranches: 1,
        maxUsers: 12,
        maxDevices: 4,
        maxStorageMb: 2048,
        entitlements: ['POS_BILLING', 'KITCHEN_DISPLAY', 'BASIC_REPORTS'],
        active: true,
        createdAt: now,
      },
      {
        _id: 'plan-growth',
        code: 'GROWTH',
        name: 'Growth Multi-Branch',
        monthlyPriceMinor: 799900,
        annualPriceMinor: 7999000,
        currency: 'INR',
        trialDays: 14,
        maxBranches: 5,
        maxUsers: 60,
        maxDevices: 20,
        maxStorageMb: 10240,
        entitlements: ['POS_BILLING', 'KITCHEN_DISPLAY', 'EDGE_OFFLINE_SYNC', 'INVENTORY_RECIPES', 'CUSTOMER_PORTAL', 'LOYALTY'],
        active: true,
        createdAt: now,
      },
      {
        _id: 'plan-enterprise',
        code: 'ENTERPRISE',
        name: 'Enterprise Hospitality',
        monthlyPriceMinor: 1999900,
        annualPriceMinor: 19999000,
        currency: 'INR',
        trialDays: 30,
        maxBranches: 50,
        maxUsers: 500,
        maxDevices: 200,
        maxStorageMb: 51200,
        entitlements: ['POS_BILLING', 'KITCHEN_DISPLAY', 'EDGE_OFFLINE_SYNC', 'INVENTORY_RECIPES', 'CUSTOMER_PORTAL', 'LOYALTY', 'MULTI_BRANCH_ANALYTICS'],
        active: true,
        createdAt: now,
      },
    ]);
    console.log('[SEED] Created baseline subscription plans.');
  }

  const platformOwner = await col(COLLECTIONS.users).findOne({ platformUser: true });
  if (!platformOwner) {
    const now = nowIso();
    const userId = newId();
    await col(COLLECTIONS.users).insertOne({
      _id: userId,
      emailNormalized: 'superadmin@kalas.io',
      fullName: 'Kalas Super Admin',
      passwordHash: await bcrypt.hash('Password123!', 10),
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
      defaultBranchId: null,
      role: ROLES.PLATFORM_OWNER,
      permissions: defaultPermissionsForRole(ROLES.PLATFORM_OWNER),
      maxDiscountPercent: 100,
      maxRefundMinor: 0,
      status: 'ACTIVE',
      onDuty: false,
      createdAt: now,
      updatedAt: now,
    });
    console.log('[SEED] Created platform super admin (superadmin@kalas.io).');
  }
}
