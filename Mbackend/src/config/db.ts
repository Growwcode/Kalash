import { MongoClient, type Collection, type Db, type Document } from 'mongodb';
import { env } from './env.js';

export interface MongoDoc extends Document {
  _id: string;
  [key: string]: any;
}

let client: MongoClient | null = null;
let database: Db | null = null;

function extractDbNameFromUri(uri: string): string | undefined {
  try {
    const withoutQuery = uri.split('?')[0];
    const parts = withoutQuery.split('/');
    if (parts.length >= 4 && parts[3]) {
      return parts[3];
    }
  } catch {
    // ignore
  }
  return undefined;
}

export async function connectDb(): Promise<Db> {
  if (database) return database;
  client = new MongoClient(env.mongoUri, {
    minPoolSize: 5,
    maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 50),
    serverSelectionTimeoutMS: 10_000,
    socketTimeoutMS: 45_000,
    retryWrites: true,
  });
  await client.connect();
  const dbName = env.mongoDatabase || extractDbNameFromUri(env.mongoUri) || 'kalas';
  database = client.db(dbName);
  await ensureIndexes(database);
  console.log(JSON.stringify({ event: 'MONGODB_CONNECTED', database: dbName }));
  return database;
}

export async function pingDb(): Promise<boolean> {
  if (!database) return false;
  try {
    await database.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export function getDb(): Db {
  if (!database) {
    throw new Error('MongoDB not connected. Call connectDb() first.');
  }
  return database;
}

export async function closeDb(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    database = null;
  }
}

export function col<T extends MongoDoc = MongoDoc>(name: string): Collection<T> {
  return getDb().collection<T>(name);
}

/**
 * Exact 1:1 mapping of Spring Data MongoDB collection names.
 */
export const COLLECTIONS = {
  announcements: 'announcements',
  approvalRequests: 'approval_requests',
  auditLogs: 'audit_logs',
  branches: 'branches',
  campaigns: 'campaigns',
  cashShifts: 'cash_shifts',
  customers: 'customers',
  dayCloseRecords: 'day_close_records',
  emailOtps: 'email_otps',
  tables: 'tables',
  expenses: 'expenses',
  featureFlags: 'feature_flags',
  feedback: 'feedback',
  floorSections: 'floor_sections',
  hotels: 'hotels',
  idempotencyRecords: 'idempotency_records',
  ingredients: 'ingredients',
  invoices: 'invoices',
  kitchenStations: 'kitchen_stations',
  kitchenTickets: 'kitchen_tickets',
  mediaFiles: 'media_files',
  memberships: 'memberships',
  menuCategories: 'menu_categories',
  menuItems: 'menu_items',
  orders: 'orders',
  outboxEvents: 'outbox_events',
  payments: 'payments',
  platformInvoices: 'platform_invoices',
  promoCoupons: 'promo_coupons',
  purchaseOrders: 'purchase_orders',
  recipes: 'recipes',
  sessions: 'sessions',
  refunds: 'refunds',
  sequenceCounters: 'sequence_counters',
  staffShiftLogs: 'staff_shift_logs',
  stockMovements: 'stock_movements',
  subscriptions: 'subscriptions',
  subscriptionPlans: 'subscription_plans',
  suppliers: 'suppliers',
  supportTickets: 'support_tickets',
  syncCursors: 'sync_cursors',
  syncEvents: 'sync_events',
  tableReservations: 'table_reservations',
  tenants: 'tenants',
  users: 'users',
  waiterCalls: 'waiter_calls',
} as const;

export function toDto<T = any>(doc: MongoDoc | null | undefined): T | null {
  if (!doc) return null;
  const copy: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (k === '_id' || k === '_class') continue;
    copy[k] = v instanceof Date ? v.toISOString() : v;
  }
  copy.id = doc._id ?? doc.id;
  return copy as T;
}

export function toDtoList<T = any>(docs: MongoDoc[]): T[] {
  return docs.map((d) => toDto<T>(d)!).filter(Boolean);
}

async function ensureIndexes(db: Db): Promise<void> {
  const safeIndex = async (collection: string, spec: Record<string, 1 | -1>, options?: any) => {
    try {
      await db.collection(collection).createIndex(spec, options);
    } catch {
      // ignore if index already exists with different options from Spring Data
    }
  };
  await safeIndex(COLLECTIONS.users, { emailNormalized: 1 }, { unique: true });
  await safeIndex(COLLECTIONS.tenants, { slug: 1 }, { unique: true });
  await safeIndex(COLLECTIONS.tenants, { status: 1 });
  await safeIndex(COLLECTIONS.branches, { tenantId: 1, status: 1 });
  await safeIndex(COLLECTIONS.memberships, { userId: 1, status: 1 });
  await safeIndex(COLLECTIONS.memberships, { tenantId: 1, role: 1 });
  await safeIndex(COLLECTIONS.sessions, { tokenHash: 1 }, { unique: true });
  await safeIndex(COLLECTIONS.sessions, { userId: 1 });
  await safeIndex(COLLECTIONS.sessions, { expiresAt: 1 }, { expireAfterSeconds: 0 });
  await safeIndex(COLLECTIONS.emailOtps, { emailNormalized: 1, purpose: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.emailOtps, { expiresAt: 1 }, { expireAfterSeconds: 0 });
  await safeIndex(COLLECTIONS.orders, { tenantId: 1, branchId: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.orders, { tenantId: 1, branchId: 1, tableId: 1, status: 1 });
  await safeIndex(COLLECTIONS.orders, { customerId: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.kitchenTickets, { tenantId: 1, branchId: 1, status: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.kitchenTickets, { tenantId: 1, branchId: 1, orderId: 1 });
  await safeIndex(COLLECTIONS.invoices, { tenantId: 1, branchId: 1, invoiceNumber: 1 }, { unique: true });
  await safeIndex(COLLECTIONS.invoices, { tenantId: 1, orderId: 1 });
  await safeIndex(COLLECTIONS.invoices, { tenantId: 1, branchId: 1, issuedAt: -1 });
  await safeIndex(COLLECTIONS.payments, { tenantId: 1, branchId: 1, capturedAt: -1 });
  await safeIndex(COLLECTIONS.payments, { tenantId: 1, invoiceId: 1 });
  await safeIndex(COLLECTIONS.cashShifts, { tenantId: 1, branchId: 1, status: 1 });
  await safeIndex(COLLECTIONS.tables, { tenantId: 1, branchId: 1, tableNumber: 1 });
  await safeIndex(COLLECTIONS.tableReservations, { tenantId: 1, branchId: 1, tableId: 1, status: 1, endAt: 1 });
  await safeIndex(COLLECTIONS.menuItems, { tenantId: 1, categoryId: 1 });
  await safeIndex(COLLECTIONS.menuCategories, { tenantId: 1, sortOrder: 1 });
  await safeIndex(COLLECTIONS.ingredients, { tenantId: 1, branchId: 1 });
  await safeIndex(COLLECTIONS.stockMovements, { tenantId: 1, branchId: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.auditLogs, { tenantId: 1, createdAt: -1 });
  await safeIndex(COLLECTIONS.outboxEvents, { syncStatus: 1, occurredAtDevice: 1 });
  await safeIndex(COLLECTIONS.idempotencyRecords, { tenantId: 1, operation: 1, idempotencyKey: 1 }, { unique: true });
  await safeIndex(COLLECTIONS.idempotencyRecords, { createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 48 });
}
