import {
  ArrowRight,
  BellRing,
  ClipboardList,
  Flame,
  Grid,
  PlusCircle,
  Receipt,
} from 'lucide-react';

export type WaiterHomeTarget =
  | 'calls'
  | 'orders'
  | 'new-order'
  | 'bills'
  | 'kitchen'
  | 'tables';

export function HomePage({
  openCallsCount,
  pendingConfirmCount,
  pendingDineInCount = 0,
  pendingTakeAwayCount = 0,
  activeOrdersCount,
  openBillsCount,
  readyFoodCount,
  cookingCount,
  freeTablesCount,
  busyTablesCount,
  onOpen,
}: {
  openCallsCount: number;
  pendingConfirmCount: number;
  pendingDineInCount?: number;
  pendingTakeAwayCount?: number;
  activeOrdersCount: number;
  openBillsCount: number;
  readyFoodCount: number;
  cookingCount: number;
  freeTablesCount: number;
  busyTablesCount: number;
  onOpen: (target: WaiterHomeTarget) => void;
}) {
  const urgentItems: { target: WaiterHomeTarget; text: string; tone: 'danger' | 'success' | 'warning' }[] = [];
  if (openCallsCount > 0) {
    urgentItems.push({
      target: 'calls',
      text: `${openCallsCount} ${openCallsCount === 1 ? 'table is' : 'tables are'} calling you`,
      tone: 'danger',
    });
  }
  if (readyFoodCount > 0) {
    urgentItems.push({
      target: 'kitchen',
      text: `${readyFoodCount} ${readyFoodCount === 1 ? 'order is' : 'orders are'} ready to serve`,
      tone: 'success',
    });
  }
  const pendingSummaryParts: string[] = [];
  if (pendingDineInCount > 0) pendingSummaryParts.push(`${pendingDineInCount} Dine In`);
  if (pendingTakeAwayCount > 0) pendingSummaryParts.push(`${pendingTakeAwayCount} Take Away`);
  const pendingOtherCount = Math.max(0, pendingConfirmCount - pendingDineInCount - pendingTakeAwayCount);
  if (pendingOtherCount > 0) pendingSummaryParts.push(`${pendingOtherCount} Delivery`);

  if (pendingConfirmCount > 0) {
    const label =
      pendingSummaryParts.length === 1
        ? pendingDineInCount === pendingConfirmCount
          ? `${pendingDineInCount} new Dine In ${pendingDineInCount === 1 ? 'order' : 'orders'} came`
          : pendingTakeAwayCount === pendingConfirmCount
            ? `${pendingTakeAwayCount} new Take Away ${pendingTakeAwayCount === 1 ? 'order' : 'orders'} came`
            : `${pendingOtherCount} new Delivery ${pendingOtherCount === 1 ? 'order' : 'orders'} came`
        : `${pendingSummaryParts.join(' · ')} new orders came`;
    urgentItems.push({
      target: 'orders',
      text: label,
      tone: 'warning',
    });
  }
  if (openBillsCount > 0) {
    urgentItems.push({
      target: 'bills',
      text: `${openBillsCount} bill ${openBillsCount === 1 ? 'request' : 'requests'} waiting`,
      tone: 'warning',
    });
  }

  return (
    <div className="w-home-wrap">
      {urgentItems.length > 0 && (
        <section className="w-urgent-list" aria-label="Needs Attention">
          {urgentItems.map((u) => (
            <button
              key={u.target}
              type="button"
              className={`w-urgent-bar tone-${u.tone}`}
              onClick={() => onOpen(u.target)}
            >
              <span className="w-urgent-dot" aria-hidden="true" />
              <span className="w-urgent-text">{u.text}</span>
              <ArrowRight size={16} className="w-urgent-arrow" />
            </button>
          ))}
        </section>
      )}

      <section className="w-home-grid" aria-label="Waiter Options">
        {/* 1. Manual Order (Hero Action) */}
        <button
          type="button"
          className="w-app-tile is-primary"
          onClick={() => onOpen('new-order')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-red">
              <PlusCircle size={24} />
            </span>
            <span className="w-app-count count-red">+ Order</span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Manual Order</div>
            <div className="w-app-tile-sub">Pick a table &amp; add food</div>
          </div>
        </button>

        {/* 2. Waiter Calls */}
        <button
          type="button"
          className={`w-app-tile ${openCallsCount > 0 ? 'has-alert' : ''}`}
          onClick={() => onOpen('calls')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-amber">
              <BellRing size={24} />
            </span>
            <span className={`w-app-count ${openCallsCount > 0 ? 'count-danger' : 'count-muted'}`}>
              {openCallsCount > 0 ? `${openCallsCount} Calling` : '0 Calling'}
            </span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Waiter Calls</div>
            <div className="w-app-tile-sub">Customers asking for help</div>
          </div>
        </button>

        {/* 3. Orders */}
        <button
          type="button"
          className={`w-app-tile ${pendingConfirmCount > 0 ? 'has-alert' : ''}`}
          onClick={() => onOpen('orders')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-blue">
              <ClipboardList size={24} />
            </span>
            <span
              className={`w-app-count ${
                pendingConfirmCount > 0
                  ? 'count-warning'
                  : activeOrdersCount > 0
                    ? 'count-blue'
                    : 'count-muted'
              }`}
            >
              {pendingConfirmCount > 0
                ? `${pendingConfirmCount} New`
                : `${activeOrdersCount} Active`}
            </span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Orders</div>
            <div className="w-app-tile-sub">
              {pendingConfirmCount > 0
                ? `${pendingSummaryParts.join(' · ') || `${pendingConfirmCount} new`} · tap to view`
                : `${activeOrdersCount} running table orders`}
            </div>
          </div>
        </button>

        {/* 4. Bill Requests */}
        <button
          type="button"
          className={`w-app-tile ${openBillsCount > 0 ? 'has-alert' : ''}`}
          onClick={() => onOpen('bills')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-teal">
              <Receipt size={24} />
            </span>
            <span className={`w-app-count ${openBillsCount > 0 ? 'count-warning' : 'count-muted'}`}>
              {openBillsCount > 0 ? `${openBillsCount} Pending` : '0 Pending'}
            </span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Bill Requests</div>
            <div className="w-app-tile-sub">Tables asking for the bill</div>
          </div>
        </button>

        {/* 5. Kitchen Status */}
        <button
          type="button"
          className={`w-app-tile ${readyFoodCount > 0 ? 'has-ready' : ''}`}
          onClick={() => onOpen('kitchen')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-orange">
              <Flame size={24} />
            </span>
            <span
              className={`w-app-count ${
                readyFoodCount > 0
                  ? 'count-success'
                  : cookingCount > 0
                    ? 'count-warning'
                    : 'count-muted'
              }`}
            >
              {readyFoodCount > 0
                ? `${readyFoodCount} Ready!`
                : cookingCount > 0
                  ? `${cookingCount} Cooking`
                  : '0 Active'}
            </span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Kitchen Status</div>
            <div className="w-app-tile-sub">
              {readyFoodCount > 0 ? 'Food ready to serve now' : 'Check cooking & ready food'}
            </div>
          </div>
        </button>

        {/* 6. Tables */}
        <button
          type="button"
          className="w-app-tile"
          onClick={() => onOpen('tables')}
        >
          <div className="w-app-tile-top">
            <span className="w-app-icon tone-green">
              <Grid size={24} />
            </span>
            <span className={`w-app-count ${freeTablesCount > 0 ? 'count-success' : 'count-muted'}`}>
              {freeTablesCount} Free
            </span>
          </div>
          <div className="w-app-tile-body">
            <div className="w-app-tile-title">Tables</div>
            <div className="w-app-tile-sub">
              {freeTablesCount} free · {busyTablesCount} busy
            </div>
          </div>
        </button>
      </section>
    </div>
  );
}
