import React, { useEffect, useState } from 'react';
import { PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { SupportTicketDto, TenantDto } from '../core/contracts';

export function SupportTicketsPage({
  api,
  tickets,
  tenants,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  tickets: SupportTicketDto[];
  tenants: TenantDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [newTicket, setNewTicket] = useState({ tenantId: '', subject: '', description: '', priority: 'MEDIUM' });

  useEffect(() => {
    if (!newTicket.tenantId && tenants.length > 0) {
      setNewTicket((prev) => ({ ...prev, tenantId: tenants[0].id }));
    }
  }, [tenants, newTicket.tenantId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/v1/platform/support-tickets', newTicket);
      pushToast('Support ticket created', 'success');
      setNewTicket({ ...newTicket, subject: '', description: '' });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to create ticket', 'error');
    }
  };

  return (
    <>
      <PageHeader title="Support Tickets" subtitle="Consent-based tenant support access requires explicit authorization and expiry." />
      <div className="k-grid k-grid-2" style={{ marginBottom: 16 }}>
        <form className="k-card" onSubmit={handleSubmit}>
          <h3 className="k-card-title">Create Support Ticket</h3>
          <div className="k-field">
            <label className="k-label">Tenant</label>
            <select className="k-select" value={newTicket.tenantId} onChange={(e) => setNewTicket({ ...newTicket, tenantId: e.target.value })}>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <div className="k-field">
            <label className="k-label">Subject</label>
            <input className="k-input" required value={newTicket.subject} onChange={(e) => setNewTicket({ ...newTicket, subject: e.target.value })} />
          </div>
          <div className="k-field">
            <label className="k-label">Description</label>
            <textarea className="k-textarea" rows={2} value={newTicket.description} onChange={(e) => setNewTicket({ ...newTicket, description: e.target.value })} />
          </div>
          <button type="submit" className="k-btn k-btn-primary">Create Ticket</button>
        </form>
        <div className="k-card">
          <h3 className="k-card-title">Active Queue</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {tickets.map((tk) => (
              <div key={tk.id} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 8 }}>
                <div className="k-between">
                  <strong>{tk.subject}</strong>
                  <StatusBadge status={tk.status} />
                </div>
                <div className="k-muted" style={{ marginTop: 4 }}>{tk.tenantName} · Priority {tk.priority} · Consent: {tk.supportConsentGranted ? 'Granted (2h)' : 'Not granted'}</div>
                <div className="k-row" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={async () => {
                      await api.patch(`/api/v1/platform/support-tickets/${tk.id}`, { status: 'RESOLVED', grantConsent: false });
                      await onReload();
                    }}
                  >
                    Mark Resolved
                  </button>
                  <button
                    type="button"
                    className="k-btn k-btn-sm"
                    onClick={async () => {
                      await api.patch(`/api/v1/platform/support-tickets/${tk.id}`, { grantConsent: !tk.supportConsentGranted });
                      await onReload();
                    }}
                  >
                    {tk.supportConsentGranted ? 'Revoke Consent' : 'Log Support Consent'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
