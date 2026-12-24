import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, MapPinOff, QrCode, RefreshCw, X } from 'lucide-react';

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
    // Not a URL; fall through to raw table ID check
  }
  return /^https?:\/\//i.test(trimmed) ? '' : trimmed;
}

export function TableQrScanPage({
  resolving,
  expired,
  errorMessage,
  onScanTableId,
  onRetry,
}: {
  resolving?: boolean;
  expired?: boolean;
  errorMessage?: string | null;
  onScanTableId?: (tableId: string) => void;
  onRetry?: () => void;
}) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!scannerOpen) {
      stopCamera();
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const startScanner = async () => {
      setScannerError(null);
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!Detector || !navigator.mediaDevices?.getUserMedia) {
        setScannerError(
          'In-browser QR scanning is not supported on this device. Open your phone Camera app or Google Lens to scan the table QR.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2) {
            try {
              const codes = await detector.detect(video);
              for (const code of codes) {
                const tableId = extractTableIdFromQrValue(code.rawValue || '');
                if (tableId) {
                  stopCamera();
                  setScannerOpen(false);
                  onScanTableId?.(tableId);
                  return;
                }
              }
            } catch {
              // ignore single-frame detection errors
            }
          }
          rafId = window.requestAnimationFrame(() => {
            void tick();
          });
        };
        rafId = window.requestAnimationFrame(() => {
          void tick();
        });
      } catch {
        if (!cancelled) {
          setScannerError(
            'Camera access was blocked. Allow camera permission or scan the QR code with your phone Camera app.'
          );
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [onScanTableId, scannerOpen, stopCamera]);

  return (
    <div className="cust-qr-gate">
      <div className="cust-qr-card">
        <div className="cust-qr-icon" aria-hidden="true">
          {errorMessage ? <MapPinOff size={34} strokeWidth={2.2} /> : <QrCode size={36} strokeWidth={2.2} />}
        </div>

        <h1>
          {expired
            ? 'Session signed out'
            : errorMessage
              ? 'Verification required'
              : 'Scan the table QR'}
        </h1>

        <p>
          {expired
            ? 'Your 2-hour table QR session has ended. Scan the QR code on your table to continue.'
            : errorMessage
              ? errorMessage
              : 'Scan the QR code placed on your table to view the menu and place an order.'}
        </p>

        {resolving ? (
          <div className="cust-qr-status">Verifying table…</div>
        ) : scannerOpen ? (
          <div className="cust-qr-scanner">
            {!scannerError ? (
              <video ref={videoRef} className="cust-qr-video" playsInline muted />
            ) : (
              <div className="cust-qr-status cust-qr-status-wait">{scannerError}</div>
            )}
            <button
              type="button"
              className="k-btn"
              style={{ marginTop: 12, width: '100%', padding: '10px 14px' }}
              onClick={() => setScannerOpen(false)}
            >
              <X size={15} />
              <span>Close Scanner</span>
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 18, display: 'grid', gap: 10 }}>
            {onScanTableId && (
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ width: '100%', padding: '11px 16px' }}
                onClick={() => setScannerOpen(true)}
              >
                <Camera size={16} />
                <span>Scan Table QR</span>
              </button>
            )}
            {errorMessage && onRetry && (
              <button
                type="button"
                className="k-btn"
                style={{ width: '100%', padding: '10px 14px' }}
                onClick={onRetry}
              >
                <RefreshCw size={15} />
                <span>Retry QR</span>
              </button>
            )}
          </div>
        )}

        <div className="cust-qr-help">
          Tip: you can also use your phone&apos;s Camera app or Google Lens to scan the table QR.
        </div>
      </div>
    </div>
  );
}
