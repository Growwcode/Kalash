import React, { useState } from 'react';
import { Clock, Edit3, MapPin, Phone, Plus } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge, useAuth } from '../../../core/ui';
import { BranchesSkyline3DScene } from '../components/Enterprise3DScenes';
import type { KalasApiClient } from '../../../core/api';
import type { BranchDto } from '../../../core/contracts';

interface BranchFormState {
  id?: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  businessHours: string;
  taxPercent: string;
  servicePercent: string;
  status: 'OPEN' | 'PAUSED' | 'CLOSED';
  onlineOrderingEnabled: boolean;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
}

function emptyBranchForm(): BranchFormState {
  return {
    code: '',
    name: '',
    address: '',
    phone: '',
    businessHours: '11:00 - 23:00',
    taxPercent: '5',
    servicePercent: '5',
    status: 'OPEN',
    onlineOrderingEnabled: true,
    deliveryEnabled: true,
    pickupEnabled: true,
  };
}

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
  const { activeBranchId, setActiveBranchId } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<BranchFormState>(emptyBranchForm);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCreate = () => {
    setForm(emptyBranchForm());
    setModalOpen(true);
  };

  const openEdit = (b: BranchDto) => {
    setForm({
      id: b.id,
      code: b.code,
      name: b.name,
      address: b.address || '',
      phone: b.phone || '',
      businessHours: b.businessHours || '11:00 - 23:00',
      taxPercent: String((b.taxRateBps ?? 500) / 100),
      servicePercent: String((b.serviceChargeBps ?? 0) / 100),
      status: b.status || 'OPEN',
      onlineOrderingEnabled: b.onlineOrderingEnabled,
      deliveryEnabled: b.deliveryEnabled,
      pickupEnabled: b.pickupEnabled,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      address: form.address.trim(),
      phone: form.phone.trim(),
      businessHours: form.businessHours.trim() || '11:00 - 23:00',
      taxRateBps: Math.max(0, Math.round((Number(form.taxPercent) || 0) * 100)),
      serviceChargeBps: Math.max(0, Math.round((Number(form.servicePercent) || 0) * 100)),
      status: form.status,
      onlineOrderingEnabled: form.onlineOrderingEnabled,
      deliveryEnabled: form.deliveryEnabled,
      pickupEnabled: form.pickupEnabled,
    };
    try {
      if (form.id) {
        await api.patch(`/api/v1/branches/${form.id}`, payload);
        pushToast(`Updated outlet "${payload.name}"`, 'success');
      } else {
        await api.post('/api/v1/branches', payload);
        pushToast(`Created outlet "${payload.name}"`, 'success');
      }
      setModalOpen(false);
      await refreshProfile();
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save branch', 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickPatchBranch = async (b: BranchDto, patch: Partial<BranchDto>, msg: string) => {
    setBusyId(b.id);
    try {
      await api.patch(`/api/v1/branches/${b.id}`, { ...b, ...patch });
      pushToast(msg, 'success');
      await refreshProfile();
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update branch', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Outlets & Branches"
        subtitle="Manage physical locations, opening hours, GST/service charge rates, and customer ordering channels."
        actions={
          <button type="button" className="k-btn k-btn-primary" onClick={openCreate}>
            <Plus size={15} /> Add Branch
          </button>
        }
      />

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Total Outlets" value={branches.length} hint="Configured locations" />
        <StatCard
          label="Open Now"
          value={branches.filter((b) => b.status === 'OPEN').length}
          tone="success"
          hint={`${branches.filter((b) => b.status !== 'OPEN').length} paused / closed`}
        />
        <StatCard
          label="Online Ordering Active"
          value={branches.filter((b) => b.onlineOrderingEnabled).length}
          tone="info"
          hint="Visible on Customer Portal"
        />
      </div>

      <BranchesSkyline3DScene
        branches={branches}
        activeBranchId={activeBranchId}
        busyId={busyId}
        onFocusBranch={(id) => {
          setActiveBranchId(id);
          pushToast('Switched focused outlet', 'info');
        }}
        onEditBranch={openEdit}
        onToggleOpen={(b) =>
          void quickPatchBranch(
            b,
            { status: b.status === 'OPEN' ? 'PAUSED' : 'OPEN' },
            `${b.name} marked ${b.status === 'OPEN' ? 'PAUSED' : 'OPEN'}`
          )
        }
      />

      {branches.length === 0 ? (
        <EmptyState
          title="No branches configured yet"
          description="Create your first restaurant outlet with tax rates and operating hours."
          action={
            <button type="button" className="k-btn k-btn-primary" onClick={openCreate}>
              <Plus size={15} /> Add First Branch
            </button>
          }
        />
      ) : (
        <div className="k-grid k-grid-2">
          {branches.map((b) => (
            <div key={b.id} className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="k-between">
                <div>
                  <h3 style={{ margin: 0, fontSize: 16 }}>{b.name}</h3>
                  <div className="k-muted k-mono">Code: {b.code}</div>
                </div>
                <div className="k-row" style={{ gap: 8 }}>
                  <StatusBadge status={b.status} />
                  <button type="button" className="k-btn k-btn-sm" onClick={() => openEdit(b)}>
                    <Edit3 size={13} /> Edit
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                <div className="k-row" style={{ gap: 6 }}>
                  <MapPin size={14} className="k-muted" />
                  <span>{b.address || 'Address not set'}</span>
                </div>
                <div className="k-row" style={{ gap: 14 }}>
                  <span className="k-row" style={{ gap: 6 }}>
                    <Phone size={14} className="k-muted" />
                    {b.phone || 'Phone N/A'}
                  </span>
                  <span className="k-row" style={{ gap: 6 }}>
                    <Clock size={14} className="k-muted" />
                    {b.businessHours || '11:00 - 23:00'}
                  </span>
                </div>
              </div>

              <div className="k-row" style={{ gap: 8 }}>
                <span className="k-badge k-badge-neutral">GST: {(b.taxRateBps / 100).toFixed(2)}%</span>
                <span className="k-badge k-badge-neutral">Service: {(b.serviceChargeBps / 100).toFixed(2)}%</span>
                <span className={`k-badge ${b.deliveryEnabled ? 'k-badge-success' : 'k-badge-neutral'}`}>
                  Delivery: {b.deliveryEnabled ? 'ON' : 'OFF'}
                </span>
                <span className={`k-badge ${b.pickupEnabled ? 'k-badge-success' : 'k-badge-neutral'}`}>
                  Pickup: {b.pickupEnabled ? 'ON' : 'OFF'}
                </span>
              </div>

              <div className="k-row" style={{ paddingTop: 10, borderTop: '1px solid var(--border)', gap: 8 }}>
                <button
                  type="button"
                  className="k-btn k-btn-sm"
                  disabled={busyId === b.id}
                  onClick={() =>
                    void quickPatchBranch(
                      b,
                      { onlineOrderingEnabled: !b.onlineOrderingEnabled },
                      `Online ordering ${!b.onlineOrderingEnabled ? 'enabled' : 'paused'} for ${b.name}`
                    )
                  }
                >
                  Online Ordering: {b.onlineOrderingEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-sm"
                  disabled={busyId === b.id}
                  onClick={() =>
                    void quickPatchBranch(
                      b,
                      { deliveryEnabled: !b.deliveryEnabled },
                      `Delivery ${!b.deliveryEnabled ? 'enabled' : 'disabled'} for ${b.name}`
                    )
                  }
                >
                  Delivery: {b.deliveryEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  className={`k-btn k-btn-sm ${b.status === 'OPEN' ? '' : 'k-btn-success'}`}
                  disabled={busyId === b.id}
                  onClick={() =>
                    void quickPatchBranch(
                      b,
                      { status: b.status === 'OPEN' ? 'PAUSED' : 'OPEN' },
                      `${b.name} marked ${b.status === 'OPEN' ? 'PAUSED' : 'OPEN'}`
                    )
                  }
                >
                  {b.status === 'OPEN' ? 'Pause Outlet' : 'Reopen Outlet'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} title={form.id ? `Edit Branch — ${form.name}` : 'Add New Branch'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSave}>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Branch Code</label>
              <input
                className="k-input"
                required
                disabled={Boolean(form.id)}
                placeholder="e.g. BLR-01"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Branch Name</label>
              <input
                className="k-input"
                required
                placeholder="e.g. Indiranagar Flagship"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
          </div>

          <div className="k-field">
            <label className="k-label">Address</label>
            <input
              className="k-input"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>

          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Phone</label>
              <input
                className="k-input"
                placeholder="+91..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Business Hours</label>
              <input
                className="k-input"
                placeholder="11:00 - 23:00"
                value={form.businessHours}
                onChange={(e) => setForm({ ...form, businessHours: e.target.value })}
              />
            </div>
          </div>

          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">GST / Tax (%)</label>
              <input
                className="k-input"
                type="number"
                step="0.25"
                min={0}
                value={form.taxPercent}
                onChange={(e) => setForm({ ...form, taxPercent: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Service Charge (%)</label>
              <input
                className="k-input"
                type="number"
                step="0.25"
                min={0}
                value={form.servicePercent}
                onChange={(e) => setForm({ ...form, servicePercent: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Outlet Status</label>
              <select
                className="k-select"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'OPEN' | 'PAUSED' | 'CLOSED' })}
              >
                <option value="OPEN">OPEN</option>
                <option value="PAUSED">PAUSED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
          </div>

          <div className="k-row" style={{ gap: 16, marginBottom: 16 }}>
            <label className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.onlineOrderingEnabled}
                onChange={(e) => setForm({ ...form, onlineOrderingEnabled: e.target.checked })}
              />
              Online Ordering
            </label>
            <label className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.deliveryEnabled}
                onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })}
              />
              Delivery
            </label>
            <label className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
              <input
                type="checkbox"
                checked={form.pickupEnabled}
                onChange={(e) => setForm({ ...form, pickupEnabled: e.target.checked })}
              />
              Self Pickup
            </label>
          </div>

          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : form.id ? 'Save Branch Changes' : 'Create Branch'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
