import React, { useState } from 'react';
import { PageHeader, StatusBadge } from '../core/ui';
import type { KalasApiClient } from '../core/api';
import type { AnnouncementDto } from '../core/contracts';

export function AnnouncementsPage({
  api,
  announcements,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  announcements: AnnouncementDto[];
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [newAnn, setNewAnn] = useState({ title: '', message: '', severity: 'INFO', targetAudience: 'ALL_TENANTS' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/v1/platform/announcements', newAnn);
      pushToast('Announcement published', 'success');
      setNewAnn({ title: '', message: '', severity: 'INFO', targetAudience: 'ALL_TENANTS' });
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to publish announcement', 'error');
    }
  };

  return (
    <>
      <PageHeader title="Platform Announcements" subtitle="Broadcast operational, tax, or release notices to tenant admins." />
      <div className="k-grid k-grid-2">
        <form className="k-card" onSubmit={handleSubmit}>
          <h3 className="k-card-title">Publish Announcement</h3>
          <div className="k-field"><label className="k-label">Title</label><input className="k-input" required value={newAnn.title} onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })} /></div>
          <div className="k-field"><label className="k-label">Message</label><textarea className="k-textarea" required rows={3} value={newAnn.message} onChange={(e) => setNewAnn({ ...newAnn, message: e.target.value })} /></div>
          <div className="k-field">
            <label className="k-label">Severity</label>
            <select className="k-select" value={newAnn.severity} onChange={(e) => setNewAnn({ ...newAnn, severity: e.target.value })}>
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>
          <button type="submit" className="k-btn k-btn-primary">Publish</button>
        </form>
        <div className="k-card">
          <h3 className="k-card-title">Published Notices</h3>
          {announcements.map((a) => (
            <div key={a.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="k-between"><strong>{a.title}</strong><StatusBadge status={a.severity} /></div>
              <p className="k-muted" style={{ margin: '6px 0 0' }}>{a.message}</p>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
