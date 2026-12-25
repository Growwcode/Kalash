import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2 } from 'lucide-react';
import { DashboardSkeleton, EmptyState, Modal, PageHeader, StatCard } from '../../../core/ui';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { IngredientDto } from '../../../core/contracts';

type PeriodKey = 'WEEK' | 'MONTH' | 'YEAR' | 'ALL' | 'CUSTOM';
type ViewTab = 'summary' | 'log';

interface PurchaseSummaryItem {
  ingredientId: string;
  name: string;
  unit: string;
  totalQuantity: number;
  totalCostMinor: number;
  entryCount: number;
  lastPurchasedAt: string;
  lastSupplierName: string;
}

interface PurchaseEntry {
  id: string;
  ingredientId: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCostMinor: number;
  totalCostMinor: number;
  supplierName: string;
  notes: string;
  purchasedAt: string;
  recordedBy: string;
}

interface PurchaseSummaryResponse {
  period: PeriodKey;
  totalSpendMinor: number;
  entryCount: number;
  totalItems: number;
  items: PurchaseSummaryItem[];
  entries: PurchaseEntry[];
}

const UNIT_OPTIONS = ['kg', 'g', 'L', 'ml', 'pcs', 'pkt', 'box', 'tray', 'bottle', 'bag'];

function todayDateInput(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function InventoryPage({
  api,
  activeBranchId,
  ingredients,
  canDelete = true,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  activeBranchId: string;
  ingredients: IngredientDto[];
  canDelete?: boolean;
  movements?: unknown[];
  recipes?: unknown[];
  menuItems?: unknown[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [period, setPeriod] = useState<PeriodKey>('MONTH');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [tab, setTab] = useState<ViewTab>('summary');
  const [search, setSearch] = useState('');
  const [summary, setSummary] = useState<PurchaseSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    itemName: '',
    quantity: '',
    unit: 'kg',
    totalCostRupees: '',
    supplierName: '',
    purchasedAt: todayDateInput(),
    notes: '',
    addToExpense: true,
  });

  const loadSummary = useCallback(async () => {
    if (!activeBranchId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ branchId: activeBranchId, period });
      if (period === 'CUSTOM') {
        if (fromDate) params.set('from', fromDate);
        if (toDate) params.set('to', toDate);
      }
      const res = await api.get<PurchaseSummaryResponse>(
        `/api/v1/inventory/purchase-summary?${params.toString()}`
      );
      setSummary(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load stock summary', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeBranchId, api, period, fromDate, toDate, pushToast]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const existingNames = useMemo(
    () => Array.from(new Set(ingredients.map((i) => i.name).filter(Boolean))).sort(),
    [ingredients]
  );

  const q = search.trim().toLowerCase();
  const filteredItems = useMemo(() => {
    const src = summary?.items ?? [];
    if (!q) return src;
    return src.filter(
      (i) => i.name.toLowerCase().includes(q) || i.lastSupplierName.toLowerCase().includes(q)
    );
  }, [summary, q]);

  const filteredEntries = useMemo(() => {
    const src = summary?.entries ?? [];
    if (!q) return src;
    return src.filter(
      (e) =>
        e.itemName.toLowerCase().includes(q) ||
        e.supplierName.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        e.recordedBy.toLowerCase().includes(q)
    );
  }, [summary, q]);

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(form.quantity);
    const costMinor = Math.round((Number(form.totalCostRupees) || 0) * 100);
    if (!form.itemName.trim()) {
      pushToast('Enter item name', 'error');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      pushToast('Quantity must be greater than 0', 'error');
      return;
    }
    setSaving(true);
    try {
      await api.post(`/api/v1/inventory/stock-entries?branchId=${encodeURIComponent(activeBranchId)}`, {
        branchId: activeBranchId,
        itemName: form.itemName.trim(),
        quantity: qty,
        unit: form.unit,
        totalCostMinor: Math.max(0, costMinor),
        supplierName: form.supplierName.trim(),
        purchasedAt: form.purchasedAt ? `${form.purchasedAt}T12:00:00.000Z` : undefined,
        notes: form.notes.trim(),
        addToExpense: form.addToExpense,
      });
      pushToast(`Added ${qty} ${form.unit} ${form.itemName.trim()}`, 'success');
      setModalOpen(false);
      setForm({
        itemName: '',
        quantity: '',
        unit: 'kg',
        totalCostRupees: '',
        supplierName: '',
        purchasedAt: todayDateInput(),
        notes: '',
        addToExpense: true,
      });
      await Promise.all([loadSummary(), onReload()]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save stock entry', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: PurchaseEntry) => {
    try {
      await api.delete(`/api/v1/inventory/stock-entries/${entry.id}`);
      pushToast(`Removed ${entry.itemName} entry`, 'info');
      await Promise.all([loadSummary(), onReload()]);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to delete entry', 'error');
    }
  };

  const exportCsv = () => {
    const headers = ['Date,Item,Quantity,Unit,TotalCostINR,Supplier,RecordedBy,Notes'];
    const rows = (summary?.entries ?? []).map((e) =>
      [
        new Date(e.purchasedAt).toLocaleDateString('en-IN'),
        `"${e.itemName.replace(/"/g, '""')}"`,
        e.quantity,
        e.unit,
        (e.totalCostMinor / 100).toFixed(2),
        `"${(e.supplierName || '').replace(/"/g, '""')}"`,
        `"${(e.recordedBy || '').replace(/"/g, '""')}"`,
        `"${(e.notes || '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stock-purchases-${period.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const periodLabel =
    period === 'WEEK'
      ? 'Last 7 Days'
      : period === 'MONTH'
        ? 'This Month'
        : period === 'YEAR'
          ? 'This Year'
          : period === 'CUSTOM'
            ? fromDate || toDate
              ? `${fromDate || 'Start'} to ${toDate || 'Today'}`
              : 'Custom Dates'
            : 'All Time';

  return (
    <>
      <PageHeader
        title="Stock Register"
        subtitle="Record incoming stock and track weekly, monthly, and yearly usage"
        actions={
          <>
            <button type="button" className="k-btn" onClick={exportCsv} disabled={!summary?.entries?.length}>
              <Download size={15} /> Export CSV
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={() => setModalOpen(true)}>
              <Plus size={15} /> Add Stock Entry
            </button>
          </>
        }
      />

      <div className="k-card" style={{ marginBottom: 14, padding: '12px 14px' }}>
        <div className="k-between" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="k-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {([
              { id: 'WEEK', label: 'Weekly (7 Days)' },
              { id: 'MONTH', label: 'Monthly' },
              { id: 'YEAR', label: 'Yearly' },
              { id: 'ALL', label: 'All Time' },
              { id: 'CUSTOM', label: 'Custom Dates' },
            ] as { id: PeriodKey; label: string }[]).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`k-btn k-btn-sm ${period === p.id ? 'k-btn-primary' : ''}`}
                onClick={() => setPeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {period === 'CUSTOM' && (
            <div className="k-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <input
                className="k-input"
                style={{ width: 150 }}
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <span className="k-muted">to</span>
              <input
                className="k-input"
                style={{ width: 150 }}
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard
          label={`Stock Spend (${periodLabel})`}
          value={formatMoneyMinor(summary?.totalSpendMinor ?? 0)}
          tone="info"
        />
        <StatCard label="Purchase Entries" value={summary?.entryCount ?? 0} hint={periodLabel} />
        <StatCard label="Distinct Items" value={summary?.totalItems ?? 0} hint="Items purchased in period" />
      </div>

      <div className="k-card">
        <div className="k-between" style={{ marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div className="k-tabs">
            <button type="button" className={`k-tab ${tab === 'summary' ? 'active' : ''}`} onClick={() => setTab('summary')}>
              Item Summary ({summary?.totalItems ?? 0})
            </button>
            <button type="button" className={`k-tab ${tab === 'log' ? 'active' : ''}`} onClick={() => setTab('log')}>
              Purchase Log ({summary?.entryCount ?? 0})
            </button>
          </div>
          <div style={{ position: 'relative', width: 250, maxWidth: '100%' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              placeholder="Search item, supplier, note..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading && !summary ? (
          <div style={{ padding: 16 }}>
            <DashboardSkeleton cards={3} />
          </div>
        ) : tab === 'summary' ? (
          filteredItems.length === 0 ? (
            <EmptyState
              title="No stock entries in this period"
              description="Click 'Add Stock Entry' to record purchased items like paneer, oil, rice, or vegetables."
              action={
                <button type="button" className="k-btn k-btn-primary" onClick={() => setModalOpen(true)}>
                  <Plus size={15} /> Add Stock Entry
                </button>
              }
            />
          ) : (
            <div className="k-table-wrap">
              <table className="k-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Total Qty ({periodLabel})</th>
                    <th>Total Spend</th>
                    <th>Purchases</th>
                    <th>Last Supplier</th>
                    <th>Last Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((it) => (
                    <tr key={`${it.name}-${it.unit}`}>
                      <td><strong>{it.name}</strong></td>
                      <td><strong>{it.totalQuantity.toFixed(2).replace(/\.00$/, '')} {it.unit}</strong></td>
                      <td><strong>{formatMoneyMinor(it.totalCostMinor)}</strong></td>
                      <td>{it.entryCount}</td>
                      <td className="k-muted">{it.lastSupplierName || '-'}</td>
                      <td className="k-muted">{new Date(it.lastPurchasedAt).toLocaleDateString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredEntries.length === 0 ? (
          <EmptyState title="No purchase records" description="Every stock purchase you add appears here with date, qty, and cost." />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Cost</th>
                  <th>Supplier</th>
                  <th>Added By</th>
                  <th>Note</th>
                  {canDelete && <th>Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="k-muted">{new Date(entry.purchasedAt).toLocaleDateString('en-IN')}</td>
                    <td><strong>{entry.itemName}</strong></td>
                    <td>{entry.quantity} {entry.unit}</td>
                    <td><strong>{formatMoneyMinor(entry.totalCostMinor)}</strong></td>
                    <td className="k-muted">{entry.supplierName || '-'}</td>
                    <td className="k-muted">{entry.recordedBy || '-'}</td>
                    <td className="k-muted">{entry.notes || '-'}</td>
                    {canDelete && (
                      <td>
                        <button
                          type="button"
                          className="k-btn k-btn-sm k-btn-danger"
                          title="Delete entry"
                          onClick={() => void handleDeleteEntry(entry)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} title="Add Stock Entry" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSaveEntry}>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Item Name *</label>
              <input
                className="k-input"
                list="stock-item-names"
                required
                placeholder="e.g. Paneer, Cooking Oil, Onion"
                value={form.itemName}
                onChange={(e) => {
                  const val = e.target.value;
                  const match = ingredients.find((i) => i.name.toLowerCase() === val.toLowerCase());
                  setForm((f) => ({ ...f, itemName: val, unit: match?.unit || f.unit }));
                }}
              />
              <datalist id="stock-item-names">
                {existingNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <div className="k-field">
              <label className="k-label">Purchase Date</label>
              <input
                className="k-input"
                type="date"
                required
                value={form.purchasedAt}
                onChange={(e) => setForm({ ...form, purchasedAt: e.target.value })}
              />
            </div>
          </div>

          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Quantity *</label>
              <input
                className="k-input"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="e.g. 5"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Unit</label>
              <select className="k-select" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Total Cost (₹)</label>
              <input
                className="k-input"
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 1500"
                value={form.totalCostRupees}
                onChange={(e) => setForm({ ...form, totalCostRupees: e.target.value })}
              />
            </div>
          </div>

          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Supplier (optional)</label>
              <input
                className="k-input"
                placeholder="e.g. Local Dairy / Market"
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
              />
            </div>
            <div className="k-field">
              <label className="k-label">Note (optional)</label>
              <input
                className="k-input"
                placeholder="Bill no., quality note..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>

          <label className="k-row" style={{ gap: 8, fontSize: 13, marginBottom: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.addToExpense}
              onChange={(e) => setForm({ ...form, addToExpense: e.target.checked })}
            />
            Also count this cost in Accounting Expenses
          </label>

          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
