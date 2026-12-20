import { useMemo, useState } from 'react';
import { Check, Edit3, PackageCheck, Plus, Search, Trash2, Truck, X } from 'lucide-react';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { SupplyChainDock3DScene } from '../components/Enterprise3DScenes';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { IngredientDto, PurchaseOrderDto, SupplierDto } from '../../../core/contracts';

export function SuppliersPage({
  api,
  activeBranchId,
  pos,
  suppliers,
  ingredients,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  pos: PurchaseOrderDto[];
  suppliers: SupplierDto[];
  ingredients: IngredientDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'CANCELLED'>('ALL');
  const [search, setSearch] = useState('');
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDto | null>(null);
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cancelTargetPo, setCancelTargetPo] = useState<PurchaseOrderDto | null>(null);
  const [cancellingPo, setCancellingPo] = useState(false);

  const [supForm, setSupForm] = useState({ name: '', contactName: '', phone: '', email: '', categoriesText: 'Dairy, Produce' });
  const [savingSupplier, setSavingSupplier] = useState(false);

  const [poForm, setPoForm] = useState<{
    supplierId: string;
    items: Array<{ ingredientId: string; quantity: string; unitCostRupees: string }>;
  }>({ supplierId: '', items: [] });
  const [savingPo, setSavingPo] = useState(false);

  const requestedCount = useMemo(() => pos.filter((p) => p.status === 'REQUESTED').length, [pos]);
  const approvedCount = useMemo(() => pos.filter((p) => p.status === 'APPROVED').length, [pos]);
  const receivedSpendMinor = useMemo(
    () => pos.filter((p) => p.status === 'RECEIVED').reduce((sum, p) => sum + (p.totalCostMinor || 0), 0),
    [pos]
  );

  const q = search.trim().toLowerCase();

  const filteredPos = useMemo(
    () =>
      pos.filter((p) => {
        if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
        if (!q) return true;
        return (
          p.poNumber.toLowerCase().includes(q) ||
          (p.supplierName ?? '').toLowerCase().includes(q) ||
          p.items.some((i) => i.ingredientName.toLowerCase().includes(q))
        );
      }),
    [pos, statusFilter, q]
  );

  const filteredSuppliers = useMemo(
    () =>
      suppliers.filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          (s.contactName ?? '').toLowerCase().includes(q) ||
          (s.categories ?? []).some((c) => c.toLowerCase().includes(q))
        );
      }),
    [suppliers, q]
  );

  const openNewSupplierModal = () => {
    setEditingSupplier(null);
    setSupForm({ name: '', contactName: '', phone: '', email: '', categoriesText: 'Dairy, Produce' });
    setSupplierModalOpen(true);
  };

  const openEditSupplierModal = (s: SupplierDto) => {
    setEditingSupplier(s);
    setSupForm({
      name: s.name,
      contactName: s.contactName || '',
      phone: s.phone || '',
      email: s.email || '',
      categoriesText: (s.categories ?? []).join(', '),
    });
    setSupplierModalOpen(true);
  };

  const openNewPoModal = () => {
    const firstIng = ingredients[0];
    setPoForm({
      supplierId: suppliers[0]?.id ?? '',
      items: firstIng
        ? [{ ingredientId: firstIng.id, quantity: '10', unitCostRupees: ((firstIng.unitCostMinor || 0) / 100).toFixed(2) }]
        : [],
    });
    setPoModalOpen(true);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSupplier(true);
    const payload = {
      name: supForm.name.trim(),
      contactName: supForm.contactName.trim(),
      phone: supForm.phone.trim(),
      email: supForm.email.trim(),
      categories: supForm.categoriesText.split(',').map((s) => s.trim()).filter(Boolean),
    };
    try {
      if (editingSupplier) {
        await api.patch(`/api/v1/suppliers/${editingSupplier.id}`, payload);
        pushToast(`Updated supplier "${payload.name}"`, 'success');
      } else {
        await api.post('/api/v1/suppliers', payload);
        pushToast(`Supplier "${payload.name}" added`, 'success');
      }
      setSupplierModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save supplier', 'error');
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poForm.supplierId) {
      pushToast('Please select a supplier', 'error');
      return;
    }
    const items = poForm.items
      .filter((it) => it.ingredientId && Number(it.quantity) > 0)
      .map((it) => {
        const ing = ingredients.find((i) => i.id === it.ingredientId);
        return {
          ingredientId: it.ingredientId,
          ingredientName: ing?.name ?? '',
          quantity: Number(it.quantity),
          unit: ing?.unit ?? 'kg',
          unitCostMinor: Math.max(0, Math.round((Number(it.unitCostRupees) || 0) * 100)),
        };
      });
    if (items.length === 0) {
      pushToast('Add at least one ingredient with quantity > 0', 'error');
      return;
    }
    setSavingPo(true);
    try {
      await api.post(`/api/v1/purchases/requests?branchId=${activeBranchId}`, {
        supplierId: poForm.supplierId,
        items,
      });
      pushToast('Purchase Order created', 'success');
      setPoModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to create PO', 'error');
    } finally {
      setSavingPo(false);
    }
  };

  const handleCancelPo = async () => {
    if (!cancelTargetPo) return;
    setCancellingPo(true);
    try {
      await api.post(`/api/v1/purchases/${cancelTargetPo.id}/cancel`);
      pushToast(`Cancelled ${cancelTargetPo.poNumber}`, 'info');
      setCancelTargetPo(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to cancel PO', 'error');
    } finally {
      setCancellingPo(false);
    }
  };

  const handleApprovePo = async (po: PurchaseOrderDto) => {
    setBusyId(po.id);
    try {
      await api.post(`/api/v1/purchases/${po.id}/approve`);
      pushToast(`Approved ${po.poNumber}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to approve PO', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReceivePo = async (po: PurchaseOrderDto) => {
    setBusyId(po.id);
    try {
      await api.post(`/api/v1/purchases/${po.id}/receive`);
      pushToast(`Goods received for ${po.poNumber} (Stock & Expenses updated)`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to receive PO', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const estimatedPoMinor = poForm.items.reduce(
    (sum, it) => sum + Math.round((Number(it.quantity) || 0) * Math.max(0, (Number(it.unitCostRupees) || 0) * 100)),
    0
  );

  return (
    <>
      <PageHeader
        title="Suppliers & Purchase Orders"
        subtitle="Create purchase orders, approve manager stock requests, and receive deliveries directly into stock and accounting."
        actions={
          <>
            <button type="button" className="k-btn" onClick={openNewSupplierModal}>
              <Truck size={15} /> + Add Supplier
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={openNewPoModal}>
              <Plus size={15} /> New Purchase Order
            </button>
          </>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Pending Approval" value={requestedCount} tone={requestedCount > 0 ? 'warning' : 'neutral'} hint="Manager PO requests" onClick={() => setStatusFilter('REQUESTED')} />
        <StatCard label="Awaiting Delivery" value={approvedCount} tone="info" hint="Approved POs to receive" onClick={() => setStatusFilter('APPROVED')} />
        <StatCard label="Received PO Spend" value={formatMoneyMinor(receivedSpendMinor)} tone="success" hint="Synced to Inventory & Expenses" onClick={() => setStatusFilter('RECEIVED')} />
        <StatCard label="Suppliers" value={suppliers.length} hint="Approved vendor directory" />
      </div>

      <SupplyChainDock3DScene
        pos={pos}
        suppliers={suppliers}
        busyId={busyId}
        onApprovePo={(po) => void handleApprovePo(po)}
        onReceivePo={(po) => void handleReceivePo(po)}
      />

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div style={{ position: 'relative', maxWidth: 340 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
          <input
            className="k-input"
            style={{ paddingLeft: 32 }}
            placeholder="Search PO #, supplier, or ingredient..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="k-grid k-grid-2">
        <div className="k-card">
          <div className="k-between" style={{ marginBottom: 12 }}>
            <h3 className="k-card-title" style={{ margin: 0 }}>Purchase Orders ({filteredPos.length})</h3>
            <div className="k-row" style={{ gap: 6 }}>
              {(['ALL', 'REQUESTED', 'APPROVED', 'RECEIVED', 'CANCELLED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`k-btn k-btn-sm ${statusFilter === st ? 'k-btn-primary' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredPos.length === 0 ? (
            <EmptyState title="No purchase orders" description="Create a new PO or approve branch manager requests." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredPos.map((po) => (
                <div key={po.id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="k-between">
                    <div>
                      <strong className="k-mono">{po.poNumber}</strong> · {po.supplierName}
                      <div className="k-muted" style={{ fontSize: 12 }}>
                        Requested by {po.requestedBy || '-'} · {new Date(po.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="k-row" style={{ gap: 8 }}>
                      <strong>{formatMoneyMinor(po.totalCostMinor, po.currency)}</strong>
                      <StatusBadge status={po.status} />
                    </div>
                  </div>
                  <div className="k-row" style={{ gap: 6 }}>
                    {po.items.map((item, idx) => (
                      <span key={idx} className="k-badge k-badge-neutral">
                        {item.ingredientName}: {item.quantity} {item.unit} @ {formatMoneyMinor(item.unitCostMinor, po.currency)}
                      </span>
                    ))}
                  </div>
                  <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                    {po.status === 'REQUESTED' && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-primary"
                        disabled={busyId === po.id}
                        onClick={() => void handleApprovePo(po)}
                      >
                        <Check size={14} /> Approve PO
                      </button>
                    )}
                    {po.status === 'APPROVED' && (
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-success"
                        disabled={busyId === po.id}
                        onClick={() => void handleReceivePo(po)}
                      >
                        <PackageCheck size={14} /> Receive Goods
                      </button>
                    )}
                    {(po.status === 'REQUESTED' || po.status === 'APPROVED') && (
                      <button type="button" className="k-btn k-btn-sm k-btn-danger" onClick={() => setCancelTargetPo(po)}>
                        <X size={13} /> Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="k-card">
          <h3 className="k-card-title">Approved Suppliers ({filteredSuppliers.length})</h3>
          {filteredSuppliers.length === 0 ? (
            <EmptyState
              title="No suppliers matching filter"
              description="Add vendors to raise purchase orders and track ingredient costs."
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={openNewSupplierModal}>
                  + Add Supplier
                </button>
              }
            />
          ) : (
            filteredSuppliers.map((s) => (
              <div key={s.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="k-between">
                  <strong>{s.name}</strong>
                  <div className="k-row" style={{ gap: 6 }}>
                    {(s.categories ?? []).map((c) => (
                      <span key={c} className="k-badge k-badge-neutral">{c}</span>
                    ))}
                    <button type="button" className="k-btn k-btn-sm" onClick={() => openEditSupplierModal(s)}>
                      <Edit3 size={12} /> Edit
                    </button>
                  </div>
                </div>
                <div className="k-muted" style={{ marginTop: 4 }}>
                  {s.contactName || 'Contact N/A'} · {s.phone || '-'} · {s.email || '-'}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add / Edit Supplier Modal */}
      <Modal
        open={supplierModalOpen}
        title={editingSupplier ? `Edit Supplier — ${editingSupplier.name}` : 'Add Approved Supplier'}
        onClose={() => setSupplierModalOpen(false)}
      >
        <form onSubmit={handleSaveSupplier}>
          <div className="k-field">
            <label className="k-label">Supplier / Company Name</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. Nandini Dairy Distributors"
              value={supForm.name}
              onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
            />
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Contact Person</label>
              <input className="k-input" value={supForm.contactName} onChange={(e) => setSupForm({ ...supForm, contactName: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">Phone</label>
              <input className="k-input" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Email</label>
              <input className="k-input" type="email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">Supply Categories (comma separated)</label>
              <input className="k-input" value={supForm.categoriesText} onChange={(e) => setSupForm({ ...supForm, categoriesText: e.target.value })} />
            </div>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="k-btn" onClick={() => setSupplierModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingSupplier}>
              {savingSupplier ? 'Saving...' : editingSupplier ? 'Save Supplier Changes' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Purchase Order Modal */}
      <Modal open={poModalOpen} title="Create Purchase Order" onClose={() => setPoModalOpen(false)}>
        {suppliers.length === 0 || ingredients.length === 0 ? (
          <div className="k-banner k-banner-warning" style={{ marginBottom: 0 }}>
            Add at least one Supplier and one Ingredient in Inventory before creating a purchase order.
          </div>
        ) : (
          <form onSubmit={handleCreatePo}>
            <div className="k-field">
              <label className="k-label">Supplier</label>
              <select className="k-select" required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div className="k-between" style={{ marginBottom: 8 }}>
              <label className="k-label">Order Line Items</label>
              <button
                type="button"
                className="k-btn k-btn-sm"
                onClick={() => {
                  const ing = ingredients[0];
                  if (!ing) return;
                  setPoForm((p) => ({
                    ...p,
                    items: [...p.items, { ingredientId: ing.id, quantity: '5', unitCostRupees: ((ing.unitCostMinor || 0) / 100).toFixed(2) }],
                  }));
                }}
              >
                + Add Item
              </button>
            </div>

            {poForm.items.map((line, idx) => {
              const ing = ingredients.find((i) => i.id === line.ingredientId);
              return (
                <div key={idx} className="k-row" style={{ marginBottom: 8 }}>
                  <select
                    className="k-select"
                    style={{ flex: 2 }}
                    value={line.ingredientId}
                    onChange={(e) => {
                      const nextIng = ingredients.find((i) => i.id === e.target.value);
                      const next = [...poForm.items];
                      next[idx] = {
                        ...line,
                        ingredientId: e.target.value,
                        unitCostRupees: ((nextIng?.unitCostMinor ?? 0) / 100).toFixed(2),
                      };
                      setPoForm({ ...poForm, items: next });
                    }}
                  >
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                    ))}
                  </select>
                  <input
                    className="k-input"
                    style={{ width: 90 }}
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="Qty"
                    value={line.quantity}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx] = { ...line, quantity: e.target.value };
                      setPoForm({ ...poForm, items: next });
                    }}
                  />
                  <span className="k-muted" style={{ width: 28 }}>{ing?.unit ?? ''}</span>
                  <input
                    className="k-input"
                    style={{ width: 100 }}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="₹ / unit"
                    value={line.unitCostRupees}
                    onChange={(e) => {
                      const next = [...poForm.items];
                      next[idx] = { ...line, unitCostRupees: e.target.value };
                      setPoForm({ ...poForm, items: next });
                    }}
                  />
                  <button
                    type="button"
                    className="k-btn k-btn-sm k-btn-danger"
                    onClick={() => setPoForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}

            <div className="k-between" style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <strong>Estimated Total: {formatMoneyMinor(estimatedPoMinor)}</strong>
              <div className="k-row" style={{ gap: 8 }}>
                <button type="button" className="k-btn" onClick={() => setPoModalOpen(false)}>Cancel</button>
                <button type="submit" className="k-btn k-btn-primary" disabled={savingPo}>
                  {savingPo ? 'Submitting...' : 'Submit Purchase Order'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(cancelTargetPo)}
        title={`Cancel Purchase Order ${cancelTargetPo?.poNumber ?? ''}?`}
        message={`This will cancel ${cancelTargetPo?.poNumber ?? ''} with ${cancelTargetPo?.supplierName ?? 'supplier'}.`}
        confirmLabel="Cancel PO"
        busy={cancellingPo}
        onConfirm={handleCancelPo}
        onClose={() => setCancelTargetPo(null)}
      />
    </>
  );
}
