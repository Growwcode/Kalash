import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue } from 'framer-motion';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <motion.div
      className="k-page-header"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      <div>
        <h1 className="k-page-title">{title}</h1>
        {subtitle && <p className="k-page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="k-row">{actions}</div>}
    </motion.div>
  );
}

function AnimatedStatValue({ value, color }: { value: string | number; color: string }) {
  const raw = String(value);
  const match = raw.match(/^([^\d.-]*?)([\d,]+(?:\.\d+)?)([^\d]*)$/);
  const numericTarget = match ? Number(match[2].replace(/,/g, '')) : NaN;
  const isAnimatable = Boolean(match) && Number.isFinite(numericTarget);
  const decimals = match && match[2].includes('.') ? match[2].split('.')[1].length : 0;
  const prefix = match ? match[1] : '';
  const suffix = match ? match[3] : '';

  const motionVal = useMotionValue(0);
  const prevRef = useRef(0);
  const [display, setDisplay] = useState(raw);

  useEffect(() => {
    if (!isAnimatable) {
      setDisplay(raw);
      return;
    }
    const startVal = prevRef.current;
    motionVal.set(startVal);
    const controls = animate(motionVal, numericTarget, {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        const formatted = latest.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
        setDisplay(`${prefix}${formatted}${suffix}`);
      },
    });
    prevRef.current = numericTarget;
    return () => controls.stop();
  }, [raw, isAnimatable, numericTarget, decimals, prefix, suffix, motionVal]);

  return (
    <motion.div
      key={isAnimatable ? 'num' : raw}
      className="k-stat-value"
      style={{ color }}
      initial={{ opacity: 0.5, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      {display}
    </motion.div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  onClick?: () => void;
}) {
  const accentColor =
    tone === 'success'
      ? '#059669'
      : tone === 'warning'
        ? '#d97706'
        : tone === 'danger'
          ? '#dc2626'
          : tone === 'info'
            ? '#2563eb'
            : 'var(--text)';
  return (
    <motion.div
      className={`k-card${onClick ? ' k-card-clickable' : ''}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3 }}
      whileTap={onClick ? { scale: 0.985 } : undefined}
      transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <div className="k-between" style={{ gap: 6 }}>
        <div className="k-stat-label">{label}</div>
        {onClick && <ChevronRight size={14} className="k-muted" aria-hidden="true" />}
      </div>
      <AnimatedStatValue value={value} color={accentColor} />
      {hint && <div className="k-stat-hint">{hint}</div>}
    </motion.div>
  );
}

const FRIENDLY_LABELS: Record<string, string> = {
  PENDING_WAITER: 'Awaiting Confirm',
  IN_KITCHEN: 'Cooking',
  BILL_REQUESTED: 'Bill Requested',
  PARTIALLY_PAID: 'Partial Paid',
  PAST_DUE: 'Low Stock',
  LOW_STOCK: 'Low Stock',
  PROCESSED: 'Refunded',
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const norm = (status || '').toUpperCase();
  let cls = 'k-badge-neutral';
  if (
    ['ACTIVE', 'PAID', 'READY', 'COMPLETED', 'CAPTURED', 'OPEN', 'APPROVED', 'HEALTHY', 'UP', 'AVAILABLE', 'RECEIVED', 'RESOLVED', 'ACKNOWLEDGED'].includes(
      norm
    )
  ) {
    cls = 'k-badge-success';
  } else if (
    ['TRIAL', 'PENDING', 'PENDING_WAITER', 'IN_PROGRESS', 'IN_KITCHEN', 'CONFIRMED', 'BILL_REQUESTED', 'OCCUPIED', 'PARTIALLY_PAID', 'REQUESTED', 'GRACE_PERIOD', 'ESCALATED', 'RESERVED', 'PAUSED'].includes(
      norm
    )
  ) {
    cls = 'k-badge-warning';
  } else if (
    ['SUSPENDED', 'CANCELLED', 'FAILED', 'REJECTED', 'CLOSED', 'DEACTIVATED', 'OUTAGE', 'REFUNDED', 'PAST_DUE', 'LOW_STOCK'].includes(
      norm
    )
  ) {
    cls = 'k-badge-danger';
  } else if (['ISSUED', 'SERVED', 'BILLED', 'INFO', 'PROCESSED', 'PARTIALLY_REFUNDED'].includes(norm)) {
    cls = 'k-badge-info';
  }

  const isLive = ['IN_KITCHEN', 'IN_PROGRESS', 'PENDING', 'PENDING_WAITER', 'OPEN', 'READY', 'HEALTHY', 'UP'].includes(norm);
  const text = label ?? FRIENDLY_LABELS[norm] ?? norm.replace(/_/g, ' ');
  return (
    <motion.span layout className={`k-badge ${cls}`}>
      {isLive && <span className="k-live-dot" aria-hidden="true" />}
      {text}
    </motion.span>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <motion.div
      className="k-card"
      style={{ textAlign: 'center', padding: '36px 20px' }}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
    >
      <div style={{ fontWeight: 600, fontSize: 15 }}>{title}</div>
      {description && <div className="k-muted" style={{ marginTop: 6 }}>{description}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </motion.div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  maxWidth,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: number;
  children: React.ReactNode;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const backdrops = document.querySelectorAll('.k-modal-backdrop');
      if (backdrops.length > 0 && backdrops[backdrops.length - 1] !== backdropRef.current) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={backdropRef}
          className="k-modal-backdrop"
          onClick={onClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          <motion.div
            className="k-modal"
            style={maxWidth ? { maxWidth } : undefined}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: 22, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: 'spring', damping: 28, stiffness: 360 }}
          >
            <div className="k-modal-header">
              <h3 className="k-modal-title">{title}</h3>
              <motion.button
                type="button"
                className="k-btn k-btn-sm"
                onClick={onClose}
                aria-label="Close modal"
                whileHover={{ rotate: 90 }}
                whileTap={{ scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 400, damping: 22 }}
              >
                <X size={15} />
              </motion.button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  busy = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'primary' | 'success';
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} maxWidth={440}>
      <p style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.5, color: 'var(--text)' }}>{message}</p>
      <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="k-btn" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className={`k-btn k-btn-${tone}`}
          disabled={busy}
          onClick={() => void onConfirm()}
        >
          {busy ? 'Please wait...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

interface ToastItem {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'error';
}

const ToastContext = createContext<{ pushToast: (message: string, kind?: 'info' | 'success' | 'error') => void } | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ToastContext.Provider value={{ pushToast }}>
        {children}
        <div className="k-toast-stack">
          <AnimatePresence initial={false}>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                layout
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.4}
                onDragEnd={(_, info) => {
                  if (Math.abs(info.offset.x) > 75 || Math.abs(info.velocity.x) > 450) {
                    dismissToast(t.id);
                  }
                }}
                onClick={() => dismissToast(t.id)}
                className={`k-toast ${t.kind}`}
                initial={{ opacity: 0, x: 28, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 32, scale: 0.92 }}
                whileHover={{ scale: 1.02 }}
                transition={{ type: 'spring', damping: 24, stiffness: 320 }}
              >
                <span>{t.message}</span>
                <motion.span
                  className="k-toast-progress"
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: 3.6, ease: 'linear' }}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastContext.Provider>
    </MotionConfig>
  );
}

export function PanelLoader({
  title = 'Kalas Hospitality',
  subtitle = 'Preparing your workspace...',
}: {
  title?: string;
  subtitle?: string;
}) {
  return (
    <div className="k-panel-loader" role="status" aria-live="polite">
      <div className="k-panel-loader-card">
        <div className="k-loader-ring" aria-hidden="true" />
        <div className="k-panel-loader-title">{title}</div>
        <div className="k-panel-loader-sub">{subtitle}</div>
      </div>
    </div>
  );
}

export function DashboardSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-busy="true">
      <div className="k-grid k-grid-4">
        {Array.from({ length: cards }).map((_, i) => (
          <div key={i} className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="k-skeleton" style={{ width: '48%', height: 12 }} />
            <div className="k-skeleton" style={{ width: '68%', height: 24 }} />
            <div className="k-skeleton" style={{ width: '55%', height: 11 }} />
          </div>
        ))}
      </div>
      <div className="k-grid k-grid-2">
        <div className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="k-skeleton" style={{ width: '36%', height: 16 }} />
          <div className="k-skeleton" style={{ width: '100%', height: 14 }} />
          <div className="k-skeleton" style={{ width: '90%', height: 14 }} />
          <div className="k-skeleton" style={{ width: '78%', height: 14 }} />
        </div>
        <div className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="k-skeleton" style={{ width: '40%', height: 16 }} />
          <div className="k-skeleton" style={{ width: '100%', height: 14 }} />
          <div className="k-skeleton" style={{ width: '85%', height: 14 }} />
          <div className="k-skeleton" style={{ width: '72%', height: 14 }} />
        </div>
      </div>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
