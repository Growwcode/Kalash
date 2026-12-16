import React, { useMemo, useState } from 'react';
import { Edit3, FolderPlus, ImagePlus, Plus, Search, Star, Trash2 } from 'lucide-react';
import type { KalasApiClient } from './core/api';
import type { MenuAddonGroupDto, MenuCategoryDto, MenuItemDto } from './core/contracts';
import { formatMoneyMinor } from './core/permissions';
import { Modal, PageHeader, useToast } from './core/ui';

interface VariantDraft {
  id: string;
  name: string;
  totalPriceRupees: string;
}

interface AddonOptionDraft {
  id: string;
  name: string;
  priceRupees: string;
  variantPricesRupees: Record<string, string>;
  available: boolean;
}

interface AddonGroupDraft {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: AddonOptionDraft[];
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
  variants: VariantDraft[];
  addonGroups: AddonGroupDraft[];
}

function toRupeesString(minor?: number | null): string {
  if (minor === undefined || minor === null) return '';
  return (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2);
}

function toMinor(rupeesStr: string, fallback = 0): number {
  const n = Number(rupeesStr);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n * 100);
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
    variants: [],
    addonGroups: [],
  };
}

function itemToForm(item: MenuItemDto): ItemFormState {
  const variants: VariantDraft[] = (item.variants ?? []).map((v) => ({
    id: v.id,
    name: v.name,
    totalPriceRupees: toRupeesString(Math.max(0, item.basePriceMinor + v.priceDeltaMinor)),
  }));

  const addonGroups: AddonGroupDraft[] = (item.addonGroups ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    minSelect: g.minSelect ?? 0,
    maxSelect: g.maxSelect ?? 4,
    options: (g.options ?? []).map((o) => {
      const vp: Record<string, string> = {};
      if (o.variantPricesMinor) {
        for (const [vid, val] of Object.entries(o.variantPricesMinor)) {
          vp[vid] = toRupeesString(val);
        }
      }
      return {
        id: o.id,
        name: o.name,
        priceRupees: toRupeesString(o.priceMinor),
        variantPricesRupees: vp,
        available: o.available !== false,
      };
    }),
  }));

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
    variants,
    addonGroups,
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
  const [search, setSearch] = useState('');
  const [catName, setCatName] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [savingCat, setSavingCat] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [inlinePriceRupees, setInlinePriceRupees] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ItemFormState>(() => makeEmptyForm(categories[0]?.id ?? ''));
  const [uploadingImage, setUploadingImage] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCat && item.categoryId !== selectedCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.shortCode ?? '').toLowerCase().includes(q) ||
        (item.categoryName ?? '').toLowerCase().includes(q)
      );
    });
  }, [menuItems, search, selectedCat]);

  const openCreate = () => {
    setForm(makeEmptyForm(selectedCat || categories[0]?.id || ''));
    setModalOpen(true);
  };

  const openEdit = (item: MenuItemDto) => {
    setForm(itemToForm(item));
    setModalOpen(true);
  };

  const openCreateCategory = () => {
    setCatName('');
    setCatModalOpen(true);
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

  const handleToggleFavorite = async (m: MenuItemDto) => {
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
      pushToast(err instanceof Error ? err.message : 'Unable to update favorite status', 'error');
    }
  };

  const handleToggleAvailability = async (m: MenuItemDto) => {
    try {
      await api.patch(`/api/v1/menu/items/${m.id}/availability`, { available: !m.available });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update availability', 'error');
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
        taxRateBps: Math.round(Number(form.taxPercent || '5') * 100),
        station: form.station,
        dietaryType: form.dietaryType,
        vegetarian: form.dietaryType === 'VEG',
        favorite: form.favorite,
        available: form.available,
        prepTimeMinutes: Number(form.prepTimeMinutes) || 15,
        variants: form.variants
          .filter((v) => v.name.trim())
          .map((v) => ({
            id: v.id,
            name: v.name.trim(),
            priceDeltaMinor: toMinor(v.totalPriceRupees, basePriceMinor) - basePriceMinor,
          })),
        modifiers: [],
        addonGroups: form.addonGroups
          .filter((g) => g.name.trim())
          .map((g): MenuAddonGroupDto => ({
            id: g.id,
            name: g.name.trim(),
            minSelect: Math.max(0, Number(g.minSelect) || 0),
            maxSelect: Math.max(1, Number(g.maxSelect) || 1),
            options: g.options
              .filter((o) => o.name.trim())
              .map((o) => {
                const variantPricesMinor: Record<string, number> = {};
                for (const [vid, val] of Object.entries(o.variantPricesRupees)) {
                  if (val.trim() !== '') {
                    variantPricesMinor[vid] = toMinor(val, 0);
                  }
                }
                return {
                  id: o.id,
                  name: o.name.trim(),
                  priceMinor: toMinor(o.priceRupees, 0),
                  variantPricesMinor,
                  available: o.available,
                };
              }),
          })),
      };

      if (form.id) {
        await api.patch(`/api/v1/menu/items/${form.id}`, payload);
        pushToast(`Saved updates to ${payload.name}`, 'success');
      } else {
        await api.post('/api/v1/menu/items', payload);
        pushToast(`Created ${payload.name}`, 'success');
      }
      setModalOpen(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to save menu item', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  if (modalOpen) {
    return (
      <>
        <PageHeader
          title={form.id ? `Edit Menu Item — ${form.name}` : 'Add New Menu Item'}
          subtitle="Configure dish details, channel-specific pricing, variations, and optional addon/topping groups."
          actions={
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>
              ← Back to Menu List
            </button>
          }
        />

        <form onSubmit={(e) => void handleSaveItem(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="k-grid k-grid-2" style={{ alignItems: 'start' }}>
            {/* Left Column: Basic Details & Pricing */}
            <div className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h3 className="k-card-title" style={{ marginBottom: 4 }}>1. Basic Details & Channel Pricing</h3>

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
                <label className="k-label">Description (Optional)</label>
                <input className="k-input" placeholder="Short dish description for menu & customer portal" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>

              <div className="k-field">
                <label className="k-label">Dish Image</label>
                <div className="k-row" style={{ alignItems: 'flex-start' }}>
                  <div
                    style={{
                      width: 96,
                      height: 96,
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
                      <img src={form.imageUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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
                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        style={{ marginTop: 8 }}
                        onClick={() => setForm({ ...form, imageUrl: '' })}
                      >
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
                  <input className="k-input" type="number" step="0.01" min={0} placeholder="Same" value={form.takeawayRupees} onChange={(e) => setForm({ ...form, takeawayRupees: e.target.value })} />
                </div>
                <div className="k-field">
                  <label className="k-label">Delivery Price (₹)</label>
                  <input className="k-input" type="number" step="0.01" min={0} placeholder="Same" value={form.deliveryRupees} onChange={(e) => setForm({ ...form, deliveryRupees: e.target.value })} />
                </div>
              </div>

              <div className="k-grid k-grid-3">
                <div className="k-field">
                  <label className="k-label">Dietary Strip</label>
                  <select className="k-select" value={form.dietaryType} onChange={(e) => setForm({ ...form, dietaryType: e.target.value as 'VEG' | 'NON_VEG' | 'EGG' })}>
                    <option value="VEG">Veg (Green)</option>
                    <option value="NON_VEG">Non-Veg (Red)</option>
                    <option value="EGG">Egg (Yellow)</option>
                  </select>
                </div>
                <div className="k-field">
                  <label className="k-label">Kitchen Station</label>
                  <select className="k-select" value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })}>
                    <option value="MAIN_KITCHEN">MAIN_KITCHEN</option>
                    <option value="TANDOOR">TANDOOR</option>
                    <option value="BEVERAGES">BEVERAGES</option>
                    <option value="DESSERTS">DESSERTS</option>
                  </select>
                </div>
                <div className="k-field">
                  <label className="k-label">GST Tax (%)</label>
                  <input className="k-input" type="number" step="0.5" min={0} value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
                </div>
              </div>

              <div className="k-row" style={{ paddingTop: 4 }}>
                <label className="k-row" style={{ fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.favorite} onChange={(e) => setForm({ ...form, favorite: e.target.checked })} />
                  Favorite Item (Show in Favorite Items tab)
                </label>
                <label className="k-row" style={{ fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} />
                  Available for ordering
                </label>
              </div>
            </div>

            {/* Right Column: Variations & Addon Groups */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="k-card">
                <div className="k-between" style={{ marginBottom: 10 }}>
                  <div>
                    <h3 className="k-card-title" style={{ margin: 0 }}>2. Variations / Sizes (Optional)</h3>
                    <div className="k-muted" style={{ fontSize: 12 }}>e.g. Half / Full, Regular / Platter, Small / Medium / Large</div>
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        variants: [
                          ...form.variants,
                          { id: `var-${Date.now().toString().slice(-5)}-${form.variants.length}`, name: '', totalPriceRupees: form.dineInRupees },
                        ],
                      })
                    }
                  >
                    + Add Variation
                  </button>
                </div>
                {form.variants.length === 0 ? (
                  <div className="k-muted" style={{ fontSize: 12.5, padding: '8px 0' }}>No variations added. Dish will use its base Dine-In / Pick Up / Delivery price.</div>
                ) : (
                  form.variants.map((v, vi) => (
                    <div key={v.id} className="k-row" style={{ marginBottom: 8, alignItems: 'flex-end' }}>
                      <div className="k-field" style={{ flex: 2, marginBottom: 0 }}>
                        {vi === 0 && <label className="k-label" style={{ fontSize: 11.5 }}>Size / Variation Name</label>}
                        <input
                          className="k-input"
                          placeholder="e.g. Half, Full, Small"
                          value={v.name}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[vi] = { ...v, name: e.target.value };
                            setForm({ ...form, variants: next });
                          }}
                        />
                      </div>
                      <div className="k-field" style={{ width: 120, marginBottom: 0 }}>
                        {vi === 0 && <label className="k-label" style={{ fontSize: 11.5 }}>Price (₹)</label>}
                        <input
                          className="k-input"
                          type="number"
                          step="0.01"
                          placeholder="₹"
                          value={v.totalPriceRupees}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[vi] = { ...v, totalPriceRupees: e.target.value };
                            setForm({ ...form, variants: next });
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        className="k-btn k-btn-sm k-btn-danger"
                        onClick={() => setForm({ ...form, variants: form.variants.filter((_, idx) => idx !== vi) })}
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
                    <h3 className="k-card-title" style={{ margin: 0 }}>3. Addon Groups & Toppings (Optional)</h3>
                    <div className="k-muted" style={{ fontSize: 12 }}>Extra toppings or sides (e.g. Extra Cheese, Mint Chutney)</div>
                  </div>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        addonGroups: [
                          ...form.addonGroups,
                          { id: `grp-${Date.now().toString().slice(-5)}-${form.addonGroups.length}`, name: 'Addons', minSelect: 0, maxSelect: 4, options: [] },
                        ],
                      })
                    }
                  >
                    + Add Addon Group
                  </button>
                </div>

                {form.addonGroups.length === 0 ? (
                  <div className="k-muted" style={{ fontSize: 12.5, padding: '8px 0' }}>No addon groups added.</div>
                ) : (
                  form.addonGroups.map((grp, gi) => (
                    <div key={grp.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginBottom: 10, background: '#f9fafb' }}>
                      <div className="k-row" style={{ marginBottom: 10, alignItems: 'flex-end' }}>
                        <div className="k-field" style={{ flex: 2, marginBottom: 0 }}>
                          <label className="k-label" style={{ fontSize: 11.5 }}>Group Name</label>
                          <input
                            className="k-input"
                            placeholder="e.g. Pizza Toppings"
                            value={grp.name}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gi] = { ...grp, name: e.target.value };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                        </div>
                        <div className="k-field" style={{ width: 92, marginBottom: 0 }}>
                          <label className="k-label" style={{ fontSize: 11.5 }}>Min Select</label>
                          <input
                            className="k-input"
                            type="number"
                            min={0}
                            title="Minimum addons customer must pick (0 = optional)"
                            value={grp.minSelect}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gi] = { ...grp, minSelect: Number(e.target.value) };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                        </div>
                        <div className="k-field" style={{ width: 92, marginBottom: 0 }}>
                          <label className="k-label" style={{ fontSize: 11.5 }}>Max Select</label>
                          <input
                            className="k-input"
                            type="number"
                            min={1}
                            title="Maximum addons customer can pick"
                            value={grp.maxSelect}
                            onChange={(e) => {
                              const next = [...form.addonGroups];
                              next[gi] = { ...grp, maxSelect: Number(e.target.value) };
                              setForm({ ...form, addonGroups: next });
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          className="k-btn k-btn-sm"
                          onClick={() => {
                            const next = [...form.addonGroups];
                            next[gi] = {
                              ...grp,
                              options: [
                                ...grp.options,
                                { id: `opt-${Date.now().toString().slice(-5)}-${grp.options.length}`, name: '', priceRupees: '30', variantPricesRupees: {}, available: true },
                              ],
                            };
                            setForm({ ...form, addonGroups: next });
                          }}
                        >
                          + Addon
                        </button>
                        <button
                          type="button"
                          className="k-btn k-btn-sm k-btn-danger"
                          onClick={() => setForm({ ...form, addonGroups: form.addonGroups.filter((_, idx) => idx !== gi) })}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      {grp.options.map((opt, oi) => (
                        <div key={opt.id} style={{ paddingTop: 8, borderTop: '1px dashed var(--border)', marginTop: 8 }}>
                          <div className="k-row" style={{ alignItems: 'flex-end' }}>
                            <div className="k-field" style={{ flex: 2, marginBottom: 0 }}>
                              {oi === 0 && <label className="k-label" style={{ fontSize: 11 }}>Topping / Addon Name</label>}
                              <input
                                className="k-input"
                                placeholder="e.g. Extra Cheese"
                                value={opt.name}
                                onChange={(e) => {
                                  const next = [...form.addonGroups];
                                  const opts = [...grp.options];
                                  opts[oi] = { ...opt, name: e.target.value };
                                  next[gi] = { ...grp, options: opts };
                                  setForm({ ...form, addonGroups: next });
                                }}
                              />
                            </div>
                            <div className="k-field" style={{ width: 110, marginBottom: 0 }}>
                              {oi === 0 && <label className="k-label" style={{ fontSize: 11 }}>Extra Price (₹)</label>}
                              <input
                                className="k-input"
                                type="number"
                                step="0.01"
                                placeholder="₹"
                                value={opt.priceRupees}
                                onChange={(e) => {
                                  const next = [...form.addonGroups];
                                  const opts = [...grp.options];
                                  opts[oi] = { ...opt, priceRupees: e.target.value };
                                  next[gi] = { ...grp, options: opts };
                                  setForm({ ...form, addonGroups: next });
                                }}
                              />
                            </div>
                            <button
                              type="button"
                              className="k-btn k-btn-sm k-btn-danger"
                              onClick={() => {
                                const next = [...form.addonGroups];
                                next[gi] = { ...grp, options: grp.options.filter((_, idx) => idx !== oi) };
                                setForm({ ...form, addonGroups: next });
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                          {form.variants.length > 0 && (
                            <div className="k-row" style={{ marginTop: 6, paddingLeft: 6 }}>
                              {form.variants.filter((v) => v.name.trim()).map((v) => (
                                <label key={v.id} style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <span>{v.name} ₹</span>
                                  <input
                                    className="k-input"
                                    style={{ width: 64, padding: '2px 6px', fontSize: 11.5 }}
                                    type="number"
                                    step="0.01"
                                    placeholder={opt.priceRupees}
                                    value={opt.variantPricesRupees[v.id] ?? ''}
                                    onChange={(e) => {
                                      const next = [...form.addonGroups];
                                      const opts = [...grp.options];
                                      opts[oi] = {
                                        ...opt,
                                        variantPricesRupees: { ...opt.variantPricesRupees, [v.id]: e.target.value },
                                      };
                                      next[gi] = { ...grp, options: opts };
                                      setForm({ ...form, addonGroups: next });
                                    }}
                                  />
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="k-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingItem}>
              {savingItem ? 'Saving...' : form.id ? 'Save Item & Pricing Changes' : 'Create Menu Item'}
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
        subtitle="Manage item prices (in ₹), short codes, variations (Small/Medium/Large), addon rules, and availability live across POS & Waiter."
        actions={
          <>
            <button type="button" className="k-btn" onClick={openCreateCategory}>
              <FolderPlus size={15} /> + Add Category
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={openCreate}>
              <Plus size={15} /> Add Menu Item
            </button>
          </>
        }
      />

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div className="k-row" style={{ flex: 1 }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
            <input
              className="k-input"
              style={{ paddingLeft: 32 }}
              placeholder="Search item name or short code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={`k-btn k-btn-sm ${!selectedCat ? 'k-btn-primary' : ''}`}
            onClick={() => setSelectedCat('')}
          >
            All ({menuItems.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`k-btn k-btn-sm ${selectedCat === c.id ? 'k-btn-primary' : ''}`}
              onClick={() => setSelectedCat(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="k-table-wrap">
        <table className="k-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Image</th>
              <th>Code</th>
              <th>Item Name</th>
              <th>Category</th>
              <th>Dine-In Price</th>
              <th>Delivery Price</th>
              <th>Variants / Addons</th>
              <th>Favorite</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((m) => {
              const diet = m.dietaryType ?? (m.vegetarian ? 'VEG' : 'NON_VEG');
              const isEditingInline = editingPriceId === m.id;
              return (
                <tr key={m.id}>
                  <td>
                    <span
                      className={`k-diet-dot ${diet === 'NON_VEG' ? 'non-veg' : diet === 'EGG' ? 'egg' : ''}`}
                      title={diet}
                    />
                  </td>
                  <td>
                    {m.imageUrl ? (
                      <img
                        src={m.imageUrl}
                        alt=""
                        style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8, display: 'block' }}
                      />
                    ) : (
                      <span className="k-muted">—</span>
                    )}
                  </td>
                  <td className="k-mono">{m.shortCode || '-'}</td>
                  <td>
                    <strong>{m.name}</strong>
                    <div className="k-muted">{m.station} {m.taxRateBps ? `· GST ${(m.taxRateBps / 100).toFixed(0)}%` : ''}</div>
                  </td>
                  <td>{m.categoryName}</td>
                  <td>
                    {isEditingInline ? (
                      <div className="k-row" style={{ gap: 6 }}>
                        <input
                          className="k-input"
                          style={{ width: 90, padding: '4px 8px' }}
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
                    <div className="k-row" style={{ gap: 4 }}>
                      {(m.variants?.length ?? 0) > 0 && (
                        <span className="k-badge k-badge-info">{m.variants.length} Sizes</span>
                      )}
                      {(m.addonGroups?.length ?? 0) > 0 && (
                        <span className="k-badge k-badge-warning">{m.addonGroups!.length} Addon Grps</span>
                      )}
                      {(m.variants?.length ?? 0) === 0 && (m.addonGroups?.length ?? 0) === 0 && (
                        <span className="k-muted">Simple Item</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="k-btn k-btn-sm"
                      onClick={() => void handleToggleFavorite(m)}
                    >
                      <Star size={14} fill={m.favorite ? '#eab308' : 'none'} color={m.favorite ? '#ca8a04' : '#9ca3af'} />
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className={`k-btn k-btn-sm ${m.available ? 'k-btn-success' : 'k-btn-danger'}`}
                      onClick={() => void handleToggleAvailability(m)}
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

      <Modal open={catModalOpen} title="Add Menu Category" onClose={() => setCatModalOpen(false)}>
        <form onSubmit={(e) => void handleSaveCategory(e)}>
          <div className="k-field">
            <label className="k-label">Category Name</label>
            <input
              className="k-input"
              required
              autoFocus
              placeholder="e.g. Starters, Main Course, Chinese, Beverages, Desserts"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
            <span className="k-muted">
              Categories appear immediately in the menu filter, Add Menu Item form, Cashier POS, and Customer QR menu.
            </span>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="k-btn" onClick={() => setCatModalOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="k-btn k-btn-primary"
              disabled={savingCat || !catName.trim()}
            >
              {savingCat ? 'Creating...' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
