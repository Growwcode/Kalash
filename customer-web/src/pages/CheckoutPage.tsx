import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin } from 'lucide-react';
import { PageHeader } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { CartQuoteResponse, OrderType, UserProfileDto } from '../core/contracts';

export function CheckoutPage({
  user,
  orderType,
  selectedSeatLabel,
  cartEmpty,
  cartCount,
  quote,
  onRequestLocation,
  onPlaceOrder,
}: {
  user: UserProfileDto | null;
  orderType: OrderType;
  selectedSeatLabel?: string;
  cartEmpty: boolean;
  cartCount?: number;
  quote: CartQuoteResponse | null;
  onRequestLocation?: () => Promise<{ coords: { lat: number; lng: number } | null; status: string; errorDetail?: string }>;
  onPlaceOrder: (info: { guestName: string; guestPhone?: string; paymentMethod: 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER' }) => Promise<void>;
}) {
  const [guestName, setGuestName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER'>(
    orderType === 'TAKEAWAY' ? 'PAY_AT_COUNTER' : 'PAY_AT_COUNTER'
  );
  const [submitting, setSubmitting] = useState(false);
  const [locStatus, setLocStatus] = useState<'prompt' | 'granted' | 'denied' | 'policy_blocked' | 'unavailable' | 'insecure' | 'unsupported'>(() =>
    typeof window !== 'undefined' && !window.isSecureContext
      ? 'insecure'
      : typeof navigator === 'undefined' || !navigator.geolocation
        ? 'unsupported'
        : 'prompt'
  );
  const [locDetail, setLocDetail] = useState('');
  const [requestingLoc, setRequestingLoc] = useState(false);
  const [locAttempted, setLocAttempted] = useState(false);

  useEffect(() => {
    if (orderType === 'TAKEAWAY') {
      setPaymentMethod('PAY_AT_COUNTER');
    }
  }, [orderType]);

  const askForLocation = async () => {
    if (!onRequestLocation || requestingLoc) return;
    setRequestingLoc(true);
    setLocAttempted(true);
    setLocDetail('');
    try {
      const res = await onRequestLocation();
      if (res.coords) {
        setLocStatus('granted');
      } else if (res.status === 'policy_blocked') {
        setLocStatus('policy_blocked');
        setLocDetail(res.errorDetail || '');
      } else if (res.status === 'denied') {
        setLocStatus('denied');
        setLocDetail(res.errorDetail || '');
      } else if (res.status === 'insecure') {
        setLocStatus('insecure');
      } else if (res.status === 'unsupported') {
        setLocStatus('unsupported');
      } else {
        setLocStatus('unavailable');
        setLocDetail(res.errorDetail || '');
      }
    } finally {
      setRequestingLoc(false);
    }
  };

  useEffect(() => {
    let active = true;
    const checkPermission = async () => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setLocStatus('insecure');
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setLocStatus('unsupported');
        return;
      }
      try {
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          if (!active) return;
          setLocStatus(perm.state === 'granted' ? 'granted' : perm.state === 'denied' ? 'denied' : 'prompt');
          perm.onchange = () => {
            if (!active) return;
            setLocStatus(perm.state === 'granted' ? 'granted' : perm.state === 'denied' ? 'denied' : 'prompt');
          };
        }
      } catch {
        // Permissions API unsupported; keep 'prompt'
      }
    };
    void checkPermission();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onPlaceOrder({ guestName, paymentMethod });
    } catch {
      if (navigator.permissions?.query) {
        void navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .then((perm) => {
            setLocStatus(perm.state === 'granted' ? 'granted' : perm.state === 'denied' ? 'denied' : 'prompt');
          })
          .catch(() => undefined);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 520, margin: '0 auto' }}>
      <PageHeader title="Confirm Order" subtitle={user ? `Ordering as ${user.fullName}` : 'Enter your name and place your order'} />
      <form className="k-card" onSubmit={handleSubmit}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--surface-muted)',
            marginBottom: 14,
            fontSize: 13.5,
          }}
        >
          <span>
            <strong>{orderType === 'TAKEAWAY' ? 'Take Away' : selectedSeatLabel || 'Dine In'}</strong>
            {cartCount ? ` · ${cartCount} item${cartCount === 1 ? '' : 's'}` : ''}
          </span>
          {quote && <strong style={{ fontSize: 16 }}>{formatMoneyMinor(quote.totalMinor, quote.currency)}</strong>}
        </div>

        <div
          className={`k-banner ${locStatus === 'granted' ? 'k-banner-info' : 'k-banner-warning'}`}
          style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: '1 1 220px' }}>
            <MapPin size={16} style={{ flexShrink: 0 }} />
            <span>
              {locStatus === 'granted'
                ? orderType === 'TAKEAWAY'
                  ? 'Location allowed · Payment collected at counter to confirm.'
                  : 'Location permission allowed.'
                : locStatus === 'insecure'
                  ? 'Location requires HTTPS or localhost. Open this site over HTTPS to allow location.'
                  : locStatus === 'policy_blocked'
                    ? 'Location is blocked by site policy headers. Reload/redeploy the app and try again.'
                    : locStatus === 'unsupported'
                      ? 'Location is not supported in this browser.'
                      : locStatus === 'denied'
                        ? 'Location is blocked in your browser. Tap the lock/settings icon in the address bar, set Location to Allow, then tap Check Again.'
                        : locStatus === 'unavailable' && locAttempted
                          ? `Unable to read your location${locDetail ? ` (${locDetail})` : ''}. Turn on device GPS / Location and tap Try Again.`
                          : 'Allow browser location permission to confirm you are near the restaurant.'}
            </span>
          </span>
          {locStatus !== 'granted' && locStatus !== 'insecure' && locStatus !== 'unsupported' && onRequestLocation && (
            <button
              type="button"
              className="k-btn k-btn-sm k-btn-primary"
              disabled={requestingLoc}
              onClick={() => void askForLocation()}
            >
              {requestingLoc
                ? 'Requesting…'
                : locStatus === 'denied'
                  ? 'Check Again'
                  : locStatus === 'unavailable' && locAttempted
                    ? 'Try Again'
                    : 'Allow Location'}
            </button>
          )}
        </div>

        {!user && (
          <div className="k-field">
            <label className="k-label">Your Name</label>
            <input
              className="k-input"
              required
              placeholder="Enter your name"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
            />
          </div>
        )}

        <div className="k-field">
          <label className="k-label">Payment Option</label>
          {orderType === 'TAKEAWAY' ? (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: 'var(--surface-muted)',
                fontWeight: 600,
                fontSize: 14,
              }}
            >
              Pay at Counter (when Cashier confirms your order)
            </div>
          ) : (
            <select
              className="k-select"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER')}
            >
              <option value="PAY_AT_COUNTER">Pay at Table / Counter</option>
              <option value="GATEWAY">Pay Online</option>
            </select>
          )}
        </div>

        <button
          type="submit"
          className="k-btn k-btn-success"
          style={{ width: '100%', padding: '13px 16px', fontSize: 15.5, fontWeight: 700, marginTop: 6 }}
          disabled={cartEmpty || submitting}
        >
          <CheckCircle2 size={17} />
          {submitting
            ? 'Checking Location & Placing Order...'
            : quote
              ? `Place Order · ${formatMoneyMinor(quote.totalMinor, quote.currency)}`
              : 'Place Order'}
        </button>
      </form>
    </div>
  );
}
