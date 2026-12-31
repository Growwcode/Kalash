import { EmptyState, PageHeader } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { CartQuoteResponse, CustomerProfileDto, MenuItemDto, OrderType } from '../core/contracts';

export interface CartEntry {
  key: string;
  item: MenuItemDto;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  addonNames: string[];
  unitPriceMinor: number;
  notes?: string;
  quantity: number;
}

export function CartPage({
  cart,
  orderType,
  selectedSeatLabel,
  couponCode,
  redeemPoints,
  userSignedIn,
  loyalty,
  quote,
  onUpdateQty,
  onChangeCouponCode,
  onChangeRedeemPoints,
  onBrowseMenu,
  onProceedCheckout,
}: {
  cart: CartEntry[];
  orderType: OrderType;
  selectedSeatLabel?: string;
  couponCode: string;
  redeemPoints: number;
  userSignedIn: boolean;
  loyalty: CustomerProfileDto | null;
  quote: CartQuoteResponse | null;
  onUpdateQty: (idx: number, delta: number) => void;
  onChangeCouponCode: (v: string) => void;
  onChangeRedeemPoints: (v: number) => void;
  onBrowseMenu: () => void;
  onProceedCheckout: () => void;
}) {
  const localSubtotal = cart.reduce((s, c) => s + c.unitPriceMinor * c.quantity, 0);
  const currency = quote?.currency || cart[0]?.item.currency || 'INR';

  return (
    <div style={{ maxWidth: 680, margin: '0 auto' }}>
      <PageHeader title="Your Plate" subtitle="Review your selected dishes before placing the order" />
      {cart.length === 0 ? (
        <EmptyState
          title="Your plate is empty"
          description="Pick your favorite dishes from the menu to get started."
          action={
            <button type="button" className="k-btn k-btn-primary" onClick={onBrowseMenu}>
              Browse Menu
            </button>
          }
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="k-card" style={{ padding: '12px 16px' }}>
            <div className="k-between" style={{ marginBottom: 10 }}>
              <h3 className="k-card-title" style={{ margin: 0 }}>Selected Dishes ({cart.reduce((s, c) => s + c.quantity, 0)})</h3>
              <button type="button" className="k-btn k-btn-sm" onClick={onBrowseMenu}>
                + Add More
              </button>
            </div>
            {cart.map((c, idx) => (
              <div key={c.key} className="cust-cart-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {c.item.name}
                    {c.variantName ? ` (${c.variantName})` : ''}
                  </div>
                  {c.addonNames.length > 0 && (
                    <div className="k-muted" style={{ fontSize: 12 }}>Addons: {c.addonNames.join(', ')}</div>
                  )}
                  {c.notes && (
                    <div className="k-muted" style={{ fontSize: 12 }}>Note: {c.notes}</div>
                  )}
                  <div className="k-muted" style={{ fontSize: 13, marginTop: 2 }}>
                    {formatMoneyMinor(c.unitPriceMinor, c.item.currency)} each
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="cust-qty-pill">
                    <button type="button" aria-label="Decrease quantity" onClick={() => onUpdateQty(idx, -1)}>
                      −
                    </button>
                    <span>{c.quantity}</span>
                    <button type="button" aria-label="Increase quantity" onClick={() => onUpdateQty(idx, 1)}>
                      +
                    </button>
                  </div>
                  <strong style={{ minWidth: 64, textAlign: 'right', fontSize: 14.5 }}>
                    {formatMoneyMinor(c.unitPriceMinor * c.quantity, c.item.currency)}
                  </strong>
                </div>
              </div>
            ))}
          </div>

          <div className="k-card">
            <div className="k-between" style={{ marginBottom: 12 }}>
              <h3 className="k-card-title" style={{ margin: 0 }}>Bill Summary</h3>
              <span className="k-badge k-badge-info">
                {orderType === 'TAKEAWAY'
                  ? 'Take Away · Counter Pickup'
                  : selectedSeatLabel
                    ? `Dine In · ${selectedSeatLabel}`
                    : 'Dine In'}
              </span>
            </div>

            <div className="k-field">
              <label className="k-label">Promo / Coupon Code (optional)</label>
              <input
                className="k-input"
                value={couponCode}
                onChange={(e) => onChangeCouponCode(e.target.value)}
                placeholder="Enter coupon code if you have one"
              />
            </div>

            {userSignedIn && loyalty && loyalty.loyaltyPoints > 0 && (
              <div className="k-field">
                <label className="k-label">Redeem Loyalty Points (Available: {loyalty.loyaltyPoints})</label>
                <input
                  className="k-input"
                  type="number"
                  min={0}
                  max={loyalty.loyaltyPoints}
                  value={redeemPoints}
                  onChange={(e) => onChangeRedeemPoints(Number(e.target.value))}
                />
              </div>
            )}

            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
              <div className="k-between">
                <span className="k-muted">Items Total</span>
                <span>{formatMoneyMinor(quote?.subtotalMinor ?? localSubtotal, currency)}</span>
              </div>
              {quote && quote.discountMinor > 0 && (
                <div className="k-between" style={{ color: 'var(--success)' }}>
                  <span>Discount</span>
                  <span>-{formatMoneyMinor(quote.discountMinor, currency)}</span>
                </div>
              )}
              {quote && quote.serviceChargeMinor > 0 && (
                <div className="k-between">
                  <span className="k-muted">Service Charge</span>
                  <span>{formatMoneyMinor(quote.serviceChargeMinor, currency)}</span>
                </div>
              )}
              {quote && (orderType === 'DELIVERY' || quote.deliveryFeeMinor > 0) && (
                <div className="k-between">
                  <span className="k-muted">Delivery Fee</span>
                  <span>{formatMoneyMinor(quote.deliveryFeeMinor, currency)}</span>
                </div>
              )}
              {quote && quote.taxMinor > 0 && (
                <div className="k-between">
                  <span className="k-muted">Taxes &amp; GST</span>
                  <span>{formatMoneyMinor(quote.taxMinor, currency)}</span>
                </div>
              )}
              <div
                className="k-between"
                style={{ fontSize: 18, fontWeight: 800, borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }}
              >
                <span>Total Payable</span>
                <span>{formatMoneyMinor(quote?.totalMinor ?? localSubtotal, currency)}</span>
              </div>
            </div>

            <button
              type="button"
              className="k-btn k-btn-primary"
              style={{ width: '100%', marginTop: 16, padding: '13px 16px', fontSize: 15, fontWeight: 700 }}
              onClick={onProceedCheckout}
            >
              Continue to Order →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
