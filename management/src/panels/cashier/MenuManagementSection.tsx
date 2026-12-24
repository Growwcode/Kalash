import React, { useMemo, useState } from 'react';
import { Edit3, FolderPlus, ImagePlus, Plus, Search, Star } from 'lucide-react';
import type { KalasApiClient } from '../../core/api';
import type { MenuCategoryDto, MenuItemDto } from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { Modal, PageHeader, useToast } from '../../core/ui';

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
  dietaryType: 'VEG' | 'NON_VEG' | 'EGG';
  favorite: boolean;
  available: boolean;
  prepTimeMinutes: number;
  includedItems: string[];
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
    dietaryType: 'VEG',
    favorite: false,
    available: true,
    prepTimeMinutes: 15,
    includedItems: [],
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
    dietaryType: item.dietaryType ?? (item.vegetarian ? 'VEG' : 'NON_VEG'),
    favorite: Boolean(item.favorite),
    available: item.available,
    prepTimeMinutes: item.prepTimeMinutes || 15,
    includedItems: item.includedItems ? [...item.includedItems] : [],
  };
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
  const [includedDraft, setIncludedDraft] = useState('');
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
    setIncludedDraft('');
    setModalOpen(true);
  };

  const openEdit = (item: MenuItemDto) => {
    setForm(itemToForm(item));
    setIncludedDraft('');
    setModalOpen(true);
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
      const finalIncludedItems = [...form.includedItems, ...parseIncludedParts(includedDraft)];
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
        station: 'MAIN_KITCHEN',
        dietaryType: form.dietaryType,
        vegetarian: form.dietaryType === 'VEG',
        favorite: form.favorite,
        available: form.available,
        prepTimeMinutes: Number(form.prepTimeMinutes) || 15,
        variants: [],
        modifiers: [],
        addonGroups: [],
        includedItems: finalIncludedItems,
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
          subtitle="Configure dish details and channel-specific pricing."
          actions={
            <button type="button" className="k-btn" onClick={() => setModalOpen(false)}>
              ← Back to Menu List
            </button>
          }
        />

        <form onSubmit={(e) => void handleSaveItem(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 780 }}>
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
                    placeholder="e.g. 2 Chapati, Dal Tadka, Paneer Masala, Jeera Rice (Enter or + Add)"
                    value={includedDraft}
                    onChange={(e) => setIncludedDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addIncludedFromDraft();
                      }
                    }}
                  />
                  <button type="button" className="k-btn" onClick={addIncludedFromDraft}>
                    + Add
                  </button>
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
        subtitle="Manage item prices (in ₹), short codes, and availability live across POS & Waiter."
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
                        src={resolveMediaUrl(m.imageUrl, api.getBaseUrl())}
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
                    {m.includedItems && m.includedItems.length > 0 && (
                      <div style={{ fontSize: 11.5, color: '#4b5563', marginTop: 2 }}>
                        Includes: {m.includedItems.join(', ')}
                      </div>
                    )}
                    <div className="k-muted">{m.taxRateBps ? `GST ${(m.taxRateBps / 100).toFixed(0)}%` : ''}</div>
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
