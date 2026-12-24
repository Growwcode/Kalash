import React, { useMemo, useState } from 'react';
import { Edit3, FolderPlus, ImagePlus, Plus, Search, Sliders, Star, Trash2 } from 'lucide-react';
import type { KalasApiClient } from '../../core/api';
import type {
  MenuAddonGroupDto,
  MenuCategoryDto,
  MenuItemDto,
  MenuModifierDto,
  MenuVariantDto,
} from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { EmptyState, Modal, PageHeader, StatCard, useToast } from '../../core/ui';

interface VariantFormRow {
  id: string;
  name: string;
  priceDeltaRupees: string;
}

interface ModifierFormRow {
  id: string;
  name: string;
  priceRupees: string;
  available: boolean;
}

interface AddonOptionFormRow {
  id: string;
  name: string;
  priceRupees: string;
  available: boolean;
  variantPricesMinor?: Record<string, number>;
}

interface AddonGroupFormRow {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: AddonOptionFormRow[];
}

interface ItemFormState {
  id?: string;
  categoryId: string;
  name: string;
  shortCode: string;
  description: string;
  imageUrl: string;
  dineInRupees: string;
  takeawayRupees: string;
  deliveryRupees: string;
  taxPercent: string;
  station: string;
  dietaryType: 'VEG' | 'NON_VEG' | 'EGG';
  favorite: boolean;
  available: boolean;
  prepTimeMinutes: number;
  includedItems: string[];
  variants: VariantFormRow[];
  modifiers: ModifierFormRow[];
  addonGroups: AddonGroupFormRow[];
}

const DEFAULT_STATIONS = ['MAIN_KITCHEN', 'TANDOOR', 'BEVERAGES', 'DESSERTS'];

function toRupeesString(minor?: number | null): string {
  if (minor === undefined || minor === null) return '';
  return (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2);
}

function toMinor(rupeesStr: string, fallback = 0): number {
  const n = Number(rupeesStr);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n * 100);
}

