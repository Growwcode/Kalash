import React, { useState } from 'react';
import { PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CashShiftDto } from '../../../core/contracts';

export function CashDrawerPage({
  api,
  activeShift,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeShift: CashShiftDto | null;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [moveType, setMoveType] = useState<'CASH_IN' | 'CASH_OUT' | 'SAFE_DROP'>('CASH_OUT');
  const [amountRupees, setAmountRupees] = useState('500');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift) return;
    const amountMinor = Math.round((Number(amountRupees) || 0) * 100);
    if (amountMinor <= 0) {
      pushToast('Amount must be greater than ₹0', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/v1/cash-shifts/${activeShift.id}/movements`, {
        type: moveType,
        amountMinor,
        reason: reason.trim(),
      });
      pushToast('Cash drawer movement recorded', 'success');
      setReason('');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to record movement', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      <PageHeader title="Cash Drawer Movements" subtitle="Record petty cash payouts, safe drops, or float additions (synced to Shift & Accounting)." />
      {activeShift ? (
        <>
          <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
            <div className="k-card">
              <div className="k-stat-label">Opening Float</div>
              <div className="k-stat-value">{formatMoneyMinor(activeShift.openingFloatMinor, activeShift.currency)}</div>
            </div>
            <div className="k-card">
              <div className="k-stat-label">Cash Sales</div>
              <div className="k-stat-value" style={{ color: '#059669' }}>{formatMoneyMinor(activeShift.cashSalesMinor, activeShift.currency)}</div>
            </div>
            <div className="k-card">
              <div className="k-stat-label">Expected Drawer Balance</div>
              <div className="k-stat-value" style={{ color: '#2563eb' }}>{formatMoneyMinor(activeShift.expectedCashMinor, activeShift.currency)}</div>
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <form className="k-card" onSubmit={handleSubmit}>
              <h3 className="k-card-title">Log Cash Movement</h3>
              <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
                <button type="button" className={moveType === 'CASH_OUT' ? 'pp-btn-red' : 'pp-btn-outline'} style={{ fontSize: 12, padding: '5px 11px' }} onClick={() => { setMoveType('CASH_OUT'); setReason('Petty cash payout'); }}>
                  Petty Cash Out
                </button>
                <button type="button" className={moveType === 'CASH_IN' ? 'pp-btn-red' : 'pp-btn-outline'} style={{ fontSize: 12, padding: '5px 11px' }} onClick={() => { setMoveType('CASH_IN'); setReason('Float addition'); }}>
                  Float Add In
                </button>
                <button type="button" className={moveType === 'SAFE_DROP' ? 'pp-btn-red' : 'pp-btn-outline'} style={{ fontSize: 12, padding: '5px 11px' }} onClick={() => { setMoveType('SAFE_DROP'); setReason('Cash safe drop to vault'); }}>
                  Safe Drop
                </button>
              </div>
              <div className="k-field">
                <label className="k-label">Amount (₹)</label>
                <input
                  className="k-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                />
              </div>
              <div className="k-field">
                <label className="k-label">Reason</label>
                <input className="k-input" required placeholder="e.g. Milk / Ice petty cash, Change float" value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
              <button type="submit" className="pp-btn-red" disabled={saving}>
                {saving ? 'Recording...' : 'Record Movement'}
              </button>
            </form>
            <div className="k-card">
              <h3 className="k-card-title">Current Shift Movements ({activeShift.movements.length})</h3>
              <div style={{ maxHeight: 360, overflowY: 'auto' }}>
                {activeShift.movements.map((mv) => (
                  <div key={mv.id} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <div>
                      <div className="k-row" style={{ gap: 6 }}>
                        <StatusBadge status={mv.type} />
                        <strong>{mv.reason}</strong>
                      </div>
                      <div className="k-muted" style={{ fontSize: 11.5 }}>{new Date(mv.recordedAt).toLocaleString()}</div>
                    </div>
                    <strong style={{ color: mv.type === 'CASH_OUT' || mv.type === 'SAFE_DROP' ? 'var(--danger)' : 'var(--success)' }}>
                      {mv.type === 'CASH_OUT' || mv.type === 'SAFE_DROP' ? '-' : '+'}
                      {formatMoneyMinor(mv.amountMinor, activeShift.currency)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="k-banner k-banner-warning">Open a cash shift first under Shift Open / Close.</div>
      )}
    </div>
  );
}
