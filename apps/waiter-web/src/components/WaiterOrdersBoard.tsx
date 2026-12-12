import { useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { Modal, PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import { formatMoneyMinor } from '../core/permissions';
import type { DiningTableDto, OrderDto } from '../core/contracts';

export function WaiterOrdersBoard({
  title,
  mode,
  api,
  orders,
  tables,
  onAddItems,
  onReload,
  pushToast,
}: {
  title: string;
  mode: 'active' | 'kitchen' | 'ready' | 'bill-req';
  api: KalasApiClient;
  orders: OrderDto[];
  tables: DiningTableDto[];
  onAddItems: (order: OrderDto) => void;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [transferTarget, setTransferTarget] = useState<OrderDto | null>(null);
  const [transferTableId, setTransferTableId] = useState('');

  const visibleOrders = orders.filter((o) => {
    if (mode === 'ready') return o.status === 'READY';
    if (mode === 'bill-req') return !['PAID', 'CANCELLED', 'DRAFT'].includes(o.status);
    return !['PAID', 'CANCELLED'].includes(o.status);
  });

  return (
    <>
      <PageHeader
        title={title}
        subtitle="Add items incrementally, transfer tables, or request bills from Cashier."
      />
      <div className="k-grid k-grid-2">
        {visibleOrders.map((o) => (
          <div key={o.id} className="k-card">
            <div className="k-between">
              <div>
                <strong className="k-mono">{o.orderNumber}</strong> · {o.tableNumber ? `Table ${o.tableNumber}` : o.orderType} (rev {o.revision})
              </div>
              <StatusBadge status={o.status} />
            </div>
            <div style={{ margin: '10px 0' }}>
              {o.items.map((it) => (
                <div key={it.lineId} className="k-between" style={{ padding: '4px 0', fontSize: 13 }}>
                  <span>{it.quantity}x {it.nameSnapshot} {it.variantName ? `(${it.variantName})` : ''}</span>
                  <StatusBadge status={it.kitchenStatus} />
                </div>
              ))}
            </div>
            <div className="k-between" style={{ marginBottom: 10 }}>
              <span className="k-muted">Total</span>
              <strong>{formatMoneyMinor(o.totals.totalMinor, o.totals.currency)}</strong>
            </div>
            <div className="k-row">
              {o.status === 'DRAFT' && (
                <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={async () => {
                  await api.post(`/api/v1/orders/${o.id}/confirm`);
                  pushToast('Draft sent to kitchen', 'success');
                  await onReload();
                }}>Send Draft</button>
              )}
              {o.status === 'PENDING_WAITER' && (
                <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={async () => {
                  await api.post(`/api/v1/orders/${o.id}/accept-to-kitchen`);
                  pushToast(`Order ${o.orderNumber} confirmed — sent to kitchen`, 'success');
                  await onReload();
                }}>Confirm → Kitchen</button>
              )}
              {!['BILLED', 'PAID', 'CANCELLED', 'PENDING_WAITER'].includes(o.status) && (
                <button type="button" className="k-btn k-btn-sm" onClick={() => onAddItems(o)}>
                  + Add Items
                </button>
              )}
              {o.status === 'READY' && (
                <button type="button" className="k-btn k-btn-sm k-btn-success" onClick={async () => {
                  await api.patch(`/api/v1/orders/${o.id}/status`, { status: 'SERVED', reason: 'Served by waiter' });
                  await onReload();
                }}>Mark Served</button>
              )}
              {o.orderType === 'DINE_IN' && !['PAID', 'CANCELLED'].includes(o.status) && (
                <button type="button" className="k-btn k-btn-sm" onClick={() => { setTransferTarget(o); setTransferTableId(''); }}>
                  <ArrowRightLeft size={13} /> Transfer
                </button>
              )}
              {!['BILL_REQUESTED', 'BILLED', 'PAID', 'CANCELLED', 'DRAFT'].includes(o.status) && (
                <button type="button" className="k-btn k-btn-sm k-btn-primary" onClick={async () => {
                  await api.post(`/api/v1/orders/${o.id}/bill-requests`);
                  pushToast('Bill requested from Cashier', 'success');
                  await onReload();
                }}>Request Bill</button>
              )}
              {!['PAID', 'CANCELLED'].includes(o.status) && (
                <button type="button" className="k-btn k-btn-sm k-btn-danger" onClick={async () => {
                  await api.post(`/api/v1/orders/${o.id}/cancel-requests`, { reason: 'Guest changed mind' });
                  pushToast('Cancel request sent to Manager', 'info');
                }}>Request Cancel</button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={Boolean(transferTarget)} title={`Transfer ${transferTarget?.orderNumber ?? ''}`} onClose={() => setTransferTarget(null)}>
        <div className="k-field">
          <label className="k-label">Target Available Table</label>
          <select className="k-select" value={transferTableId} onChange={(e) => setTransferTableId(e.target.value)}>
            <option value="">Select table...</option>
            {tables.filter((t) => t.status === 'AVAILABLE').map((t) => (
              <option key={t.id} value={t.id}>Table {t.tableNumber} ({t.sectionName})</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="k-btn k-btn-primary"
          disabled={!transferTableId || !transferTarget}
          onClick={async () => {
            if (!transferTarget) return;
            await api.post(`/api/v1/orders/${transferTarget.id}/transfer-table`, { targetTableId: transferTableId, reason: 'Guest moved table' });
            pushToast('Table transferred & audited', 'success');
            setTransferTarget(null);
            await onReload();
          }}
        >
          Confirm Table Transfer
        </button>
      </Modal>
    </>
  );
}
