import { MapPinOff, QrCode, RefreshCw } from 'lucide-react';

export function TableQrScanPage({
  resolving,
  expired,
  errorMessage,
  onRetry,
}: {
  resolving?: boolean;
  expired?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}) {
  return (
    <div className="cust-qr-gate">
      <div className="cust-qr-card">
        <div className="cust-qr-icon" aria-hidden="true">
          {errorMessage ? <MapPinOff size={34} strokeWidth={2.2} /> : <QrCode size={36} strokeWidth={2.2} />}
        </div>

        <h1>
          {expired
            ? 'Table session expired'
            : errorMessage
              ? 'Verification required'
              : 'Scan the table QR'}
        </h1>

        <p>
          {expired
            ? 'For security, table QR sessions sign out after 15 minutes. Please scan the QR code on your table again to continue.'
            : errorMessage
              ? errorMessage
              : 'Open your phone camera and scan the QR code placed on your table. This page will open automatically for that table.'}
        </p>

        {resolving ? (
          <div className="cust-qr-status">Verifying table &amp; location…</div>
        ) : expired ? (
          <div className="cust-qr-status cust-qr-status-wait">Session signed out (15 min limit)</div>
        ) : errorMessage ? (
          onRetry && (
            <button
              type="button"
              className="k-btn k-btn-primary"
              style={{ marginTop: 18, width: '100%', padding: '11px 16px' }}
              onClick={onRetry}
            >
              <RefreshCw size={15} />
              <span>Retry Location &amp; QR</span>
            </button>
          )
        ) : (
          <div className="cust-qr-status cust-qr-status-wait">Waiting for table QR scan…</div>
        )}

        <div className="cust-qr-help">
          Tip: use your phone&apos;s Camera app or Google Lens to scan the table QR, and allow location access when prompted.
        </div>
      </div>
    </div>
  );
}
