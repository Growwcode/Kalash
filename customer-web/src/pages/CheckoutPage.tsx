import React, { useState } from 'react';
import { PageHeader } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { CartQuoteResponse, OrderType, UserProfileDto } from '../core/contracts';

export function CheckoutPage({
  user,
  orderType,
  selectedSeatLabel,
  cartEmpty,
  quote,
  onPlaceOrder,
}: {
  user: UserProfileDto | null;
  orderType: OrderType;
  selectedSeatLabel?: string;
  cartEmpty: boolean;
  quote: CartQuoteResponse | null;
  onPlaceOrder: (info: { guestName: string; guestPhone: string; paymentMethod: 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER' }) => Promise<void>;
}) {
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER'>('GATEWAY');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onPlaceOrder({ guestName, guestPhone, paymentMethod });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader title="Checkout" subtitle={user ? `Ordering as ${user.fullName}` : 'Guest Checkout (no account required)'} />
      <form className="k-card" style={{ maxWidth: 520 }} onSubmit={handleSubmit}>
        {orderType === 'DINE_IN' && (
          <div className="k-banner k-banner-info" style={{ marginBottom: 12 }}>
            <span>Dine-In Seat: <strong>{selectedSeatLabel || 'Walk-In (NA)'}</strong></span>
          </div>
        )}
        {!user && (
          <>
            <div className="k-field"><label className="k-label">Your Name</label><input className="k-input" required value={guestName} onChange={(e) => setGuestName(e.target.value)} /></div>
            <div className="k-field"><label className="k-label">Phone</label><input className="k-input" required value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} /></div>
          </>
        )}
        <div className="k-field">
          <label className="k-label">Payment Method</label>
          <select className="k-select" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER')}>
            <option value="GATEWAY">Online Payment Gateway (Server-Verified)</option>
            <option value={orderType === 'DINE_IN' ? 'PAY_AT_COUNTER' : 'PAY_AT_PICKUP'}>
              {orderType === 'DINE_IN' ? 'Pay at Table / Counter' : 'Pay at Pickup Counter'}
            </option>
          </select>
        </div>
        {quote && <div style={{ marginBottom: 14, fontSize: 17 }}>Total Payable: <strong>{formatMoneyMinor(quote.totalMinor, quote.currency)}</strong></div>}
        <button type="submit" className="k-btn k-btn-success" style={{ width: '100%', padding: 12 }} disabled={cartEmpty || submitting}>
          {submitting ? 'Verifying Location & Placing Order...' : 'Confirm & Place Order'}
        </button>
      </form>
    </>
  );
}
