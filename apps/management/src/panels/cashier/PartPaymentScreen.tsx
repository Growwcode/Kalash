import React, { useMemo, useState } from 'react';
import { Banknote, Clock, CreditCard, Layers, QrCode, Wallet } from 'lucide-react';
import type { InvoiceDto, PaymentMethod } from '../../core/contracts';
import { formatMoneyMinor } from '../../core/permissions';

type TabKind = 'CASH' | 'UPI' | 'CARD' | 'WALLET' | 'OTHER' | 'DUE';

export interface SplitTenderLine {
  id: string;
  label: string;
  method: PaymentMethod;
  amountMinor: number;
  providerReference: string;
}

export function PartPaymentScreen({
  invoice,
  onBackToOrder,
  onSubmitSplit,
  onNewOrder,
  onOpenPrint,
}: {
  invoice: InvoiceDto;
  onBackToOrder: () => void;
  onSubmitSplit: (tenders: SplitTenderLine[], postAction: 'PRINT' | 'EBILL' | 'NEW_ORDER') => Promise<void>;
  onNewOrder: () => void;
  onOpenPrint: (inv: InvoiceDto) => void;
}) {
  const payableRemainingMinor = Math.max(0, invoice.totalMinor - invoice.paidMinor);
  const [activeTab, setActiveTab] = useState<TabKind>('CASH');
  const [subMethodLabel, setSubMethodLabel] = useState('Cash');
  const [amountRupees, setAmountRupees] = useState((payableRemainingMinor / 100).toFixed(2));
  const [refText, setRefText] = useState('');
  const [tenders, setTenders] = useState<SplitTenderLine[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const plannedTotalMinor = useMemo(
    () => tenders.reduce((sum, t) => sum + (t.method === 'DUE' ? 0 : t.amountMinor), 0),
    [tenders]
  );
  const balanceMinor = Math.max(0, payableRemainingMinor - plannedTotalMinor);

  const selectTab = (tab: TabKind, defaultLabel: string) => {
    setActiveTab(tab);
    setSubMethodLabel(defaultLabel);
    setAmountRupees((Math.max(0, payableRemainingMinor - plannedTotalMinor) / 100).toFixed(2));
  };

  const addTenderLine = (e: React.FormEvent) => {
    e.preventDefault();
    const minor = Math.round(Number(amountRupees) * 100);
    if (!Number.isFinite(minor) || minor <= 0) return;

    const methodMap: Record<TabKind, PaymentMethod> = {
      CASH: 'CASH',
      UPI: 'UPI',
      CARD: 'CARD',
      WALLET: 'WALLET',
      OTHER: 'OTHER',
      DUE: 'DUE',
    };
    setTenders((prev) => [
      ...prev,
      {
        id: `t-${Date.now()}-${prev.length}`,
        label: `Paid via ${activeTab === 'OTHER' ? `Other (${subMethodLabel || 'Wallet/NEFT'})` : subMethodLabel}`,
        method: methodMap[activeTab],
        amountMinor: minor,
        providerReference: refText.trim() || subMethodLabel.toUpperCase(),
      },
    ]);
    const nextBalance = Math.max(0, balanceMinor - (activeTab === 'DUE' ? 0 : minor));
    setAmountRupees((nextBalance / 100).toFixed(2));
    setRefText('');
  };

  const hasDueLine = tenders.some((t) => t.method === 'DUE');
  const finalize = async (action: 'PRINT' | 'EBILL' | 'NEW_ORDER') => {
    setSubmitting(true);
    try {
      let list: SplitTenderLine[] = [...tenders];
      if (list.length === 0 && payableRemainingMinor > 0) {
        list = [{
          id: 'full',
          label: 'Cash',
          method: 'CASH',
          amountMinor: payableRemainingMinor,
          providerReference: 'CASH-FULL',
        }];
      } else if (!hasDueLine && balanceMinor > 0) {
        list.push({
          id: 'cash-rem',
          label: 'Pay via Cash',
          method: 'CASH',
          amountMinor: balanceMinor,
          providerReference: 'CASH-REMAINDER',
        });
      }
      await onSubmitSplit(list, action);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ padding: '18px 24px', background: '#f5f6f8', flex: 1 }}>
      <div className="k-between" style={{ paddingBottom: 12, borderBottom: '1px solid #e5e7eb', marginBottom: 14 }}>
        <strong style={{ fontSize: 16 }}>Part Payment</strong>
        <div className="k-row" style={{ gap: 18 }}>
          <span style={{ fontSize: 13 }}>Bill No : <strong>{invoice.invoiceNumber}</strong></span>
          <span style={{ fontSize: 13 }}>
            Payable Amount : <strong>{formatMoneyMinor(payableRemainingMinor, invoice.currency)}</strong>
          </span>
        </div>
      </div>

      {/* Mode Tabs matching Screenshot 7 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 0, marginBottom: 14, border: '1px solid #d1d5db', borderRadius: 4, overflow: 'hidden', width: 'fit-content', background: '#fff' }}>
        <button
          type="button"
          onClick={() => selectTab('CASH', 'Cash')}
          style={{
            padding: '12px 22px', border: 'none', borderRight: '1px solid #e5e7eb', cursor: 'pointer',
            background: activeTab === 'CASH' ? '#fef2f2' : '#fff', color: activeTab === 'CASH' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <Banknote size={18} /> Cash
        </button>
        <button
          type="button"
          onClick={() => selectTab('UPI', 'UPI')}
          style={{
            padding: '12px 22px', border: 'none', borderRight: '1px solid #e5e7eb', cursor: 'pointer',
            background: activeTab === 'UPI' ? '#fef2f2' : '#fff', color: activeTab === 'UPI' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <QrCode size={18} /> UPI
        </button>
        <button
          type="button"
          onClick={() => selectTab('CARD', 'Card')}
          style={{
            padding: '12px 22px', border: 'none', borderRight: '1px solid #e5e7eb', cursor: 'pointer',
            background: activeTab === 'CARD' ? '#fef2f2' : '#fff', color: activeTab === 'CARD' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <CreditCard size={18} /> Card
        </button>
        <button
          type="button"
          onClick={() => selectTab('WALLET', 'Wallets')}
          style={{
            padding: '12px 22px', border: 'none', borderRight: '1px solid #e5e7eb', cursor: 'pointer',
            background: activeTab === 'WALLET' ? '#fef2f2' : '#fff', color: activeTab === 'WALLET' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <Wallet size={18} /> Wallets
        </button>
        <button
          type="button"
          onClick={() => selectTab('OTHER', 'Bank / Coupon')}
          style={{
            padding: '12px 22px', border: 'none', borderRight: '1px solid #e5e7eb', cursor: 'pointer',
            background: activeTab === 'OTHER' ? '#fef2f2' : '#fff', color: activeTab === 'OTHER' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <Layers size={18} /> Other
        </button>
        <button
          type="button"
          onClick={() => selectTab('DUE', 'Due Balance')}
          style={{
            padding: '12px 24px', border: 'none', cursor: 'pointer',
            background: activeTab === 'DUE' ? '#fef2f2' : '#fff', color: activeTab === 'DUE' ? '#d92b2b' : '#374151',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 600,
          }}
        >
          <Clock size={18} /> Due Payment
        </button>
      </div>

      {/* Add Split Line Form */}
      <form
        onSubmit={addTenderLine}
        style={{ background: '#ffffff', border: '1px solid #d1d5db', borderRadius: 4, padding: 12, marginBottom: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}
      >
        <div className="k-field" style={{ marginBottom: 0, flex: '1 1 180px' }}>
          <label className="k-label">Mode / Label</label>
          <input className="k-input" value={subMethodLabel} onChange={(e) => setSubMethodLabel(e.target.value)} />
        </div>
        <div className="k-field" style={{ marginBottom: 0, width: 140 }}>
          <label className="k-label">Amount (₹)</label>
          <input className="k-input" type="number" step="0.01" min="0.01" required value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} />
        </div>
        <div className="k-field" style={{ marginBottom: 0, flex: '1 1 160px' }}>
          <label className="k-label">Ref / UTR (Optional)</label>
          <input className="k-input" placeholder="Last 4 digits or UPI ref" value={refText} onChange={(e) => setRefText(e.target.value)} />
        </div>
        <button type="submit" className="pp-btn-dark">
          + Add Tender
        </button>
      </form>

      {/* Payment Summary Box matching Screenshot 7 */}
      <div style={{ border: '1px solid #e5d8b0', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
        <div className="k-between" style={{ padding: '10px 14px', background: '#fff7e6', borderBottom: '1px solid #efe2bc', fontWeight: 700, fontSize: 13 }}>
          <span>Payment Summary</span>
          <span>{formatMoneyMinor(payableRemainingMinor, invoice.currency)}</span>
        </div>

        {tenders.map((t) => (
          <div key={t.id} className="k-between" style={{ padding: '9px 14px', background: '#fff7e6', borderBottom: '1px solid #efe2bc', fontSize: 13 }}>
            <div className="k-row" style={{ gap: 8 }}>
              <button
                type="button"
                className="pp-remove-x"
                style={{ borderRadius: 3 }}
                onClick={() => setTenders((prev) => prev.filter((x) => x.id !== t.id))}
              >
                ×
              </button>
              <span>{t.label}</span>
              {t.method === 'DUE' && <span className="k-badge k-badge-warning">Remaining Due</span>}
            </div>
            <strong>{formatMoneyMinor(t.amountMinor, invoice.currency)}</strong>
          </div>
        ))}

        <div className="k-between" style={{ padding: '10px 14px', background: '#ffffff', fontSize: 13 }}>
          <span>{hasDueLine ? 'Marked as Due' : 'Pay via Cash (Remainder)'}</span>
          <strong>{formatMoneyMinor(balanceMinor, invoice.currency)}</strong>
        </div>
      </div>

      <div className="k-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" className="pp-btn-outline" onClick={onBackToOrder}>
          Back To Order
        </button>
        <button type="button" className="pp-btn-dark" onClick={onNewOrder}>
          New Order
        </button>
        {invoice.status === 'PAID' ? (
          <button type="button" className="pp-btn-red" onClick={() => onOpenPrint(invoice)}>
            Print Receipt
          </button>
        ) : (
          <>
            <button type="button" className="pp-btn-red" disabled={submitting} onClick={() => void finalize('PRINT')}>
              Print
            </button>
            <button type="button" className="pp-btn-red" disabled={submitting} onClick={() => void finalize('EBILL')}>
              EBill
            </button>
          </>
        )}
      </div>
    </div>
  );
}
