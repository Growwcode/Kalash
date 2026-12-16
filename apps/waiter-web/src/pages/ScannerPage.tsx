import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, QrCode } from 'lucide-react';
import type { DiningTableDto, OrderDto } from '../core/contracts';

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<{ rawValue?: string }[]>;
}

export function ScannerPage({
  tables,
  orders,
  onSelectTable,
  pushToast,
}: {
  tables: DiningTableDto[];
  orders: OrderDto[];
  onSelectTable: (tableId: string, existingOrder: OrderDto | null, chairNumbers?: number[]) => void;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');

  const resolveQrValue = (raw: string) => {
    const text = raw.trim();
    if (!text) return;

    let tableIdMatch = '';
    let tableNumMatch = text;

    try {
      const url = new URL(text);
      tableIdMatch = url.searchParams.get('tableId') ?? '';
      const tParam = url.searchParams.get('table') ?? url.searchParams.get('tableNumber') ?? '';
      if (tParam) tableNumMatch = tParam;
    } catch {
      // Not a URL; treat as raw table number or ID
    }

    const found =
      tables.find((t) => tableIdMatch && t.id === tableIdMatch) ??
      tables.find((t) => t.id === text) ??
      tables.find((t) => t.tableNumber.toLowerCase() === tableNumMatch.toLowerCase());

    if (!found) {
      pushToast(`No table matched "${text}"`, 'error');
      return;
    }

    const activeOrder =
      orders.find(
        (o) =>
          o.tableId === found.id &&
          !['PAID', 'CANCELLED', 'HOLD'].includes(o.status) &&
          (!o.chairNumbers || o.chairNumbers.length === 0)
      ) ?? null;

    pushToast(`Opened Table ${found.tableNumber}`, 'success');
    onSelectTable(found.id, activeOrder);
  };

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera not available in this browser. Use table code below.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraActive(true);
        setCameraError(null);

        const DetectorCtor = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
        }).BarcodeDetector;

        if (DetectorCtor && videoRef.current) {
          const detector = new DetectorCtor({ formats: ['qr_code'] });
          timerId = window.setInterval(() => {
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            void detector
              .detect(videoRef.current)
              .then((codes) => {
                const val = codes[0]?.rawValue;
                if (val) resolveQrValue(val);
              })
              .catch(() => undefined);
          }, 600);
        }
      } catch {
        setCameraActive(false);
        setCameraError('Camera permission denied or unavailable. Enter table code below.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [tables, orders]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="k-card" style={{ textAlign: 'center' }}>
        <div className="k-between" style={{ marginBottom: 10 }}>
          <div className="k-row" style={{ gap: 6, fontWeight: 700, fontSize: 14 }}>
            <QrCode size={16} />
            <span>Scan Table QR</span>
          </div>
          <span className={`k-badge ${cameraActive ? 'k-badge-success' : 'k-badge-neutral'}`}>
            {cameraActive ? <Camera size={12} /> : <CameraOff size={12} />}
            {cameraActive ? 'Camera Live' : 'Manual Mode'}
          </span>
        </div>

        <div className="w-scanner-box">
          <video ref={videoRef} className="w-scanner-video" muted playsInline />
          {!cameraActive && (
            <div className="w-scanner-placeholder">
              <QrCode size={40} />
              <div className="k-muted" style={{ marginTop: 8 }}>
                {cameraError ?? 'Starting camera…'}
              </div>
            </div>
          )}
          {cameraActive && <div className="w-scanner-frame" aria-hidden="true" />}
        </div>

        <form
          className="k-row"
          style={{ marginTop: 12 }}
          onSubmit={(e) => {
            e.preventDefault();
            resolveQrValue(manualCode);
          }}
        >
          <input
            className="k-input"
            style={{ flex: 1 }}
            placeholder="Enter table no. or QR code…"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
          />
          <button type="submit" className="k-btn k-btn-primary">
            Open
          </button>
        </form>
      </div>

      <div className="k-card">
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Quick Select Table</div>
        <div className="k-row" style={{ gap: 6 }}>
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              className="k-btn k-btn-sm"
              onClick={() => resolveQrValue(t.id)}
            >
              T{t.tableNumber}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