function toSignedMinor(rupeesStr: string): number {
  const n = Number(rupeesStr);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function resolveMediaUrl(url: string | undefined | null, baseUrl: string): string {
  const raw = (url ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('/')) {
    const clean = baseUrl.replace(/\/+$/, '');
    return clean ? `${clean}${raw}` : raw;
  }
  return raw;
}

function makeEmptyForm(defaultCatId: string): ItemFormState {
  return {
    categoryId: defaultCatId,
    name: '',
    shortCode: '',
    description: '',
    imageUrl: '',
    dineInRupees: '150',
    takeawayRupees: '',
    deliveryRupees: '',
    taxPercent: '5',
    station: 'MAIN_KITCHEN',
    dietaryType: 'VEG',
    favorite: false,
    available: true,
    prepTimeMinutes: 15,
    includedItems: [],
    variants: [],
    modifiers: [],
    addonGroups: [],
  };
}

function itemToForm(item: MenuItemDto): ItemFormState {
  return {
    id: item.id,
    categoryId: item.categoryId,
    name: item.name,
    shortCode: item.shortCode ?? '',
    description: item.description ?? '',
    imageUrl: item.imageUrl ?? '',
    dineInRupees: toRupeesString(item.basePriceMinor),
    takeawayRupees: toRupeesString(item.takeawayPriceMinor),
    deliveryRupees: toRupeesString(item.deliveryPriceMinor),
    taxPercent: String((item.taxRateBps ?? 500) / 100),
    station: item.station || 'MAIN_KITCHEN',
    dietaryType: item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG'),
    favorite: Boolean(item.favorite),
    available: item.available,
    prepTimeMinutes: item.prepTimeMinutes || 15,
    includedItems: item.includedItems ? [...item.includedItems] : [],
    variants: (item.variants ?? []).map((v) => ({
      id: v.id || '',
      name: v.name,
      priceDeltaRupees: toRupeesString(v.priceDeltaMinor),
    })),
    modifiers: (item.modifiers ?? []).map((m) => ({
      id: m.id || '',
      name: m.name,
      priceRupees: toRupeesString(m.priceMinor),
      available: m.available !== false,
    })),
    addonGroups: (item.addonGroups ?? []).map((g) => ({
      id: g.id || '',
      name: g.name,
      minSelect: g.minSelect ?? 0,
      maxSelect: g.maxSelect ?? 10,
      options: (g.options ?? []).map((o) => ({
        id: o.id || '',
        name: o.name,
        priceRupees: toRupeesString(o.priceMinor),
        available: o.available !== false,
        variantPricesMinor: o.variantPricesMinor,
      })),
    })),
  };
}

export function MenuManagementSection({
  api,
  categories,
  menuItems,
  onReload,
}: {
  api: KalasApiClient;
  categories: MenuCategoryDto[];
  menuItems: MenuItemDto[];
  onReload: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [selectedCat, setSelectedCat] = useState('');
  const [dietFilter, setDietFilter] = useState<'ALL' | 'VEG' | 'NON_VEG' | 'EGG'>('ALL');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'IN_STOCK' | 'SOLD_OUT'>('ALL');
  const [search, setSearch] = useState('');

  const [catName, setCatName] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [savingCat, setSavingCat] = useState(false);

  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [inlinePriceRupees, setInlinePriceRupees] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<'basic' | 'custom'>('basic');
  const [savingItem, setSavingItem] = useState(false);
  const [form, setForm] = useState<ItemFormState>(() => makeEmptyForm(categories[0]?.id ?? ''));
  const [includedDraft, setIncludedDraft] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  const stationOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_STATIONS);
    for (const item of menuItems) {
      if (item.station) set.add(item.station);
    }
    if (form.station) set.add(form.station);
    return Array.from(set);
  }, [menuItems, form.station]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCat && item.categoryId !== selectedCat) return false;
      const diet = item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG');
      if (dietFilter !== 'ALL' && diet !== dietFilter) return false;
      if (stockFilter === 'IN_STOCK' && !item.available) return false;
      if (stockFilter === 'SOLD_OUT' && item.available) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.shortCode ?? '').toLowerCase().includes(q) ||
        (item.categoryName ?? '').toLowerCase().includes(q)
      );
    });
  }, [menuItems, search, selectedCat, dietFilter, stockFilter]);

  const openCreate = () => {
    setForm(makeEmptyForm(selectedCat || categories[0]?.id || ''));
    setIncludedDraft('');
    setEditorTab('basic');
    setEditorOpen(true);
  };

  const openEdit = (item: MenuItemDto) => {
    setForm(itemToForm(item));
    setIncludedDraft('');
    setEditorTab('basic');
    setEditorOpen(true);
  };

  const parseIncludedParts = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const addIncludedFromDraft = () => {
    const parts = parseIncludedParts(includedDraft);
    if (parts.length === 0) return;
    setForm((prev) => ({
      ...prev,
      includedItems: [...prev.includedItems, ...parts],
    }));
    setIncludedDraft('');
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) {
      pushToast('Please enter a category name', 'error');
      return;
    }
    setSavingCat(true);
    try {
      await api.post('/api/v1/menu/categories', {
        name: trimmed,
        sortOrder: categories.length + 1,
        active: true,
      });
      setCatName('');
      setCatModalOpen(false);
      pushToast(`Category "${trimmed}" added`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to add category', 'error');
    } finally {
      setSavingCat(false);
    }
  };

  const saveInlinePrice = async (item: MenuItemDto) => {
    try {
      const minor = toMinor(inlinePriceRupees, item.basePriceMinor);
      await api.patch(`/api/v1/menu/items/${item.id}`, {
        basePriceMinor: minor,
        available: item.available,
        vegetarian: item.vegetarian,
        dietaryType: item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG'),
        favorite: Boolean(item.favorite),
      });
      setEditingPriceId(null);
      pushToast(`Updated price for ${item.name}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update price', 'error');
    }
  };

  const handleImageUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await api.uploadFormData<{ imageUrl: string }>('/api/v1/media/menu-image', body);
      setForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
      pushToast('Dish image uploaded', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);
    try {
      const basePriceMinor = toMinor(form.dineInRupees, 0);
      const finalIncludedItems = [...form.includedItems, ...parseIncludedParts(includedDraft)];

      const variants: MenuVariantDto[] = form.variants
        .filter((v) => v.name.trim().length > 0)
        .map((v) => ({
          id: v.id,
          name: v.name.trim(),
          priceDeltaMinor: toSignedMinor(v.priceDeltaRupees),
        }));

      const modifiers: MenuModifierDto[] = form.modifiers
        .filter((m) => m.name.trim().length > 0)
        .map((m) => ({
          id: m.id,
          name: m.name.trim(),
          priceMinor: toMinor(m.priceRupees, 0),
          available: m.available,
        }));

      const addonGroups: MenuAddonGroupDto[] = form.addonGroups
        .filter((g) => g.name.trim().length > 0)
        .map((g) => ({
          id: g.id,
          name: g.name.trim(),
          minSelect: Math.max(0, Number(g.minSelect) || 0),
          maxSelect: Math.max(1, Number(g.maxSelect) || 10),
          options: g.options
            .filter((o) => o.name.trim().length > 0)
            .map((o) => ({
              id: o.id,
              name: o.name.trim(),
              priceMinor: toMinor(o.priceRupees, 0),
              variantPricesMinor: o.variantPricesMinor ?? {},
              available: o.available,
            })),
        }));

      const payload = {
        categoryId: form.categoryId || categories[0]?.id,
        name: form.name.trim(),
        shortCode: form.shortCode.trim().toUpperCase(),
        description: form.description.trim(),
        imageUrl: form.imageUrl.trim(),
        basePriceMinor,
        takeawayPriceMinor: form.takeawayRupees.trim() ? toMinor(form.takeawayRupees) : basePriceMinor,
        deliveryPriceMinor: form.deliveryRupees.trim() ? toMinor(form.deliveryRupees) : basePriceMinor,
        currency: 'INR',
        taxRateBps: Math.round((Number(form.taxPercent || '5') || 0) * 100),
        station: form.station || 'MAIN_KITCHEN',
        dietaryType: form.dietaryType,
        vegetarian: form.dietaryType === 'VEG',
        favorite: form.favorite,
        available: form.available,
        prepTimeMinutes: Math.max(1, Number(form.prepTimeMinutes) || 15),
        variants,
        modifiers,
        addonGroups,
        includedItems: finalIncludedItems,
      };

      if (form.id) {
        await api.patch(`/api/v1/menu/items/${form.id}`, payload);
        pushToast(`Saved updates to ${payload.name}`, 'success');
      } else {
        await api.post('/api/v1/menu/items', payload);
        pushToast(`Created ${payload.name}`, 'success');
      }
      setEditorOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save menu item', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  if (editorOpen) {
    const customCount = form.variants.length + form.modifiers.length + form.addonGroups.length;
    return (
      <>
        <PageHeader
          title={form.id ? `Edit Dish — ${form.name}` : 'Add New Menu Item'}
          subtitle="Configure dish details, channel prices, kitchen station routing, portions, and add-ons."
          actions={
            <button type="button" className="k-btn" onClick={() => setEditorOpen(false)}>
              ← Back to Menu List
            </button>
          }
        />

        <div className="k-tabs" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`k-tab ${editorTab === 'basic' ? 'active' : ''}`}
            onClick={() => setEditorTab('basic')}
          >
            1. Dish Details &amp; Pricing
          </button>
          <button
            type="button"
            className={`k-tab ${editorTab === 'custom' ? 'active' : ''}`}
            onClick={() => setEditorTab('custom')}
          >
            <Sliders size={13} style={{ marginRight: 6, verticalAlign: 'middle' }} />
            2. Portions, Add-ons &amp; Kitchen ({customCount})
          </button>
        </div>

        <form onSubmit={(e) => void handleSaveItem(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 840 }}>
          {editorTab === 'basic' && (
            <div className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 className="k-card-title" style={{ marginBottom: 4 }}>Dish Details &amp; Channel Pricing</h3>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Category</label>
                  <select className="k-select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="k-field">
                  <label className="k-label">Short Code (POS Fast Key)</label>
                  <input className="k-input" placeholder="e.g. MFH, PT1" value={form.shortCode} onChange={(e) => setForm({ ...form, shortCode: e.target.value })} />
                </div>
              </div>

              <div className="k-field">
                <label className="k-label">Item Name</label>
                <input className="k-input" required placeholder="e.g. Smoked Paneer Tikka" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>

              <div className="k-field">
                <label className="k-label">Included Items (Optional — e.g. for Thali / Combo)</label>
                <div className="k-row" style={{ gap: 8 }}>
                  <input
                    className="k-input"
                    style={{ flex: 1 }}
                    placeholder="e.g. 2 Chapati, Dal Tadka, Paneer Masala (Enter or + Add)"
                    value={includedDraft}
                    onChange={(e) => setIncludedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addIncludedFromDraft();
                      }
                    }}
                  />
                  <button type="button" className="k-btn" onClick={addIncludedFromDraft}>+ Add</button>
                </div>
                {form.includedItems.length > 0 && (
                  <div className="k-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {form.includedItems.map((inc, idx) => (
                      <span
                        key={`${inc}-${idx}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: '#fef2f2',
                          border: '1px solid #fecaca',
                          color: '#991b1b',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {inc}
                        <button
                          type="button"
                          aria-label={`Remove ${inc}`}
                          style={{ border: 'none', background: 'transparent', color: '#991b1b', cursor: 'pointer', fontWeight: 800, padding: 0, lineHeight: 1 }}
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              includedItems: prev.includedItems.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="k-field">
                <label className="k-label">Description (Optional)</label>
                <input className="k-input" placeholder="Short dish description for menu & customer portal" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div className="k-field">
                <label className="k-label">Dish Image</label>
                <div className="k-row" style={{ alignItems: 'flex-start' }}>
                  <div
                    style={{
                      width: 92,
                      height: 92,
                      borderRadius: 12,
                      overflow: 'hidden',
                      background: 'var(--surface-muted)',
                      border: '1px solid var(--border)',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {form.imageUrl ? (
                      <img src={resolveMediaUrl(form.imageUrl, api.getBaseUrl())} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <ImagePlus size={28} color="#9ca3af" />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <input
                      className="k-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingImage}
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        void handleImageUpload(file);
                        e.target.value = '';
                      }}
                    />
                    <div className="k-muted" style={{ marginTop: 6 }}>
                      {uploadingImage ? 'Uploading…' : 'JPG / PNG / WEBP / GIF up to 5 MB. Shown on customer menu.'}
                    </div>
                    {form.imageUrl && (
                      <button type="button" className="k-btn k-btn-sm" style={{ marginTop: 8 }} onClick={() => setForm({ ...form, imageUrl: '' })}>
                        Remove image
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="k-grid k-grid-3">
                <div className="k-field">
                  <label className="k-label">Dine-In Price (₹)</label>
                  <input className="k-input" type="number" step="0.01" min={0} required value={form.dineInRupees} onChange={(e) => setForm({ ...form, dineInRupees: e.target.value })} />
                </div>
                <div className="k-field">
                  <label className="k-label">Pick Up Price (₹)</label>
                  <input className="k-input" type="number" step="0.01" min={0} placeholder="Same as Dine-In" value={form.takeawayRupees} onChange={(e) => setForm({ ...form, takeawayRupees: e.target.value })} />
                </div>
                <div className="k-field">
                  <label className="k-label">Delivery Price (₹)</label>
                  <input className="k-input" type="number" step="0.01" min={0} placeholder="Same as Dine-In" value={form.deliveryRupees} onChange={(e) => setForm({ ...form, deliveryRupees: e.target.value })} />
                </div>
              </div>

              <div className="k-grid k-grid-2">
                <div className="k-field">
                  <label className="k-label">Dietary Strip</label>
                  <select className="k-select" value={form.dietaryType} onChange={(e) => setForm({ ...form, dietaryType: e.target.value as 'VEG' | 'NON_VEG' | 'EGG' })}>
                    <option value="VEG">Veg (Green)</option>
                    <option value="NON_VEG">Non-Veg (Red)</option>
                    <option value="EGG">Egg (Yellow)</option>
                  </select>
                </div>
                <div className="k-field">
                  <label className="k-label">GST Tax (%)</label>
                  <input className="k-input" type="number" step="0.5" min={0} value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
                </div>
              </div>

              <div className="k-row" style={{ paddingTop: 4, gap: 16 }}>
                <label className="k-row" style={{ fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.favorite} onChange={(e) => setForm({ ...form, favorite: e.target.checked })} />
                  Favorite / Bestseller
                </label>
                <label className="k-row" style={{ fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} />
                  Available for ordering
                </label>
              </div>
            </div>
          )}

          {editorTab === 'custom' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="k-card">
                <h3 className="k-card-title">Kitchen Routing &amp; Prep SLA</h3>
                <div className="k-grid k-grid-2">
                  <div className="k-field">
                    <label className="k-label">Kitchen Station</label>
                    <select className="k-select" value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })}>
                      {stationOptions.map((st) => (
                        <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </div>
                  <div className="k-field">
                    <label className="k-label">Target Prep Time (minutes)</label>
                    <input
                      className="k-input"
                      type="number"
                      min={1}
                      max={180}
                      value={form.prepTimeMinutes}
                      onChange={(e) => setForm({ ...form, prepTimeMinutes: Math.max(1, Number(e.target.value) || 15) })}
                    />
                  </div>
                </div>
              </div>

              <div className="k-card">
                <div className="k-between" style={{ marginBottom: 10 }}>
                  <div>
                    <h3 className="k-card-title" style={{ margin: 0 }}>Portion / Size Variants</h3>
                    <div className="k-muted">e.g. Half (-₹80), Regular (₹0), Family Pack (+₹180)</div>
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        variants: [...p.variants, { id: '', name: '', priceDeltaRupees: '0' }],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Variant
                  </button>
                </div>
                {form.variants.length === 0 ? (
                  <div className="k-muted">No portion variants (single fixed price).</div>
                ) : (
                  form.variants.map((v, idx) => (
                    <div key={idx} className="k-row" style={{ marginBottom: 8 }}>
                      <input
                        className="k-input"
                        style={{ flex: 2 }}
                        placeholder="Variant name (e.g. Half, Full, Large)"
                        value={v.name}
                        onChange={(e) => {
                          const next = [...form.variants];
                          next[idx] = { ...v, name: e.target.value };
                          setForm({ ...form, variants: next });
                        }}
                      />
                      <input
                        className="k-input"
                        style={{ width: 130 }}
                        type="number"
                        step="1"
                        placeholder="+/- ₹"
                        title="Price difference from base price in ₹"
                        value={v.priceDeltaRupees}
                        onChange={(e) => {
                          const next = [...form.variants];
                          next[idx] = { ...v, priceDeltaRupees: e.target.value };
                          setForm({ ...form, variants: next });
                        }}
                      />
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-danger"
                        onClick={() => setForm((p) => ({ ...p, variants: p.variants.filter((_, i) => i !== idx) }))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="k-card">
                <div className="k-between" style={{ marginBottom: 10 }}>
                  <div>
                    <h3 className="k-card-title" style={{ margin: 0 }}>Modifiers &amp; Preferences</h3>
                    <div className="k-muted">e.g. Extra Spicy (₹0), Extra Butter (+₹30), Jain Prep (₹0)</div>
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        modifiers: [...p.modifiers, { id: '', name: '', priceRupees: '0', available: true }],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Modifier
                  </button>
                </div>
                {form.modifiers.length === 0 ? (
                  <div className="k-muted">No quick modifiers configured.</div>
                ) : (
                  form.modifiers.map((m, idx) => (
                    <div key={idx} className="k-row" style={{ marginBottom: 8 }}>
                      <input
                        className="k-input"
                        style={{ flex: 2 }}
                        placeholder="Modifier name"
                        value={m.name}
                        onChange={(e) => {
                          const next = [...form.modifiers];
                          next[idx] = { ...m, name: e.target.value };
                          setForm({ ...form, modifiers: next });
                        }}
                      />
                      <input
                        className="k-input"
                        style={{ width: 110 }}
                        type="number"
                        min={0}
                        step="1"
                        placeholder="₹"
                        value={m.priceRupees}
                        onChange={(e) => {
                          const next = [...form.modifiers];
                          next[idx] = { ...m, priceRupees: e.target.value };
                          setForm({ ...form, modifiers: next });
                        }}
                      />
                      <label className="k-row" style={{ fontSize: 12.5, gap: 4 }}>
                        <input
                          type="checkbox"
                          checked={m.available}
                          onChange={(e) => {
                            const next = [...form.modifiers];
                            next[idx] = { ...m, available: e.target.checked };
                            setForm({ ...form, modifiers: next });
                          }}
                        />
                        Avail
                      </label>
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-danger"
                        onClick={() => setForm((p) => ({ ...p, modifiers: p.modifiers.filter((_, i) => i !== idx) }))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="k-card">
                <div className="k-between" style={{ marginBottom: 10 }}>
                  <div>
                    <h3 className="k-card-title" style={{ margin: 0 }}>Add-on Groups (Extras / Toppings)</h3>
                    <div className="k-muted">Group extras with min/max selection rules (e.g. Choice of Breads, Toppings)</div>
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        addonGroups: [
                          ...p.addonGroups,
                          { id: '', name: '', minSelect: 0, maxSelect: 3, options: [{ id: '', name: '', priceRupees: '30', available: true }] },
                        ],
                      }))
                    }
                  >
                    <Plus size={13} /> Add Group
                  </button>
                </div>
                {form.addonGroups.length === 0 ? (
                  <div className="k-muted">No add-on groups configured.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {form.addonGroups.map((grp, gIdx) => (
                      <div key={gIdx} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 8, background: '#fafafa' }}>
                        <div className="k-row" style={{ marginBottom: 8 }}>
                          <input
                            className="k-input"
                            style={{ flex: 2 }}
                            placeholder="Group title (e.g. Extra Toppings)"
                            value={grp.name}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gIdx] = { ...grp, name: e.target.value };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                          <input
                            className="k-input"
                            style={{ width: 85 }}
                            type="number"
                            min={0}
                            title="Min selections"
                            placeholder="Min"
                            value={grp.minSelect}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gIdx] = { ...grp, minSelect: Number(e.target.value) };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                          <input
                            className="k-input"
                            style={{ width: 85 }}
                            type="number"
                            min={1}
                            title="Max selections"
                            placeholder="Max"
                            value={grp.maxSelect}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gIdx] = { ...grp, maxSelect: Number(e.target.value) };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                          <button
                            type="button"
                            className="k-btn k-btn-sm k-btn-danger"
                            onClick={() => setForm((p) => ({ ...p, addonGroups: p.addonGroups.filter((_, i) => i !== gIdx) }))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {grp.options.map((opt, oIdx) => (
                          <div key={oIdx} className="k-row" style={{ marginBottom: 6, paddingLeft: 10 }}>
                            <input
                              className="k-input"
                              style={{ flex: 2 }}
                              placeholder="Option name (e.g. Extra Cheese)"
                              value={opt.name}
                              onChange={(e) => {
                                const nextGroups = [...form.addonGroups];
                                const nextOpts = [...grp.options];
                                nextOpts[oIdx] = { ...opt, name: e.target.value };
                                nextGroups[gIdx] = { ...grp, options: nextOpts };
                                setForm({ ...form, addonGroups: nextGroups });
                              }}
                            />
                            <input
                              className="k-input"
                              style={{ width: 100 }}
                              type="number"
                              min={0}
                              step="1"
                              placeholder="₹"
                              value={opt.priceRupees}
                              onChange={(e) => {
                                const nextGroups = [...form.addonGroups];
                                const nextOpts = [...grp.options];
                                nextOpts[oIdx] = { ...opt, priceRupees: e.target.value };
                                nextGroups[gIdx] = { ...grp, options: nextOpts };
                                setForm({ ...form, addonGroups: nextGroups });
                              }}
                            />
                            <button
                              type="button"
                              className="k-btn k-btn-sm"
                              onClick={() => {
                                const nextGroups = [...form.addonGroups];
                                nextGroups[gIdx] = { ...grp, options: grp.options.filter((_, i) => i !== oIdx) };
                                setForm({ ...form, addonGroups: nextGroups });
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ))}

                        <button
                          type="button"
                          className="k-btn k-btn-sm"
                          style={{ marginTop: 4 }}
                          onClick={() => {
                            const nextGroups = [...form.addonGroups];
                            nextGroups[gIdx] = {
                              ...grp,
                              options: [...grp.options, { id: '', name: '', priceRupees: '0', available: true }],
                            };
                            setForm({ ...form, addonGroups: nextGroups });
                          }}
                        >
                          + Add Option
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="k-btn" onClick={() => setEditorOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingItem}>
              {savingItem ? 'Saving...' : form.id ? 'Save Item & Customizations' : 'Create Menu Item'}
            </button>
          </div>
        </form>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Menu Management & Pricing"
        subtitle="Edit ₹ prices inline, manage variants/add-ons, assign kitchen stations, and toggle live stock."
        actions={
          <>
            <button type="button" className="k-btn" onClick={() => { setCatName(''); setCatModalOpen(true); }}>
              <FolderPlus size={15} /> + Add Category
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={openCreate}>
              <Plus size={15} /> Add Menu Item
            </button>
          </>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 14 }}>
        <StatCard label="Total Menu Items" value={menuItems.length} hint={`${categories.length} categories`} />
        <StatCard
          label="In Stock"
          value={menuItems.filter((m) => m.available).length}
          tone="success"
          onClick={() => setStockFilter('IN_STOCK')}
        />
        <StatCard
          label="Sold Out"
          value={menuItems.filter((m) => !m.available).length}
          tone={menuItems.some((m) => !m.available) ? 'danger' : 'neutral'}
          onClick={() => setStockFilter('SOLD_OUT')}
        />
        <StatCard
          label="Customized Items"
          value={menuItems.filter((m) => (m.variants?.length || 0) + (m.modifiers?.length || 0) + (m.addonGroups?.length || 0) > 0).length}
          tone="info"
          hint="With variants or add-ons"
        />
      </div>

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div className="k-row" style={{ gap: 8, marginBottom: 10 }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 32 }}
              placeholder="Search dish name or POS code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="k-select" style={{ width: 'auto' }} value={dietFilter} onChange={(e) => setDietFilter(e.target.value as 'ALL' | 'VEG' | 'NON_VEG' | 'EGG')}>
            <option value="ALL">All Diets</option>
            <option value="VEG">Veg Only</option>
            <option value="NON_VEG">Non-Veg Only</option>
            <option value="EGG">Egg Only</option>
          </select>
          <select className="k-select" style={{ width: 'auto' }} value={stockFilter} onChange={(e) => setStockFilter(e.target.value as 'ALL' | 'IN_STOCK' | 'SOLD_OUT')}>
            <option value="ALL">All Stock</option>
            <option value="IN_STOCK">In Stock</option>
            <option value="SOLD_OUT">Sold Out</option>
          </select>
        </div>
        <div className="k-row" style={{ gap: 6 }}>
          <button type="button" className={`k-btn k-btn-sm ${!selectedCat ? 'k-btn-primary' : ''}`} onClick={() => setSelectedCat('')}>
            All ({menuItems.length})
          </button>
          {categories.map((c) => (
            <button key={c.id} type="button" className={`k-btn k-btn-sm ${selectedCat === c.id ? 'k-btn-primary' : ''}`} onClick={() => setSelectedCat(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          title="No matching dishes"
          description="Clear filters or create a new dish for your menu."
          action={<button type="button" className="k-btn k-btn-primary" onClick={openCreate}><Plus size={14} /> Add Menu Item</button>}
        />
      ) : (
        <div className="k-table-wrap">
          <table className="k-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Image</th>
                <th>Code</th>
                <th>Item Name &amp; Kitchen</th>
                <th>Category</th>
                <th>Dine-In Price</th>
                <th>Delivery Price</th>
                <th>Favorite</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((m) => {
                const diet = m.dietaryType ?? (m.vegetarian ? 'VEG' : 'NON_VEG');
                const isEditingInline = editingPriceId === m.id;
                const customTotal = (m.variants?.length ?? 0) + (m.modifiers?.length ?? 0) + (m.addonGroups?.length ?? 0);
                return (
                  <tr key={m.id}>
                    <td>
                      <span className={`k-diet-dot ${diet === 'NON_VEG' ? 'non-veg' : diet === 'EGG' ? 'egg' : ''}`} title={diet} />
                    </td>
                    <td>
                      {m.imageUrl ? (
                        <img src={resolveMediaUrl(m.imageUrl, api.getBaseUrl())} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, display: 'block' }} />
                      ) : (
                        <span className="k-muted">—</span>
                      )}
                    </td>
                    <td className="k-mono">{m.shortCode || '-'}</td>
                    <td>
                      <strong>{m.name}</strong>
                      {m.includedItems && m.includedItems.length > 0 && (
                        <div style={{ fontSize: 11.5, color: '#4b5563', marginTop: 2 }}>
                          Includes: {m.includedItems.join(', ')}
                        </div>
                      )}
                      <div className="k-muted">
                        {(m.station || 'MAIN_KITCHEN').replace(/_/g, ' ')} · {m.prepTimeMinutes || 15}m
                        {m.taxRateBps ? ` · GST ${(m.taxRateBps / 100).toFixed(0)}%` : ''}
                        {customTotal > 0 ? ` · ${customTotal} options` : ''}
                      </div>
                    </td>
                    <td>{m.categoryName}</td>
                    <td>
                      {isEditingInline ? (
                        <div className="k-row" style={{ gap: 6 }}>
                          <input
                            className="k-input"
                            style={{ width: 88, padding: '4px 8px' }}
                            type="number"
                            step="1"
                            value={inlinePriceRupees}
                            onChange={(e) => setInlinePriceRupees(e.target.value)}
                            autoFocus
                          />
                          <button type="button" className="k-btn k-btn-sm k-btn-success" onClick={() => void saveInlinePrice(m)}>Save</button>
                          <button type="button" className="k-btn k-btn-sm" onClick={() => setEditingPriceId(null)}>Cancel</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="k-btn k-btn-sm"
                          title="Click to quick edit Dine-In ₹ price"
                          onClick={() => {
                            setEditingPriceId(m.id);
                            setInlinePriceRupees(toRupeesString(m.basePriceMinor));
                          }}
                        >
                          <strong>{formatMoneyMinor(m.basePriceMinor, m.currency)}</strong>
                        </button>
                      )}
                    </td>
                    <td>{formatMoneyMinor(m.deliveryPriceMinor ?? m.basePriceMinor, m.currency)}</td>
                    <td>
                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        onClick={async () => {
                          try {
                            await api.patch(`/api/v1/menu/items/${m.id}`, {
                              basePriceMinor: m.basePriceMinor,
                              available: m.available,
                              vegetarian: m.vegetarian,
                              dietaryType: m.dietaryType ?? (m.vegetarian ? 'VEG' : 'NON_VEG'),
                              favorite: !m.favorite,
                            });
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update favorite', 'error');
                          }
                        }}
                      >
                        <Star size={14} fill={m.favorite ? '#eab308' : 'none'} color={m.favorite ? '#ca8a04' : '#9ca3af'} />
                      </button>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`k-btn k-btn-sm ${m.available ? 'k-btn-success' : 'k-btn-danger'}`}
                        onClick={async () => {
                          try {
                            await api.patch(`/api/v1/menu/items/${m.id}/availability`, { available: !m.available });
                            await onReload();
                          } catch (err) {
                            pushToast(err instanceof Error ? err.message : 'Unable to update availability', 'error');
                          }
                        }}
                      >
                        {m.available ? 'In Stock' : 'Sold Out'}
                      </button>
                    </td>
                    <td>
                      <button type="button" className="k-btn k-btn-sm" onClick={() => openEdit(m)}>
                        <Edit3 size={13} /> Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={catModalOpen} title="Add Menu Category" onClose={() => setCatModalOpen(false)}>
        <form onSubmit={(e) => void handleSaveCategory(e)}>
          <div className="k-field">
            <label className="k-label">Category Name</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. Starters, Main Course, Chinese, Beverages"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
            <span className="k-muted">
              Categories appear immediately in the menu filter, POS terminal, and Customer QR menu.
            </span>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="k-btn" onClick={() => setCatModalOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingCat || !catName.trim()}>
              {savingCat ? 'Creating...' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
