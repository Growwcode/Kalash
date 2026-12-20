import React, { useState } from 'react';
import { Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';

export interface PlatformUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: string;
  mfaEnabled: boolean;
  status: string;
}

export function PlatformUsersPage({
  api,
  platformUsers,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  platformUsers: PlatformUserSummary[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [createPlatUserOpen, setCreatePlatUserOpen] = useState(false);
  const [newPlatUser, setNewPlatUser] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'PLATFORM_OPERATIONS',
    password: '',
    mfaEnabled: false,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/v1/platform/users', newPlatUser);
      pushToast(`Platform user ${newPlatUser.email} created`, 'success');
      setCreatePlatUserOpen(false);
      setNewPlatUser({ fullName: '', email: '', phone: '', role: 'PLATFORM_OPERATIONS', password: '', mfaEnabled: false });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to create platform user', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Platform Users"
        subtitle="Least-privilege platform roles (Owner, Operations, Support, Finance)."
        actions={
          <button type="button" className="k-btn k-btn-primary" onClick={() => setCreatePlatUserOpen(true)}>
            + Add Platform User
          </button>
        }
      />
      <div className="k-table-wrap">
        <table className="k-table">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>MFA</th><th>Status</th></tr></thead>
          <tbody>
            {platformUsers.map((pu) => (
              <tr key={pu.id}>
                <td><strong>{pu.fullName}</strong></td>
                <td>{pu.email}</td>
                <td><span className="k-badge k-badge-info">{pu.role}</span></td>
                <td><StatusBadge status={pu.mfaEnabled ? 'ACTIVE' : 'PENDING'} /></td>
                <td><StatusBadge status={pu.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createPlatUserOpen} title="Add Platform Operator" onClose={() => setCreatePlatUserOpen(false)}>
        <form onSubmit={handleSubmit}>
          <div className="k-field"><label className="k-label">Full Name</label><input className="k-input" required value={newPlatUser.fullName} onChange={(e) => setNewPlatUser({ ...newPlatUser, fullName: e.target.value })} /></div>
          <div className="k-grid k-grid-2">
            <div className="k-field"><label className="k-label">Email</label><input className="k-input" type="email" required value={newPlatUser.email} onChange={(e) => setNewPlatUser({ ...newPlatUser, email: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Phone</label><input className="k-input" value={newPlatUser.phone} onChange={(e) => setNewPlatUser({ ...newPlatUser, phone: e.target.value })} /></div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Platform Role</label>
              <select className="k-select" value={newPlatUser.role} onChange={(e) => setNewPlatUser({ ...newPlatUser, role: e.target.value })}>
                <option value="PLATFORM_OPERATIONS">PLATFORM_OPERATIONS</option>
                <option value="PLATFORM_SUPPORT">PLATFORM_SUPPORT</option>
                <option value="PLATFORM_FINANCE">PLATFORM_FINANCE</option>
                <option value="PLATFORM_OWNER">PLATFORM_OWNER</option>
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Initial Password (min 6 chars)</label>
              <input className="k-input" type="password" minLength={6} placeholder="Blank = Password123!" value={newPlatUser.password} onChange={(e) => setNewPlatUser({ ...newPlatUser, password: e.target.value })} />
            </div>
          </div>
          <label className="k-row" style={{ marginBottom: 12, cursor: 'pointer' }}>
            <input type="checkbox" checked={newPlatUser.mfaEnabled} onChange={(e) => setNewPlatUser({ ...newPlatUser, mfaEnabled: e.target.checked })} />
            <span>Require MFA verification on login</span>
          </label>
          <button type="submit" className="k-btn k-btn-primary">Create Platform User</button>
        </form>
      </Modal>
    </>
  );
}
