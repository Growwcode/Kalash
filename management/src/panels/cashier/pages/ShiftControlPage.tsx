import React, { useEffect, useState } from 'react';
import { PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CashShiftDto } from '../../../core/contracts';

export function ShiftControlPage({
  api,
  activeBranchId,
  activeShift,
  shifts,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  activeShift: CashShiftDto | null;
  shifts: CashShiftDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [openingFloatRupees, setOpeningFloatRupees] = useState('5000');
  const [countedCashRupees, setCountedCashRupees] = useState(
    ((activeShift?.expectedCashMinor ?? 500000) / 100).toFixed(2)
  );
  const [closeNotes, setCloseNotes] = useState('');

  useEffect(() => {
    if (activeShift) {
      setCountedCashRupees((activeShift.expectedCashMinor / 100).toFixed(2));
    }
  }, [activeShift?.id, activeShift?.expectedCashMinor]);

  const countedCashMinor = Math.max(0, Math.round((Number(countedCashRupees) || 0) * 100));

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    const openingFloatMinor = Math.max(0, Math.round((Number(openingFloatRupees) || 0) * 100));
    try {
      await api.post('/api/v1/cash-shifts/open', { branchId: activeBranchId, openingFloatMinor });
      pushToast('Cash shift opened', 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to open shift', 'error');
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    try {
      await api.post(`/api/v1/cash-shifts/${activeShift.id}/close`, { countedCashMinor, notes: closeNotes });
      pushToast('Shift closed & reconciled', 'success');
      setCloseNotes('');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to close shift', 'error');
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <PageHeader title="Cash Shift Open & Close" subtitle="Reconcile expected drawer cash against physical count." />
      <div className="k-grid k-grid-2">
        {!activeShift ? (
          <form className="k-card" onSubmit={handleOpen}>
            <h3 className="k-card-title">Open Cash Shift</h3>
            <div className="k-field">
              <label className="k-label">Opening Float (₹)</label>
              <input className="k-input" type="number" step="0.01" min="0" value={openingFloatRupees} onChange={(e) => setOpeningFloatRupees(e.target.value)} />
            </div>
            <button type="submit" className="pp-btn-red">Open Shift</button>
          </form>
        ) : (
          <form className="k-card" onSubmit={handleClose}>
            <h3 className="k-card-title">Close Active Shift</h3>
            <div className="k-between" style={{ marginBottom: 8 }}>
              <span>Expected Drawer Cash:</span>
              <strong>{formatMoneyMinor(activeShift.expectedCashMinor, activeShift.currency)}</strong>
            </div>
            <div className="k-field" style={{ marginTop: 10 }}>
              <label className="k-label">Counted Cash (₹)</label>
              <input
                className="k-input"
                type="number"
                step="0.01"
                min={0}
                value={countedCashRupees}
                onChange={(e) => setCountedCashRupees(e.target.value)}
              />
            </div>
            <div className="k-between" style={{ marginBottom: 10, fontSize: 13 }}>
              <span>Live Variance Preview:</span>
              <strong style={{ color: countedCashMinor - activeShift.expectedCashMinor < 0 ? 'var(--danger)' : 'var(--success)' }}>
                {formatMoneyMinor(countedCashMinor - activeShift.expectedCashMinor, activeShift.currency)}
              </strong>
            </div>
            <div className="k-field"><label className="k-label">Variance Notes</label><input className="k-input" value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} /></div>
            <button type="submit" className="pp-btn-red">Close &amp; Submit Shift</button>
          </form>
        )}
        <div className="k-card">
          <h3 className="k-card-title">Shift History</h3>
          {shifts.map((sh) => (
            <div key={sh.id} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div>
                <strong>{sh.cashierName}</strong>
                <div className="k-muted">
                  Expected: {formatMoneyMinor(sh.expectedCashMinor, sh.currency)}
                  {sh.countedCashMinor !== undefined ? ` · Counted: ${formatMoneyMinor(sh.countedCashMinor, sh.currency)}` : ''}
                  {sh.varianceMinor !== undefined ? ` · Variance: ${formatMoneyMinor(sh.varianceMinor, sh.currency)}` : ''}
                </div>
              </div>
              <StatusBadge status={sh.status} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
