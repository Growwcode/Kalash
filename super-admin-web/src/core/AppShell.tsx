import React, { useState } from 'react';
import { Lock, LogOut, Wifi, WifiOff } from 'lucide-react';
import { type NodeTargetMode, useAuth } from './AuthContext';
import { Modal, useToast } from './components';

export interface NavSectionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export function AppShell({
  brandTitle,
  brandSubtitle,
  navItems,
  activeSection,
  onSelectSection,
  wsConnected,
  pendingOfflineCount = 0,
  showBranchSelector = true,
  showNodeSwitcher = false,
  topbarExtra,
  children,
}: {
  brandTitle: string;
  brandSubtitle: string;
  navItems: NavSectionItem[];
  activeSection: string;
  onSelectSection: (id: string) => void;
  wsConnected?: boolean;
  pendingOfflineCount?: number;
  showBranchSelector?: boolean;
  showNodeSwitcher?: boolean;
  topbarExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { api, user, branches, activeBranchId, setActiveBranchId, nodeMode, setNodeMode, logout } = useAuth();
  const { pushToast } = useToast();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword.trim().length < 6) {
      pushToast('New password must be at least 6 characters', 'error');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      pushToast('New passwords do not match', 'error');
      return;
    }
    setPwSaving(true);
    try {
      await api.post('/api/v1/auth/change-password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      pushToast('Password changed successfully', 'success');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwOpen(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to change password', 'error');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="k-shell">
      <aside className="k-sidebar">
        <div className="k-sidebar-brand">
          <div className="k-brand-title">{brandTitle}</div>
          <div className="k-brand-sub">{brandSubtitle}</div>
        </div>
        <nav className="k-nav" aria-label={brandTitle}>
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`k-nav-item ${activeSection === item.id ? 'active' : ''}`}
              onClick={() => onSelectSection(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && Number(item.badge) > 0 && (
                <span className="k-nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>
        {user && (
          <div style={{ padding: '14px 14px', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: 12 }}>
            <div style={{ fontWeight: 600, color: '#fff' }}>{user.fullName}</div>
            <div style={{ color: '#9ca3af', marginTop: 2 }}>{user.activeRole.replace(/_/g, ' ')}</div>
            <button
              type="button"
              onClick={() => setPwOpen(true)}
              className="k-btn k-btn-sm"
              style={{ marginTop: 10, width: '100%', background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.16)' }}
            >
              <Lock size={14} /> Change Password
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="k-btn k-btn-sm"
              style={{ marginTop: 6, width: '100%', background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.16)' }}
            >
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        )}
      </aside>

      <div className="k-main">
        <header className="k-topbar">
          <div className="k-topbar-left">
            {showBranchSelector && branches.length > 0 && (
              <select
                className="k-select"
                style={{ width: 'auto', minWidth: 210 }}
                aria-label="Active Branch"
                value={activeBranchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}
            {showNodeSwitcher && (
              <select
                className="k-select"
                style={{ width: 'auto' }}
                aria-label="Connectivity Target"
                value={nodeMode}
                onChange={(e) => setNodeMode(e.target.value as NodeTargetMode)}
              >
                <option value="CLOUD">Cloud API (:8080)</option>
                <option value="EDGE">Branch Edge LAN (:8081)</option>
                <option value="OFFLINE_SIM">Simulated Offline</option>
              </select>
            )}
          </div>
          <div className="k-topbar-right">
            {topbarExtra}
            {pendingOfflineCount > 0 && (
              <span className="k-badge k-badge-warning">
                Offline Queue: {pendingOfflineCount} pending
              </span>
            )}
            {wsConnected !== undefined && (
              <span className={`k-badge ${wsConnected && nodeMode !== 'OFFLINE_SIM' ? 'k-badge-success' : 'k-badge-warning'}`}>
                {wsConnected && nodeMode !== 'OFFLINE_SIM' ? <Wifi size={13} /> : <WifiOff size={13} />}
                {nodeMode === 'OFFLINE_SIM' ? 'Offline Mode' : wsConnected ? (nodeMode === 'EDGE' ? 'LAN Live' : 'Live Sync') : 'Polling / Reconnecting'}
              </span>
            )}
          </div>
        </header>
        <main className="k-content">{children}</main>
      </div>

      <Modal open={pwOpen} title="Change Account Password" onClose={() => setPwOpen(false)}>
        <form onSubmit={handleChangePassword}>
          <div className="k-field">
            <label className="k-label">Current Password</label>
            <input
              className="k-input"
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">New Password (min 6 chars)</label>
            <input
              className="k-input"
              type="password"
              required
              minLength={6}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
            />
          </div>
          <div className="k-field">
            <label className="k-label">Confirm New Password</label>
            <input
              className="k-input"
              type="password"
              required
              minLength={6}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
            />
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="k-btn" onClick={() => setPwOpen(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={pwSaving}>
              {pwSaving ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

