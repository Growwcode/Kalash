import { useEffect, useMemo, useState } from 'react';
import type { MenuAddonGroupDto, MenuItemDto, OrderType } from './core/contracts';
import { formatMoneyMinor } from './core/permissions';
import { Modal } from './core/ui';

export interface CustomerSelectedLine {
  item: MenuItemDto;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  addonNames: string[];
  unitPriceMinor: number;
  notes: string;
}

export function getChannelBasePriceMinor(item: MenuItemDto, orderType: OrderType): number {
  if (orderType === 'DELIVERY') return item.deliveryPriceMinor ?? item.basePriceMinor;
  if (orderType === 'TAKEAWAY' || orderType === 'ONLINE_PICKUP') {
    return item.takeawayPriceMinor ?? item.basePriceMinor;
  }
  return item.basePriceMinor;
}

export function VariationAddonModal({
  item,
  orderType,
  onClose,
  onSave,
}: {
  item: MenuItemDto | null;
  orderType: OrderType;
  onClose: () => void;
  onSave: (result: CustomerSelectedLine) => void;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setSelectedVariantId(item.variants?.[0]?.id ?? '');
    setSelectedIds([]);
    setNotes('');
    setErrorMsg(null);
  }, [item]);

  const baseForChannel = useMemo(
    () => (item ? getChannelBasePriceMinor(item, orderType) : 0),
    [item, orderType]
  );

  const variantPriceMinor = useMemo(() => {
    if (!item) return 0;
    if (!selectedVariantId) return baseForChannel;
    const variant = item.variants?.find((v) => v.id === selectedVariantId);
    return Math.max(0, baseForChannel + (variant?.priceDeltaMinor ?? 0));
  }, [baseForChannel, item, selectedVariantId]);

  const optionPriceMinor = (opt: MenuAddonGroupDto['options'][number]): number => {
    if (selectedVariantId && opt.variantPricesMinor && selectedVariantId in opt.variantPricesMinor) {
      return opt.variantPricesMinor[selectedVariantId];
    }
    return opt.priceMinor;
  };

  const addonGroups = item?.addonGroups ?? [];
  const legacyModifiers = item?.modifiers ?? [];

  const addonsTotalMinor = useMemo(() => {
    let total = 0;
    for (const grp of addonGroups) {
      for (const opt of grp.options) {
        if (selectedIds.includes(opt.id)) {
          total += optionPriceMinor(opt);
        }
      }
    }
    for (const mod of legacyModifiers) {
      if (selectedIds.includes(mod.id)) {
        total += mod.priceMinor;
      }
    }
    return total;
  }, [addonGroups, legacyModifiers, selectedIds, selectedVariantId]);

  if (!item) return null;

  const toggleGroupOption = (grp: MenuAddonGroupDto, optId: string) => {
    setErrorMsg(null);
    if (selectedIds.includes(optId)) {
      setSelectedIds((prev) => prev.filter((id) => id !== optId));
      return;
    }
    const groupOptionIds = new Set(grp.options.map((o) => o.id));
    const currentInGroup = selectedIds.filter((id) => groupOptionIds.has(id)).length;
    if (grp.maxSelect > 0 && currentInGroup >= grp.maxSelect) {
      setErrorMsg(`You can select up to ${grp.maxSelect} option(s) for ${grp.name}.`);
      return;
    }
    setSelectedIds((prev) => [...prev, optId]);
  };

  const handleSave = () => {
    for (const grp of addonGroups) {
      const groupOptionIds = new Set(grp.options.map((o) => o.id));
      const count = selectedIds.filter((id) => groupOptionIds.has(id)).length;
      if (grp.minSelect > 0 && count < grp.minSelect) {
        setErrorMsg(`Please choose at least ${grp.minSelect} option(s) in ${grp.name}.`);
        return;
      }
    }
    const variant = item.variants?.find((v) => v.id === selectedVariantId);
    const addonNames: string[] = [];
    for (const grp of addonGroups) {
      for (const opt of grp.options) {
        if (selectedIds.includes(opt.id)) addonNames.push(opt.name);
      }
    }
    for (const mod of legacyModifiers) {
      if (selectedIds.includes(mod.id)) addonNames.push(mod.name);
    }
    onSave({
      item,
      variantId: variant?.id,
      variantName: variant?.name,
      modifierIds: selectedIds,
      addonNames,
      unitPriceMinor: variantPriceMinor + addonsTotalMinor,
      notes: notes.trim(),
    });
  };

  return (
    <Modal open={Boolean(item)} title={`Customize ${item.name}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {item.variants && item.variants.length > 0 && (
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Select Portion / Size</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {item.variants.map((v) => {
                const isSelected = selectedVariantId === v.id;
                const vPrice = Math.max(0, baseForChannel + v.priceDeltaMinor);
                return (
                  <button
                    key={v.id}
                    type="button"
                    className={`k-btn ${isSelected ? 'k-btn-primary' : ''}`}
                    onClick={() => setSelectedVariantId(v.id)}
                    style={{ minWidth: 96, flexDirection: 'column', gap: 2, height: 'auto', padding: '8px 12px' }}
                  >
                    <span style={{ fontWeight: 700 }}>{v.name}</span>
                    <span style={{ fontSize: 12, opacity: 0.9 }}>{formatMoneyMinor(vPrice, item.currency)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {addonGroups.map((grp) => (
          <div key={grp.id}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              {grp.name}{' '}
              <span className="k-muted" style={{ fontWeight: 400 }}>
                {grp.minSelect > 0 ? `Min ${grp.minSelect}` : 'Optional'}
                {grp.maxSelect > 0 ? ` · Max ${grp.maxSelect}` : ''}
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: 8 }}>
              {grp.options.map((opt) => {
                const checked = selectedIds.includes(opt.id);
                const price = optionPriceMinor(opt);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!opt.available}
                    className={`k-btn ${checked ? 'k-btn-primary' : ''}`}
                    onClick={() => toggleGroupOption(grp, opt.id)}
                    style={{ flexDirection: 'column', gap: 2, height: 'auto', padding: '8px 10px' }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{opt.name}</span>
                    <span style={{ fontSize: 11.5, opacity: 0.9 }}>
                      {price > 0 ? `+ ${formatMoneyMinor(price, item.currency)}` : 'Included'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {legacyModifiers.length > 0 && (
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Add-ons</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: 8 }}>
              {legacyModifiers.map((mod) => {
                const checked = selectedIds.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    className={`k-btn ${checked ? 'k-btn-primary' : ''}`}
                    onClick={() => {
                      setErrorMsg(null);
                      setSelectedIds((prev) =>
                        prev.includes(mod.id) ? prev.filter((id) => id !== mod.id) : [...prev, mod.id]
                      );
                    }}
                    style={{ flexDirection: 'column', gap: 2, height: 'auto', padding: '8px 10px' }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 12.5 }}>{mod.name}</span>
                    <span style={{ fontSize: 11.5, opacity: 0.9 }}>
                      + {formatMoneyMinor(mod.priceMinor, item.currency)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="k-field" style={{ marginBottom: 0 }}>
          <label className="k-label">Special Instructions (Optional)</label>
          <input
            className="k-input"
            placeholder="Less spicy, Jain, no onion/garlic..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {errorMsg && (
          <div style={{ color: '#b91c1c', fontSize: 12.5, fontWeight: 600 }}>{errorMsg}</div>
        )}

        <div className="k-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            Item Total: {formatMoneyMinor(variantPriceMinor + addonsTotalMinor, item.currency)}
          </div>
          <div className="k-row">
            <button type="button" className="k-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="k-btn k-btn-primary" onClick={handleSave}>
              Add to Plate
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
