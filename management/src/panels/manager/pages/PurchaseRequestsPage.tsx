import React, { useEffect, useState } from 'react';
import { EmptyState, PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { IngredientDto, PurchaseOrderDto, SupplierDto } from '../../../core/contracts';

export function PurchaseRequestsPage({
  api,
  activeBranchId,
  suppliers,
  ingredients,
  pos,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  suppliers: SupplierDto[];
  ingredients: IngredientDto[];
  pos: PurchaseOrderDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [poForm, setPoForm] = useState({ supplierId: '', ingredientId: '', quantity: 10, unitCostRupees: '' });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!poForm.supplierId && suppliers.length > 0) setPoForm((p) => ({ ...p, supplierId: suppliers[0].id }));
    if (!poForm.ingredientId && ingredients.length > 0) {
      const first = ingredients[0];
      setPoForm((p) => ({
        ...p,
        ingredientId: first.id,
        unitCostRupees: ((first.unitCostMinor || 0) / 100).toFixed(2),
      }));
    }
  }, [ingredients, poForm.ingredientId, poForm.supplierId, suppliers]);

  const selectedIng = ingredients.find((i) => i.id === poForm.ingredientId);
  const unitCostMinor = Math.max(0, Math.round((Number(poForm.unitCostRupees) || 0) * 100));
  const estTotalMinor = Math.round((Number(poForm.quantity) || 0) * unitCostMinor);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIng || !poForm.supplierId) return;
    setSubmitting(true);
    try {
      await api.post(`/api/v1/purchases/requests?branchId=${activeBranchId}`, {
        supplierId: poForm.supplierId,
        items: [
          {
            ingredientId: selectedIng.id,
            ingredientName: selectedIng.name,
            quantity: poForm.quantity,
            unit: selectedIng.unit,
            unitCostMinor,
          },
        ],
      });
      pushToast('Purchase request submitted for owner approval', 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to submit purchase request', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader title="Purchase Requests" subtitle="Raise branch stock purchase requests for Hotel Admin approval and accounting tracking." />
      <div className="k-grid k-grid-2">
        <form className="k-card" onSubmit={handleSubmit}>
          <h3 className="k-card-title">New Purchase Request</h3>
          <div className="k-field">
            <label className="k-label">Supplier</label>
            <select className="k-select" value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label">Ingredient</label>
            <select
              className="k-select"
              value={poForm.ingredientId}
              onChange={(e) => {
                const ing = ingredients.find((i) => i.id === e.target.value);
                setPoForm({
                  ...poForm,
                  ingredientId: e.target.value,
                  unitCostRupees: ((ing?.unitCostMinor ?? 0) / 100).toFixed(2),
                });
              }}
            >
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} (Stock: {i.currentQuantity.toFixed(1)} {i.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Quantity {selectedIng ? `(${selectedIng.unit})` : ''}</label>
              <input
                className="k-input"
                type="number"
                min={0.1}
                step="0.1"
                required
                value={poForm.quantity}
                onChange={(e) => setPoForm({ ...poForm, quantity: Number(e.target.value) })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit Cost (₹)</label>
              <input
                className="k-input"
                type="number"
                min={0}
                step="0.01"
                required
                value={poForm.unitCostRupees}
                onChange={(e) => setPoForm({ ...poForm, unitCostRupees: e.target.value })}
              />
            </div>
          </div>
          <div className="k-between" style={{ marginTop: 8 }}>
            <strong>Est. Total: {formatMoneyMinor(estTotalMinor)}</strong>
            <button type="submit" className="k-btn k-btn-primary" disabled={submitting || !selectedIng || suppliers.length === 0}>
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>

        <div className="k-card">
          <h3 className="k-card-title">Recent Purchase Requests ({pos.length})</h3>
          {pos.length === 0 ? (
            <EmptyState title="No purchase requests yet" description="Requests submitted here go to Hotel Admin for approval." />
          ) : (
            pos.map((po) => (
              <div key={po.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                <div className="k-between">
                  <div>
                    <strong className="k-mono">{po.poNumber}</strong> · {po.supplierName}
                  </div>
                  <div className="k-row" style={{ gap: 8 }}>
                    <strong>{formatMoneyMinor(po.totalCostMinor, po.currency)}</strong>
                    <StatusBadge status={po.status} />
                  </div>
                </div>
                <div className="k-muted" style={{ marginTop: 4, fontSize: 12 }}>
                  {po.items.map((it) => `${it.ingredientName} (${it.quantity} ${it.unit})`).join(', ')}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}
