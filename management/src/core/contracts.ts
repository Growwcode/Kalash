export interface ApiMeta {
  requestId: string;
  nextCursor?: string | null;
  hasMore?: boolean;
  totalCount?: number;
}

export interface ApiResponse<T> {
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorDetail {
  field?: string;
  issue: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: ApiErrorDetail[];
  };
}

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY' | 'ONLINE_PICKUP';
export type OrderStatus =
  | 'DRAFT'
  | 'HOLD'
  | 'PENDING_WAITER'
  | 'CONFIRMED'
  | 'IN_KITCHEN'
  | 'READY'
  | 'SERVED'
  | 'BILL_REQUESTED'
  | 'BILLED'
  | 'PAID'
  | 'CANCELLED';

export type KitchenTicketStatus = 'PENDING' | 'IN_PROGRESS' | 'READY' | 'COMPLETED' | 'RECALLED' | 'CANCELLED';
export type KitchenItemStatus = 'PENDING' | 'IN_PROGRESS' | 'READY';
export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'CLEANING' | 'BILL_REQUESTED' | 'PAID';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'GATEWAY' | 'LOYALTY' | 'WALLET' | 'OTHER' | 'DUE';
export type PaymentStatus = 'PENDING' | 'CAPTURED' | 'FAILED' | 'REVERSED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type TenantStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface MembershipDto {
  id: string;
  userId: string;
  tenantId: string | null;
  tenantName?: string;
  branchIds: string[];
  defaultBranchId?: string | null;
  role: string;
  permissions: string[];
  maxDiscountPercent?: number;
  maxRefundMinor?: number;
  status: string;
}

export interface UserProfileDto {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  platformUser: boolean;
  mfaEnabled: boolean;
  activeTenantId: string | null;
  activeBranchId: string | null;
  activeRole: string;
  permissions: string[];
  memberships: MembershipDto[];
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  mfaRequired?: boolean;
  user: UserProfileDto;
}

