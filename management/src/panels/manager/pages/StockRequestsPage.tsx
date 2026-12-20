import React, { useEffect, useState } from 'react';
import { EmptyState, PageHeader, StatusBadge } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import type { IngredientDto, StockMovementDto } from '../../../core/contracts';

export function StockRequestsPage({
  api,
  activeBranchId,
  ingredients,
  movements,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  ingredients: IngredientDto[];
  movements: StockMovementDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [form, setForm] = useState({
    ingredientId: '',
    movementType: 'WASTAGE' as 'WASTAGE' | 'ADJUSTMENT',
    direction: 'OUT' as 'IN' | 'OUT',
    quantity: '1',
    reason: 'Spoilage / Prep wastage',
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!form.ingredientId && ingredients.length > 0) {
      setForm((p) => ({ ...p, ingredientId: ingredients[0].id }));
    }
  }, [ingredients, form.ingredientId]);

  const selectedIng = ingredients.find((i) => i.id === form.ingredientId) ?? null;
  const qtyNum = Math.abs(Number(form.quantity) || 0);
  const signedDelta = form.movementType === 'WASTAGE' || form.direction === 'OUT' ? -qtyNum : qtyNum;
  const projectedQty = selectedIng ? Math.max(0, selectedIng.currentQuantity + signedDelta) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.ingredientId || qtyNum <= 0) {
      pushToast('Enter a valid quantity > 0', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.post(`/api/v1/inventory/adjustments?branchId=${activeBranchId}`, {
        ingredientId: form.ingredientId,
        movementType: form.movementType,
        deltaQuantity: signedDelta,
        reason: form.reason.trim(),
      });
      pushToast('Stock movement logged', 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to adjust stock', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Stock Adjustments & Wastage"
        subtitle="Log spoilage/wastage or physical stock count updates with mandatory audited reasons."
      />
      <div className="k-grid k-grid-2">
        <form className="k-card" onSubmit={handleSubmit}>
          <h3 className="k-card-title">Log Wastage / Stock Adjustment</h3>
          <div className="k-field">
            <label className="k-label">Ingredient</label>
            <select
              className="k-select"
              value={form.ingredientId}
              onChange={(e) => setForm({ ...form, ingredientId: e.target.value })}
            >
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.currentQuantity.toFixed(2)} {i.unit})</option>
              ))}
            </select>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Type</label>
              <select
                className="k-select"
                value={form.movementType}
                onChange={(e) => {
                  const mt = e.target.value as 'WASTAGE' | 'ADJUSTMENT';
                  setForm({
                    ...form,
                    movementType: mt,
                    direction: mt === 'WASTAGE' ? 'OUT' : form.direction,
                    reason: mt === 'WASTAGE' ? 'Spoilage / Prep wastage' : 'Physical stock audit correction',
                  });
                }}
              >
                <option value="WASTAGE">Wastage / Spoilage (-)</option>
                <option value="ADJUSTMENT">Stock Count Adjustment</option>
              </select>
            </div>
            {form.movementType === 'ADJUSTMENT' && (
              <div className="k-field">
                <label className="k-label">Direction</label>
                <select
                  className="k-select"
                  value={form.direction}
                  onChange={(e) => setForm({ ...form, direction: e.target.value as 'IN' | 'OUT' })}
                >
                  <option value="OUT">Deduct (-)</option>
                  <option value="IN">Add (+)</option>
                </select>
              </div>
            )}
          </div>
          <div className="k-field">
            <label className="k-label">Quantity {selectedIng ? `(${selectedIng.unit})` : ''}</label>
            <input
              className="k-input"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Reason (Mandatory)</label>
            <input
              className="k-input"
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </div>
          <div className="k-between" style={{ marginTop: 10 }}>
            <span className="k-muted">
              {selectedIng ? `New Stock: ${projectedQty.toFixed(2)} ${selectedIng.unit}` : ''}
            </span>
            <button type="submit" className="k-btn k-btn-primary" disabled={submitting || ingredients.length === 0}>
              {submitting ? 'Saving...' : 'Submit Adjustment'}
            </button>
          </div>
        </form>

        <div className="k-card">
          <h3 className="k-card-title">Recent Stock Movements ({movements.length})</h3>
          {movements.length === 0 ? (
            <EmptyState title="No recent movements" description="Adjustments, wastage, and order deductions appear here." />
          ) : (
            <div style={{ maxHeight: 420, overflowY: 'auto' }}>
              {movements.slice(0, 20).map((mv) => (
                <div key={mv.id} className="k-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div className="k-row" style={{ gap: 6 }}>
                      <strong>{mv.ingredientName}</strong>
                      <StatusBadge status={mv.movementType} />
                    </div>
                    <div className="k-muted" style={{ fontSize: 12 }}>
                      {mv.reason || '-'} · {new Date(mv.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <strong style={{ color: mv.deltaQuantity >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                    {mv.deltaQuantity >= 0 ? '+' : ''}{mv.deltaQuantity.toFixed(2)} {mv.unit}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
