import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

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
    <div className="k-page-header">
      <div>
        <h1 className="k-page-title">{title}</h1>
        {subtitle && <p className="k-page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="k-row">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const accentColor =
    tone === 'success' ? '#059669' : tone === 'warning' ? '#d97706' : tone === 'danger' ? '#dc2626' : tone === 'info' ? '#2563eb' : 'var(--text)';
  return (
    <div className="k-card">
      <div className="k-stat-label">{label}</div>
      <div className="k-stat-value" style={{ color: accentColor }}>{value}</div>
      {hint && <div className="k-stat-hint">{hint}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const norm = (status || '').toUpperCase();
  let cls = 'k-badge-neutral';
  if (['ACTIVE', 'PAID', 'READY', 'COMPLETED', 'CAPTURED', 'OPEN', 'APPROVED', 'HEALTHY', 'UP', 'AVAILABLE', 'RECEIVED', 'RESOLVED'].includes(norm)) {
    cls = 'k-badge-success';
  } else if (['TRIAL', 'PENDING', 'IN_PROGRESS', 'IN_KITCHEN', 'CONFIRMED', 'BILL_REQUESTED', 'OCCUPIED', 'PARTIALLY_PAID', 'REQUESTED', 'GRACE_PERIOD', 'ESCALATED', 'RESERVED'].includes(norm)) {
    cls = 'k-badge-warning';
  } else if (['SUSPENDED', 'CANCELLED', 'FAILED', 'REJECTED', 'CLOSED', 'DEACTIVATED', 'OUTAGE', 'REFUNDED', 'PAST_DUE'].includes(norm)) {
    cls = 'k-badge-danger';
  } else if (['ISSUED', 'SERVED', 'BILLED', 'INFO'].includes(norm)) {
    cls = 'k-badge-info';
  }
  return <span className={`k-badge ${cls}`}>{norm.replace(/_/g, ' ')}</span>;
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="k-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
      <div style={{ fontWeight: 600, fontSize: 15 }}>{title}</div>
      {description && <div className="k-muted" style={{ marginTop: 6 }}>{description}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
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

  if (!open) return null;
  return (
    <div ref={backdropRef} className="k-modal-backdrop" onClick={onClose}>
      <div className="k-modal" onClick={(e) => e.stopPropagation()}>
        <div className="k-modal-header">
          <h3 className="k-modal-title">{title}</h3>
          <button type="button" className="k-btn k-btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={15} />
          </button>
        </div>
        {children}
      </div>
    </div>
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

  const pushToast = useCallback((message: string, kind: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="k-toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className={`k-toast ${t.kind}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

