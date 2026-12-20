import { useMemo, useState } from 'react';
import { ArrowRightLeft, BookOpen, Download, Edit3, Plus, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { InventoryWarehouse3DScene } from '../components/Enterprise3DScenes';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { BranchDto, IngredientDto, MenuItemDto, RecipeDto, StockMovementDto } from '../../../core/contracts';

function expiryStatus(expiryDate?: string): { label: string; color: string } | null {
  if (!expiryDate) return null;
  const days = Math.ceil((new Date(`${expiryDate}T23:59:59`).getTime() - Date.now()) / (24 * 60 * 60 * 1000));
  if (Number.isNaN(days)) return null;
  if (days < 0) return { label: `Expired (${expiryDate})`, color: '#d92b2b' };
  if (days <= 7) return { label: `Exp in ${days}d (${expiryDate})`, color: '#d97706' };
  return { label: expiryDate, color: 'var(--text-muted)' };
}

type InventoryTab = 'stock' | 'recipes' | 'movements';

export function InventoryPage({
  api,
  activeBranchId,
  branches = [],
  ingredients,
  movements,
  recipes,
  menuItems,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  branches?: BranchDto[];
  ingredients: IngredientDto[];
  movements: StockMovementDto[];
  recipes: RecipeDto[];
  menuItems: MenuItemDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [tab, setTab] = useState<InventoryTab>('stock');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OK'>('ALL');
  const [movementFilter, setMovementFilter] = useState<string>('ALL');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newIngredient, setNewIngredient] = useState({
    name: '',
    unit: 'kg',
    currentQuantity: '10',
    reorderThreshold: '3',
    unitCostRupees: '150',
    batchCode: '',
    expiryDate: '',
  });
  const [savingAdd, setSavingAdd] = useState(false);

  const [editTarget, setEditTarget] = useState<IngredientDto | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    unit: 'kg',
    reorderThreshold: '3',
    unitCostRupees: '150',
    batchCode: '',
    expiryDate: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    ingredientId: '',
    targetBranchId: '',
    quantity: '2',
    notes: '',
  });
  const [transferring, setTransferring] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState<IngredientDto | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    movementType: 'ADJUSTMENT' as 'ADJUSTMENT' | 'WASTAGE' | 'RECEIPT',
    direction: 'IN' as 'IN' | 'OUT',
    quantity: '5',
    reason: '',
  });
  const [savingAdjust, setSavingAdjust] = useState(false);

  const [recipeModalOpen, setRecipeModalOpen] = useState(false);
  const [recipeForm, setRecipeForm] = useState<{
    id?: string;
    menuItemId: string;
    lines: Array<{ ingredientId: string; quantityPerServing: string }>;
  }>({ menuItemId: '', lines: [] });
  const [savingRecipe, setSavingRecipe] = useState(false);

  const lowStockCount = useMemo(() => ingredients.filter((i) => i.lowStock).length, [ingredients]);
  const totalValuationMinor = useMemo(
    () =>
      ingredients.reduce(
        (sum, ing) => sum + Math.round(Math.max(0, ing.currentQuantity) * Math.max(0, ing.unitCostMinor)),
        0
      ),
    [ingredients]
  );

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (stockFilter === 'LOW' && !ing.lowStock) return false;
      if (stockFilter === 'OK' && ing.lowStock) return false;
      if (!q) return true;
      return ing.name.toLowerCase().includes(q) || ing.unit.toLowerCase().includes(q);
    });
  }, [ingredients, search, stockFilter]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((mv) => {
      if (movementFilter !== 'ALL' && mv.movementType !== movementFilter) return false;
      if (!q) return true;
      return (
        mv.ingredientName.toLowerCase().includes(q) ||
        (mv.referenceId ?? '').toLowerCase().includes(q) ||
        (mv.reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [movements, movementFilter, search]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      if (!q) return true;
      return (
        r.menuItemName.toLowerCase().includes(q) ||
        r.lines.some((l) => l.ingredientName.toLowerCase().includes(q))
      );
    });
  }, [recipes, search]);

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAdd(true);
    try {
      await api.post(`/api/v1/inventory/ingredients?branchId=${activeBranchId}`, {
        name: newIngredient.name.trim(),
        unit: newIngredient.unit.trim() || 'kg',
        currentQuantity: Math.max(0, Number(newIngredient.currentQuantity) || 0),
        reorderThreshold: Math.max(0, Number(newIngredient.reorderThreshold) || 0),
        unitCostMinor: Math.max(0, Math.round((Number(newIngredient.unitCostRupees) || 0) * 100)),
        batchCode: newIngredient.batchCode.trim() || null,
        expiryDate: newIngredient.expiryDate || null,
      });
      pushToast(`Added ingredient "${newIngredient.name.trim()}"`, 'success');
      setAddModalOpen(false);
      setNewIngredient({ name: '', unit: 'kg', currentQuantity: '10', reorderThreshold: '3', unitCostRupees: '150', batchCode: '', expiryDate: '' });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add ingredient', 'error');
    } finally {
      setSavingAdd(false);
    }
  };

  const openEditModal = (ing: IngredientDto) => {
    setEditTarget(ing);
    setEditForm({
      name: ing.name,
      unit: ing.unit,
      reorderThreshold: String(ing.reorderThreshold),
      unitCostRupees: ((ing.unitCostMinor || 0) / 100).toFixed(2),
      batchCode: ing.batchCode || '',
      expiryDate: ing.expiryDate || '',
    });
  };

  const handleUpdateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await api.patch(`/api/v1/inventory/ingredients/${editTarget.id}`, {
        name: editForm.name.trim(),
        unit: editForm.unit.trim() || 'kg',
        reorderThreshold: Math.max(0, Number(editForm.reorderThreshold) || 0),
        unitCostMinor: Math.max(0, Math.round((Number(editForm.unitCostRupees) || 0) * 100)),
        batchCode: editForm.batchCode.trim(),
        expiryDate: editForm.expiryDate || '',
      });
      pushToast(`Updated "${editForm.name.trim()}"`, 'success');
      setEditTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update ingredient', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const otherBranches = useMemo(
    () => branches.filter((b) => b.id !== activeBranchId),
    [branches, activeBranchId]
  );

  const openTransferModal = () => {
    const firstIng = ingredients.find((i) => i.branchId === activeBranchId) ?? ingredients[0];
    setTransferForm({
      ingredientId: firstIng?.id ?? '',
      targetBranchId: otherBranches[0]?.id ?? '',
      quantity: '1',
      notes: '',
    });
    setTransferModalOpen(true);
  };

  const handleTransferStock = async (e: React.FormEvent) => {
    e.preventDefault();
    const ing = ingredients.find((i) => i.id === transferForm.ingredientId);
    if (!ing || !transferForm.targetBranchId) {
      pushToast('Select ingredient and destination branch', 'error');
      return;
    }
    setTransferring(true);
    try {
      await api.post('/api/v1/inventory/transfers', {
        sourceBranchId: ing.branchId || activeBranchId,
        targetBranchId: transferForm.targetBranchId,
        ingredientId: ing.id,
        quantity: Number(transferForm.quantity) || 0,
        notes: transferForm.notes.trim(),
      });
      pushToast(`Transferred ${transferForm.quantity} ${ing.unit} of ${ing.name}`, 'success');
      setTransferModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to transfer stock', 'error');
    } finally {
      setTransferring(false);
    }
  };

  const openAdjustModal = (ing: IngredientDto) => {
    setAdjustTarget(ing);
    setAdjustForm({
      movementType: 'ADJUSTMENT',
      direction: 'IN',
      quantity: '5',
      reason: 'Owner stock count update',
    });
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const qty = Math.abs(Number(adjustForm.quantity) || 0);
    if (qty <= 0) {
      pushToast('Adjustment quantity must be greater than 0', 'error');
      return;
    }
    const signedDelta = adjustForm.movementType === 'WASTAGE' || adjustForm.direction === 'OUT' ? -qty : qty;
    setSavingAdjust(true);
    try {
      await api.post(`/api/v1/inventory/adjustments?branchId=${activeBranchId}`, {
        ingredientId: adjustTarget.id,
        movementType: adjustForm.movementType,
        deltaQuantity: signedDelta,
        reason: adjustForm.reason.trim() || (adjustForm.movementType === 'WASTAGE' ? 'Spoilage / Kitchen wastage' : 'Manual adjustment'),
      });
      pushToast(`Stock updated for ${adjustTarget.name}`, 'success');
      setAdjustTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to adjust stock', 'error');
    } finally {
      setSavingAdjust(false);
    }
  };

  const openRecipeModal = (existing?: RecipeDto) => {
    if (existing) {
      setRecipeForm({
        id: existing.id,
        menuItemId: existing.menuItemId,
        lines: existing.lines.map((l) => ({
          ingredientId: l.ingredientId,
          quantityPerServing: String(l.quantityPerServing),
        })),
      });
    } else {
      setRecipeForm({
        menuItemId: menuItems[0]?.id ?? '',
        lines: ingredients[0] ? [{ ingredientId: ingredients[0].id, quantityPerServing: '0.2' }] : [],
      });
    }
    setRecipeModalOpen(true);
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipeForm.menuItemId) {
      pushToast('Please select a menu item', 'error');
      return;
    }
    const validLines = recipeForm.lines
      .filter((l) => l.ingredientId && Number(l.quantityPerServing) > 0)
      .map((l) => {
        const ing = ingredients.find((i) => i.id === l.ingredientId);
        return {
          ingredientId: l.ingredientId,
          ingredientName: ing?.name ?? '',
          quantityPerServing: Number(l.quantityPerServing),
          unit: ing?.unit ?? 'unit',
        };
      });
    if (validLines.length === 0) {
      pushToast('Add at least one ingredient with positive quantity per serving', 'error');
      return;
    }
    setSavingRecipe(true);
    try {
      const mi = menuItems.find((m) => m.id === recipeForm.menuItemId);
      await api.post('/api/v1/inventory/recipes', {
        id: recipeForm.id,
        menuItemId: recipeForm.menuItemId,
        menuItemName: mi?.name ?? '',
        lines: validLines,
      });
      pushToast(`Recipe saved for ${mi?.name ?? 'menu item'}`, 'success');
      setRecipeModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save recipe', 'error');
    } finally {
      setSavingRecipe(false);
    }
  };

  const exportCsv = () => {
    const headers = ['Ingredient,Unit,CurrentQty,ReorderThreshold,UnitCostINR,StockValueINR,LowStock'];
    const rows = ingredients.map((ing) => {
      const val = ((ing.currentQuantity * ing.unitCostMinor) / 100).toFixed(2);
      return [
        `"${ing.name.replace(/"/g, '""')}"`,
        ing.unit,
        ing.currentQuantity.toFixed(2),
        ing.reorderThreshold.toFixed(2),
        ((ing.unitCostMinor || 0) / 100).toFixed(2),
        val,
        ing.lowStock ? 'LOW' : 'OK',
      ].join(',');
    });
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalas-inventory-${activeBranchId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        title="Inventory & Recipes"
        subtitle="Manage raw ingredients, stock valuation, kitchen auto-deduction recipes, and audited stock movements."
        actions={
          <>
            <button type="button" className="k-btn" onClick={exportCsv}>
              <Download size={15} /> Export CSV
            </button>
            {otherBranches.length > 0 && (
              <button type="button" className="k-btn" onClick={openTransferModal} disabled={ingredients.length === 0}>
                <ArrowRightLeft size={15} /> Transfer Stock
              </button>
            )}
            <button type="button" className="k-btn" onClick={() => openRecipeModal()}>
              <BookOpen size={15} /> + Link Recipe
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={() => setAddModalOpen(true)}>
              <Plus size={15} /> Add Ingredient
            </button>
          </>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 16 }}>
        <StatCard label="Ingredients" value={ingredients.length} hint="Tracked raw stock SKUs" />
        <StatCard
          label="Stock Valuation"
          value={formatMoneyMinor(totalValuationMinor)}
          hint="Current Qty × Unit Cost"
          tone="info"
        />
        <StatCard
          label="Low Stock Alerts"
          value={lowStockCount}
          hint={lowStockCount > 0 ? 'Below reorder threshold' : 'All items healthy'}
          tone={lowStockCount > 0 ? 'danger' : 'success'}
        />
        <StatCard
          label="Active Recipes"
          value={recipes.length}
          hint="Auto-deducted on order KOT"
          tone="success"
        />
      </div>

      <InventoryWarehouse3DScene
        ingredients={ingredients}
        recipes={recipes}
        movements={movements}
        onAdjustIngredient={openAdjustModal}
        onSelectRecipe={(r) => openRecipeModal(r)}
      />

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-row" style={{ gap: 6 }}>
            <button
              type="button"
              className={`k-btn k-btn-sm ${tab === 'stock' ? 'k-btn-primary' : ''}`}
              onClick={() => setTab('stock')}
            >
              Stock &amp; Ingredients ({ingredients.length})
            </button>
            <button
              type="button"
              className={`k-btn k-btn-sm ${tab === 'recipes' ? 'k-btn-primary' : ''}`}
              onClick={() => setTab('recipes')}
            >
              Menu Recipes ({recipes.length})
            </button>
            <button
              type="button"
              className={`k-btn k-btn-sm ${tab === 'movements' ? 'k-btn-primary' : ''}`}
              onClick={() => setTab('movements')}
            >
              Movement Ledger ({movements.length})
            </button>
          </div>

          <div style={{ position: 'relative', width: 260, maxWidth: '100%' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search ingredient, recipe, ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {tab === 'stock' && (
          <>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              <button
                type="button"
                className={`k-btn k-btn-sm ${stockFilter === 'ALL' ? 'k-btn-primary' : ''}`}
                onClick={() => setStockFilter('ALL')}
              >
                All ({ingredients.length})
              </button>
              <button
                type="button"
                className={`k-btn k-btn-sm ${stockFilter === 'LOW' ? 'k-btn-primary' : ''}`}
                onClick={() => setStockFilter('LOW')}
              >
                Low Stock ({lowStockCount})
              </button>
              <button
                type="button"
                className={`k-btn k-btn-sm ${stockFilter === 'OK' ? 'k-btn-primary' : ''}`}
                onClick={() => setStockFilter('OK')}
              >
                Healthy ({ingredients.length - lowStockCount})
              </button>
            </div>

            {filteredIngredients.length === 0 ? (
              <EmptyState
                title="No matching ingredients"
                description="Add raw ingredients with opening quantity, reorder alerts, and unit cost to enable live inventory valuation."
                action={
                  <button type="button" className="k-btn k-btn-primary" onClick={() => setAddModalOpen(true)}>
                    <Plus size={15} /> Add Ingredient
                  </button>
                }
              />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Ingredient</th>
                      <th>Current Stock</th>
                      <th>Reorder Level</th>
                      <th>Unit Cost</th>
                      <th>Stock Value</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIngredients.map((ing) => {
                      const valMinor = Math.round(Math.max(0, ing.currentQuantity) * Math.max(0, ing.unitCostMinor));
                      const exp = expiryStatus(ing.expiryDate);
                      return (
                        <tr key={ing.id}>
                          <td>
                            <strong>{ing.name}</strong>
                            {(ing.batchCode || exp) && (
                              <div className="k-muted" style={{ fontSize: 11, color: exp?.color }}>
                                {ing.batchCode ? `Batch ${ing.batchCode}` : ''}
                                {ing.batchCode && exp ? ' · ' : ''}
                                {exp ? `Exp: ${exp.label}` : ''}
                              </div>
                            )}
                          </td>
                          <td>{ing.currentQuantity.toFixed(2)} {ing.unit}</td>
                          <td className="k-muted">{ing.reorderThreshold} {ing.unit}</td>
                          <td>{formatMoneyMinor(ing.unitCostMinor, ing.currency)} / {ing.unit}</td>
                          <td><strong>{formatMoneyMinor(valMinor, ing.currency)}</strong></td>
                          <td><StatusBadge status={ing.lowStock ? 'PAST_DUE' : 'AVAILABLE'} /></td>
                          <td>
                            <div className="k-row" style={{ gap: 6 }}>
                              <button type="button" className="k-btn k-btn-sm" onClick={() => openAdjustModal(ing)}>
                                <SlidersHorizontal size={13} /> Adjust / Wastage
                              </button>
                              <button type="button" className="k-btn k-btn-sm" onClick={() => openEditModal(ing)}>
                                <Edit3 size={13} /> Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'recipes' && (
          <>
            {filteredRecipes.length === 0 ? (
              <EmptyState
                title="No recipes mapped yet"
                description="Map menu items to raw ingredients so stock deducts automatically when Cashiers or Waiters send orders to kitchen."
                action={
                  <button type="button" className="k-btn k-btn-primary" onClick={() => openRecipeModal()}>
                    <BookOpen size={15} /> Create First Recipe
                  </button>
                }
              />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Menu Item</th>
                      <th>Ingredients Deducted Per Serving</th>
                      <th>Est. Ingredient Cost</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecipes.map((rec) => {
                      const estCostMinor = rec.lines.reduce((sum, l) => {
                        const ing = ingredients.find((i) => i.id === l.ingredientId);
                        return sum + Math.round((l.quantityPerServing || 0) * (ing?.unitCostMinor ?? 0));
                      }, 0);
                      return (
                        <tr key={rec.id}>
                          <td><strong>{rec.menuItemName}</strong></td>
                          <td>
                            <div className="k-row" style={{ gap: 6 }}>
                              {rec.lines.map((l, idx) => (
                                <span key={idx} className="k-badge k-badge-neutral">
                                  {l.ingredientName}: {l.quantityPerServing} {l.unit}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td><strong>{formatMoneyMinor(estCostMinor)}</strong></td>
                          <td>
                            <div className="k-row" style={{ gap: 6 }}>
                              <button type="button" className="k-btn k-btn-sm" onClick={() => openRecipeModal(rec)}>
                                <Edit3 size={13} /> Edit
                              </button>
                              <button
                                type="button"
                                className="k-btn k-btn-sm k-btn-danger"
                                onClick={async () => {
                                  try {
                                    await api.request(`/api/v1/inventory/recipes/${rec.id}`, { method: 'DELETE' });
                                    pushToast(`Deleted recipe for ${rec.menuItemName}`, 'success');
                                    await onReload();
                                  } catch (err) {
                                    pushToast(err instanceof Error ? err.message : 'Unable to delete recipe', 'error');
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'movements' && (
          <>
            <div className="k-row" style={{ gap: 6, marginBottom: 12 }}>
              {['ALL', 'OPENING_STOCK', 'RECEIPT', 'ORDER_DEDUCTION', 'VOID_RESTORE', 'WASTAGE', 'ADJUSTMENT'].map((mt) => (
                <button
                  key={mt}
                  type="button"
                  className={`k-btn k-btn-sm ${movementFilter === mt ? 'k-btn-primary' : ''}`}
                  onClick={() => setMovementFilter(mt)}
                >
                  {mt === 'ALL' ? 'All Movements' : mt.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            {filteredMovements.length === 0 ? (
              <EmptyState
                title="No stock movements logged"
                description="Opening stock, PO goods receipts, recipe order deductions, void restores, and wastage entries appear here."
              />
            ) : (
              <div className="k-table-wrap">
                <table className="k-table">
                  <thead>
                    <tr>
                      <th>Ingredient</th>
                      <th>Type</th>
                      <th>Change</th>
                      <th>Ref / Reason</th>
                      <th>Recorded By</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMovements.map((mv) => (
                      <tr key={mv.id}>
                        <td><strong>{mv.ingredientName}</strong></td>
                        <td><StatusBadge status={mv.movementType} /></td>
                        <td style={{ color: mv.deltaQuantity >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                          {mv.deltaQuantity >= 0 ? '+' : ''}
                          {mv.deltaQuantity.toFixed(2)} {mv.unit}
                        </td>
                        <td>
                          {mv.referenceId && <span className="k-mono" style={{ marginRight: 6 }}>{mv.referenceId}</span>}
                          <span className="k-muted">{mv.reason || '-'}</span>
                        </td>
                        <td className="k-muted">{mv.recordedBy || '-'}</td>
                        <td className="k-muted">{new Date(mv.createdAt).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add Ingredient Modal */}
      <Modal open={addModalOpen} title="Add Raw Ingredient" onClose={() => setAddModalOpen(false)}>
        <form onSubmit={handleAddIngredient}>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Ingredient Name</label>
              <input
                className="k-input"
                required
                autoFocus
                placeholder="e.g. Paneer, Cooking Oil, Basmati Rice"
                value={newIngredient.name}
                onChange={(e) => setNewIngredient({ ...newIngredient, name: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit</label>
              <select
                className="k-select"
                value={newIngredient.unit}
                onChange={(e) => setNewIngredient({ ...newIngredient, unit: e.target.value })}
              >
                <option value="kg">kg</option>
                <option value="gm">gm</option>
                <option value="ltr">ltr</option>
                <option value="ml">ml</option>
                <option value="pcs">pcs</option>
                <option value="box">box</option>
              </select>
            </div>
          </div>
          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Opening Qty</label>
              <input
                className="k-input"
                type="number"
                min="0"
                step="0.01"
                required
                value={newIngredient.currentQuantity}
                onChange={(e) => setNewIngredient({ ...newIngredient, currentQuantity: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Reorder Threshold</label>
              <input
                className="k-input"
                type="number"
                min="0"
                step="0.01"
                required
                value={newIngredient.reorderThreshold}
                onChange={(e) => setNewIngredient({ ...newIngredient, reorderThreshold: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit Cost (₹)</label>
              <input
                className="k-input"
                type="number"
                min="0"
                step="0.01"
                required
                value={newIngredient.unitCostRupees}
                onChange={(e) => setNewIngredient({ ...newIngredient, unitCostRupees: e.target.value })}
              />
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Batch Code (optional)</label>
              <input
                className="k-input"
                placeholder="e.g. B-DEC-04"
                value={newIngredient.batchCode}
                onChange={(e) => setNewIngredient({ ...newIngredient, batchCode: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Expiry Date (optional)</label>
              <input
                className="k-input"
                type="date"
                value={newIngredient.expiryDate}
                onChange={(e) => setNewIngredient({ ...newIngredient, expiryDate: e.target.value })}
              />
            </div>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="k-btn" onClick={() => setAddModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingAdd}>
              {savingAdd ? 'Saving...' : 'Create Ingredient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Ingredient Modal */}
      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit ${editTarget.name}` : ''}
        onClose={() => setEditTarget(null)}
      >
        <form onSubmit={handleUpdateIngredient}>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Name</label>
              <input
                className="k-input"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit</label>
              <input
                className="k-input"
                required
                value={editForm.unit}
                onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
              />
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Reorder Threshold</label>
              <input
                className="k-input"
                type="number"
                min="0"
                step="0.01"
                required
                value={editForm.reorderThreshold}
                onChange={(e) => setEditForm({ ...editForm, reorderThreshold: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit Cost (₹)</label>
              <input
                className="k-input"
                type="number"
                min="0"
                step="0.01"
                required
                value={editForm.unitCostRupees}
                onChange={(e) => setEditForm({ ...editForm, unitCostRupees: e.target.value })}
              />
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Batch Code (optional)</label>
              <input
                className="k-input"
                value={editForm.batchCode}
                onChange={(e) => setEditForm({ ...editForm, batchCode: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Expiry Date (optional)</label>
              <input
                className="k-input"
                type="date"
                value={editForm.expiryDate}
                onChange={(e) => setEditForm({ ...editForm, expiryDate: e.target.value })}
              />
            </div>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="k-btn" onClick={() => setEditTarget(null)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment / Wastage Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        title={adjustTarget ? `Adjust Stock — ${adjustTarget.name}` : ''}
        onClose={() => setAdjustTarget(null)}
      >
        {adjustTarget && (
          <form onSubmit={handleAdjustStock}>
            <div className="k-muted" style={{ marginBottom: 12 }}>
              Current Stock: <strong>{adjustTarget.currentQuantity.toFixed(2)} {adjustTarget.unit}</strong>
            </div>
            <div className="k-grid k-grid-2">
              <div className="k-field">
                <label className="k-label">Movement Type</label>
                <select
                  className="k-select"
                  value={adjustForm.movementType}
                  onChange={(e) => {
                    const mt = e.target.value as 'ADJUSTMENT' | 'WASTAGE' | 'RECEIPT';
                    setAdjustForm({
                      ...adjustForm,
                      movementType: mt,
                      direction: mt === 'WASTAGE' ? 'OUT' : mt === 'RECEIPT' ? 'IN' : adjustForm.direction,
                      reason: mt === 'WASTAGE' ? 'Spoilage / Kitchen wastage' : adjustForm.reason,
                    });
                  }}
                >
                  <option value="ADJUSTMENT">Manual Stock Adjustment</option>
                  <option value="RECEIPT">Direct Purchase / Stock In (+)</option>
                  <option value="WASTAGE">Wastage / Spoilage (-)</option>
                </select>
              </div>
              {adjustForm.movementType === 'ADJUSTMENT' && (
                <div className="k-field">
                  <label className="k-label">Direction</label>
                  <select
                    className="k-select"
                    value={adjustForm.direction}
                    onChange={(e) => setAdjustForm({ ...adjustForm, direction: e.target.value as 'IN' | 'OUT' })}
                  >
                    <option value="IN">Add Stock (+)</option>
                    <option value="OUT">Deduct Stock (-)</option>
                  </select>
                </div>
              )}
            </div>
            <div className="k-field">
              <label className="k-label">Quantity ({adjustTarget.unit})</label>
              <input
                className="k-input"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Reason (Audited)</label>
              <input
                className="k-input"
                required
                placeholder="e.g. Physical audit count, Kitchen prep wastage"
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
              />
            </div>
            <div className="k-between" style={{ marginTop: 12 }}>
              <span className="k-muted">
                Projected Stock:{' '}
                <strong>
                  {Math.max(
                    0,
                    adjustTarget.currentQuantity +
                      (adjustForm.movementType === 'WASTAGE' || adjustForm.direction === 'OUT'
                        ? -(Number(adjustForm.quantity) || 0)
                        : Number(adjustForm.quantity) || 0)
                  ).toFixed(2)}{' '}
                  {adjustTarget.unit}
                </strong>
              </span>
              <div className="k-row" style={{ gap: 8 }}>
                <button type="button" className="k-btn" onClick={() => setAdjustTarget(null)}>Cancel</button>
                <button type="submit" className="k-btn k-btn-primary" disabled={savingAdjust}>
                  {savingAdjust ? 'Applying...' : 'Apply Adjustment'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Link / Edit Menu Recipe Modal */}
      <Modal
        open={recipeModalOpen}
        title={recipeForm.id ? 'Edit Menu Recipe' : 'Link Menu Item Recipe'}
        onClose={() => setRecipeModalOpen(false)}
      >
        <form onSubmit={handleSaveRecipe}>
          <div className="k-field">
            <label className="k-label">Menu Item</label>
            <select
              className="k-select"
              required
              value={recipeForm.menuItemId}
              onChange={(e) => setRecipeForm({ ...recipeForm, menuItemId: e.target.value })}
            >
              {menuItems.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.categoryName || 'Menu'})</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: 12 }}>
            <div className="k-between" style={{ marginBottom: 8 }}>
              <label className="k-label">Ingredients Deducted Per 1 Qty Sold</label>
              <button
                type="button"
                className="k-btn k-btn-sm"
                disabled={ingredients.length === 0}
                onClick={() =>
                  setRecipeForm((p) => ({
                    ...p,
                    lines: [...p.lines, { ingredientId: ingredients[0]?.id ?? '', quantityPerServing: '0.1' }],
                  }))
                }
              >
                + Add Ingredient Line
              </button>
            </div>
            {ingredients.length === 0 ? (
              <div className="k-banner k-banner-warning">Add ingredients first before linking recipes.</div>
            ) : (
              recipeForm.lines.map((line, idx) => {
                const ing = ingredients.find((i) => i.id === line.ingredientId);
                return (
                  <div key={idx} className="k-row" style={{ marginBottom: 8 }}>
                    <select
                      className="k-select"
                      style={{ flex: 2 }}
                      value={line.ingredientId}
                      onChange={(e) => {
                        const next = [...recipeForm.lines];
                        next[idx] = { ...line, ingredientId: e.target.value };
                        setRecipeForm({ ...recipeForm, lines: next });
                      }}
                    >
                      {ingredients.map((i) => (
                        <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                      ))}
                    </select>
                    <input
                      className="k-input"
                      style={{ width: 110 }}
                      type="number"
                      min="0.001"
                      step="0.001"
                      required
                      value={line.quantityPerServing}
                      onChange={(e) => {
                        const next = [...recipeForm.lines];
                        next[idx] = { ...line, quantityPerServing: e.target.value };
                        setRecipeForm({ ...recipeForm, lines: next });
                      }}
                    />
                    <span className="k-muted" style={{ width: 32 }}>{ing?.unit ?? ''}</span>
                    <button
                      type="button"
                      className="k-btn k-btn-sm k-btn-danger"
                      onClick={() =>
                        setRecipeForm((p) => ({ ...p, lines: p.lines.filter((_, i) => i !== idx) }))
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="k-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="k-btn" onClick={() => setRecipeModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingRecipe || ingredients.length === 0}>
              {savingRecipe ? 'Saving...' : 'Save Recipe'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={transferModalOpen}
        title="Inter-Branch Stock Transfer"
        onClose={() => setTransferModalOpen(false)}
      >
        <form onSubmit={handleTransferStock}>
          <div className="k-help">
            Deduct raw stock from the source branch and automatically credit the matching ingredient ledger at the receiving outlet.
          </div>
          <div className="k-field">
            <label className="k-label">Ingredient to Transfer</label>
            <select
              className="k-select"
              required
              value={transferForm.ingredientId}
              onChange={(e) => setTransferForm({ ...transferForm, ingredientId: e.target.value })}
            >
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.currentQuantity.toFixed(1)} {i.unit} available)
                </option>
              ))}
            </select>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Destination Branch</label>
              <select
                className="k-select"
                required
                value={transferForm.targetBranchId}
                onChange={(e) => setTransferForm({ ...transferForm, targetBranchId: e.target.value })}
              >
                {branches
                  .filter((b) => {
                    const sel = ingredients.find((i) => i.id === transferForm.ingredientId);
                    return b.id !== (sel?.branchId || activeBranchId);
                  })
                  .map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Transfer Quantity</label>
              <input
                className="k-input"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={transferForm.quantity}
                onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })}
              />
            </div>
          </div>
          <div className="k-field">
            <label className="k-label">Transfer Note (optional)</label>
            <input
              className="k-input"
              placeholder="e.g. Evening rush prep stock move"
              value={transferForm.notes}
              onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="k-btn" onClick={() => setTransferModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={transferring}>
              {transferring ? 'Transferring...' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
