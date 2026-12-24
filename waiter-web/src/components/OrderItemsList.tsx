import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { OrderItemSnapshotDto } from '../core/contracts';

export function OrderItemsList({
  items,
  readyLabel = 'Ready',
  withBottomBorder = false,
}: {
  items: OrderItemSnapshotDto[];
  readyLabel?: string;
  withBottomBorder?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = items.length > 2;
  const visibleItems = hasMore && !expanded ? items.slice(0, 2) : items;
  const hiddenCount = items.length - 2;

  return (
    <div
      style={{
        borderTop: '1px solid var(--border)',
        ...(withBottomBorder ? { borderBottom: '1px solid var(--border)', marginBottom: 10 } : {}),
        padding: withBottomBorder ? '8px 0' : '8px 0 0',
      }}
    >
      {visibleItems.map((it) => (
        <div key={it.lineId} className="k-between" style={{ padding: '3px 0', fontSize: 13.5 }}>
          <span>
            <strong>{it.quantity}×</strong> {it.nameSnapshot}
            {it.variantName ? ` (${it.variantName})` : ''}
          </span>
          <span
            className={`k-badge ${
              it.kitchenStatus === 'READY'
                ? 'k-badge-success'
                : it.kitchenStatus === 'IN_PROGRESS'
                  ? 'k-badge-warning'
                  : 'k-badge-neutral'
            }`}
          >
            {it.kitchenStatus === 'READY'
              ? readyLabel
              : it.kitchenStatus === 'IN_PROGRESS'
                ? 'Cooking'
                : 'Waiting'}
          </span>
        </div>
      ))}

      {hasMore && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            marginTop: 6,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 10px',
            borderRadius: 8,
            border: '1px solid var(--border)',
            background: '#f8fafc',
            color: '#1e293b',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span>
            {expanded ? `Hide extra items (${items.length} total)` : `+ ${hiddenCount} more food ${hiddenCount === 1 ? 'item' : 'items'}`}
          </span>
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      )}
    </div>
  );
}
