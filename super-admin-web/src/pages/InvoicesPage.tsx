import { PageHeader, StatusBadge } from '../core/ui';
import { formatMoneyMinor } from '../core/permissions';
import type { PlatformInvoiceDto } from '../core/contracts';

export function InvoicesPage({ invoices }: { invoices: PlatformInvoiceDto[] }) {
  return (
    <>
      <PageHeader title="Platform Payments & Invoices" subtitle="Gateway references and settled platform billing records." />
      <div className="k-table-wrap">
        <table className="k-table">
          <thead><tr><th>Invoice #</th><th>Tenant</th><th>Amount</th><th>Gateway Ref</th><th>Status</th><th>Issued</th></tr></thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="k-mono">{inv.invoiceNumber}</td>
                <td>{inv.tenantName}</td>
                <td>{formatMoneyMinor(inv.amountMinor, inv.currency)}</td>
                <td className="k-mono">{inv.gatewayReference ?? '-'}</td>
                <td><StatusBadge status={inv.status} /></td>
                <td className="k-muted">{new Date(inv.issuedAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
