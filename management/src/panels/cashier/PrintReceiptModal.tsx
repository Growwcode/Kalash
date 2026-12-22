import { CheckCircle2, Download, Printer } from 'lucide-react';
import type { InvoiceDto, OrderDto } from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';
import { Modal } from '../../core/ui';

export type PrintPreviewTarget =
  | { kind: 'INVOICE'; invoice: InvoiceDto; triggerReprint?: () => Promise<void> }
  | { kind: 'KOT'; order: OrderDto };

function formatReceiptDate(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatOrderTypeLabel(orderType?: string, tableNumber?: string | null): string {
  if (tableNumber && tableNumber !== 'NA') return `Table ${tableNumber}`;
  if (orderType === 'DELIVERY') return 'Delivery';
  if (orderType === 'TAKEAWAY') return 'Takeaway';
  if (orderType === 'ONLINE_PICKUP') return 'Online Pickup';
  if (tableNumber === 'NA') return 'Dine-In (NA)';
  return 'Dine-In';
}

function invoiceStatusTone(status: InvoiceDto['status']): { bg: string; color: string; border: string; label: string } {
  if (status === 'PAID') {
    return { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0', label: 'PAID' };
  }
  if (status === 'PARTIALLY_PAID') {
    return { bg: '#fffbeb', color: '#b45309', border: '#fde68a', label: 'PART PAID' };
  }
  if (status === 'REFUNDED' || status === 'CREDITED') {
    return { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', label: status };
  }
  return { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'UNPAID' };
}

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface ReceiptSettingsMeta {
  businessName?: string;
  legalName?: string;
  gstin?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  defaultTaxRateBps?: number;
  serviceChargeBps?: number;
}

export function downloadEBill(inv: InvoiceDto, branchName: string, receiptSettings?: ReceiptSettingsMeta | null): void {
  const title = receiptSettings?.businessName || branchName;
  const gstPct = ((receiptSettings?.defaultTaxRateBps ?? 0) / 100).toFixed(1).replace(/\.0$/, '');
  const svcPct = ((receiptSettings?.serviceChargeBps ?? 0) / 100).toFixed(1).replace(/\.0$/, '');
  const lines = [
    `${title.toUpperCase()} — TAX INVOICE`,
    ...(receiptSettings?.legalName ? [receiptSettings.legalName] : []),
    ...(receiptSettings?.gstin ? [`GSTIN: ${receiptSettings.gstin}`] : []),
    ...(receiptSettings?.receiptHeader ? [receiptSettings.receiptHeader] : []),
    `Bill No: ${inv.invoiceNumber}`,
    `Order No: ${inv.orderNumber} | ${formatOrderTypeLabel(inv.orderType, inv.tableNumber)}`,
    `Date: ${new Date(inv.issuedAt).toLocaleString()}`,
    `Customer: ${inv.customerName || 'Walk-in Guest'}`,
    '----------------------------------------',
    ...inv.items.map(
      (it) =>
        `${it.quantity} x ${it.nameSnapshot}${it.variantName ? ` (${it.variantName})` : ''} = ${formatMoneyMinor((it.unitPriceMinor + it.modifierTotalMinor) * it.quantity, inv.currency)}`
    ),
    '----------------------------------------',
    `Subtotal: ${formatMoneyMinor(inv.subtotalMinor, inv.currency)}`,
    ...(inv.discountMinor > 0 ? [`Discount: -${formatMoneyMinor(inv.discountMinor, inv.currency)}`] : []),
    ...(inv.serviceChargeMinor > 0
      ? [`Service${Number(svcPct) > 0 ? ` (${svcPct}%)` : ''}:  ${formatMoneyMinor(inv.serviceChargeMinor, inv.currency)}`]
      : []),
    `Tax/GST${Number(gstPct) > 0 ? ` (${gstPct}%)` : ''}:  ${formatMoneyMinor(inv.taxMinor, inv.currency)}`,
    `TOTAL:    ${formatMoneyMinor(inv.totalMinor, inv.currency)}`,
    `PAID:     ${formatMoneyMinor(inv.paidMinor, inv.currency)}`,
    `STATUS:   ${inv.status}`,
    ...(receiptSettings?.receiptFooter ? ['----------------------------------------', receiptSettings.receiptFooter] : []),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${inv.invoiceNumber}-eBill.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function buildPrintableReceiptHtml(
  target: PrintPreviewTarget,
  branchName: string,
  receiptSettings?: ReceiptSettingsMeta | null
): string {
  const styles = `
    * { box-sizing: border-box; }
    @page { margin: 6mm; }
    body {
      margin: 0;
      padding: 8px;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.4;
    }
    .paper { max-width: 340px; margin: 0 auto; }
    .head { text-align: center; padding-bottom: 10px; border-bottom: 1px dashed #9ca3af; }
    .brand { font-size: 16px; font-weight: 800; }
    .doc { font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #4b5563; margin-top: 3px; }
    .reprint { margin-top: 6px; font-size: 11px; font-weight: 700; color: #b91c1c; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; padding: 8px 0; border-bottom: 1px dashed #9ca3af; font-size: 11px; }
    .meta-l { font-size: 9.5px; text-transform: uppercase; color: #6b7280; font-weight: 700; }
    .meta-v { font-weight: 600; color: #111827; }
    .thead { display: grid; grid-template-columns: minmax(0, 1fr) 34px 82px; gap: 6px; padding: 7px 0 5px; border-bottom: 1px solid #d1d5db; font-size: 10px; font-weight: 700; color: #6b7280; text-transform: uppercase; }
    .items { border-bottom: 1px dashed #9ca3af; padding: 3px 0; }
    .row { display: grid; grid-template-columns: minmax(0, 1fr) 34px 82px; gap: 6px; padding: 6px 0; border-bottom: 1px dotted #e5e7eb; align-items: start; }
    .row:last-child { border-bottom: none; }
    .name { font-weight: 600; }
    .sub { font-size: 10.5px; color: #6b7280; margin-top: 1px; }
    .qty { text-align: center; font-weight: 700; font-variant-numeric: tabular-nums; }
    .amt { text-align: right; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .totals { padding: 8px 0; display: flex; flex-direction: column; gap: 3px; }
    .trow { display: flex; justify-content: space-between; gap: 8px; }
    .trow span:last-child { font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap; }
    .grand { margin-top: 5px; padding: 7px 0 5px; border-top: 1.5px solid #111827; border-bottom: 1px dashed #9ca3af; display: flex; justify-content: space-between; font-size: 14px; font-weight: 800; }
    .foot { margin-top: 10px; text-align: center; font-size: 10.5px; color: #6b7280; }
    .kot-row { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #d1d5db; align-items: start; }
    .kot-row:last-child { border-bottom: none; }
    .kot-qty { font-weight: 800; }
    .kot-st { font-size: 10px; font-weight: 700; color: #374151; }
    .note { margin-top: 8px; padding: 6px 8px; border: 1px solid #d1d5db; font-size: 11px; font-weight: 700; }
  `;

  if (target.kind === 'INVOICE') {
    const inv = target.invoice;
    const balanceMinor = Math.max(0, inv.totalMinor - inv.paidMinor);
    const itemsHtml = inv.items
      .map((it) => {
        const unitMinor = it.unitPriceMinor + it.modifierTotalMinor;
        const lineMinor = unitMinor * it.quantity;
        const mods = it.modifiers?.length ? `<div class="sub">+ ${escapeHtml(it.modifiers.map((m) => m.name).join(', '))}</div>` : '';
        const unit = it.quantity > 1 ? `<div class="sub">@ ${escapeHtml(formatMoneyMinor(unitMinor, inv.currency))} each</div>` : '';
        return `
          <div class="row">
            <div>
              <div class="name">${escapeHtml(it.nameSnapshot)}${it.variantName ? ` <span style="font-weight:400;color:#6b7280">(${escapeHtml(it.variantName)})</span>` : ''}</div>
              ${mods}${unit}
            </div>
            <div class="qty">${it.quantity}</div>
            <div class="amt">${escapeHtml(formatMoneyMinor(lineMinor, inv.currency))}</div>
          </div>
        `;
      })
      .join('');

    const title = receiptSettings?.businessName || branchName;
    const gstPct = inv.subtotalMinor > 0 && inv.taxMinor > 0
      ? ((inv.taxMinor * 100) / Math.max(1, inv.subtotalMinor - inv.discountMinor)).toFixed(1).replace(/\.0$/, '')
      : receiptSettings?.defaultTaxRateBps
        ? (receiptSettings.defaultTaxRateBps / 100).toFixed(1).replace(/\.0$/, '')
        : '';
    const svcPct = inv.subtotalMinor > 0 && inv.serviceChargeMinor > 0
      ? ((inv.serviceChargeMinor * 100) / Math.max(1, inv.subtotalMinor - inv.discountMinor)).toFixed(1).replace(/\.0$/, '')
      : receiptSettings?.serviceChargeBps
        ? (receiptSettings.serviceChargeBps / 100).toFixed(1).replace(/\.0$/, '')
        : '';

    return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(inv.invoiceNumber)}</title><style>${styles}</style></head><body>
      <div class="paper">
        <div class="head">
          <div class="brand">${escapeHtml(title)}</div>
          ${receiptSettings?.legalName ? `<div style="font-size:10.5px;color:#4b5563">${escapeHtml(receiptSettings.legalName)}</div>` : ''}
          ${receiptSettings?.gstin ? `<div style="font-size:10px;color:#4b5563">GSTIN: ${escapeHtml(receiptSettings.gstin)}</div>` : ''}
          ${receiptSettings?.receiptHeader ? `<div style="font-size:10px;color:#6b7280">${escapeHtml(receiptSettings.receiptHeader)}</div>` : ''}
          <div class="doc">Tax Invoice</div>
          ${inv.reprintCount > 0 ? `<div class="reprint">DUPLICATE COPY · REPRINT #${inv.reprintCount}</div>` : ''}
        </div>
        <div class="meta">
          <div><div class="meta-l">Bill No</div><div class="meta-v">${escapeHtml(inv.invoiceNumber)}</div></div>
          <div style="text-align:right"><div class="meta-l">Date & Time</div><div class="meta-v">${escapeHtml(formatReceiptDate(inv.issuedAt))}</div></div>
          <div><div class="meta-l">Order / Table</div><div class="meta-v">#${escapeHtml(inv.orderNumber)} · ${escapeHtml(formatOrderTypeLabel(inv.orderType, inv.tableNumber))}</div></div>
          <div style="text-align:right"><div class="meta-l">Guest / Pax</div><div class="meta-v">${escapeHtml(inv.customerName || 'Walk-in')}${inv.paxCount ? ` (${inv.paxCount}P)` : ''}</div></div>
        </div>
        <div class="thead"><span>Item</span><span style="text-align:center">Qty</span><span style="text-align:right">Amount</span></div>
        <div class="items">${itemsHtml}</div>
        <div class="totals">
          <div class="trow"><span>Subtotal</span><span>${escapeHtml(formatMoneyMinor(inv.subtotalMinor, inv.currency))}</span></div>
          ${inv.discountMinor > 0 ? `<div class="trow"><span>Discount</span><span>-${escapeHtml(formatMoneyMinor(inv.discountMinor, inv.currency))}</span></div>` : ''}
          ${inv.serviceChargeMinor > 0 ? `<div class="trow"><span>Service Charge${svcPct ? ` (${svcPct}%)` : ''}</span><span>${escapeHtml(formatMoneyMinor(inv.serviceChargeMinor, inv.currency))}</span></div>` : ''}
          <div class="trow"><span>GST / Tax${gstPct ? ` (${gstPct}%)` : ''}</span><span>${escapeHtml(formatMoneyMinor(inv.taxMinor, inv.currency))}</span></div>
          <div class="grand"><span>GRAND TOTAL</span><span>${escapeHtml(formatMoneyMinor(inv.totalMinor, inv.currency))}</span></div>
          <div class="trow" style="margin-top:4px"><span>Status (${escapeHtml(inv.status)})</span><span>Paid: ${escapeHtml(formatMoneyMinor(inv.paidMinor, inv.currency))}</span></div>
          ${balanceMinor > 0 ? `<div class="trow"><span>Balance Due</span><span>${escapeHtml(formatMoneyMinor(balanceMinor, inv.currency))}</span></div>` : ''}
        </div>
        <div class="foot">
          <div>${escapeHtml(receiptSettings?.receiptFooter || 'Thank you for dining with us!')}</div>
          ${inv.issuedBy ? `<div>Billed by ${escapeHtml(inv.issuedBy)}</div>` : ''}
        </div>
      </div>
    </body></html>`;
  }

  const ord = target.order;
  const kotItems = ord.items
    .map((it) => {
      const mods = it.modifiers?.length ? `<div class="sub">+ ${escapeHtml(it.modifiers.map((m) => m.name).join(', '))}</div>` : '';
      const note = it.notes ? `<div class="sub">Note: ${escapeHtml(it.notes)}</div>` : '';
      return `
        <div class="kot-row">
          <div class="kot-qty">${it.quantity}×</div>
          <div>
            <div class="name">${escapeHtml(it.nameSnapshot)}${it.variantName ? ` (${escapeHtml(it.variantName)})` : ''}</div>
            ${mods}${note}
          </div>
          <div class="kot-st">${escapeHtml(it.station.replace(/_/g, ' '))}</div>
        </div>
      `;
    })
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>KOT #${escapeHtml(ord.orderNumber)}</title><style>${styles}</style></head><body>
    <div class="paper">
      <div class="head">
        <div class="brand">KITCHEN ORDER TICKET</div>
        <div class="doc">${escapeHtml(branchName)}</div>
      </div>
      <div class="meta">
        <div><div class="meta-l">Order</div><div class="meta-v">#${escapeHtml(ord.orderNumber)} · Rev ${ord.revision}</div></div>
        <div style="text-align:right"><div class="meta-l">Channel</div><div class="meta-v">${escapeHtml(formatOrderTypeLabel(ord.orderType, ord.tableNumber))}${ord.paxCount ? ` · ${ord.paxCount}P` : ''}</div></div>
        <div><div class="meta-l">Time</div><div class="meta-v">${escapeHtml(formatReceiptDate(ord.createdAt))}</div></div>
        ${ord.assignedWaiterName ? `<div style="text-align:right"><div class="meta-l">Server</div><div class="meta-v">${escapeHtml(ord.assignedWaiterName)}</div></div>` : ''}
      </div>
      <div class="items" style="border-bottom:none">${kotItems}</div>
      ${ord.orderNote ? `<div class="note">Order Note: ${escapeHtml(ord.orderNote)}</div>` : ''}
    </div>
  </body></html>`;
}

export function printReceiptDirectly(
  target: PrintPreviewTarget,
  branchName: string,
  receiptSettings?: ReceiptSettingsMeta | null
): void {
  const html = buildPrintableReceiptHtml(target, branchName, receiptSettings);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 500);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    win.addEventListener('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    window.setTimeout(cleanup, 60_000);
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

export function PrintReceiptModal({
  target,
  branchName,
  receiptSettings,
  onClose,
}: {
  target: PrintPreviewTarget | null;
  branchName: string;
  receiptSettings?: ReceiptSettingsMeta | null;
  onClose: () => void;
}) {
  if (!target) return null;

  return (
    <Modal
      open={Boolean(target)}
      title={target.kind === 'KOT' ? 'Kitchen Order Ticket (KOT)' : 'Tax Invoice / Thermal Receipt'}
      onClose={onClose}
    >
      <div className="pp-receipt-tray">
        <div className="pp-receipt-paper">
          {target.kind === 'INVOICE' ? (
            (() => {
              const inv = target.invoice;
              const balanceMinor = Math.max(0, inv.totalMinor - inv.paidMinor);
              const badge = invoiceStatusTone(inv.status);
              return (
                <>
                  <div className="pp-receipt-head">
                    <div className="pp-receipt-brand">{receiptSettings?.businessName || branchName}</div>
                    {receiptSettings?.legalName && (
                      <div className="k-muted" style={{ fontSize: 11 }}>{receiptSettings.legalName}</div>
                    )}
                    {receiptSettings?.gstin && (
                      <div className="k-muted" style={{ fontSize: 10.5 }}>GSTIN: {receiptSettings.gstin}</div>
                    )}
                    {receiptSettings?.receiptHeader && (
                      <div className="k-muted" style={{ fontSize: 10.5 }}>{receiptSettings.receiptHeader}</div>
                    )}
                    <div className="pp-receipt-doc-label">Tax Invoice</div>
                    {inv.reprintCount > 0 && (
                      <div className="pp-receipt-reprint">
                        DUPLICATE COPY · REPRINT #{inv.reprintCount}
                      </div>
                    )}
                  </div>

                  <div className="pp-receipt-meta">
                    <div className="pp-receipt-meta-item">
                      <span className="pp-receipt-meta-label">Bill No</span>
                      <span className="pp-receipt-meta-val k-mono">{inv.invoiceNumber}</span>
                    </div>
                    <div className="pp-receipt-meta-item" style={{ textAlign: 'right' }}>
                      <span className="pp-receipt-meta-label">Date & Time</span>
                      <span className="pp-receipt-meta-val">{formatReceiptDate(inv.issuedAt)}</span>
                    </div>
                    <div className="pp-receipt-meta-item">
                      <span className="pp-receipt-meta-label">Order / Table</span>
                      <span className="pp-receipt-meta-val">
                        #{inv.orderNumber} · {formatOrderTypeLabel(inv.orderType, inv.tableNumber)}
                      </span>
                    </div>
                    <div className="pp-receipt-meta-item" style={{ textAlign: 'right' }}>
                      <span className="pp-receipt-meta-label">Guest / Pax</span>
                      <span className="pp-receipt-meta-val">
                        {inv.customerName || 'Walk-in'}
                        {inv.paxCount ? ` (${inv.paxCount}P)` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="pp-receipt-table-head">
                    <span>Item</span>
                    <span style={{ textAlign: 'center' }}>Qty</span>
                    <span style={{ textAlign: 'right' }}>Amount</span>
                  </div>

                  <div className="pp-receipt-items">
                    {inv.items.map((it) => {
                      const unitMinor = it.unitPriceMinor + it.modifierTotalMinor;
                      const lineMinor = unitMinor * it.quantity;
                      return (
                        <div key={it.lineId} className="pp-receipt-item-row">
                          <div>
                            <div className="pp-receipt-item-name">
                              {it.nameSnapshot}
                              {it.variantName && (
                                <span style={{ fontWeight: 400, color: '#6b7280' }}> ({it.variantName})</span>
                              )}
                            </div>
                            {it.modifiers && it.modifiers.length > 0 && (
                              <div className="pp-receipt-item-sub">
                                + {it.modifiers.map((m) => m.name).join(', ')}
                              </div>
                            )}
                            {it.quantity > 1 && (
                              <div className="pp-receipt-item-sub">
                                @ {formatMoneyMinor(unitMinor, inv.currency)} each
                              </div>
                            )}
                          </div>
                          <div className="pp-receipt-qty">{it.quantity}</div>
                          <div className="pp-receipt-amt">{formatMoneyMinor(lineMinor, inv.currency)}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pp-receipt-totals">
                    <div className="pp-receipt-total-row">
                      <span>Subtotal</span>
                      <span>{formatMoneyMinor(inv.subtotalMinor, inv.currency)}</span>
                    </div>
                    {inv.discountMinor > 0 && (
                      <div className="pp-receipt-total-row" style={{ color: '#047857' }}>
                        <span>Discount</span>
                        <span style={{ color: '#047857' }}>-{formatMoneyMinor(inv.discountMinor, inv.currency)}</span>
                      </div>
                    )}
                    {inv.serviceChargeMinor > 0 && (
                      <div className="pp-receipt-total-row">
                        <span>
                          Service Charge
                          {inv.subtotalMinor - inv.discountMinor > 0
                            ? ` (${((inv.serviceChargeMinor * 100) / Math.max(1, inv.subtotalMinor - inv.discountMinor)).toFixed(1).replace(/\.0$/, '')}%)`
                            : ''}
                        </span>
                        <span>{formatMoneyMinor(inv.serviceChargeMinor, inv.currency)}</span>
                      </div>
                    )}
                    <div className="pp-receipt-total-row">
                      <span>
                        GST / Tax
                        {inv.subtotalMinor - inv.discountMinor > 0 && inv.taxMinor > 0
                          ? ` (${((inv.taxMinor * 100) / Math.max(1, inv.subtotalMinor - inv.discountMinor)).toFixed(1).replace(/\.0$/, '')}%)`
                          : receiptSettings?.defaultTaxRateBps
                            ? ` (${(receiptSettings.defaultTaxRateBps / 100).toFixed(1).replace(/\.0$/, '')}%)`
                            : ''}
                      </span>
                      <span>{formatMoneyMinor(inv.taxMinor, inv.currency)}</span>
                    </div>

                    <div className="pp-receipt-grand">
                      <span>GRAND TOTAL</span>
                      <span>{formatMoneyMinor(inv.totalMinor, inv.currency)}</span>
                    </div>
                  </div>

                  <div className="pp-receipt-paybox">
                    <div className="pp-receipt-total-row">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                        {inv.status === 'PAID' && <CheckCircle2 size={13} color="#059669" />}
                        Payment Status
                      </span>
                      <span
                        className="k-badge"
                        style={{
                          background: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                          fontSize: 10,
                          padding: '1px 7px',
                        }}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="pp-receipt-total-row">
                      <span>Amount Paid</span>
                      <span>{formatMoneyMinor(inv.paidMinor, inv.currency)}</span>
                    </div>
                    {balanceMinor > 0 && (
                      <div className="pp-receipt-total-row">
                        <span style={{ color: '#b91c1c', fontWeight: 600 }}>Balance Due</span>
                        <span style={{ color: '#b91c1c' }}>{formatMoneyMinor(balanceMinor, inv.currency)}</span>
                      </div>
                    )}
                    {inv.complimentary && (
                      <div style={{ textAlign: 'center', fontWeight: 700, color: '#047857', marginTop: 2 }}>
                        COMPLIMENTARY BILL
                      </div>
                    )}
                  </div>

                  <div className="pp-receipt-foot">
                    <div>{receiptSettings?.receiptFooter || 'Thank you for dining with us!'}</div>
                    {inv.issuedBy && <div style={{ marginTop: 2 }}>Billed by {inv.issuedBy}</div>}
                  </div>
                </>
              );
            })()
          ) : (
            <>
              <div className="pp-receipt-head">
                <div className="pp-receipt-brand">KITCHEN ORDER TICKET</div>
                <div className="pp-receipt-doc-label">{branchName}</div>
              </div>

              <div className="pp-receipt-meta">
                <div className="pp-receipt-meta-item">
                  <span className="pp-receipt-meta-label">Order</span>
                  <span className="pp-receipt-meta-val k-mono">
                    #{target.order.orderNumber} · Rev {target.order.revision}
                  </span>
                </div>
                <div className="pp-receipt-meta-item" style={{ textAlign: 'right' }}>
                  <span className="pp-receipt-meta-label">Channel</span>
                  <span className="pp-receipt-meta-val">
                    {formatOrderTypeLabel(target.order.orderType, target.order.tableNumber)}
                    {target.order.paxCount ? ` · ${target.order.paxCount}P` : ''}
                  </span>
                </div>
                <div className="pp-receipt-meta-item">
                  <span className="pp-receipt-meta-label">Time</span>
                  <span className="pp-receipt-meta-val">{formatReceiptDate(target.order.createdAt)}</span>
                </div>
                {target.order.assignedWaiterName && (
                  <div className="pp-receipt-meta-item" style={{ textAlign: 'right' }}>
                    <span className="pp-receipt-meta-label">Server</span>
                    <span className="pp-receipt-meta-val">{target.order.assignedWaiterName}</span>
                  </div>
                )}
              </div>

              <div className="pp-receipt-items" style={{ borderBottom: 'none' }}>
                {target.order.items.map((it) => (
                  <div key={it.lineId} className="pp-kot-row">
                    <span className="pp-kds-qty multi">{it.quantity}×</span>
                    <div>
                      <div className="pp-receipt-item-name">
                        {it.nameSnapshot}
                        {it.variantName && (
                          <span style={{ fontWeight: 400, color: '#6b7280' }}> ({it.variantName})</span>
                        )}
                      </div>
                      {it.modifiers && it.modifiers.length > 0 && (
                        <div className="pp-receipt-item-sub">
                          + {it.modifiers.map((m) => m.name).join(', ')}
                        </div>
                      )}
                      {it.notes && <div className="pp-kds-note">Note: {it.notes}</div>}
                    </div>
                    <span className="k-badge k-badge-neutral" style={{ fontSize: 10 }}>
                      {it.station.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>

              {target.order.orderNote && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '6px 9px',
                    borderRadius: 6,
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#92400e',
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  Order Note: {target.order.orderNote}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="k-row no-print" style={{ justifyContent: 'flex-end' }}>
        {target.kind === 'INVOICE' && (
          <button type="button" className="pp-btn-outline" onClick={() => downloadEBill(target.invoice, branchName)}>
            <Download size={14} /> Download eBill
          </button>
        )}
        {target.kind === 'INVOICE' && target.triggerReprint && (
          <button type="button" className="pp-btn-dark" onClick={() => void target.triggerReprint?.()}>
            Log Reprint
          </button>
        )}
        <button type="button" className="pp-btn-red" onClick={() => printReceiptDirectly(target, branchName)}>
          <Printer size={14} /> Print Now
        </button>
      </div>
    </Modal>
  );
}
