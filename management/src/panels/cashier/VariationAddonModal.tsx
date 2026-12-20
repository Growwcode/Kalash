import { useEffect, useMemo, useRef, useState } from 'react';
import type { MenuAddonGroupDto, MenuItemDto } from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { Modal } from '../../core/ui';

export interface SelectedLineResult {
  menuItem: MenuItemDto;
  addonOnly?: boolean;
  variantId?: string;
  variantName?: string;
  modifierIds: string[];
  addonNames: string[];
  unitPriceMinor: number;
  notes: string;
}

export function VariationAddonModal({
  item,
  onClose,
  onSave,
}: {
  item: MenuItemDto | null;
  orderType?: string;
  onClose: () => void;
  onSave: (results: SelectedLineResult[]) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const firstOptionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    setSelectedIds([]);
    setAlertMessage(null);
    const id = window.setTimeout(() => {
      firstOptionRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(id);
  }, [item]);

  useEffect(() => {
    if (!item || alertMessage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && selectedIds.length > 0) {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const optionPriceMinor = (opt: MenuAddonGroupDto['options'][number]): number => opt.priceMinor;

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
  }, [addonGroups, legacyModifiers, selectedIds]);

  if (!item) return null;

  const toggleGroupOption = (grp: MenuAddonGroupDto, optId: string) => {
    if (selectedIds.includes(optId)) {
      setSelectedIds((prev) => prev.filter((id) => id !== optId));
      return;
    }
    const groupOptionIds = new Set(grp.options.map((o) => o.id));
    const currentInGroup = selectedIds.filter((id) => groupOptionIds.has(id)).length;
    if (grp.maxSelect > 0 && currentInGroup >= grp.maxSelect) {
      setAlertMessage(`You can select max ${grp.maxSelect} addon(s).`);
      return;
    }
    setSelectedIds((prev) => [...prev, optId]);
  };

  const handleSave = () => {
    if (selectedIds.length === 0) {
      setAlertMessage('Please select at least 1 addon or modifier.');
      return;
    }
    const results: SelectedLineResult[] = [];
    const seen = new Set<string>();
    for (const grp of addonGroups) {
      for (const opt of grp.options) {
        if (selectedIds.includes(opt.id) && !seen.has(opt.id)) {
          seen.add(opt.id);
          results.push({
            menuItem: item,
            addonOnly: true,
            modifierIds: [opt.id],
            addonNames: [opt.name],
            unitPriceMinor: optionPriceMinor(opt),
            notes: '',
          });
        }
      }
    }
    for (const mod of legacyModifiers) {
      if (selectedIds.includes(mod.id) && !seen.has(mod.id)) {
        seen.add(mod.id);
        results.push({
          menuItem: item,
          addonOnly: true,
          modifierIds: [mod.id],
          addonNames: [mod.name],
          unitPriceMinor: mod.priceMinor,
          notes: '',
        });
      }
    }
    onSave(results);
  };

  return (
    <Modal open={Boolean(item)} title={`${item.name} — Addons`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {addonGroups.map((grp, grpIdx) => (
          <div key={grp.id}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#111827' }}>{grp.name}</span>
              {grp.maxSelect > 0 && (
                <span style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>Max {grp.maxSelect}</span>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: 8 }}>
              {grp.options.map((opt, optIdx) => {
                const checked = selectedIds.includes(opt.id);
                const price = optionPriceMinor(opt);
                return (
                  <button
                    key={opt.id}
                    ref={grpIdx === 0 && optIdx === 0 ? firstOptionRef : undefined}
                    type="button"
                    disabled={!opt.available}
                    onClick={() => toggleGroupOption(grp, opt.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 7,
                      border: checked ? '1.5px solid #d92b2b' : '1px solid #e5e7eb',
                      background: checked ? '#fff5f5' : '#ffffff',
                      color: '#111827',
                      cursor: opt.available ? 'pointer' : 'not-allowed',
                      textAlign: 'left',
                      boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 12.5, color: checked ? '#b91c1c' : '#1f2937' }}>
                      {checked ? '✓' : '+'} {opt.name}
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: checked ? '#b91c1c' : '#4b5563', flexShrink: 0 }}>
                      {price > 0 ? formatMoneyMinor(price) : 'Free'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {legacyModifiers.length > 0 && (
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#111827', marginBottom: 8 }}>Addons & Modifiers</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))', gap: 8 }}>
              {legacyModifiers.map((mod) => {
                const checked = selectedIds.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() =>
                      setSelectedIds((prev) =>
                        prev.includes(mod.id) ? prev.filter((id) => id !== mod.id) : [...prev, mod.id]
                      )
                    }
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '10px 12px',
                      borderRadius: 7,
                      border: checked ? '1.5px solid #d92b2b' : '1px solid #e5e7eb',
                      background: checked ? '#fff5f5' : '#ffffff',
                      color: '#111827',
                      cursor: 'pointer',
                      textAlign: 'left',
                      boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 12.5, color: checked ? '#b91c1c' : '#1f2937' }}>
                      {checked ? '✓' : '+'} {mod.name}
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: checked ? '#b91c1c' : '#4b5563', flexShrink: 0 }}>
                      {mod.priceMinor > 0 ? formatMoneyMinor(mod.priceMinor) : 'Free'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            paddingTop: 12,
            borderTop: '1px solid #e5e7eb',
          }}
        >
          <div style={{ marginRight: 'auto' }}>
            <div style={{ fontSize: 11, color: '#6b7280', fontWeight: 600 }}>Extra Addons Total</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#111827' }}>
              {formatMoneyMinor(addonsTotalMinor)}
            </div>
          </div>
          <button type="button" className="pp-btn-outline" onClick={onClose}>
            Cancel (Esc)
          </button>
          <button type="button" className="pp-btn-red" disabled={selectedIds.length === 0} onClick={handleSave}>
            {selectedIds.length > 1 ? `+ Add ${selectedIds.length} Extras (Ctrl+↵)` : '+ Add Extra (Ctrl+↵)'}
          </button>
        </div>
      </div>

      <Modal open={Boolean(alertMessage)} title="Kalas POS" onClose={() => setAlertMessage(null)}>
        <div style={{ padding: '6px 0 14px', fontSize: 14 }}>{alertMessage}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="pp-btn-outline" onClick={() => setAlertMessage(null)}>
            OK
          </button>
        </div>
      </Modal>
    </Modal>
  );
}
