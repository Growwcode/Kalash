import React, { useMemo, useState } from 'react';
import { Lock, LogOut, Menu, Wifi, WifiOff, X } from 'lucide-react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import { type NodeTargetMode, useAuth } from './AuthContext';
import { Modal, useToast } from './components';

export interface NavSectionItem {
  id: string;
  label: string;
  group?: string;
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { scrollYProgress } = useScroll();
  const scrollScaleX = useSpring(scrollYProgress, { stiffness: 280, damping: 32, restDelta: 0.001 });

  const groupedNav = useMemo(() => {
    const groups: { title?: string; items: NavSectionItem[] }[] = [];
    for (const item of navItems) {
      const last = groups[groups.length - 1];
      if (!last || last.title !== item.group) {
        groups.push({ title: item.group, items: [item] });
      } else {
        last.items.push(item);
      }
    }
    return groups;
  }, [navItems]);

  const activeNav = navItems.find((n) => n.id === activeSection);

  const handleSelect = (id: string) => {
    onSelectSection(id);
    setMobileMenuOpen(false);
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

  const renderNavBody = (pillId: string) => (
    <>
      <div className="k-sidebar-brand k-between">
        <div>
          <div className="k-brand-title">{brandTitle}</div>
          <div className="k-brand-sub">{brandSubtitle}</div>
        </div>
        <button
          type="button"
          className="k-btn k-btn-sm k-mobile-close"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
        >
          <X size={16} />
        </button>
      </div>
      <nav className="k-nav" aria-label={brandTitle}>
        {groupedNav.map((grp, gIdx) => (
          <div key={grp.title ?? `g-${gIdx}`} className="k-nav-group">
            {grp.title && <div className="k-nav-group-label">{grp.title}</div>}
            {grp.items.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  className={`k-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelect(item.id)}
                  whileTap={{ scale: 0.98 }}
                >
                  {isActive && (
                    <motion.span
                      layoutId={pillId}
                      className="k-nav-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    />
                  )}
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && Number(item.badge) > 0 && (
                    <span className="k-nav-badge">{item.badge}</span>
                  )}
                </motion.button>
              );
            })}
          </div>
        ))}
      </nav>
      {user && (
        <div className="k-sidebar-user">
          <div style={{ fontWeight: 600 }}>{user.fullName}</div>
          <div className="k-muted" style={{ marginTop: 2 }}>{user.activeRole.replace(/_/g, ' ')}</div>
          <div className="k-row" style={{ gap: 6, marginTop: 10 }}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setPwOpen(true);
              }}
              className="k-btn k-btn-sm"
              style={{ flex: 1 }}
            >
              <Lock size={13} /> Password
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="k-btn k-btn-sm"
              style={{ flex: 1 }}
            >
              <LogOut size={13} /> Sign Out
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="k-shell">
      <motion.div className="k-scroll-progress" style={{ scaleX: scrollScaleX }} aria-hidden="true" />

      <aside className="k-sidebar k-desktop-sidebar">{renderNavBody('k-nav-active-pill')}</aside>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            className="k-drawer-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.aside
              className="k-sidebar k-mobile-drawer"
              onClick={(e) => e.stopPropagation()}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 340 }}
            >
              {renderNavBody('k-nav-mobile-pill')}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="k-main">
        <header className="k-topbar">
          <div className="k-topbar-left">
            <button
              type="button"
              className="k-btn k-btn-sm k-mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
              <span>{activeNav?.label ?? 'Menu'}</span>
            </button>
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
                {nodeMode === 'OFFLINE_SIM' ? 'Offline Mode' : wsConnected ? (nodeMode === 'EDGE' ? 'LAN Live' : 'Live Sync') : 'Polling'}
              </span>
            )}
          </div>
        </header>

        <AnimatePresence mode="wait">
          <motion.main
            key={activeSection}
            className="k-content"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.main>
        </AnimatePresence>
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
