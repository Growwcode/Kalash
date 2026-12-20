import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Building2,
  Check,
  ChefHat,
  Clock,
  CreditCard,
  Flame,
  Package,
  PackageCheck,
  Shield,
  Store,
  Truck,
  UserCheck,
  Users,
  UserX,
  UtensilsCrossed,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { formatMoneyMinor } from '../../../core/permissions';
import type {
  ApprovalRequestDto,
  BranchDto,
  DiningTableDto,
  IngredientDto,
  OrderDto,
  PurchaseOrderDto,
  RecipeDto,
  StaffMemberDto,
  StockMovementDto,
  SupplierDto,
} from '../../../core/contracts';
import { Live3DStageShell } from './Live3DScenes';

function clampPct(value: number, max = 100): number {
  return Math.max(4, Math.min(max, Math.round(value)));
}

function initialsOf(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function MiniRingGauge({ pct, color }: { pct: number; color: string }) {
  const radius = 13;
  const circum = 2 * Math.PI * radius;
  const dash = Math.max(0, Math.min(circum, (pct / 100) * circum));
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="17" cy="17" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="4" />
      <circle
        cx="17"
        cy="17"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circum}`}
        transform="rotate(-90 17 17)"
      />
    </svg>
  );
}

/* 1. Dashboard: Live 3D Hotel Command Twin */
export function DashboardLiveTwin3DScene({
  grossSalesMinor,
  collectedMinor,
  expenseMinor,
  occupiedTables,
  totalTables,
  activeOrdersCount,
  kitchenBacklog,
  lateKotCount = 0,
  lowStockCount,
  incomingPoCount = 0,
  pendingApprovalsCount,
  openWaiterCallsCount,
  openShiftCount = 0,
  openDrawerCashMinor = 0,
  onDutyStaffCount = 0,
  totalActiveStaffCount = 0,
  avgRating = 0,
  feedbackCount = 0,
  branches,
  orders,
  approvals,
  ingredients,
  tables,
  onNavigate,
}: {
  grossSalesMinor: number;
  collectedMinor: number;
  expenseMinor: number;
  occupiedTables: number;
  totalTables: number;
  activeOrdersCount: number;
  kitchenBacklog: number;
  lateKotCount?: number;
  lowStockCount: number;
  incomingPoCount?: number;
  pendingApprovalsCount: number;
  openWaiterCallsCount: number;
  openShiftCount?: number;
  openDrawerCashMinor?: number;
  onDutyStaffCount?: number;
  totalActiveStaffCount?: number;
  avgRating?: number;
  feedbackCount?: number;
  branches: BranchDto[];
  orders: OrderDto[];
  approvals: ApprovalRequestDto[];
  ingredients: IngredientDto[];
  tables: DiningTableDto[];
  onNavigate?: (route: string) => void;
}) {
  const occupancyPct = totalTables > 0 ? clampPct((occupiedTables / totalTables) * 100) : 8;
  const kitchenLoadPct = clampPct(Math.min(100, (kitchenBacklog + activeOrdersCount) * 14));
  const netRatioPct = grossSalesMinor > 0 ? clampPct((collectedMinor / Math.max(grossSalesMinor, 1)) * 100) : 70;
  const healthyIngredients = Math.max(0, ingredients.length - lowStockCount);
  const stockHealthPct = ingredients.length > 0 ? clampPct((healthyIngredients / ingredients.length) * 100) : 100;

  const branchCards = useMemo(
    () =>
      branches.map((b) => {
        const bTables = tables.filter((t) => t.branchId === b.id);
        const bBusy = bTables.filter((t) => t.status !== 'AVAILABLE').length;
        const bOrders = orders.filter((o) => o.branchId === b.id && !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status));
        const bPending = approvals.filter((a) => a.branchId === b.id && a.status === 'PENDING').length;
        return { branch: b, totalTables: bTables.length, busyTables: bBusy, activeOrders: bOrders.length, pendingApprovals: bPending };
      }),
    [branches, tables, orders, approvals]
  );

  const attentionCount = openWaiterCallsCount + pendingApprovalsCount + lowStockCount + lateKotCount;
  const summaryText =
    attentionCount > 0
      ? `${openWaiterCallsCount} waiter call(s) · ${lateKotCount} late KOT(s) · ${pendingApprovalsCount} approval(s) · ${lowStockCount} low-stock SKU(s)`
      : `All systems smooth: ${occupiedTables}/${totalTables} tables · ${activeOrdersCount} active order(s) · ${onDutyStaffCount}/${totalActiveStaffCount} staff on duty`;

  return (
    <Live3DStageShell
      title="Hotel Live Twin — Whole Business at a Glance"
      subtitle="See Dining Floor, Kitchen, Cash & Approvals, Pantry Stock, Team Duty, and Outlets live. Click any 3D block to open it."
      summaryText={summaryText}
      summaryAlert={attentionCount > 0}
      legend={
        <>
          <span>Click any zone block below to jump right in</span>
          <div className="k-row" style={{ gap: 6, marginLeft: 'auto' }}>
            <button
              type="button"
              className="k-btn k-btn-sm"
              onClick={() => onNavigate?.('staff')}
            >
              Staff On Duty: {onDutyStaffCount}/{totalActiveStaffCount}
            </button>
            <button
              type="button"
              className="k-btn k-btn-sm"
              onClick={() => onNavigate?.('finance')}
            >
              Cash Counters Open: {openShiftCount}
            </button>
            {feedbackCount > 0 && (
              <button
                type="button"
                className="k-btn k-btn-sm"
                onClick={() => onNavigate?.('customers')}
              >
                Guest Score: {avgRating.toFixed(1)}★
              </button>
            )}
          </div>
        </>
      }
    >
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, transformStyle: 'preserve-3d' }}>
          <div className="k3d-twin-grid">
            {/* Zone 1: Dining Hall & Waiter Calls */}
            <button
              type="button"
              className={`k3d-zone-block ${openWaiterCallsCount > 0 ? 'is-alert' : occupiedTables > 0 ? 'is-good' : ''}`}
              onClick={() => onNavigate?.(openWaiterCallsCount > 0 ? 'orders' : 'tables')}
            >
              <div className="k-between">
                <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <UtensilsCrossed size={14} color={openWaiterCallsCount > 0 ? '#d92b2b' : '#059669'} />
                  Dining Floor
                </span>
                <span className={`k-badge ${openWaiterCallsCount > 0 ? 'k-badge-danger' : 'k-badge-success'}`}>
                  {occupiedTables}/{totalTables} busy
                </span>
              </div>
              <div className="k-between">
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                  {openWaiterCallsCount > 0 ? `${openWaiterCallsCount} Table Call` : `${occupancyPct}% Full`}
                </div>
                <MiniRingGauge pct={occupancyPct} color={openWaiterCallsCount > 0 ? '#d92b2b' : '#059669'} />
              </div>
              <div className="k3d-mini-meter">
                <div
                  className="k3d-mini-meter-fill"
                  style={{
                    width: `${occupancyPct}%`,
                    background: openWaiterCallsCount > 0 ? '#d92b2b' : '#059669',
                  }}
                />
              </div>
              <div className="k-between k-muted" style={{ fontSize: 11 }}>
                <span>{openWaiterCallsCount > 0 ? 'Needs waiter response' : 'Floor occupancy steady'}</span>
                <ArrowRight size={12} />
              </div>
            </button>

            {/* Zone 2: Kitchen Stations */}
            <button
              type="button"
              className={`k3d-zone-block ${lateKotCount > 0 ? 'is-alert' : kitchenBacklog > 0 || activeOrdersCount > 0 ? 'is-warn' : 'is-good'}`}
              onClick={() => onNavigate?.('kitchen')}
            >
              <div className="k-between">
                <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <Flame size={14} color={lateKotCount > 0 ? '#d92b2b' : '#ea580c'} />
                  Kitchen Pass
                </span>
                <span className={`k-badge ${lateKotCount > 0 ? 'k-badge-danger' : kitchenBacklog > 0 ? 'k-badge-warning' : 'k-badge-neutral'}`}>
                  {lateKotCount > 0 ? `${lateKotCount} LATE` : `${kitchenBacklog} KOTs`}
                </span>
              </div>
              <div className="k-between">
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                  {activeOrdersCount} Live Orders
                </div>
                <MiniRingGauge pct={kitchenLoadPct} color={lateKotCount > 0 ? '#d92b2b' : '#ea580c'} />
              </div>
              <div className="k3d-mini-meter">
                <div
                  className="k3d-mini-meter-fill"
                  style={{ width: `${kitchenLoadPct}%`, background: lateKotCount > 0 ? '#d92b2b' : '#ea580c' }}
                />
              </div>
              <div className="k-between k-muted" style={{ fontSize: 11 }}>
                <span>{lateKotCount > 0 ? `${lateKotCount} dish ticket overdue` : kitchenBacklog > 0 ? 'Cooking on stations' : 'Kitchen queue clear'}</span>
                <ArrowRight size={12} />
              </div>
            </button>

            {/* Zone 3: Billing & Approvals */}
            <button
              type="button"
              className={`k3d-zone-block ${pendingApprovalsCount > 0 ? 'is-warn' : 'is-info'}`}
              onClick={() => onNavigate?.('billing')}
            >
              <div className="k-between">
                <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <CreditCard size={14} color="#2563eb" />
                  Cash &amp; Approvals
                </span>
                <span className={`k-badge ${pendingApprovalsCount > 0 ? 'k-badge-warning' : 'k-badge-info'}`}>
                  {pendingApprovalsCount} pending
                </span>
              </div>
              <div className="k-between">
                <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--text)' }}>
                  {formatMoneyMinor(collectedMinor)}
                </div>
                <MiniRingGauge pct={netRatioPct} color="#2563eb" />
              </div>
              <div className="k3d-mini-meter">
                <div
                  className="k3d-mini-meter-fill"
                  style={{ width: `${netRatioPct}%`, background: '#2563eb' }}
                />
              </div>
              <div className="k-between k-muted" style={{ fontSize: 11 }}>
                <span>
                  {openShiftCount > 0
                    ? `Till: ${formatMoneyMinor(openDrawerCashMinor)}`
                    : `Exp: ${formatMoneyMinor(expenseMinor)}`}
                </span>
                <ArrowRight size={12} />
              </div>
            </button>

            {/* Zone 4: Pantry & Low Stock */}
            <button
              type="button"
              className={`k3d-zone-block ${lowStockCount > 0 ? 'is-alert' : 'is-good'}`}
              onClick={() => onNavigate?.('inventory')}
            >
              <div className="k-between">
                <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <Package size={14} color={lowStockCount > 0 ? '#d92b2b' : '#059669'} />
                  Pantry Stock
                </span>
                <span className={`k-badge ${lowStockCount > 0 ? 'k-badge-danger' : 'k-badge-success'}`}>
                  {lowStockCount > 0 ? `${lowStockCount} low` : 'Healthy'}
                </span>
              </div>
              <div className="k-between">
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)' }}>
                  {ingredients.length} Items
                </div>
                <MiniRingGauge pct={stockHealthPct} color={lowStockCount > 0 ? '#d92b2b' : '#059669'} />
              </div>
              <div className="k3d-mini-meter">
                <div
                  className="k3d-mini-meter-fill"
                  style={{
                    width: `${stockHealthPct}%`,
                    background: lowStockCount > 0 ? '#d92b2b' : '#059669',
                  }}
                />
              </div>
              <div className="k-between k-muted" style={{ fontSize: 11 }}>
                <span>
                  {incomingPoCount > 0
                    ? `${incomingPoCount} incoming PO(s)`
                    : lowStockCount > 0
                      ? 'Reorder needed now'
                      : 'Stock levels healthy'}
                </span>
                <ArrowRight size={12} />
              </div>
            </button>
          </div>

          {/* Multi-Branch Mini Strip */}
          {branchCards.length > 0 && (
            <div className="k3d-lane-pad" style={{ padding: '10px 12px' }}>
              <div className="k-between" style={{ marginBottom: 6 }}>
                <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                  <Building2 size={14} color="var(--primary)" />
                  Outlets Live Status ({branches.filter((b) => b.status === 'OPEN').length} / {branches.length} Open)
                </span>
                <button
                  type="button"
                  className="k-btn k-btn-sm"
                  onClick={() => onNavigate?.('branches')}
                >
                  Manage Outlets →
                </button>
              </div>
              <div className="k-row" style={{ gap: 10 }}>
                {branchCards.map(({ branch, totalTables: bt, busyTables, activeOrders, pendingApprovals }) => (
                  <button
                    key={branch.id}
                    type="button"
                    className="k3d-order-cube"
                    style={{
                      flex: '1 1 200px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderLeftColor: branch.status === 'OPEN' ? '#059669' : '#d97706',
                    }}
                    onClick={() => onNavigate?.('branches')}
                  >
                    <div className="k-between">
                      <strong style={{ fontSize: 12.5 }}>{branch.name}</strong>
                      <span className={`k-badge ${branch.status === 'OPEN' ? 'k-badge-success' : 'k-badge-warning'}`}>
                        {branch.status}
                      </span>
                    </div>
                    <div className="k-muted" style={{ fontSize: 11, marginTop: 4 }}>
                      <span className="k-mono">{branch.code}</span> · {busyTables}/{bt} tables · {activeOrders} orders
                      {pendingApprovals > 0 ? ` · ${pendingApprovals} approval` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Live3DStageShell>
  );
}

/* 2. Inventory & Recipes: 3D Pantry Canister Rack */
export function InventoryWarehouse3DScene({
  ingredients,
  recipes,
  movements,
  onAdjustIngredient,
  onSelectRecipe,
}: {
  ingredients: IngredientDto[];
  recipes: RecipeDto[];
  movements: StockMovementDto[];
  onAdjustIngredient: (ing: IngredientDto) => void;
  onSelectRecipe?: (recipe: RecipeDto) => void;
}) {
  const [filterMode, setFilterMode] = useState<'ALL' | 'LOW' | 'HEALTHY'>('ALL');
  const lowCount = useMemo(() => ingredients.filter((i) => i.lowStock).length, [ingredients]);

  const visibleIngredients = useMemo(
    () =>
      ingredients
        .filter((i) => (filterMode === 'LOW' ? i.lowStock : filterMode === 'HEALTHY' ? !i.lowStock : true))
        .slice(0, 12),
    [ingredients, filterMode]
  );

  const recentMoves = useMemo(() => movements.slice(0, 4), [movements]);

  return (
    <Live3DStageShell
      title="3D Pantry Canisters & Recipe Flow"
      subtitle="Each clear jar shows live stock height against the red dashed reorder limit. Click any jar to Adjust stock or record Wastage."
      summaryText={
        lowCount > 0
          ? `${lowCount} ingredient jar(s) below reorder threshold — click red jars to restock or raise a PO`
          : `All ${ingredients.length} pantry canister(s) well stocked · ${recipes.length} dish recipe(s) auto-deducting`
      }
      summaryAlert={lowCount > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#059669' }} /> Healthy Stock
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#d97706' }} /> Near Reorder
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#d92b2b' }} /> Below Red Line (Low)
          </span>
          <div className="k-row" style={{ gap: 6, marginLeft: 'auto' }}>
            {(['ALL', 'LOW', 'HEALTHY'] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={`k-btn k-btn-sm ${filterMode === m ? 'k-btn-primary' : ''}`}
                onClick={() => setFilterMode(m)}
              >
                {m === 'ALL' ? `All (${ingredients.length})` : m === 'LOW' ? `Low (${lowCount})` : `OK (${ingredients.length - lowCount})`}
              </button>
            ))}
          </div>
        </>
      }
    >
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, transformStyle: 'preserve-3d' }}>
          {visibleIngredients.length === 0 ? (
            <div className="k-muted" style={{ textAlign: 'center', padding: 24 }}>
              No ingredient canisters match this filter.
            </div>
          ) : (
            <div className="k3d-rack-grid">
              {visibleIngredients.map((ing) => {
                const maxCapacity = Math.max(ing.reorderThreshold * 2.5, ing.currentQuantity, 10);
                const fillPct = Math.max(5, Math.min(96, Math.round((ing.currentQuantity / maxCapacity) * 100)));
                const thresholdPct = Math.max(8, Math.min(88, Math.round((ing.reorderThreshold / maxCapacity) * 100)));
                const isLow = ing.lowStock;
                const isNear = !isLow && ing.currentQuantity <= ing.reorderThreshold * 1.35;
                const fillBg = isLow
                  ? 'linear-gradient(180deg, #f87171, #d92b2b)'
                  : isNear
                    ? 'linear-gradient(180deg, #fbbf24, #d97706)'
                    : 'linear-gradient(180deg, #34d399, #059669)';
                const stateCls = isLow ? 'is-low' : isNear ? 'is-near' : 'is-ok';

                return (
                  <button
                    key={ing.id}
                    type="button"
                    className={`k3d-canister-card ${stateCls}`}
                    onClick={() => onAdjustIngredient(ing)}
                    title="Click to adjust quantity or log wastage"
                  >
                    {isLow && (
                      <motion.span
                        className="k3d-beacon-ring"
                        style={{ background: '#d92b2b', color: '#fff' }}
                        animate={{ scale: [1, 1.09, 1] }}
                        transition={{ repeat: Infinity, duration: 1.4 }}
                      >
                        <AlertTriangle size={10} /> LOW
                      </motion.span>
                    )}

                    <strong style={{ fontSize: 12.5, lineHeight: 1.25 }}>{ing.name}</strong>

                    <div className="k3d-canister-wrap">
                      <span className="k3d-canister-lid" aria-hidden="true" />
                      <div className="k3d-canister-vessel">
                        <div className="k3d-jar-ticks" aria-hidden="true" />
                        <div
                          className="k3d-reorder-line"
                          style={{ bottom: `${thresholdPct}%` }}
                          title={`Reorder limit: ${ing.reorderThreshold} ${ing.unit}`}
                        />
                        <motion.div
                          className="k3d-canister-fill"
                          style={{ background: fillBg }}
                          initial={{ height: 6 }}
                          animate={{ height: `${fillPct}%` }}
                          transition={{ type: 'spring', stiffness: 160, damping: 20 }}
                        />
                      </div>
                    </div>

                    <div style={{ fontSize: 13, fontWeight: 800 }}>
                      {ing.currentQuantity.toFixed(1)} {ing.unit}
                    </div>
                    <div className="k-muted" style={{ fontSize: 10.5 }}>
                      Min {ing.reorderThreshold} {ing.unit} · {formatMoneyMinor(Math.round(ing.currentQuantity * ing.unitCostMinor), ing.currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom Strip: Active Recipe Links & Recent Stock Moves */}
          {(recipes.length > 0 || recentMoves.length > 0) && (
            <div className="k-grid k-grid-2" style={{ gap: 12 }}>
              <div className="k3d-lane-pad" style={{ minHeight: 'auto', padding: '10px 12px' }}>
                <div className="k-between" style={{ marginBottom: 4 }}>
                  <strong style={{ fontSize: 12 }}>Recipe Auto-Deduction ({recipes.length})</strong>
                  <span className="k-muted" style={{ fontSize: 11 }}>Click to edit</span>
                </div>
                {recipes.slice(0, 3).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="k3d-order-cube"
                    style={{ textAlign: 'left', cursor: 'pointer', borderLeftColor: '#2563eb' }}
                    onClick={() => onSelectRecipe?.(r)}
                  >
                    <strong style={{ fontSize: 12 }}>{r.menuItemName}</strong>
                    <div className="k-muted" style={{ fontSize: 11, marginTop: 2 }}>
                      {r.lines.map((l) => `${l.ingredientName} (${l.quantityPerServing} ${l.unit})`).join(' + ')}
                    </div>
                  </button>
                ))}
                {recipes.length === 0 && <div className="k-muted" style={{ fontSize: 11.5 }}>No recipes linked yet.</div>}
              </div>

              <div className="k3d-lane-pad" style={{ minHeight: 'auto', padding: '10px 12px' }}>
                <div className="k-between" style={{ marginBottom: 4 }}>
                  <strong style={{ fontSize: 12 }}>Latest Stock Movements</strong>
                  <span className="k-muted" style={{ fontSize: 11 }}>Real-time ledger</span>
                </div>
                {recentMoves.map((mv) => {
                  const isIn = mv.deltaQuantity >= 0;
                  return (
                    <div
                      key={mv.id}
                      className="k3d-order-cube"
                      style={{ borderLeftColor: isIn ? '#059669' : '#d92b2b' }}
                    >
                      <div className="k-between" style={{ fontSize: 11.5 }}>
                        <strong>{mv.ingredientName}</strong>
                        <strong style={{ color: isIn ? '#059669' : '#d92b2b' }}>
                          {isIn ? '+' : ''}{mv.deltaQuantity.toFixed(2)} {mv.unit}
                        </strong>
                      </div>
                      <div className="k-muted" style={{ fontSize: 10.5 }}>
                        {mv.movementType.replace(/_/g, ' ')}{mv.reason ? ` · ${mv.reason}` : ''}
                      </div>
                    </div>
                  );
                })}
                {recentMoves.length === 0 && <div className="k-muted" style={{ fontSize: 11.5 }}>No stock movements logged yet.</div>}
              </div>
            </div>
          )}
        </div>
      )}
    </Live3DStageShell>
  );
}

/* 3. Suppliers & PO: 3D Receiving Dock & Transit Pipeline */
export function SupplyChainDock3DScene({
  pos,
  suppliers,
  busyId,
  onApprovePo,
  onReceivePo,
}: {
  pos: PurchaseOrderDto[];
  suppliers: SupplierDto[];
  busyId: string | null;
  onApprovePo: (po: PurchaseOrderDto) => void;
  onReceivePo: (po: PurchaseOrderDto) => void;
}) {
  const requested = useMemo(() => pos.filter((p) => p.status === 'REQUESTED'), [pos]);
  const approved = useMemo(() => pos.filter((p) => p.status === 'APPROVED'), [pos]);
  const received = useMemo(() => pos.filter((p) => p.status === 'RECEIVED').slice(0, 4), [pos]);

  const summaryText =
    requested.length > 0 || approved.length > 0
      ? `${requested.length} PO(s) waiting for your approval · ${approved.length} truck(s) ready to unload into inventory · ${suppliers.length} active vendors`
      : `Dock clear · ${received.length} recent deliveries stocked · ${suppliers.length} approved vendor(s)`;

  return (
    <Live3DStageShell
      title="3D Supply Chain & Receiving Bay"
      subtitle="Track every Purchase Order from Request → Vendor Dispatch → Stock Room unloading. Approve or Receive directly from the 3D dock."
      summaryText={summaryText}
      summaryAlert={requested.length > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#d97706' }} /> 1. Needs Owner Approval
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#2563eb' }} /> 2. Approved &amp; Arriving
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#059669' }} /> 3. Received in Store
          </span>
        </>
      }
    >
      {() => (
        <div className="k3d-dock-grid">
          {/* Lane 1: Requested */}
          <div className="k3d-lane-pad" style={{ borderColor: requested.length > 0 ? '#fcd34d' : 'var(--border)' }}>
            <span className="k3d-flow-arrow" aria-hidden="true">
              <ArrowRight size={12} />
            </span>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  <Clock size={14} color="#d97706" />
                  <strong style={{ fontSize: 13 }}>Bay 01 · PO Requests</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>Waiting owner sign-off</span>
              </div>
              <span className={`k-badge ${requested.length > 0 ? 'k-badge-warning' : 'k-badge-neutral'}`}>
                {requested.length}
              </span>
            </div>

            {requested.length === 0 ? (
              <div className="k-muted" style={{ textAlign: 'center', margin: 'auto 0', padding: 14, fontSize: 12 }}>
                No pending PO approvals
              </div>
            ) : (
              requested.slice(0, 4).map((po) => (
                <div key={po.id} className="k3d-order-cube" style={{ borderLeftColor: '#d97706' }}>
                  <div className="k-between" style={{ fontSize: 12 }}>
                    <strong className="k-mono">{po.poNumber}</strong>
                    <strong>{formatMoneyMinor(po.totalCostMinor, po.currency)}</strong>
                  </div>
                  <div className="k-muted" style={{ fontSize: 11, marginTop: 2 }}>
                    {po.supplierName} · {po.items.length} item(s)
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-primary"
                    style={{ width: '100%', marginTop: 7, minHeight: 26, fontSize: 11 }}
                    disabled={busyId === po.id}
                    onClick={() => onApprovePo(po)}
                  >
                    <Check size={12} /> Approve PO
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Lane 2: In-Transit / Approved */}
          <div className="k3d-lane-pad" style={{ borderColor: approved.length > 0 ? '#93c5fd' : 'var(--border)' }}>
            <span className="k3d-flow-arrow" aria-hidden="true">
              <ArrowRight size={12} />
            </span>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  <Truck size={14} color="#2563eb" />
                  <strong style={{ fontSize: 13 }}>Bay 02 · Arriving Trucks</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>Ready to receive goods</span>
              </div>
              <span className={`k-badge ${approved.length > 0 ? 'k-badge-info' : 'k-badge-neutral'}`}>
                {approved.length}
              </span>
            </div>

            {approved.length === 0 ? (
              <div className="k-muted" style={{ textAlign: 'center', margin: 'auto 0', padding: 14, fontSize: 12 }}>
                No shipments in transit
              </div>
            ) : (
              approved.slice(0, 4).map((po) => (
                <div key={po.id} className="k3d-order-cube" style={{ borderLeftColor: '#2563eb' }}>
                  <div className="k-between" style={{ fontSize: 12 }}>
                    <strong className="k-mono">{po.poNumber}</strong>
                    <strong>{formatMoneyMinor(po.totalCostMinor, po.currency)}</strong>
                  </div>
                  <div className="k-muted" style={{ fontSize: 11, marginTop: 2 }}>
                    {po.supplierName} · {po.items.map((i) => `${i.ingredientName} ${i.quantity}${i.unit}`).slice(0, 2).join(', ')}
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-success"
                    style={{ width: '100%', marginTop: 7, minHeight: 26, fontSize: 11 }}
                    disabled={busyId === po.id}
                    onClick={() => onReceivePo(po)}
                  >
                    <PackageCheck size={12} /> Receive into Stock
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Lane 3: Received */}
          <div className="k3d-lane-pad" style={{ borderColor: '#6ee7b7' }}>
            <div className="k3d-lane-head">
              <div>
                <span className="k-row" style={{ gap: 6 }}>
                  <PackageCheck size={14} color="#059669" />
                  <strong style={{ fontSize: 13 }}>Bay 03 · Stocked &amp; Paid</strong>
                </span>
                <span className="k-muted" style={{ fontSize: 11 }}>Synced to Accounting</span>
              </div>
              <span className="k-badge k-badge-success">{pos.filter((p) => p.status === 'RECEIVED').length}</span>
            </div>

            {received.length === 0 ? (
              <div className="k-muted" style={{ textAlign: 'center', margin: 'auto 0', padding: 14, fontSize: 12 }}>
                Received deliveries will appear here
              </div>
            ) : (
              received.map((po) => (
                <div key={po.id} className="k3d-order-cube" style={{ borderLeftColor: '#059669' }}>
                  <div className="k-between" style={{ fontSize: 12 }}>
                    <strong className="k-mono">{po.poNumber}</strong>
                    <strong style={{ color: '#059669' }}>{formatMoneyMinor(po.totalCostMinor, po.currency)}</strong>
                  </div>
                  <div className="k-muted" style={{ fontSize: 11, marginTop: 2 }}>
                    {po.supplierName} · Stock credited
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </Live3DStageShell>
  );
}

/* 4. Staff & Duty: 3D Role Pods & Shift Floor */
const STAFF_ROLES_ORDER = [
  { key: 'WAITER', title: 'Dining Waiters', icon: <BellRing size={14} color="#d92b2b" /> },
  { key: 'KITCHEN_STAFF', title: 'Kitchen Chefs (KDS)', icon: <ChefHat size={14} color="#ea580c" /> },
  { key: 'CASHIER', title: 'POS Cashiers', icon: <CreditCard size={14} color="#2563eb" /> },
  { key: 'HOTEL_MANAGER', title: 'Branch Managers', icon: <Shield size={14} color="#7c3aed" /> },
  { key: 'HOTEL_ADMIN', title: 'Owners / Co-Admins', icon: <Users size={14} color="#059669" /> },
];

export function StaffDutyFloor3DScene({
  staff,
  branches,
  dutyBusyId,
  onToggleDuty,
  onEditStaff,
}: {
  staff: StaffMemberDto[];
  branches: BranchDto[];
  dutyBusyId: string | null;
  onToggleDuty: (member: StaffMemberDto) => void;
  onEditStaff: (member: StaffMemberDto) => void;
}) {
  const onDutyCount = useMemo(() => staff.filter((s) => s.status === 'ACTIVE' && s.onDuty).length, [staff]);
  const activeCount = useMemo(() => staff.filter((s) => s.status === 'ACTIVE').length, [staff]);

  const pods = useMemo(() => {
    const knownKeys = new Set(STAFF_ROLES_ORDER.map((r) => r.key));
    const grouped = STAFF_ROLES_ORDER.map((r) => ({
      ...r,
      members: staff.filter((s) => s.role === r.key),
    }));
    const otherMembers = staff.filter((s) => !knownKeys.has(s.role));
    if (otherMembers.length > 0) {
      grouped.push({ key: 'OTHER', title: 'Other Staff', icon: <Users size={14} color="#6b7280" />, members: otherMembers });
    }
    return grouped.filter((g) => g.members.length > 0 || g.key !== 'HOTEL_ADMIN');
  }, [staff]);

  return (
    <Live3DStageShell
      title="3D Staff & Shift Duty Floor"
      subtitle="See every department pod at a glance. Click any active employee token to toggle On-Duty / Off-Duty, or press Limits to edit their permissions."
      summaryText={`${onDutyCount} team member(s) On Duty out of ${activeCount} active login(s)`}
      summaryAlert={onDutyCount === 0 && activeCount > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#059669' }} /> On Shift Duty (click to toggle)
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#94a3b8' }} /> Off Duty
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#d1d5db' }} /> Deactivated
          </span>
        </>
      }
    >
      {() => (
        <div className="k3d-pods-grid">
          {pods.map((pod) => {
            const podOnDuty = pod.members.filter((m) => m.status === 'ACTIVE' && m.onDuty).length;
            return (
              <div key={pod.key} className="k3d-role-pod">
                <div className="k-between">
                  <span className="k-row" style={{ gap: 6, fontSize: 12.5, fontWeight: 700 }}>
                    {pod.icon}
                    {pod.title}
                  </span>
                  <span className={`k-badge ${podOnDuty > 0 ? 'k-badge-success' : 'k-badge-neutral'}`}>
                    {podOnDuty}/{pod.members.length} on duty
                  </span>
                </div>

                {pod.members.length === 0 ? (
                  <div className="k-muted" style={{ fontSize: 11.5, padding: '8px 0' }}>
                    No {pod.title.toLowerCase()} added yet.
                  </div>
                ) : (
                  pod.members.map((m) => {
                    const isActive = m.status === 'ACTIVE';
                    const cls = !isActive ? 'is-deactivated' : m.onDuty ? 'is-duty' : 'is-off';
                    const branchText =
                      m.branchIds && m.branchIds.length > 0
                        ? m.branchIds.map((bid) => branches.find((b) => b.id === bid)?.code ?? bid).join(', ')
                        : 'All';
                    return (
                      <div key={m.id} className={`k3d-staff-token ${cls}`} style={{ cursor: 'default' }}>
                        <button
                          type="button"
                          disabled={!isActive || dutyBusyId === m.id}
                          onClick={() => onToggleDuty(m)}
                          style={{
                            flex: 1,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            cursor: isActive ? 'pointer' : 'not-allowed',
                            color: 'var(--text)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 9,
                          }}
                          title={isActive ? 'Click to toggle On / Off Duty' : 'Account deactivated'}
                        >
                          <span className="k3d-staff-avatar">{initialsOf(m.fullName)}</span>
                          <div>
                            <div className="k-row" style={{ gap: 5, fontSize: 12.5, fontWeight: 700 }}>
                              {m.onDuty && isActive ? <UserCheck size={12} color="#059669" /> : <UserX size={12} color="#6b7280" />}
                              {m.fullName}
                            </div>
                            <div className="k-muted" style={{ fontSize: 10.5, marginTop: 1 }}>
                              {branchText} · Disc ≤ {m.maxDiscountPercent ?? 0}%
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="k-btn k-btn-sm"
                          style={{ minHeight: 24, padding: '2px 8px', fontSize: 10.5 }}
                          onClick={() => onEditStaff(m)}
                        >
                          Limits
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}
    </Live3DStageShell>
  );
}

/* 5. Branches & Outlets: 3D Architectural Skyline */
export function BranchesSkyline3DScene({
  branches,
  activeBranchId,
  busyId,
  onFocusBranch,
  onEditBranch,
  onToggleOpen,
}: {
  branches: BranchDto[];
  activeBranchId: string;
  busyId: string | null;
  onFocusBranch: (branchId: string) => void;
  onEditBranch: (branch: BranchDto) => void;
  onToggleOpen: (branch: BranchDto) => void;
}) {
  const openCount = useMemo(() => branches.filter((b) => b.status === 'OPEN').length, [branches]);
  const onlineCount = useMemo(() => branches.filter((b) => b.onlineOrderingEnabled).length, [branches]);

  return (
    <Live3DStageShell
      title="3D Outlets Architectural Skyline"
      subtitle="Each 3D building shows live store status, lit hours, GST rate, and delivery/pickup channels. Switch active branch or pause an outlet with one click."
      summaryText={`${openCount} of ${branches.length} outlet(s) OPEN · ${onlineCount} live on Customer Ordering Portal`}
      summaryAlert={openCount === 0 && branches.length > 0}
      legend={
        <>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#f59e0b' }} /> Lit Windows = Outlet Open
          </span>
          <span className="k-row" style={{ gap: 5 }}>
            <span className="k3d-dot" style={{ background: '#d92b2b' }} /> Crimson Base = Currently Selected Branch
          </span>
        </>
      }
    >
      {() =>
        branches.length === 0 ? (
          <div className="k-muted" style={{ textAlign: 'center', padding: 26 }}>
            No outlets added yet. Click &ldquo;+ Add Branch&rdquo; above to see your 3D skyline.
          </div>
        ) : (
          <div className="k3d-skyline-grid">
            {branches.map((b) => {
              const isSelected = b.id === activeBranchId;
              const isOpen = b.status === 'OPEN';
              const isPaused = b.status === 'PAUSED';
              return (
                <div
                  key={b.id}
                  className={`k3d-branch-tower ${isSelected ? 'is-active-branch' : ''}`}
                >
                  <div className="k3d-tower-roof" aria-hidden="true" />
                  <div className="k-between">
                    <span className="k-row" style={{ gap: 6 }}>
                      <Store size={14} color={isSelected ? '#d92b2b' : '#2563eb'} />
                      <strong className="k-mono" style={{ fontSize: 12 }}>{b.code}</strong>
                    </span>
                    <span
                      className={`k-badge ${isOpen ? 'k-badge-success' : isPaused ? 'k-badge-warning' : 'k-badge-danger'}`}
                    >
                      {b.status}
                    </span>
                  </div>

                  <div>
                    <strong style={{ fontSize: 14 }}>{b.name}</strong>
                    <div className="k-muted" style={{ fontSize: 11 }}>{b.businessHours || '11:00 - 23:00'}</div>
                  </div>

                  <div className="k3d-tower-facade">
                    <div className="k3d-tower-windows">
                      {Array.from({ length: 8 }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`k3d-window-pane ${isOpen ? 'is-lit' : isPaused ? 'is-paused' : ''}`}
                        />
                      ))}
                    </div>
                    <div className="k3d-awning" aria-hidden="true" />
                    <div className="k-between" style={{ fontSize: 10.5, fontWeight: 700 }}>
                      <span>Online: {b.onlineOrderingEnabled ? 'ON' : 'OFF'}</span>
                      <span>Del: {b.deliveryEnabled ? 'ON' : 'OFF'}</span>
                      <span>GST: {(b.taxRateBps / 100).toFixed(1)}%</span>
                    </div>
                  </div>

                  <div className="k-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`k-btn k-btn-sm ${isSelected ? 'k-btn-primary' : ''}`}
                      style={{ flex: 1, minHeight: 28, fontSize: 11 }}
                      onClick={() => onFocusBranch(b.id)}
                    >
                      {isSelected ? 'Focused' : 'Focus Branch'}
                    </button>
                    <button
                      type="button"
                      className={`k-btn k-btn-sm ${isOpen ? '' : 'k-btn-success'}`}
                      style={{ minHeight: 28, fontSize: 11 }}
                      disabled={busyId === b.id}
                      onClick={() => onToggleOpen(b)}
                    >
                      {isOpen ? 'Pause' : 'Open'}
                    </button>
                    <button
                      type="button"
                      className="k-btn k-btn-sm"
                      style={{ minHeight: 28, fontSize: 11 }}
                      onClick={() => onEditBranch(b)}
                    >
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      }
    </Live3DStageShell>
  );
}
