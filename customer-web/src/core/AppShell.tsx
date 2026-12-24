import React from 'react';
import { LogOut, Wifi, WifiOff } from 'lucide-react';
import { type NodeTargetMode, useAuth } from './AuthContext';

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
  const { user, branches, activeBranchId, setActiveBranchId, nodeMode, setNodeMode, logout } = useAuth();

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
              onClick={() => void logout()}
              className="k-btn k-btn-sm"
              style={{ marginTop: 10, width: '100%', background: 'rgba(255,255,255,0.08)', color: '#fff', borderColor: 'rgba(255,255,255,0.16)' }}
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
    </div>
  );
}

