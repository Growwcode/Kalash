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
  onChangeOrderType,
  onOpenTablePicker,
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
  onChangeOrderType: (t: OrderType) => void;
  onOpenTablePicker: () => void;
  onChangeCouponCode: (v: string) => void;
  onChangeRedeemPoints: (v: number) => void;
  onBrowseMenu: () => void;
  onProceedCheckout: () => void;
}) {
  return (
    <>
      <PageHeader title="Your Cart" subtitle="Live server quote with taxes, fees, and coupons." />
      {cart.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          description="Add dishes from the restaurant menu."
          action={<button type="button" className="k-btn k-btn-primary" onClick={onBrowseMenu}>Browse Menu</button>}
        />
      ) : (
        <div className="k-grid k-grid-2">
          <div className="k-card">
            <h3 className="k-card-title">Order Items</h3>
            {cart.map((c, idx) => (
              <div key={c.key} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <div>
                  <strong>{c.item.name}{c.variantName ? ` (${c.variantName})` : ''}</strong>
                  {c.addonNames.length > 0 && <div className="k-muted" style={{ fontSize: 12 }}>Addons: {c.addonNames.join(', ')}</div>}
                  {c.notes && <div className="k-muted" style={{ fontSize: 12 }}>Note: {c.notes}</div>}
                  <div className="k-muted">{formatMoneyMinor(c.unitPriceMinor, c.item.currency)} each</div>
                </div>
                <div className="k-row">
                  <button type="button" className="k-btn k-btn-sm" onClick={() => onUpdateQty(idx, -1)}>-</button>
                  <span>{c.quantity}</span>
                  <button type="button" className="k-btn k-btn-sm" onClick={() => onUpdateQty(idx, 1)}>+</button>
                </div>
              </div>
            ))}
          </div>
          <div className="k-card">
            <h3 className="k-card-title">Server-Verified Quote</h3>
            <div className="k-row" style={{ marginBottom: 10 }}>
              <button type="button" className={`k-btn k-btn-sm ${orderType === 'DINE_IN' ? 'k-btn-primary' : ''}`} onClick={() => onChangeOrderType('DINE_IN')}>Dine In</button>
              <button type="button" className={`k-btn k-btn-sm ${orderType === 'ONLINE_PICKUP' ? 'k-btn-primary' : ''}`} onClick={() => onChangeOrderType('ONLINE_PICKUP')}>Pickup</button>
              <button type="button" className={`k-btn k-btn-sm ${orderType === 'DELIVERY' ? 'k-btn-primary' : ''}`} onClick={() => onChangeOrderType('DELIVERY')}>Delivery</button>
            </div>
            {orderType === 'DINE_IN' && (
              <div className="k-between" style={{ padding: '8px 10px', marginBottom: 10, borderRadius: 8, background: 'var(--info-soft)', color: '#1e40af', fontSize: 12.5 }}>
                <span>Seat: <strong>{selectedSeatLabel || 'Walk-In (NA)'}</strong></span>
                <button type="button" className="k-btn k-btn-sm" onClick={onOpenTablePicker}>Select Table / Chair</button>
              </div>
            )}
            <div className="k-field">
              <label className="k-label">Coupon Code (try WELCOME10 or FEAST100)</label>
              <input className="k-input" value={couponCode} onChange={(e) => onChangeCouponCode(e.target.value)} placeholder="WELCOME10" />
            </div>
            {userSignedIn && loyalty && (
              <div className="k-field">
                <label className="k-label">Redeem Loyalty Points (Available: {loyalty.loyaltyPoints})</label>
                <input className="k-input" type="number" min={0} max={loyalty.loyaltyPoints} value={redeemPoints} onChange={(e) => onChangeRedeemPoints(Number(e.target.value))} />
              </div>
            )}
            {quote && (
              <div style={{ marginTop: 12, lineHeight: 1.8 }}>
                <div className="k-between"><span>Subtotal</span><span>{formatMoneyMinor(quote.subtotalMinor, quote.currency)}</span></div>
                <div className="k-between"><span>Discount</span><span>-{formatMoneyMinor(quote.discountMinor, quote.currency)}</span></div>
                {quote.serviceChargeMinor > 0 && (
                  <div className="k-between"><span>Service Charge</span><span>{formatMoneyMinor(quote.serviceChargeMinor, quote.currency)}</span></div>
                )}
                <div className="k-between"><span>Delivery Fee</span><span>{formatMoneyMinor(quote.deliveryFeeMinor, quote.currency)}</span></div>
                <div className="k-between"><span>Taxes</span><span>{formatMoneyMinor(quote.taxMinor, quote.currency)}</span></div>
                <div className="k-between" style={{ fontSize: 17, fontWeight: 700, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                  <span>Total</span><span>{formatMoneyMinor(quote.totalMinor, quote.currency)}</span>
                </div>
              </div>
            )}
            <button type="button" className="k-btn k-btn-primary" style={{ width: '100%', marginTop: 14 }} onClick={onProceedCheckout}>
              Proceed to Checkout
            </button>
          </div>
        </div>
      )}
    </>
  );
}
