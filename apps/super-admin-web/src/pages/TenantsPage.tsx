import React, { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import { hasPermission, PERMISSIONS } from '../core/permissions';
import type { SubscriptionPlanDto, TenantDto } from '../core/contracts';

function generatePassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export function TenantsPage({
  api,
  permissions,
  tenants,
  plans,
  statusFilter,
  regionFilter,
  onStatusFilterChange,
  onRegionFilterChange,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  permissions: string[];
  tenants: TenantDto[];
  plans: SubscriptionPlanDto[];
  statusFilter: string;
  regionFilter: string;
  onStatusFilterChange: (v: string) => void;
  onRegionFilterChange: (v: string) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [createTenantOpen, setCreateTenantOpen] = useState(false);
  const [newTenant, setNewTenant] = useState({
    name: '',
    slug: '',
    category: 'RESTAURANT',
    region: 'IN-SOUTH',
    ownerName: '',
    ownerEmail: '',
    ownerPassword: '',
    planId: '',
    initialBranchName: '',
    initialBranchAddress: '',
  });
  const [suspendTarget, setSuspendTarget] = useState<TenantDto | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [selectedTenantDetail, setSelectedTenantDetail] = useState<Record<string, unknown> | null>(null);
  const [ownerResetPassword, setOwnerResetPassword] = useState('');
  const [showOwnerPass, setShowOwnerPass] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<{
    hotelName: string;
    ownerName: string;
    email: string;
    password: string;
  } | null>(null);

  useEffect(() => {
    if (!newTenant.planId && plans.length > 0) {
      setNewTenant((prev) => ({ ...prev, planId: plans[0].id }));
    }
  }, [plans, newTenant.planId]);

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawPassword = newTenant.ownerPassword.trim();
    if (rawPassword.length < 6) {
      pushToast('Owner password must be at least 6 characters', 'error');
      return;
    }
    try {
      await api.post('/api/v1/platform/tenants', {
        ...newTenant,
        ownerPassword: rawPassword,
      });
      setCreatedCredentials({
        hotelName: newTenant.name.trim(),
        ownerName: newTenant.ownerName.trim(),
        email: newTenant.ownerEmail.trim().toLowerCase(),
        password: rawPassword,
      });
      pushToast('Hotel created & owner login credentials generated', 'success');
      setCreateTenantOpen(false);
      setNewTenant((prev) => ({ ...prev, name: '', slug: '', ownerName: '', ownerEmail: '', ownerPassword: '', initialBranchName: '', initialBranchAddress: '' }));
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to create tenant', 'error');
    }
  };

  const handleSuspendTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    try {
      await api.post(`/api/v1/platform/tenants/${suspendTarget.id}/suspend`, { reason: suspendReason });
      pushToast(`Suspended ${suspendTarget.name}`, 'success');
      setSuspendTarget(null);
      setSuspendReason('');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Suspension failed', 'error');
    }
  };

  const handleReactivate = async (tenant: TenantDto) => {
    try {
      await api.post(`/api/v1/platform/tenants/${tenant.id}/reactivate`, { reason: 'Operator reactivated' });
      pushToast(`Reactivated ${tenant.name}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Reactivation failed', 'error');
    }
  };

  const openTenantDetail = async (tenantId: string) => {
    try {
      const detail = await api.get<Record<string, unknown>>(`/api/v1/platform/tenants/${tenantId}`);
      setSelectedTenantDetail(detail);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load tenant detail', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Tenants & Businesses"
        subtitle="Onboard hospitality accounts, inspect branch footprints, and suspend/reactivate with mandatory audit reasons."
        actions={
          hasPermission(permissions, PERMISSIONS.PLATFORM_TENANTS_CREATE) && (
            <button type="button" className="k-btn k-btn-primary" onClick={() => setCreateTenantOpen(true)}>
              + Create Tenant
            </button>
          )
        }
      />
      <div className="k-card" style={{ marginBottom: 16 }}>
        <div className="k-row">
          <select className="k-select" style={{ width: 180 }} value={statusFilter} onChange={(e) => onStatusFilterChange(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="TRIAL">TRIAL</option>
            <option value="SUSPENDED">SUSPENDED</option>
          </select>
          <select className="k-select" style={{ width: 180 }} value={regionFilter} onChange={(e) => onRegionFilterChange(e.target.value)}>
            <option value="">All Regions</option>
            <option value="IN-SOUTH">IN-SOUTH</option>
            <option value="IN-NORTH">IN-NORTH</option>
            <option value="IN-WEST">IN-WEST</option>
          </select>
        </div>
      </div>

      <div className="k-table-wrap">
        <table className="k-table">
          <thead>
            <tr><th>Tenant</th><th>Category</th><th>Region</th><th>Plan</th><th>Branches / Devices</th><th>Status</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {tenants.map((t) => (
              <tr key={t.id}>
                <td>
                  <strong>{t.name}</strong>
                  <div className="k-muted">{t.ownerName} · {t.ownerEmail}</div>
                </td>
                <td>{t.category}</td>
                <td>{t.region}</td>
                <td>{t.planName}</td>
                <td>{t.branchCount} / {t.deviceCount}</td>
                <td><StatusBadge status={t.status} /></td>
                <td>
                  <div className="k-row">
                    <button type="button" className="k-btn k-btn-sm" onClick={() => void openTenantDetail(t.id)}>Inspect</button>
                    {hasPermission(permissions, PERMISSIONS.PLATFORM_TENANTS_SUSPEND) && (
                      t.status === 'SUSPENDED' ? (
                        <button type="button" className="k-btn k-btn-sm k-btn-success" onClick={() => void handleReactivate(t)}>Reactivate</button>
                      ) : (
                        <button type="button" className="k-btn k-btn-sm k-btn-danger" onClick={() => setSuspendTarget(t)}>Suspend</button>
                      )
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createTenantOpen} title="Onboard New Tenant" onClose={() => setCreateTenantOpen(false)}>
        <form onSubmit={handleCreateTenant}>
          <div className="k-field"><label className="k-label">Business Name</label><input className="k-input" required value={newTenant.name} onChange={(e) => setNewTenant({ ...newTenant, name: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Slug</label><input className="k-input" required value={newTenant.slug} onChange={(e) => setNewTenant({ ...newTenant, slug: e.target.value })} placeholder="spice-garden" /></div>
          <div className="k-grid k-grid-2">
            <div className="k-field"><label className="k-label">Category</label><input className="k-input" value={newTenant.category} onChange={(e) => setNewTenant({ ...newTenant, category: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Region</label><input className="k-input" value={newTenant.region} onChange={(e) => setNewTenant({ ...newTenant, region: e.target.value })} /></div>
          </div>
          <div className="k-field"><label className="k-label">Owner Name</label><input className="k-input" required value={newTenant.ownerName} onChange={(e) => setNewTenant({ ...newTenant, ownerName: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Owner Email</label><input className="k-input" type="email" required value={newTenant.ownerEmail} onChange={(e) => setNewTenant({ ...newTenant, ownerEmail: e.target.value })} /></div>
          <div className="k-field">
            <label className="k-label">Owner Initial Password (min 6 chars) *</label>
            <div className="k-row" style={{ gap: 6 }}>
              <input
                className="k-input"
                type={showOwnerPass ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="Set a strong owner password"
                value={newTenant.ownerPassword}
                onChange={(e) => setNewTenant({ ...newTenant, ownerPassword: e.target.value })}
              />
              <button
                type="button"
                className="k-btn k-btn-sm"
                title={showOwnerPass ? 'Hide password' : 'Show password'}
                onClick={() => setShowOwnerPass((v) => !v)}
              >
                {showOwnerPass ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button
                type="button"
                className="k-btn k-btn-sm"
                title="Generate random password"
                onClick={() => {
                  setNewTenant({ ...newTenant, ownerPassword: generatePassword() });
                  setShowOwnerPass(true);
                }}
              >
                <RefreshCw size={13} /> Generate
              </button>
            </div>
          </div>
          <div className="k-field">
            <label className="k-label">Subscription Plan</label>
            <select className="k-select" value={newTenant.planId} onChange={(e) => setNewTenant({ ...newTenant, planId: e.target.value })}>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field"><label className="k-label">Initial Branch Name</label><input className="k-input" value={newTenant.initialBranchName} onChange={(e) => setNewTenant({ ...newTenant, initialBranchName: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Initial Branch Address</label><input className="k-input" value={newTenant.initialBranchAddress} onChange={(e) => setNewTenant({ ...newTenant, initialBranchAddress: e.target.value })} /></div>
          </div>
          <button type="submit" className="k-btn k-btn-primary">Create Tenant</button>
        </form>
      </Modal>

      <Modal open={Boolean(suspendTarget)} title={`Suspend ${suspendTarget?.name ?? ''}`} onClose={() => setSuspendTarget(null)}>
        <form onSubmit={handleSuspendTenant}>
          <div className="k-banner k-banner-warning">Operational records will NOT be deleted; authorized cloud operations will be blocked.</div>
          <div className="k-field">
            <label className="k-label">Mandatory Suspension Reason</label>
            <textarea className="k-textarea" required rows={3} value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} />
          </div>
          <button type="submit" className="k-btn k-btn-danger">Confirm Suspend</button>
        </form>
      </Modal>

      <Modal open={Boolean(selectedTenantDetail)} title="Tenant Profile Inspection" onClose={() => setSelectedTenantDetail(null)}>
        {selectedTenantDetail && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div><strong>{String(selectedTenantDetail.name)}</strong> (<span className="k-mono">{String(selectedTenantDetail.slug)}</span>)</div>
            <div className="k-muted">Owner: {String(selectedTenantDetail.ownerName)} ({String(selectedTenantDetail.ownerEmail)})</div>
            <div><strong>Branches ({Array.isArray(selectedTenantDetail.branches) ? selectedTenantDetail.branches.length : 0}):</strong></div>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {Array.isArray(selectedTenantDetail.branches) && selectedTenantDetail.branches.map((b: { id: string; name: string; code: string; status: string }) => (
                <li key={b.id}>{b.name} ({b.code}) — {b.status}</li>
              ))}
            </ul>
            <form
              style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 6 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post(`/api/v1/platform/tenants/${String(selectedTenantDetail.id)}/reset-owner-password`, {
                    newPassword: ownerResetPassword,
                  });
                  pushToast(`Password reset for ${String(selectedTenantDetail.ownerEmail)}`, 'success');
                  setOwnerResetPassword('');
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Failed to reset owner password', 'error');
                }
              }}
            >
              <div className="k-field" style={{ marginBottom: 0 }}>
                <label className="k-label">Reset Hotel Owner Password (min 6 chars)</label>
                <div className="k-row">
                  <input
                    className="k-input"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Enter new owner password"
                    value={ownerResetPassword}
                    onChange={(e) => setOwnerResetPassword(e.target.value)}
                  />
                  <button type="submit" className="k-btn k-btn-primary">Reset Owner Password</button>
                </div>
              </div>
            </form>
          </div>
        )}
      </Modal>
      <Modal open={Boolean(createdCredentials)} title="Hotel Owner Credentials Ready" onClose={() => setCreatedCredentials(null)}>
        {createdCredentials && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-banner k-banner-success">
              Share these login details with the hotel owner. They will sign into <strong>Hotel Admin</strong> and create Manager, Cashier, Waiter, and Kitchen Panel logins for their staff.
            </div>
            <div className="k-card" style={{ background: 'var(--surface-muted)', padding: 14, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <div><strong>Hotel:</strong> {createdCredentials.hotelName}</div>
              <div><strong>Owner:</strong> {createdCredentials.ownerName}</div>
              <div><strong>Panel:</strong> <span className="k-mono">/hotel-admin</span></div>
              <div><strong>Email:</strong> <span className="k-mono">{createdCredentials.email}</span></div>
              <div><strong>Password:</strong> <span className="k-mono">{createdCredentials.password}</span></div>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="k-btn"
                onClick={() => {
                  const text = `Hotel: ${createdCredentials.hotelName}\nPanel: Hotel Admin (/hotel-admin)\nEmail: ${createdCredentials.email}\nPassword: ${createdCredentials.password}`;
                  void navigator.clipboard.writeText(text).then(() => pushToast('Credentials copied', 'success'));
                }}
              >
                <Copy size={14} /> Copy Credentials
              </button>
              <button type="button" className="k-btn k-btn-primary" onClick={() => setCreatedCredentials(null)}>Done</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
