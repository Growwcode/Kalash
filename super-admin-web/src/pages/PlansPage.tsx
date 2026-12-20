import React, { useState } from 'react';
import { Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor, hasPermission, PERMISSIONS } from '../core/permissions';
import type { SubscriptionDto, SubscriptionPlanDto } from '../core/contracts';

export function PlansPage({
  api,
  permissions,
  plans,
  subscriptions,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  permissions: string[];
  plans: SubscriptionPlanDto[];
  subscriptions: SubscriptionDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [newPlan, setNewPlan] = useState({
    code: '',
    name: '',
    monthlyPriceMinor: 499900,
    annualPriceMinor: 4999000,
    trialDays: 14,
    maxBranches: 3,
    maxUsers: 30,
    maxDevices: 10,
    maxStorageMb: 5120,
    entitlements: 'POS_BILLING,KITCHEN_DISPLAY,INVENTORY_RECIPES',
  });

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/v1/platform/plans', {
        ...newPlan,
        currency: 'INR',
        active: true,
        entitlements: newPlan.entitlements.split(',').map((s) => s.trim()).filter(Boolean),
      });
      pushToast('Subscription plan created', 'success');
      setCreatePlanOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to create plan', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Plans & Subscriptions"
        subtitle="Entitlements and capacity limits are enforced server-side."
        actions={
          hasPermission(permissions, PERMISSIONS.PLATFORM_PLANS_MANAGE) && (
            <button type="button" className="k-btn k-btn-primary" onClick={() => setCreatePlanOpen(true)}>
              + Create Plan
            </button>
          )
        }
      />
      <div className="k-grid k-grid-3" style={{ marginBottom: 20 }}>
        {plans.map((p) => (
          <div key={p.id} className="k-card">
            <div className="k-between">
              <strong>{p.name}</strong>
              <StatusBadge status={p.active ? 'ACTIVE' : 'DEACTIVATED'} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 700, margin: '8px 0' }}>
              {formatMoneyMinor(p.monthlyPriceMinor, p.currency)}<span className="k-muted"> /mo</span>
            </div>
            <div className="k-muted">Limits: {p.maxBranches} branches · {p.maxUsers} users · {p.maxDevices} devices</div>
            <div className="k-row" style={{ marginTop: 10 }}>
              {p.entitlements.map((e) => <span key={e} className="k-badge k-badge-info">{e}</span>)}
            </div>
          </div>
        ))}
      </div>
      <div className="k-table-wrap">
        <table className="k-table">
          <thead><tr><th>Tenant</th><th>Plan</th><th>Interval</th><th>Amount</th><th>Status</th><th>Period End</th></tr></thead>
          <tbody>
            {subscriptions.map((s) => (
              <tr key={s.id}>
                <td><strong>{s.tenantName}</strong></td>
                <td>{s.planName}</td>
                <td>{s.billingInterval}</td>
                <td>{formatMoneyMinor(s.amountMinor, s.currency)}</td>
                <td><StatusBadge status={s.status} /></td>
                <td className="k-muted">{new Date(s.currentPeriodEnd).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createPlanOpen} title="Create Subscription Plan" onClose={() => setCreatePlanOpen(false)}>
        <form onSubmit={handleCreatePlan}>
          <div className="k-field"><label className="k-label">Code</label><input className="k-input" required value={newPlan.code} onChange={(e) => setNewPlan({ ...newPlan, code: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Name</label><input className="k-input" required value={newPlan.name} onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })} /></div>
          <div className="k-grid k-grid-2">
            <div className="k-field"><label className="k-label">Monthly Price (paise/minor)</label><input className="k-input" type="number" value={newPlan.monthlyPriceMinor} onChange={(e) => setNewPlan({ ...newPlan, monthlyPriceMinor: Number(e.target.value) })} /></div>
            <div className="k-field"><label className="k-label">Max Branches</label><input className="k-input" type="number" value={newPlan.maxBranches} onChange={(e) => setNewPlan({ ...newPlan, maxBranches: Number(e.target.value) })} /></div>
          </div>
          <div className="k-field"><label className="k-label">Entitlements (comma-separated)</label><input className="k-input" value={newPlan.entitlements} onChange={(e) => setNewPlan({ ...newPlan, entitlements: e.target.value })} /></div>
          <button type="submit" className="k-btn k-btn-primary">Save Plan</button>
        </form>
      </Modal>
    </>
  );
}
