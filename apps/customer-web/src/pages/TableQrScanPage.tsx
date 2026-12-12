import { QrCode } from 'lucide-react';

export function TableQrScanPage({ resolving }: { resolving?: boolean }) {
  return (
    <div className="cust-qr-gate">
      <div className="cust-qr-card">
        <div className="cust-qr-icon" aria-hidden="true">
          <QrCode size={36} strokeWidth={2.2} />
        </div>
        <h1>Scan the table QR</h1>
        <p>
          Open your phone camera (any lens) and scan the QR code placed on your table.
          This page will open automatically for that table.
        </p>

        {resolving ? (
          <div className="cust-qr-status">Opening your table…</div>
        ) : (
          <div className="cust-qr-status cust-qr-status-wait">Waiting for table QR scan…</div>
        )}

        <div className="cust-qr-help">
          Tip: use the built-in Camera app, Google Lens, or any QR scanner — not this screen’s camera.
        </div>
      </div>
    </div>
  );
}
