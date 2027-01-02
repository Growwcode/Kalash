import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, MapPin, QrCode, ShoppingBag, X } from 'lucide-react';
import { PageHeader } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { CartQuoteResponse, OrderType, UserProfileDto } from '../core/contracts';

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<BarcodeDetectorResult[]>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function extractTableIdFromQrValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const param = (parsed.searchParams.get('table') || parsed.searchParams.get('tableId') || '').trim();
    if (param) return param;
  } catch {
    // Not a URL; fall through
  }
  return /^https?:\/\//i.test(trimmed) ? '' : trimmed;
}

export function CheckoutPage({
  user,
  orderType,
  qrBound,
  pickupEnabled = true,
  selectedSeatLabel,
  cartEmpty,
  cartCount,
  quote,
  onBindTableFromCheckoutQr,
  onSwitchOrderType,
  hasGrantedLocation = false,
  onWarmLocation,
  onRequestLocation,
  onPlaceOrder,
}: {
  user: UserProfileDto | null;
  orderType: OrderType;
  qrBound: boolean;
  pickupEnabled?: boolean;
  selectedSeatLabel?: string;
  cartEmpty: boolean;
  cartCount?: number;
  quote: CartQuoteResponse | null;
  onBindTableFromCheckoutQr?: (tableId: string) => Promise<void>;
  onSwitchOrderType?: (next: OrderType) => void;
  hasGrantedLocation?: boolean;
  onWarmLocation?: () => Promise<{ coords: { lat: number; lng: number } | null; status: string; errorDetail?: string }>;
  onRequestLocation?: () => Promise<{ coords: { lat: number; lng: number } | null; status: string; errorDetail?: string }>;
  onPlaceOrder: (info: { guestName: string; guestPhone?: string; paymentMethod: 'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER' }) => Promise<void>;
}) {
  const [guestName, setGuestName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'GATEWAY' | 'PAY_AT_PICKUP' | 'PAY_AT_COUNTER'>('PAY_AT_COUNTER');
  const [submitting, setSubmitting] = useState(false);

  const [locStatus, setLocStatus] = useState<'prompt' | 'granted' | 'denied' | 'policy_blocked' | 'unavailable' | 'insecure' | 'unsupported'>(() =>
    typeof window !== 'undefined' && !window.isSecureContext
      ? 'insecure'
      : typeof navigator === 'undefined' || !navigator.geolocation
        ? 'unsupported'
        : hasGrantedLocation
          ? 'granted'
          : 'prompt'
  );
  const [locDetail, setLocDetail] = useState('');
  const [requestingLoc, setRequestingLoc] = useState(false);
  const [locAttempted, setLocAttempted] = useState(false);

  // Embedded table QR scanner when coming from hotel website without scanning a table QR yet
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [bindingQr, setBindingQr] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerNotice, setScannerNotice] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const needsTableQr = orderType === 'DINE_IN' && !qrBound && !selectedSeatLabel;

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const openScannerWithPermission = useCallback(async () => {
    stopCamera();
    setScannerError(null);
    setScannerNotice(null);
    setScannerOpen(true);

    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError(
        typeof window !== 'undefined' && !window.isSecureContext
          ? 'Camera permission requires HTTPS or localhost.'
          : 'Camera access is unavailable in this browser. Open your phone Camera app or Google Lens to scan the table QR.'
      );
      return;
    }

    setRequestingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraReady(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setScannerError(
          'Camera permission is needed to scan your table QR. Tap "Allow Camera" below (or enable Camera in your browser settings).'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setScannerError('No camera found on this device. Scan the table QR with your phone Camera app.');
      } else {
        setScannerError('Unable to start camera. Tap "Allow Camera" to try again.');
      }
    } finally {
      setRequestingCamera(false);
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!scannerOpen) {
      stopCamera();
      return;
    }
    if (!cameraReady || !streamRef.current) return;

    let cancelled = false;
    let rafId = 0;

    const attachAndDetect = async () => {
      const stream = streamRef.current;
      const video = videoRef.current;
      if (!stream || !video) return;

      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // ignore autoplay interruption
      }
      if (cancelled) return;

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!Detector) {
        setScannerNotice('Camera active. If auto-scan is unsupported here, scan the table QR using your phone Camera app.');
        return;
      }

      const detector = new Detector({ formats: ['qr_code'] });
      const tick = async () => {
        if (cancelled) return;
        const currentVideo = videoRef.current;
        if (currentVideo && currentVideo.readyState >= 2) {
          try {
            const codes = await detector.detect(currentVideo);
            for (const code of codes) {
              const tableId = extractTableIdFromQrValue(code.rawValue || '');
              if (tableId) {
                stopCamera();
                setScannerOpen(false);
                setBindingQr(true);
                try {
                  await onBindTableFromCheckoutQr?.(tableId);
                } finally {
                  setBindingQr(false);
                }
                return;
              }
            }
          } catch {
            // ignore transient frame read errors
          }
        }
        rafId = window.requestAnimationFrame(() => {
          void tick();
        });
      };
      rafId = window.requestAnimationFrame(() => {
        void tick();
      });
    };

    void attachAndDetect();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [cameraReady, onBindTableFromCheckoutQr, scannerOpen, stopCamera]);

  useEffect(() => {
    if (orderType === 'TAKEAWAY') {
      setPaymentMethod('PAY_AT_COUNTER');
      stopCamera();
      setScannerOpen(false);
    }
  }, [orderType, stopCamera]);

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

  const onWarmLocationRef = useRef(onWarmLocation);
  onWarmLocationRef.current = onWarmLocation;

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
          const next = perm.state === 'granted' ? 'granted' : perm.state === 'denied' ? 'denied' : 'prompt';
          setLocStatus((prev) => (prev === 'granted' && next === 'prompt' ? 'granted' : next));
          if (perm.state === 'granted') {
            void onWarmLocationRef.current?.();
          }
          perm.onchange = () => {
            if (!active) return;
            const changed = perm.state === 'granted' ? 'granted' : perm.state === 'denied' ? 'denied' : 'prompt';
            setLocStatus(changed);
            if (perm.state === 'granted') {
              void onWarmLocationRef.current?.();
            }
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
    if (submitting || needsTableQr) return;
    setSubmitting(true);
    try {
      await onPlaceOrder({ guestName, paymentMethod });
      setLocStatus('granted');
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
            <strong>
              {orderType === 'TAKEAWAY'
                ? 'Take Away'
                : selectedSeatLabel
                  ? selectedSeatLabel
                  : 'Dine In · Table QR Required'}
            </strong>
            {cartCount ? ` · ${cartCount} item${cartCount === 1 ? '' : 's'}` : ''}
          </span>
          {quote && <strong style={{ fontSize: 16 }}>{formatMoneyMinor(quote.totalMinor, quote.currency)}</strong>}
        </div>

        {/* Allow switching Dine In / Take Away if customer didn't already scan a table QR */}
        {!qrBound && onSwitchOrderType && pickupEnabled && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
            <button
              type="button"
              className={`k-btn ${orderType === 'DINE_IN' ? 'k-btn-primary' : ''}`}
              style={{ justifyContent: 'center' }}
              onClick={() => onSwitchOrderType('DINE_IN')}
            >
              <QrCode size={15} />
              Dine In (Scan QR)
            </button>
            <button
              type="button"
              className={`k-btn ${orderType === 'TAKEAWAY' ? 'k-btn-primary' : ''}`}
              style={{ justifyContent: 'center' }}
              onClick={() => onSwitchOrderType('TAKEAWAY')}
            >
              <ShoppingBag size={15} />
              Take Away
            </button>
          </div>
        )}

        {/* Table QR Scanner at Checkout when customer ordered via Hotel Website */}
        {needsTableQr && (
          <div
            style={{
              marginBottom: 14,
              padding: 14,
              borderRadius: 12,
              border: '1.5px solid var(--primary)',
              background: 'var(--primary-soft)',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: 14.5, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 7 }}>
              <QrCode size={16} />
              <span>Scan Table QR Code</span>
            </div>
            <div className="k-muted" style={{ marginBottom: 10, fontSize: 12.5 }}>
              Since you browsed from our website, scan the QR code on your table now to link your seat and send this order to the kitchen.
            </div>

            {bindingQr ? (
              <div className="cust-qr-status">Verifying table QR…</div>
            ) : scannerOpen ? (
              <div>
                {requestingCamera ? (
                  <div className="cust-qr-status">Requesting camera permission…</div>
                ) : !scannerError ? (
                  <>
                    <video ref={videoRef} className="cust-qr-video" playsInline muted />
                    {scannerNotice && (
                      <div className="cust-qr-status cust-qr-status-wait" style={{ marginTop: 8 }}>
                        {scannerNotice}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="cust-qr-status cust-qr-status-wait">{scannerError}</div>
                    <button
                      type="button"
                      className="k-btn k-btn-primary"
                      style={{ marginTop: 8, width: '100%' }}
                      onClick={() => void openScannerWithPermission()}
                    >
                      <Camera size={15} />
                      Allow Camera
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="k-btn"
                  style={{ marginTop: 8, width: '100%' }}
                  onClick={() => {
                    stopCamera();
                    setScannerOpen(false);
                  }}
                >
                  <X size={15} />
                  Close Scanner
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ width: '100%' }}
                onClick={() => void openScannerWithPermission()}
              >
                <Camera size={16} />
                Scan Table QR Now
              </button>
            )}
          </div>
        )}

        {locStatus !== 'granted' && (
          <div
            className="k-banner k-banner-warning"
            style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: '1 1 220px' }}>
              <MapPin size={16} style={{ flexShrink: 0 }} />
              <span>
                {locStatus === 'insecure'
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
            {locStatus !== 'insecure' && locStatus !== 'unsupported' && onRequestLocation && (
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
        )}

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
          disabled={cartEmpty || submitting || needsTableQr}
        >
          <CheckCircle2 size={17} />
          {needsTableQr
            ? 'Scan Table QR Above to Place Order'
            : submitting
              ? 'Placing Order...'
              : quote
                ? `Place Order · ${formatMoneyMinor(quote.totalMinor, quote.currency)}`
                : 'Place Order'}
        </button>
      </form>
    </div>
  );
}
