import React, { useState } from 'react';
import { Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { BranchDto } from '../core/contracts';

export function BranchesPage({
  api,
  branches,
  refreshProfile,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  branches: BranchDto[];
  refreshProfile: () => Promise<void>;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [branchModal, setBranchModal] = useState(false);
  const [newBranch, setNewBranch] = useState({ code: '', name: '', address: '', phone: '', taxRateBps: 500, serviceChargeBps: 500 });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/v1/branches', newBranch);
      pushToast('Branch created', 'success');
      setBranchModal(false);
      setNewBranch({ code: '', name: '', address: '', phone: '', taxRateBps: 500, serviceChargeBps: 500 });
      await refreshProfile();
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to create branch', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle="Configure physical locations, tax/service rules, and ordering channels."
        actions={<button type="button" className="k-btn k-btn-primary" onClick={() => setBranchModal(true)}>+ Add Branch</button>}
      />
      <div className="k-grid k-grid-2">
        {branches.map((b) => (
          <div key={b.id} className="k-card">
            <div className="k-between">
              <div>
                <h3 style={{ margin: 0 }}>{b.name} ({b.code})</h3>
                <div className="k-muted">{b.address} · {b.phone}</div>
              </div>
              <StatusBadge status={b.status} />
            </div>
            <div style={{ marginTop: 12, fontSize: 13 }}>
              Tax: {(b.taxRateBps / 100).toFixed(2)}% · Service Charge: {(b.serviceChargeBps / 100).toFixed(2)}% · Hours: {b.businessHours}
            </div>
            <div className="k-row" style={{ marginTop: 12 }}>
              <button type="button" className="k-btn k-btn-sm" onClick={async () => {
                await api.patch(`/api/v1/branches/${b.id}`, { ...b, onlineOrderingEnabled: !b.onlineOrderingEnabled });
                await refreshProfile();
                await onReload();
              }}>
                Online Ordering: {b.onlineOrderingEnabled ? 'ON' : 'OFF'}
              </button>
              <button type="button" className="k-btn k-btn-sm" onClick={async () => {
                await api.patch(`/api/v1/branches/${b.id}`, { ...b, status: b.status === 'OPEN' ? 'PAUSED' : 'OPEN' });
                await refreshProfile();
                await onReload();
              }}>
                Toggle Open/Paused
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal open={branchModal} title="Add Branch" onClose={() => setBranchModal(false)}>
        <form onSubmit={handleCreate}>
          <div className="k-field"><label className="k-label">Branch Code</label><input className="k-input" required value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Name</label><input className="k-input" required value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Address</label><input className="k-input" required value={newBranch.address} onChange={(e) => setNewBranch({ ...newBranch, address: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Phone</label><input className="k-input" value={newBranch.phone} onChange={(e) => setNewBranch({ ...newBranch, phone: e.target.value })} /></div>
          <button type="submit" className="k-btn k-btn-primary">Create Branch</button>
        </form>
      </Modal>
    </>
  );
}
