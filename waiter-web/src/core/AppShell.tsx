import React, { useState } from 'react';
import { Bell, LayoutGrid, Lock, LogOut, Search, UserCircle2, Wifi, WifiOff, X } from 'lucide-react';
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
  mobilePrimaryIds,
  mobileCenterItemId,
  topbarNotiCount,
  notificationsActive,
  onOpenNotifications,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search...',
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
  mobilePrimaryIds?: string[];
  mobileCenterItemId?: string;
  topbarNotiCount?: number;
  notificationsActive?: boolean;
  onOpenNotifications?: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  searchPlaceholder?: string;
  topbarExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { api, user, branches, activeBranchId, setActiveBranchId, nodeMode, setNodeMode, logout } = useAuth();
  const { pushToast } = useToast();
  const [pwOpen, setPwOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const primaryOrder = mobilePrimaryIds && mobilePrimaryIds.length > 0 ? mobilePrimaryIds : navItems.slice(0, 4).map((i) => i.id);
  const primarySet = new Set(primaryOrder);
  const primaryNavItems = primaryOrder
    .map((id) => navItems.find((i) => i.id === id))
    .filter((i): i is NavSectionItem => Boolean(i));
  const overflowNavItems = navItems.filter((i) => !primarySet.has(i.id));
  const overflowActive = overflowNavItems.some((i) => i.id === activeSection);
  const overflowBadgeCount = overflowNavItems.reduce((sum, i) => sum + (Number(i.badge) > 0 ? Number(i.badge) : 0), 0);
  const activeNavItem = navItems.find((i) => i.id === activeSection);

  const handleMobileSelect = (id: string) => {
    onSelectSection(id);
    setMoreOpen(false);
  };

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
            <div className="k-mobile-brand">
              <span className="k-mobile-brand-title">{brandTitle}</span>
              {activeNavItem && <span className="k-mobile-brand-page">{activeNavItem.label}</span>}
            </div>
            {showBranchSelector && branches.length > 0 && (
              <select
                className="k-select k-topbar-branch"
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
          {onSearchChange && (
            <div className="k-topbar-search">
              <Search size={15} />
              <input
                value={searchQuery ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="w-clear-btn"
                  aria-label="Clear search"
                  onClick={() => onSearchChange('')}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          <div className="k-topbar-right">
            {topbarExtra}
            {pendingOfflineCount > 0 && (
              <span className="k-badge k-badge-warning">
                <span className="k-hide-xs">Offline Queue: </span>{pendingOfflineCount} pending
              </span>
            )}
            {wsConnected !== undefined && (
              <span className={`k-badge ${wsConnected && nodeMode !== 'OFFLINE_SIM' ? 'k-badge-success' : 'k-badge-warning'}`}>
                {wsConnected && nodeMode !== 'OFFLINE_SIM' ? <Wifi size={13} /> : <WifiOff size={13} />}
                <span className="k-hide-xs">
                  {nodeMode === 'OFFLINE_SIM' ? 'Offline Mode' : wsConnected ? (nodeMode === 'EDGE' ? 'LAN Live' : 'Live Sync') : 'Polling / Reconnecting'}
                </span>
                <span className="k-show-xs">
                  {nodeMode === 'OFFLINE_SIM' ? 'Offline' : wsConnected ? 'Live' : 'Syncing'}
                </span>
              </span>
            )}
            {onOpenNotifications && (
              <button
                type="button"
                className={`k-topbar-noti-btn ${notificationsActive ? 'active' : ''}`}
                aria-label="Notifications"
                onClick={onOpenNotifications}
              >
                <Bell size={16} />
                {topbarNotiCount !== undefined && topbarNotiCount > 0 && (
                  <span className="k-topbar-noti-badge">
                    {topbarNotiCount > 99 ? '99+' : topbarNotiCount}
                  </span>
                )}
              </button>
            )}
            {user && (
              <button
                type="button"
                className="k-mobile-account-btn"
                aria-label="Open menu and account"
                onClick={() => setMoreOpen(true)}
              >
                <UserCircle2 size={18} />
              </button>
            )}
          </div>
        </header>
        <main className="k-content">{children}</main>
      </div>

      <nav className="k-bottom-nav" aria-label="Mobile Navigation">
        {primaryNavItems.map((item) => {
          const isActive = activeSection === item.id;
          const isCenter = mobileCenterItemId === item.id;
          const badgeNum = Number(item.badge);
          return (
            <button
              key={item.id}
              type="button"
              className={`k-bottom-nav-item ${isCenter ? 'k-bottom-nav-center' : ''} ${isActive ? 'active' : ''}`}
              onClick={() => handleMobileSelect(item.id)}
            >
              <span className="k-bottom-nav-icon">
                {item.icon}
                {item.badge !== undefined && badgeNum > 0 && (
                  <span className="k-bottom-nav-badge">{badgeNum > 99 ? '99+' : badgeNum}</span>
                )}
              </span>
              <span className="k-bottom-nav-label">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          className={`k-bottom-nav-item ${moreOpen || overflowActive ? 'active' : ''}`}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <span className="k-bottom-nav-icon">
            <LayoutGrid size={18} />
            {overflowBadgeCount > 0 && (
              <span className="k-bottom-nav-badge">{overflowBadgeCount > 99 ? '99+' : overflowBadgeCount}</span>
            )}
          </span>
          <span className="k-bottom-nav-label">More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="k-mobile-sheet-backdrop" onClick={() => setMoreOpen(false)}>
          <div className="k-mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="k-mobile-sheet-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{brandTitle}</div>
                <div className="k-muted">{user ? `${user.fullName} · ${user.activeRole.replace(/_/g, ' ')}` : brandSubtitle}</div>
              </div>
              <button type="button" className="k-btn k-btn-sm" aria-label="Close menu" onClick={() => setMoreOpen(false)}>
                <X size={16} />
              </button>
            </div>

            {showBranchSelector && branches.length > 0 && (
              <div className="k-field" style={{ marginBottom: 12 }}>
                <label className="k-label">Active Branch</label>
                <select
                  className="k-select"
                  aria-label="Mobile Active Branch"
                  value={activeBranchId}
                  onChange={(e) => setActiveBranchId(e.target.value)}
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="k-mobile-sheet-grid">
              {overflowNavItems.map((item) => {
                const isActive = activeSection === item.id;
                const badgeNum = Number(item.badge);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`k-mobile-sheet-item ${isActive ? 'active' : ''}`}
                    onClick={() => handleMobileSelect(item.id)}
                  >
                    <span className="k-row" style={{ gap: 8 }}>
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && badgeNum > 0 && (
                      <span className="k-badge k-badge-danger">{badgeNum}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {user && (
              <div className="k-row" style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  className="k-btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setMoreOpen(false);
                    setPwOpen(true);
                  }}
                >
                  <Lock size={14} /> Change Password
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-danger"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setMoreOpen(false);
                    void logout();
                  }}
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      )}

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

