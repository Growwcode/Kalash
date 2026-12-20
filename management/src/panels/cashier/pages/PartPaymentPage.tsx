import { EmptyState } from '../../../core/ui';
import type { InvoiceDto } from '../../../core/contracts';
import { PartPaymentScreen, type SplitTenderLine } from '../PartPaymentScreen';

export type { SplitTenderLine };

export function PartPaymentPage({
  invoice,
  onBackToOrder,
  onNewOrder,
  onOpenPrint,
  onSubmitSplit,
}: {
  invoice: InvoiceDto | null;
  onBackToOrder: () => void;
  onNewOrder: () => void;
  onOpenPrint: (invoice: InvoiceDto) => void;
  onSubmitSplit: (tenders: SplitTenderLine[], postAction: 'SAVE' | 'PRINT' | 'EBILL' | 'NEW_ORDER') => Promise<void>;
}) {
  if (!invoice) {
    return (
      <div style={{ padding: 20 }}>
        <EmptyState
          title="No invoice selected for split payment"
          description="Select an open bill from Active Orders or Invoices & Refunds."
          action={
            <button type="button" className="pp-btn-red" onClick={onBackToOrder}>
              Back to Tables
            </button>
          }
        />
      </div>
    );
  }

  return (
    <PartPaymentScreen
      invoice={invoice}
      onBackToOrder={onBackToOrder}
      onNewOrder={onNewOrder}
      onOpenPrint={onOpenPrint}
      onSubmitSplit={onSubmitSplit}
    />
  );
}
