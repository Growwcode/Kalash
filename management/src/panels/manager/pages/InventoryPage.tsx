import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { EmptyState, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { formatMoneyMinor } from '../../../core/permissions';
import type { IngredientDto, RecipeDto, StockMovementDto } from '../../../core/contracts';

type Tab = 'stock' | 'movements' | 'recipes';

export function InventoryPage({
  ingredients,
  movements,
  recipes,
}: {
  ingredients: IngredientDto[];
  movements: StockMovementDto[];
  recipes: RecipeDto[];
}) {
  const [tab, setTab] = useState<Tab>('stock');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);

  const lowCount = useMemo(() => ingredients.filter((i) => i.lowStock).length, [ingredients]);
  const valuationMinor = useMemo(
    () => ingredients.reduce((s, i) => s + Math.round(Math.max(0, i.currentQuantity) * Math.max(0, i.unitCostMinor)), 0),
    [ingredients]
  );

  const q = search.trim().toLowerCase();
  const filteredStock = useMemo(
    () =>
      ingredients.filter((i) => {
        if (lowOnly && !i.lowStock) return false;
        if (!q) return true;
        return i.name.toLowerCase().includes(q) || i.unit.toLowerCase().includes(q);
      }),
    [ingredients, lowOnly, q]
  );

  const filteredMovements = useMemo(
    () =>
      movements.filter((mv) => {
        if (!q) return true;
        return (
          mv.ingredientName.toLowerCase().includes(q) ||
          mv.movementType.toLowerCase().includes(q) ||
          (mv.reason ?? '').toLowerCase().includes(q)
        );
      }),
    [movements, q]
  );

  return (
    <>
      <PageHeader
        title="Branch Inventory & Stock Feed"
        subtitle="Live ingredient stock levels, reorder alerts, recipe deductions, and kitchen movement ledger."
      />

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Tracked Ingredients" value={ingredients.length} hint={`${recipes.length} Active Recipes`} />
        <StatCard label="Low Stock Alerts" value={lowCount} tone={lowCount > 0 ? 'danger' : 'success'} hint={lowCount > 0 ? 'Raise purchase requests' : 'Stock healthy'} />
        <StatCard label="Branch Stock Value" value={formatMoneyMinor(valuationMinor)} tone="info" hint="Live Qty × Unit Cost" />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'stock' ? 'k-btn-primary' : ''}`} onClick={() => setTab('stock')}>
              Stock Levels ({ingredients.length})
            </button>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'movements' ? 'k-btn-primary' : ''}`} onClick={() => setTab('movements')}>
              Movement Ledger ({movements.length})
            </button>
            <button type="button" className={`k-btn k-btn-sm ${tab === 'recipes' ? 'k-btn-primary' : ''}`} onClick={() => setTab('recipes')}>
              Dish Recipes ({recipes.length})
            </button>
          </div>
          <div className="k-row" style={{ gap: 8 }}>
            {tab === 'stock' && (
              <button
                type="button"
                className={`k-btn k-btn-sm ${lowOnly ? 'k-btn-danger' : ''}`}
                onClick={() => setLowOnly((v) => !v)}
              >
                Low Stock Only ({lowCount})
              </button>
            )}
            <div style={{ position: 'relative', width: 220 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
              <input
                className="k-input"
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
                placeholder="Search ingredient..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {tab === 'stock' && (
          filteredStock.length === 0 ? (
            <EmptyState title="No ingredients found" description="Ingredients configured by Hotel Admin appear here automatically." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Ingredient</th><th>Quantity</th><th>Threshold</th><th>Unit Cost</th><th>Valuation</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {filteredStock.map((i) => (
                    <tr key={i.id}>
                      <td><strong>{i.name}</strong></td>
                      <td>{i.currentQuantity.toFixed(2)} {i.unit}</td>
                      <td className="k-muted">{i.reorderThreshold} {i.unit}</td>
                      <td>{formatMoneyMinor(i.unitCostMinor, i.currency)}</td>
                      <td><strong>{formatMoneyMinor(Math.round(i.currentQuantity * (i.unitCostMinor || 0)), i.currency)}</strong></td>
                      <td><StatusBadge status={i.lowStock ? 'PAST_DUE' : 'AVAILABLE'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'movements' && (
          filteredMovements.length === 0 ? (
            <EmptyState title="No stock movements recorded" description="Order deductions, PO receipts, and wastage logs appear here." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Ingredient</th><th>Type</th><th>Delta</th><th>Ref / Reason</th><th>By</th><th>Time</th></tr>
                </thead>
                <tbody>
                  {filteredMovements.map((mv) => (
                    <tr key={mv.id}>
                      <td><strong>{mv.ingredientName}</strong></td>
                      <td><StatusBadge status={mv.movementType} /></td>
                      <td style={{ color: mv.deltaQuantity >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                        {mv.deltaQuantity >= 0 ? '+' : ''}{mv.deltaQuantity.toFixed(2)} {mv.unit}
                      </td>
                      <td>{mv.referenceId ? <span className="k-mono">{mv.referenceId} · </span> : null}{mv.reason || '-'}</td>
                      <td className="k-muted">{mv.recordedBy || '-'}</td>
                      <td className="k-muted">{new Date(mv.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'recipes' && (
          recipes.length === 0 ? (
            <EmptyState title="No recipes linked" description="Hotel Admin can link raw ingredients per dish so orders auto-deduct kitchen stock." />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr><th>Dish</th><th>Auto-Deducted Ingredients (Per Qty)</th></tr>
                </thead>
                <tbody>
                  {recipes.map((r) => (
                    <tr key={r.id}>
                      <td><strong>{r.menuItemName}</strong></td>
                      <td>
                        <div className="k-row" style={{ gap: 6 }}>
                          {r.lines.map((l, idx) => (
                            <span key={idx} className="k-badge k-badge-neutral">
                              {l.ingredientName}: {l.quantityPerServing} {l.unit}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </>
  );
}
