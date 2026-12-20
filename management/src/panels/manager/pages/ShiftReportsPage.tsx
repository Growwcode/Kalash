import React, { useMemo, useState } from 'react';
import { Eye, Plus } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { CashShiftDto, ExpenseDto } from '../../../core/contracts';

const EXPENSE_CATEGORIES = ['SUPPLIES', 'UTILITIES', 'MAINTENANCE', 'PAYROLL', 'OTHER'] as const;

export function ShiftReportsPage({
  api,
  activeBranchId,
  shifts,
  expenses,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  shifts: CashShiftDto[];
  expenses: ExpenseDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [selectedShift, setSelectedShift] = useState<CashShiftDto | null>(null);
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [savingExp, setSavingExp] = useState(false);
  const [expForm, setExpForm] = useState({ category: 'SUPPLIES', description: '', amountRupees: '500' });

  const totalCashSales = useMemo(() => shifts.reduce((s, x) => s + x.cashSalesMinor, 0), [shifts]);
  const totalVariance = useMemo(() => shifts.reduce((s, x) => s + (x.varianceMinor ?? 0), 0), [shifts]);
  const totalExpenses = useMemo(() => expenses.reduce((s, e) => s + e.amountMinor, 0), [expenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = Math.round((Number(expForm.amountRupees) || 0) * 100);
    if (amountMinor <= 0) {
      pushToast('Expense amount must be greater than ₹0', 'error');
      return;
    }
    setSavingExp(true);
    try {
      await api.post(`/api/v1/expenses?branchId=${activeBranchId}`, {
        category: expForm.category,
        description: expForm.description.trim(),
        amountMinor,
      });
      pushToast('Branch expense logged & synced to Owner Accounting', 'success');
      setExpModalOpen(false);
      setExpForm({ ...expForm, description: '' });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to record expense', 'error');
    } finally {
      setSavingExp(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Cash Shifts & Branch Expenses"
        subtitle="Audit cashier shift closures, drawer movements, and record branch petty cash expenses."
        actions={
          <button type="button" className="k-btn k-btn-primary" onClick={() => setExpModalOpen(true)}>
            <Plus size={15} /> Record Petty Cash Expense
          </button>
        }
      />

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Cashier Shifts" value={shifts.length} hint={`${shifts.filter((s) => s.status === 'OPEN').length} Open · ${shifts.filter((s) => s.status === 'CLOSED').length} Closed`} />
        <StatCard label="Total Drawer Cash Sales" value={formatMoneyMinor(totalCashSales)} tone="success" hint={`Variance: ${formatMoneyMinor(totalVariance)}`} />
        <StatCard label="Branch Expenses Logged" value={formatMoneyMinor(totalExpenses)} tone="warning" hint={`${expenses.length} entries synced to Accounting`} />
      </div>

      <div className="k-card" style={{ marginBottom: 16 }}>
        <h3 className="k-card-title">Cash Shift Reconciliation ({shifts.length})</h3>
        {shifts.length === 0 ? (
          <EmptyState title="No cash shifts recorded" description="Cashiers opening and closing drawer shifts appear here." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Cashier</th><th>Opened</th><th>Opening Float</th><th>Cash Sales</th><th>Expected</th><th>Counted</th><th>Variance</th><th>Status</th><th>Drawer</th></tr>
              </thead>
              <tbody>
                {shifts.map((sh) => (
                  <tr key={sh.id}>
                    <td><strong>{sh.cashierName}</strong></td>
                    <td className="k-muted">{new Date(sh.openedAt).toLocaleString()}</td>
                    <td>{formatMoneyMinor(sh.openingFloatMinor, sh.currency)}</td>
                    <td>{formatMoneyMinor(sh.cashSalesMinor, sh.currency)}</td>
                    <td>{formatMoneyMinor(sh.expectedCashMinor, sh.currency)}</td>
                    <td>{sh.countedCashMinor !== undefined ? formatMoneyMinor(sh.countedCashMinor, sh.currency) : '-'}</td>
                    <td style={{ color: (sh.varianceMinor ?? 0) < 0 ? 'var(--danger)' : 'inherit', fontWeight: 600 }}>
                      {sh.varianceMinor !== undefined ? formatMoneyMinor(sh.varianceMinor, sh.currency) : '-'}
                    </td>
                    <td><StatusBadge status={sh.status} /></td>
                    <td>
                      <button type="button" className="k-btn k-btn-sm" onClick={() => setSelectedShift(sh)}>
                        <Eye size={13} /> Movements ({sh.movements?.length ?? 0})
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="k-card">
        <h3 className="k-card-title">Recent Branch Expenses ({expenses.length})</h3>
        {expenses.length === 0 ? (
          <EmptyState title="No branch expenses recorded" description="Log branch petty cash or supplier expenses to sync with Owner Accounting." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr><th>Date</th><th>Category</th><th>Description</th><th>Ref</th><th>Recorded By</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td className="k-muted">{new Date(ex.incurredAt).toLocaleString()}</td>
                    <td><StatusBadge status={ex.category} /></td>
                    <td><strong>{ex.description}</strong></td>
                    <td className="k-mono">{ex.referenceId || '-'}</td>
                    <td className="k-muted">{ex.recordedBy || '-'}</td>
                    <td><strong>{formatMoneyMinor(ex.amountMinor, ex.currency)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selectedShift)}
        title={selectedShift ? `Shift Drawer — ${selectedShift.cashierName}` : ''}
        onClose={() => setSelectedShift(null)}
      >
        {selectedShift && (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead><tr><th>Type</th><th>Amount</th><th>Reason</th><th>By</th><th>Time</th></tr></thead>
              <tbody>
                {(selectedShift.movements ?? []).map((m) => (
                  <tr key={m.id}>
                    <td><StatusBadge status={m.type} /></td>
                    <td><strong>{formatMoneyMinor(m.amountMinor, selectedShift.currency)}</strong></td>
                    <td>{m.reason}</td>
                    <td className="k-muted">{m.recordedBy}</td>
                    <td className="k-muted">{new Date(m.recordedAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal open={expModalOpen} title="Record Branch Expense" onClose={() => setExpModalOpen(false)}>
        <form onSubmit={handleAddExpense}>
          <div className="k-field">
            <label className="k-label">Category</label>
            <select
              className="k-select"
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
            >
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label">Description</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. Emergency ice bags, Vegetable purchase"
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Amount (₹)</label>
            <input
              className="k-input"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={expForm.amountRupees}
              onChange={(e) => setExpForm({ ...expForm, amountRupees: e.target.value })}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="k-btn" onClick={() => setExpModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingExp}>
              {savingExp ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