export interface TenantDto {
  id: string;
  name: string;
  slug: string;
  category: string;
  region: string;
  status: TenantStatus;
  ownerEmail: string;
  ownerName: string;
  planId: string;
  planName?: string;
  branchCount: number;
  deviceCount: number;
  suspensionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPlanDto {
  id: string;
  code: string;
  name: string;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  currency: string;
  trialDays: number;
  maxBranches: number;
  maxUsers: number;
  maxDevices: number;
  maxStorageMb: number;
  entitlements: string[];
  active: boolean;
}

export interface SubscriptionDto {
  id: string;
  tenantId: string;
  tenantName?: string;
  planId: string;
  planName?: string;
  status: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'GRACE_PERIOD' | 'CANCELLED';
  billingInterval: 'MONTHLY' | 'ANNUAL';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  amountMinor: number;
  currency: string;
}

export interface PlatformInvoiceDto {
  id: string;
  tenantId: string;
  tenantName?: string;
  invoiceNumber: string;
  amountMinor: number;
  currency: string;
  status: 'ISSUED' | 'PAID' | 'FAILED' | 'VOID';
  gatewayReference?: string;
  issuedAt: string;
  paidAt?: string;
}

export interface FeatureFlagDto {
  id: string;
  key: string;
  name: string;
  description: string;
  enabledGlobally: boolean;
  killSwitchActive: boolean;
  enabledPlans: string[];
  enabledTenants: string[];
  enabledRegions: string[];
  rolloutPercent: number;
  updatedBy: string;
  updatedAt: string;
}

export interface SupportTicketDto {
  id: string;
  tenantId: string;
  tenantName?: string;
  subject: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'IN_PROGRESS' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
  assignedTo?: string;
  supportConsentGranted: boolean;
  supportConsentExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementDto {
  id: string;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  targetAudience: 'ALL_TENANTS' | 'PLAN_SPECIFIC' | 'REGION_SPECIFIC';
  publishedAt: string;
  publishedBy: string;
}

export interface PlatformOverviewDto {
  totalTenants: number;
  activeTenants: number;
  trialTenants: number;
  suspendedTenants: number;
  activeSubscriptions: number;
  renewalsDueSoon: number;
  estimatedMrrMinor: number;
  finalizedRevenueMinor: number;
  failedPaymentsCount: number;
  openSupportTickets: number;
  serviceHealthStatus: 'HEALTHY' | 'DEGRADED' | 'OUTAGE';
  currency: string;
}

export interface AuditLogDto {
  id: string;
  tenantId?: string | null;
  branchId?: string | null;
  actorUserId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string;
  oldValue?: unknown;
  newValue?: unknown;
  createdAt: string;
}

export interface PrinterRouteConfigDto {
  stationCode: string;
  printerName: string;
  printerIp: string;
  paperWidth: '80mm' | '58mm' | string;
  autoPrint: boolean;
  enabled: boolean;
}

export interface AggregatorConfigDto {
  swiggyEnabled: boolean;
  zomatoEnabled: boolean;
  ondcEnabled: boolean;
  aggregatorMarkupPercent: number;
  autoAcceptOrders: boolean;
}

export interface HotelWebsiteConfigDto {
  templateStyle?: 'forest' | 'classic' | 'bistro' | 'dark' | string;
  primaryBgColor?: string;
  surfaceBgColor?: string;
  accentColor?: string;
  textColor?: string;
  headline?: string;
  tagline?: string;
  aboutText?: string;
  logoImageUrl?: string;
  heroImageUrl?: string;
  experienceTitle?: string;
  experienceText?: string;
  experienceImageUrl?: string;
  experienceSecondaryImageUrl?: string;
  galleryImageUrls?: string[];
  ctaLabel?: string;
  badgeText?: string;
  highlights?: string;
  address?: string;
  phone?: string;
  email?: string;
  businessHours?: string;
  showPopularMenu?: boolean;
}

export interface HotelSettingsDto {
  id: string;
  tenantId: string;
  businessName: string;
  legalName: string;
  taxId: string;
  currency: string;
  timezone: string;
  defaultTaxRateBps: number;
  serviceChargeBps: number;
  receiptHeader: string;
  receiptFooter: string;
  invoicePrefix: string;
  maxManagerDiscountPercent: number;
  maxManagerRefundMinor: number;
  printerRoutes?: PrinterRouteConfigDto[];
  aggregators?: AggregatorConfigDto;
  website?: HotelWebsiteConfigDto;
}

export interface BranchDto {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  timezone: string;
  businessHours: string;
  taxRateBps: number;
  serviceChargeBps: number;
  status: 'OPEN' | 'CLOSED' | 'PAUSED';
  onlineOrderingEnabled: boolean;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  latitude?: number | null;
  longitude?: number | null;
  qrRadiusMeters?: number;
  qrGeofenceEnabled?: boolean;
  kitchenStations: string[];
  deviceCount: number;
}

export interface StaffMemberDto {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  role: string;
  branchIds: string[];
  permissions: string[];
  maxDiscountPercent: number;
  maxRefundMinor: number;
  status: 'ACTIVE' | 'INVITED' | 'DEACTIVATED';
  onDuty?: boolean;
}

export interface MenuCategoryDto {
  id: string;
  tenantId: string;
  branchId?: string | null;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface MenuVariantDto {
  id: string;
  name: string;
  priceDeltaMinor: number;
}

export interface MenuModifierDto {
  id: string;
  name: string;
  priceMinor: number;
  available: boolean;
}

export interface MenuAddonOptionDto {
  id: string;
  name: string;
  priceMinor: number;
  variantPricesMinor?: Record<string, number>;
  available: boolean;
}

export interface MenuAddonGroupDto {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: MenuAddonOptionDto[];
}

export interface MenuItemDto {
  id: string;
  tenantId: string;
  branchId?: string | null;
  categoryId: string;
  categoryName?: string;
  name: string;
  description: string;
  basePriceMinor: number;
  takeawayPriceMinor?: number;
  deliveryPriceMinor?: number;
  currency: string;
  taxRateBps: number;
  station: string;
  vegetarian: boolean;
  dietaryType?: 'VEG' | 'NON_VEG' | 'EGG';
  shortCode?: string;
  favorite?: boolean;
  available: boolean;
  prepTimeMinutes: number;
  variants: MenuVariantDto[];
  modifiers: MenuModifierDto[];
  addonGroups?: MenuAddonGroupDto[];
  includedItems?: string[];
  imageUrl?: string;
}

export interface FloorSectionDto {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  assignedWaiterId?: string | null;
  assignedWaiterName?: string | null;
}

export interface ReservationSummaryDto {
  id: string;
  customerName: string;
  customerPhone?: string;
  guestCount?: number;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
  source?: string;
  slotLabel: string;
}

export interface DiningTableDto {
  id: string;
  tenantId: string;
  branchId: string;
  sectionId: string;
  sectionName: string;
  tableNumber: string;
  capacity: number;
  status: TableStatus;
  assignedWaiterId?: string | null;
  assignedWaiterName?: string | null;
  activeOrderId?: string | null;
  guestCount?: number;
  occupiedSince?: string | null;
  reservationName?: string;
  reservationPhone?: string;
  reservationTime?: string;
  reservationStartDate?: string;
  reservationEndDate?: string;
  reservationStartTime?: string;
  reservationEndTime?: string;
  upcomingReservations?: ReservationSummaryDto[];
}

export interface OrderItemSnapshotDto {
  lineId: string;
  menuItemId: string;
  nameSnapshot: string;
  variantName?: string;
  quantity: number;
  unitPriceMinor: number;
  modifierTotalMinor: number;
  modifiers: { id: string; name: string; priceMinor: number }[];
  station: string;
  notes?: string;
  kitchenStatus: KitchenItemStatus;
}

export interface OrderTotalsDto {
  subtotalMinor: number;
  discountMinor: number;
  serviceChargeMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
}

export interface OrderDto {
  id: string;
  tenantId: string;
  branchId: string;
  orderNumber: string;
  orderType: OrderType;
  tableId?: string | null;
  tableNumber?: string | null;
  sectionName?: string | null;
  chairNumbers?: number[];
  customerId?: string | null;
  customerName?: string | null;
  status: OrderStatus;
  items: OrderItemSnapshotDto[];
  totals: OrderTotalsDto;
  discountReason?: string;
  appliedCoupon?: string;
  createdBy: string;
  createdByName: string;
  sourceDeviceId?: string;
  revision: number;
  version: number;
  paxCount?: number;
  orderNote?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  assignedWaiterId?: string;
  assignedWaiterName?: string;
  complimentary?: boolean;
  loyaltyApplied?: boolean;
  sendFeedbackSms?: boolean;
  bogoApplied?: boolean;
  kotCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface KitchenTicketItemDto {
  lineId: string;
  menuItemId: string;
  name: string;
  variantName?: string;
  quantity: number;
  modifiers: string[];
  notes?: string;
  status: KitchenItemStatus;
}

export interface KitchenTicketDto {
  id: string;
  tenantId: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  ticketNumber: string;
  revision: number;
  tableId?: string | null;
  tableNumber?: string | null;
  sectionName?: string | null;
  orderType: OrderType;
  station: string;
  status: KitchenTicketStatus;
  priority: 'NORMAL' | 'HIGH' | 'RUSH';
  targetPrepMinutes: number;
  items: KitchenTicketItemDto[];
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface InvoiceDto {
  id: string;
  tenantId: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  invoiceNumber: string;
  tableId?: string | null;
  tableNumber?: string | null;
  sectionName?: string | null;
  orderType?: OrderType;
  customerName?: string | null;
  paxCount?: number | null;
  complimentary?: boolean;
  immutable: boolean;
  subtotalMinor: number;
  discountMinor: number;
  serviceChargeMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  currency: string;
  status: 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'REFUNDED' | 'CREDITED';
  reprintCount: number;
  issuedBy: string;
  issuedAt: string;
  items: OrderItemSnapshotDto[];
}

export interface PaymentDto {
  id: string;
  tenantId: string;
  branchId: string;
  invoiceId: string;
  orderId: string;
  method: PaymentMethod;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  providerReference: string;
  idempotencyKey: string;
  capturedBy: string;
  capturedAt: string;
}

export interface RefundRecordDto {
  id: string;
  tenantId: string;
  branchId: string;
  paymentId: string;
  invoiceId: string;
  amountMinor: number;
  currency: string;
  reason: string;
  status: ApprovalStatus | 'PROCESSED';
  requestedBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface CashMovementDto {
  id: string;
  type: 'OPENING_FLOAT' | 'CASH_IN' | 'CASH_OUT' | 'SAFE_DROP' | 'PAYMENT';
  amountMinor: number;
  reason: string;
  recordedBy: string;
  recordedAt: string;
}

export interface CashShiftDto {
  id: string;
  tenantId: string;
  branchId: string;
  cashierId: string;
  cashierName: string;
  status: 'OPEN' | 'CLOSED';
  openingFloatMinor: number;
  cashSalesMinor: number;
  expectedCashMinor: number;
  countedCashMinor?: number;
  varianceMinor?: number;
  currency: string;
  movements: CashMovementDto[];
  openedAt: string;
  closedAt?: string;
  closeNotes?: string;
}

export interface ApprovalRequestDto {
  id: string;
  tenantId: string;
  branchId: string;
  type: 'DISCOUNT' | 'VOID_ORDER' | 'REFUND' | 'STOCK_ADJUSTMENT' | 'PURCHASE_ORDER';
  targetId: string;
  targetLabel: string;
  amountMinor: number;
  reason: string;
  status: ApprovalStatus;
  requestedBy: string;
  requestedByName: string;
  decidedBy?: string;
  decisionNote?: string;
  createdAt: string;
  decidedAt?: string;
}

export interface IngredientDto {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  unit: string;
  currentQuantity: number;
  reorderThreshold: number;
  unitCostMinor: number;
  currency: string;
  lowStock: boolean;
  batchCode?: string;
  expiryDate?: string;
}

export interface SupplierDto {
  id: string;
  tenantId: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  categories: string[];
}

export interface PurchaseOrderDto {
  id: string;
  tenantId: string;
  branchId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'CANCELLED';
  totalCostMinor: number;
  currency: string;
  items: { ingredientId: string; ingredientName: string; quantity: number; unit: string; unitCostMinor: number }[];
  requestedBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface ExpenseDto {
  id: string;
  tenantId: string;
  branchId: string;
  category: string;
  description: string;
  amountMinor: number;
  currency: string;
  recordedBy: string;
  referenceId?: string;
  incurredAt: string;
}

export interface StockMovementDto {
  id: string;
  tenantId: string;
  branchId: string;
  ingredientId: string;
  ingredientName: string;
  movementType: 'OPENING_STOCK' | 'RECEIPT' | 'ORDER_DEDUCTION' | 'VOID_RESTORE' | 'WASTAGE' | 'ADJUSTMENT' | 'TRANSFER';
  deltaQuantity: number;
  unit: string;
  referenceId?: string;
  reason?: string;
  recordedBy?: string;
  createdAt: string;
}

export interface RecipeLineDto {
  ingredientId: string;
  ingredientName: string;
  quantityPerServing: number;
  unit: string;
}

export interface RecipeDto {
  id: string;
  tenantId: string;
  menuItemId: string;
  menuItemName: string;
  lines: RecipeLineDto[];
}

export interface CustomerProfileDto {
  id: string;
  tenantId: string;
  fullName: string;
  email: string;
  phone: string;
  loyaltyPoints: number;
  tier: string;
  marketingOptIn: boolean;
  totalOrders: number;
  totalSpentMinor: number;
}

export interface FeedbackDto {
  id: string;
  tenantId: string;
  branchId: string;
  orderId?: string;
  customerName: string;
  rating: number;
  comment: string;
  status: 'OPEN' | 'RESOLVED';
  resolutionNote?: string;
  createdAt: string;
}

export interface SyncStatusDto {
  nodeMode: 'CLOUD' | 'LOCAL_EDGE';
  edgeConnectedToCloud: boolean;
  pendingEventsCount: number;
  failedEventsCount: number;
  oldestPendingAgeSeconds: number;
  lastSuccessfulSyncAt?: string | null;
  cursorPosition: number;
}

export interface PublicRestaurantDto {
  tenantId: string;
  tenantName: string;
  slug: string;
  branchId: string;
  branchName: string;
  address: string;
  businessHours: string;
  currency: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
}

export interface CartQuoteRequest {
  tenantId: string;
  branchId: string;
  orderType: OrderType;
  couponCode?: string;
  redeemPoints?: number;
  items: { menuItemId: string; variantId?: string; modifierIds: string[]; quantity: number }[];
}

export interface CartQuoteResponse {
  subtotalMinor: number;
  discountMinor: number;
  serviceChargeMinor: number;
  deliveryFeeMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  appliedCoupon?: string | null;
}

export interface OfflineQueuedCommand<TPayload = unknown> {
  commandId: string;
  idempotencyKey: string;
  endpoint: string;
  method: 'POST' | 'PATCH' | 'PUT';
  payload: TPayload;
  description: string;
  createdAtDevice: string;
  attempts: number;
  status: 'QUEUED' | 'SYNCING' | 'FAILED';
  lastError?: string;
}

export interface KitchenStationDto {
  id: string;
  tenantId: string;
  branchId: string;
  code: string;
  name: string;
  targetPrepMinutes: number;
  active: boolean;
}

export interface SyncEventDto {
  id: string;
  eventId: string;
  commandId?: string;
  branchId?: string;
  deviceId?: string;
  aggregateType: string;
  aggregateId: string;
  aggregateVersion: number;
  eventType: string;
  acceptedAtEdge?: string;
  ingestedAtCloud: string;
}

export interface WaiterCallDto {
  id: string;
  tenantId: string;
  branchId: string;
  tableId: string;
  tableNumber: string;
  sectionName?: string | null;
  seatLabel?: string;
  customerName?: string;
  reason?: 'ASSISTANCE' | 'BILL_REQUEST' | string;
  orderId?: string | null;
  orderNumber?: string | null;
  totalMinor?: number | null;
  note?: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'COMPLETED';
  createdAt: string;
  acknowledgedBy?: string;
  acknowledgedByName?: string;
  acknowledgedByRole?: string;
  acknowledgedAt?: string;
  completedBy?: string;
  completedByName?: string;
  completedByRole?: string;
  completedAt?: string;
}

export interface PromoCouponDto {
  id: string;
  tenantId: string;
  code: string;
  title: string;
  description: string;
  discountType: 'PERCENT' | 'FLAT';
  percentOff: number;
  flatOffMinor: number;
  minOrderMinor: number;
  maxDiscountMinor: number;
  validFrom?: string;
  validUntil?: string;
  happyHourOnly: boolean;
  happyHourStart?: string;
  happyHourEnd?: string;
  active: boolean;
  usageCount: number;
}

export interface CampaignRecordDto {
  id: string;
  tenantId: string;
  title: string;
  channel: 'WHATSAPP' | 'SMS' | 'EMAIL' | string;
  targetTier: string;
  couponCode?: string;
  message: string;
  recipientCount: number;
  sentByEmail: string;
  sentAt: string;
}

export interface StaffShiftLogDto {
  id: string;
  tenantId: string;
  branchId?: string;
  membershipId: string;
  staffName: string;
  staffRole: string;
  shiftLabel: string;
  scheduledStart: string;
  scheduledEnd: string;
  clockInAt: string;
  clockOutAt?: string | null;
  durationMinutes: number;
  status: 'CLOCKED_IN' | 'CLOCKED_OUT';
  notes?: string;
}

export interface DayCloseRecordDto {
  id: string;
  tenantId: string;
  branchId?: string | null;
  businessDate: string;
  grossSalesMinor: number;
  discountsMinor: number;
  netSalesMinor: number;
  taxMinor: number;
  serviceChargeMinor: number;
  cashCollectedMinor: number;
  upiCollectedMinor: number;
  cardCollectedMinor: number;
  otherCollectedMinor: number;
  totalCollectedMinor: number;
  refundsMinor: number;
  expensesMinor: number;
  varianceMinor: number;
  ordersCount: number;
  cancelledCount: number;
  invoicesCount: number;
  closedByEmail: string;
  closedAt: string;
  notes?: string;
}

export interface ZReportDto {
  businessDate: string;
  branchId?: string | null;
  grossSalesMinor: number;
  discountsMinor: number;
  netSalesMinor: number;
  taxMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  serviceChargeMinor: number;
  cashCollectedMinor: number;
  upiCollectedMinor: number;
  cardCollectedMinor: number;
  otherCollectedMinor: number;
  totalCollectedMinor: number;
  refundsMinor: number;
  expensesMinor: number;
  varianceMinor: number;
  ordersCount: number;
  cancelledCount: number;
  invoicesCount: number;
  currency: string;
}

export interface Gstr1SlabDto {
  rateBps: number;
  ratePercent: number;
  orderCount: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  totalTaxMinor: number;
  grossInclusiveMinor: number;
}

export interface Gstr1SummaryDto {
  gstin: string;
  legalName: string;
  orderCount: number;
  totalTaxableMinor: number;
  totalCgstMinor: number;
  totalSgstMinor: number;
  totalTaxMinor: number;
  slabs: Gstr1SlabDto[];
  currency: string;
}

export interface PosCheckoutResultDto {
  order: OrderDto;
  invoice: InvoiceDto;
  payment: PaymentDto | null;
}

