import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, MapPinOff, QrCode, RefreshCw, ShoppingBag, Store, UtensilsCrossed, X } from 'lucide-react';
import type { PublicRestaurantDto } from '../core/contracts';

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
  takeAwayLoading,
  takeAwayRestaurants,
  onChooseTakeAway,
  onSelectTakeAwayRestaurant,
  onCancelTakeAwaySelection,
  onScanTableId,
  onRetry,
}: {
  resolving?: boolean;
  expired?: boolean;
  errorMessage?: string | null;
  takeAwayLoading?: boolean;
  takeAwayRestaurants?: PublicRestaurantDto[];
  onChooseTakeAway?: () => void;
  onSelectTakeAwayRestaurant?: (restaurant: PublicRestaurantDto) => void;
  onCancelTakeAwaySelection?: () => void;
  onScanTableId?: (tableId: string) => void;
  onRetry?: () => void;
}) {
  const [mode, setMode] = useState<'choose' | 'dine-in'>('choose');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [scannerNotice, setScannerNotice] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [requestingCamera, setRequestingCamera] = useState(false);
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
          ? 'Camera permission requires HTTPS or localhost. Open this site over HTTPS or scan with your phone Camera app.'
          : 'Camera access is not available in this browser. Open your phone Camera app or Google Lens to scan the table QR.'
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
          'Camera permission is needed to scan the table QR. Tap "Allow Camera" below (or enable Camera in your browser address bar).'
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setScannerError('No camera was found on this device. Scan the table QR with your phone Camera app.');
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
    if (!cameraReady || !streamRef.current) {
      return;
    }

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
        setScannerNotice(
          'Camera is active. If QR auto-scan is not supported in this browser, open your phone Camera app or Google Lens.'
        );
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
    };

    void attachAndDetect();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [cameraReady, onScanTableId, scannerOpen, stopCamera]);

  const showBranchPicker = Boolean(takeAwayRestaurants && takeAwayRestaurants.length > 1 && !expired && !resolving);
  const showDineInQrScreen = Boolean(resolving || expired || errorMessage || scannerOpen || mode === 'dine-in');

  return (
    <div className="cust-qr-gate">
      <div className="cust-qr-card">
          <div className="cust-qr-icon" aria-hidden="true">
            {errorMessage ? (
              <MapPinOff size={32} strokeWidth={2.2} />
            ) : showBranchPicker ? (
              <Store size={32} strokeWidth={2.2} />
            ) : showDineInQrScreen ? (
              <QrCode size={32} strokeWidth={2.2} />
            ) : (
              <UtensilsCrossed size={32} strokeWidth={2.2} />
            )}
          </div>

          <h1>
            {expired
              ? 'Session expired'
              : errorMessage
                ? 'Verification needed'
                : showBranchPicker
                  ? 'Select Branch'
                  : showDineInQrScreen
                    ? 'Scan Table QR'
                    : 'Welcome! Choose how to order'}
          </h1>

          <p>
            {expired
              ? 'Your 2-hour table QR session has ended. Scan the QR code on your table to continue.'
              : errorMessage
                ? errorMessage
                : showBranchPicker
                  ? 'Select a restaurant branch to browse the Take Away menu.'
                  : showDineInQrScreen
                    ? 'Point your camera at the QR code on your table to open the menu.'
                    : 'Pick Dine In if you are seated at a table, or Take Away for counter pickup.'}
          </p>

        {resolving ? (
          <div className="cust-qr-status">Verifying table…</div>
        ) : showBranchPicker && takeAwayRestaurants ? (
          <div style={{ marginTop: 18, display: 'grid', gap: 10 }}>
            {takeAwayRestaurants.map((rest) => (
              <button
                key={`${rest.tenantId}:${rest.branchId}`}
                type="button"
                className="k-btn k-btn-primary"
                style={{ width: '100%', padding: '12px 16px', justifyContent: 'space-between' }}
                onClick={() => onSelectTakeAwayRestaurant?.(rest)}
              >
                <span style={{ textAlign: 'left' }}>
                  <strong>{rest.tenantName}</strong>
                  {rest.branchName ? <span style={{ display: 'block', fontSize: 12, opacity: 0.88 }}>{rest.branchName}</span> : null}
                </span>
                <ShoppingBag size={18} />
              </button>
            ))}
            <button
              type="button"
              className="k-btn"
              style={{ width: '100%', padding: '10px 14px', marginTop: 4 }}
              onClick={() => onCancelTakeAwaySelection?.()}
            >
              <ArrowLeft size={15} />
              <span>Back</span>
            </button>
          </div>
        ) : scannerOpen ? (
          <div className="cust-qr-scanner">
            {requestingCamera ? (
              <div className="cust-qr-status">Requesting camera permission…</div>
            ) : !scannerError ? (
              <>
                <video ref={videoRef} className="cust-qr-video" playsInline muted />
                {scannerNotice && (
                  <div className="cust-qr-status cust-qr-status-wait" style={{ marginTop: 10 }}>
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
                  style={{ marginTop: 10, width: '100%', padding: '10px 14px' }}
                  onClick={() => void openScannerWithPermission()}
                >
                  <Camera size={15} />
                  <span>Allow Camera</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="k-btn"
              style={{ marginTop: 10, width: '100%', padding: '10px 14px' }}
              onClick={() => {
                stopCamera();
                setScannerOpen(false);
              }}
            >
              <X size={15} />
              <span>Close Scanner</span>
            </button>
          </div>
        ) : showDineInQrScreen ? (
          <div style={{ marginTop: 18, display: 'grid', gap: 10 }}>
            {onScanTableId && (
              <button
                type="button"
                className="k-btn k-btn-primary"
                style={{ width: '100%', padding: '11px 16px' }}
                onClick={() => void openScannerWithPermission()}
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
            {!expired && !errorMessage && (
              <button
                type="button"
                className="k-btn"
                style={{ width: '100%', padding: '10px 14px' }}
                onClick={() => setMode('choose')}
              >
                <ArrowLeft size={15} />
                <span>Back</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ marginTop: 22, display: 'grid', gap: 12 }}>
            <button
              type="button"
              className="cust-choice-card"
              onClick={() => {
                setMode('dine-in');
                if (onScanTableId) {
                  void openScannerWithPermission();
                }
              }}
            >
              <span className="cust-choice-icon is-dinein">
                <QrCode size={22} />
              </span>
              <span className="cust-choice-body">
                <strong>Dine In</strong>
                <span>Scan table QR &amp; order from your table</span>
              </span>
              <ArrowRight size={18} className="cust-choice-arrow" />
            </button>
            {onChooseTakeAway && (
              <button
                type="button"
                className="cust-choice-card"
                disabled={takeAwayLoading}
                onClick={onChooseTakeAway}
              >
                <span className="cust-choice-icon is-takeaway">
                  <ShoppingBag size={22} />
                </span>
                <span className="cust-choice-body">
                  <strong>{takeAwayLoading ? 'Opening Menu…' : 'Take Away'}</strong>
                  <span>Browse menu, order &amp; pay at counter</span>
                </span>
                <ArrowRight size={18} className="cust-choice-arrow" />
              </button>
            )}
          </div>
        )}

        {showDineInQrScreen && (
          <div className="cust-qr-help">
            Tip: you can also use your phone&apos;s Camera app or Google Lens to scan the table QR.
          </div>
        )}
      </div>
    </div>
  );
}
