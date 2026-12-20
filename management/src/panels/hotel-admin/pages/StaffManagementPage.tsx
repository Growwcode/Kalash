import React, { useMemo, useState } from 'react';
import { BriefcaseBusiness, Calculator, Clock, Copy, Download, Eye, EyeOff, Flame, Plus, RefreshCw, Search, Shield, UtensilsCrossed } from 'lucide-react';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatCard, StatusBadge } from '../../../core/ui';
import { StaffDutyFloor3DScene } from '../components/Enterprise3DScenes';
import type { KalasApiClient } from '../../../core/api';
import { formatMoneyMinor } from '../../../core/permissions';
import type { BranchDto, HotelSettingsDto, StaffMemberDto, StaffShiftLogDto } from '../../../core/contracts';

const ROLE_OPTIONS = [
  { value: 'CASHIER', label: 'Cashier (POS Billing)', panelPath: '/cashier', defaultDisc: 10, defaultRefund: 0 },
  { value: 'HOTEL_MANAGER', label: 'Branch Manager', panelPath: '/manager', defaultDisc: 20, defaultRefund: 500 },
  { value: 'WAITER', label: 'Waiter (Table Service)', panelPath: 'Waiter App', defaultDisc: 0, defaultRefund: 0 },
  { value: 'KITCHEN_STAFF', label: 'Kitchen Panel (KDS)', panelPath: '/kitchen', defaultDisc: 0, defaultRefund: 0 },
  { value: 'HOTEL_ADMIN', label: 'Hotel Admin (Co-Owner)', panelPath: '/hotel-admin', defaultDisc: 100, defaultRefund: 10000 },
];

const PANEL_ACCESS_CARDS = [
  { role: 'HOTEL_MANAGER', title: 'Managers', subtitle: 'Multiple branch managers', path: '/manager', btnLabel: 'Add Manager', icon: BriefcaseBusiness, tone: 'info' as const },
  { role: 'CASHIER', title: 'Cashiers (POS)', subtitle: 'Multiple billing counters', path: '/cashier', btnLabel: 'Add Cashier', icon: Calculator, tone: 'warning' as const },
  { role: 'WAITER', title: 'Waiters', subtitle: 'Multiple waiter devices', path: 'Waiter App', btnLabel: 'Add Waiter', icon: UtensilsCrossed, tone: 'success' as const },
  { role: 'KITCHEN_STAFF', title: 'Kitchen Panels', subtitle: 'Multiple KDS screens', path: '/kitchen', btnLabel: 'Add Kitchen', icon: Flame, tone: 'danger' as const },
];

function generateStaffPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export function StaffManagementPage({
  api,
  staff,
  staffShifts = [],
  branches,
  activeBranchId,
  settings,
  onReload,
  pushToast,
}: {
  api: KalasApiClient;
  staff: StaffMemberDto[];
  staffShifts?: StaffShiftLogDto[];
  branches: BranchDto[];
  activeBranchId: string;
  settings: HotelSettingsDto | null;
  onReload: () => Promise<void>;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [staffTab, setStaffTab] = useState<'roster' | 'attendance'>('roster');
  const [shiftPreset, setShiftPreset] = useState<'MORNING' | 'EVENING' | 'FULL_DAY'>('FULL_DAY');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [staffModal, setStaffModal] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [createdLogin, setCreatedLogin] = useState<{
    fullName: string;
    roleLabel: string;
    panelPath: string;
    email: string;
    password: string;
    branchNames: string;
  } | null>(null);
  const [newStaff, setNewStaff] = useState<{
    fullName: string;
    email: string;
    phone: string;
    role: string;
    password: string;
    branchIds: string[];
    maxDiscountPercent: number;
    maxRefundRupees: number;
  }>({
    fullName: '',
    email: '',
    phone: '',
    role: 'CASHIER',
    password: '',
    branchIds: [],
    maxDiscountPercent: 10,
    maxRefundRupees: 0,
  });

  const [editingStaff, setEditingStaff] = useState<StaffMemberDto | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editStaffForm, setEditStaffForm] = useState<{
    role: string;
    maxDiscountPercent: number;
    maxRefundRupees: number;
    branchIds: string[];
    resetPassword: string;
  }>({ role: 'CASHIER', maxDiscountPercent: 10, maxRefundRupees: 0, branchIds: [], resetPassword: '' });

  const [confirmToggleTarget, setConfirmToggleTarget] = useState<StaffMemberDto | null>(null);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [dutyBusyId, setDutyBusyId] = useState<string | null>(null);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((s) => {
      if (roleFilter !== 'ALL' && s.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q)
      );
    });
  }, [staff, search, roleFilter, statusFilter]);

  const activeCount = useMemo(() => staff.filter((s) => s.status === 'ACTIVE').length, [staff]);
  const onDutyCount = useMemo(() => staff.filter((s) => s.onDuty && s.status === 'ACTIVE').length, [staff]);

  const activeCountByRole = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of staff) {
      if (s.status === 'ACTIVE') {
        map.set(s.role, (map.get(s.role) ?? 0) + 1);
      }
    }
    return map;
  }, [staff]);

  const openCreateModalForRole = (role: string) => {
    const meta = ROLE_OPTIONS.find((r) => r.value === role) ?? ROLE_OPTIONS[0];
    setShowNewPass(false);
    setNewStaff({
      fullName: '',
      email: '',
      phone: '',
      role: meta.value,
      password: '',
      branchIds: activeBranchId ? [activeBranchId] : (branches[0] ? [branches[0].id] : []),
      maxDiscountPercent: meta.defaultDisc,
      maxRefundRupees: meta.defaultRefund,
    });
    setStaffModal(true);
  };

  const openEditStaff = (s: StaffMemberDto) => {
    setEditingStaff(s);
    setEditStaffForm({
      role: s.role,
      maxDiscountPercent: s.maxDiscountPercent ?? 0,
      maxRefundRupees: (s.maxRefundMinor ?? 0) / 100,
      branchIds: s.branchIds ?? [],
      resetPassword: '',
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawPassword = newStaff.password.trim();
    if (rawPassword.length < 6) {
      pushToast('Password is required and must be at least 6 characters', 'error');
      return;
    }
    const targetBranches = newStaff.branchIds.length > 0
      ? newStaff.branchIds
      : (activeBranchId ? [activeBranchId] : []);
    if (targetBranches.length === 0) {
      pushToast('Please select at least one branch for this login', 'error');
      return;
    }
    setSavingNew(true);
    try {
      await api.post('/api/v1/staff/invitations', {
        fullName: newStaff.fullName.trim(),
        email: newStaff.email.trim().toLowerCase(),
        phone: newStaff.phone.trim(),
        role: newStaff.role,
        password: rawPassword,
        branchIds: targetBranches,
        maxDiscountPercent: Math.max(0, Number(newStaff.maxDiscountPercent) || 0),
        maxRefundMinor: Math.max(0, Math.round((Number(newStaff.maxRefundRupees) || 0) * 100)),
      });
      const roleMeta = ROLE_OPTIONS.find((r) => r.value === newStaff.role);
      const branchNames = targetBranches
        .map((bid) => branches.find((b) => b.id === bid)?.name ?? bid)
        .join(', ');
      setCreatedLogin({
        fullName: newStaff.fullName.trim(),
        roleLabel: roleMeta?.label ?? newStaff.role.replace(/_/g, ' '),
        panelPath: roleMeta?.panelPath ?? '/',
        email: newStaff.email.trim().toLowerCase(),
        password: rawPassword,
        branchNames,
      });
      pushToast(`${roleMeta?.label ?? newStaff.role.replace(/_/g, ' ')} login created`, 'success');
      setStaffModal(false);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to create employee account', 'error');
    } finally {
      setSavingNew(false);
    }
  };

  const toggleDuty = async (s: StaffMemberDto) => {
    setDutyBusyId(s.id);
    try {
      await api.patch(`/api/v1/staff/${s.id}/duty`, { onDuty: !s.onDuty });
      pushToast(`${s.fullName} marked ${!s.onDuty ? 'On Duty' : 'Off Duty'}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update duty status', 'error');
    } finally {
      setDutyBusyId(null);
    }
  };

  const handleClockShift = async (s: StaffMemberDto, action: 'CLOCK_IN' | 'CLOCK_OUT') => {
    setDutyBusyId(s.id);
    const schedule =
      shiftPreset === 'MORNING'
        ? { start: '07:00', end: '15:00' }
        : shiftPreset === 'EVENING'
          ? { start: '15:00', end: '23:30' }
          : { start: '09:00', end: '21:00' };
    try {
      await api.post(`/api/v1/staff/${s.id}/clock`, {
        action,
        branchId: activeBranchId,
        shiftLabel: shiftPreset,
        scheduledStart: schedule.start,
        scheduledEnd: schedule.end,
      });
      pushToast(`${s.fullName} ${action === 'CLOCK_IN' ? 'Clocked In' : 'Clocked Out'}`, 'success');
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to record shift attendance', 'error');
    } finally {
      setDutyBusyId(null);
    }
  };

  const workedHoursByMember = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of staffShifts) {
      map.set(log.membershipId, (map.get(log.membershipId) ?? 0) + (log.durationMinutes || 0));
    }
    return map;
  }, [staffShifts]);

  const exportAttendanceCsv = () => {
    const headers = ['StaffName,Role,ShiftLabel,ScheduledStart,ScheduledEnd,ClockIn,ClockOut,Minutes,Status'];
    const rows = staffShifts.map((l) =>
      [
        `"${l.staffName.replace(/"/g, '""')}"`,
        l.staffRole,
        l.shiftLabel,
        l.scheduledStart,
        l.scheduledEnd,
        l.clockInAt,
        l.clockOutAt ?? '',
        l.durationMinutes,
        l.status,
      ].join(',')
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kalas-attendance-${activeBranchId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const confirmDeactivateOrReactivate = async () => {
    if (!confirmToggleTarget) return;
    setTogglingStatus(true);
    const nextStatus = confirmToggleTarget.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE';
    try {
      await api.patch(`/api/v1/staff/${confirmToggleTarget.id}`, { status: nextStatus });
      pushToast(
        nextStatus === 'DEACTIVATED'
          ? `${confirmToggleTarget.fullName} deactivated & sessions revoked`
          : `${confirmToggleTarget.fullName} reactivated`,
        'success'
      );
      setConfirmToggleTarget(null);
      await onReload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update staff status', 'error');
    } finally {
      setTogglingStatus(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Staff, Panel Logins & Shift Duty"
        subtitle="Create multiple Manager, Cashier, Waiter & Kitchen Panel logins. No panel can be accessed unless you create an active account here."
        actions={
          <button
            type="button"
            className="k-btn k-btn-primary"
            onClick={() => openCreateModalForRole('CASHIER')}
          >
            <Plus size={15} /> Create Panel / Staff Login
          </button>
        }
      />

      <div className="k-grid k-grid-4" style={{ marginBottom: 14 }}>
        {PANEL_ACCESS_CARDS.map((card) => {
          const Icon = card.icon;
          const count = activeCountByRole.get(card.role) ?? 0;
          return (
            <div key={card.role} className="k-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="k-between" style={{ gap: 8 }}>
                <div className="k-row" style={{ gap: 8 }}>
                  <Icon size={17} />
                  <strong style={{ fontSize: 14 }}>{card.title}</strong>
                </div>
                <span className="k-badge k-badge-info">{count} active</span>
              </div>
              <div className="k-muted" style={{ fontSize: 12 }}>
                {card.subtitle} · <span className="k-mono">{card.path}</span>
              </div>
              <button
                type="button"
                className="k-btn k-btn-sm k-btn-primary"
                style={{ width: '100%' }}
                onClick={() => openCreateModalForRole(card.role)}
              >
                <Plus size={13} /> {card.btnLabel}
              </button>
            </div>
          );
        })}
      </div>

      <div className="k-grid k-grid-3" style={{ marginBottom: 16 }}>
        <StatCard label="Total Team Members" value={staff.length} hint="Across selected scope" />
        <StatCard label="Active Logins" value={activeCount} tone="success" hint={`${staff.length - activeCount} deactivated`} />
        <StatCard label="Currently On Duty" value={onDutyCount} tone="info" hint="Active shift roster" />
      </div>

      <StaffDutyFloor3DScene
        staff={staff}
        branches={branches}
        dutyBusyId={dutyBusyId}
        onToggleDuty={(m) => void toggleDuty(m)}
        onEditStaff={openEditStaff}
      />

      <div className="k-card" style={{ marginBottom: 14 }}>
        <div className="k-between" style={{ gap: 10, marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
          <div className="k-tabs">
            <button type="button" className={`k-tab ${staffTab === 'roster' ? 'active' : ''}`} onClick={() => setStaffTab('roster')}>
              Team &amp; Permissions ({staff.length})
            </button>
            <button type="button" className={`k-tab ${staffTab === 'attendance' ? 'active' : ''}`} onClick={() => setStaffTab('attendance')}>
              Shift Attendance &amp; Hours ({staffShifts.length})
            </button>
          </div>
          <div className="k-row" style={{ gap: 8 }}>
            <label className="k-muted" style={{ fontSize: 12 }}>Default Shift:</label>
            <select
              className="k-select"
              style={{ width: 'auto', minWidth: 135 }}
              value={shiftPreset}
              onChange={(e) => setShiftPreset(e.target.value as 'MORNING' | 'EVENING' | 'FULL_DAY')}
            >
              <option value="MORNING">Morning (7–3)</option>
              <option value="EVENING">Evening (3–11:30)</option>
              <option value="FULL_DAY">Full Day (9–9)</option>
            </select>
            {staffTab === 'attendance' && (
              <button type="button" className="k-btn k-btn-sm" onClick={exportAttendanceCsv} disabled={staffShifts.length === 0}>
                <Download size={13} /> Export Attendance CSV
              </button>
            )}
          </div>
        </div>
        {staffTab === 'roster' && (
        <div className="k-between" style={{ gap: 10 }}>
          <div className="k-row" style={{ flex: 1, gap: 8 }}>
            <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }} />
              <input
                className="k-input"
                style={{ paddingLeft: 32 }}
                placeholder="Search name, email, phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="k-select"
              style={{ width: 'auto', minWidth: 160 }}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="ALL">All Roles</option>
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.value.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <select
              className="k-select"
              style={{ width: 'auto', minWidth: 140 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active</option>
              <option value="DEACTIVATED">Deactivated</option>
            </select>
          </div>
          <span className="k-muted">{filteredStaff.length} shown</span>
        </div>
        )}
      </div>

      {staffTab === 'attendance' ? (
        staffShifts.length === 0 ? (
          <EmptyState
            title="No shift clock-ins recorded yet"
            description="Click 'Clock In' on any employee in the Team tab to track worked hours for payroll."
          />
        ) : (
          <div className="k-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Shift Window</th>
                  <th>Clock In</th>
                  <th>Clock Out</th>
                  <th>Worked</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {staffShifts.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <strong>{log.staffName}</strong>
                      <div className="k-muted">{log.staffRole.replace(/_/g, ' ')}</div>
                    </td>
                    <td>{log.shiftLabel} ({log.scheduledStart}–{log.scheduledEnd})</td>
                    <td className="k-muted">{new Date(log.clockInAt).toLocaleString()}</td>
                    <td className="k-muted">{log.clockOutAt ? new Date(log.clockOutAt).toLocaleString() : 'Still Active'}</td>
                    <td><strong>{log.durationMinutes > 0 ? `${Math.floor(log.durationMinutes / 60)}h ${log.durationMinutes % 60}m` : '-'}</strong></td>
                    <td><StatusBadge status={log.status === 'CLOCKED_IN' ? 'ACTIVE' : 'PAID'} label={log.status.replace(/_/g, ' ')} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredStaff.length === 0 ? (
        <EmptyState
          title="No matching staff members"
          description="Try clearing your search or invite a Cashier, Waiter, Chef, or Branch Manager."
        />
      ) : (
        <div className="k-table-wrap">
          <table className="k-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Role</th>
                <th>Branches</th>
                <th>Approval Limits</th>
                <th>Shift Duty</th>
                <th>Access</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((s) => (
                <tr key={s.id}>
                  <td>
                    <strong>{s.fullName}</strong>
                    <div className="k-muted">{s.email}{s.phone ? ` · ${s.phone}` : ''}</div>
                  </td>
                  <td><span className="k-badge k-badge-info">{s.role.replace(/_/g, ' ')}</span></td>
                  <td>
                    {s.branchIds && s.branchIds.length > 0
                      ? s.branchIds.map((bid) => branches.find((b) => b.id === bid)?.code ?? bid).join(', ')
                      : 'All'}
                  </td>
                  <td style={{ fontSize: 12.5 }}>
                    <div>Disc ≤ <strong>{s.maxDiscountPercent ?? 0}%</strong></div>
                    <div className="k-muted">Refund ≤ {formatMoneyMinor(s.maxRefundMinor ?? 0)}</div>
                  </td>
                  <td>
                    <div className="k-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className={`k-btn k-btn-sm ${s.onDuty ? 'k-btn-success' : ''}`}
                        disabled={dutyBusyId === s.id || s.status !== 'ACTIVE'}
                        onClick={() => void handleClockShift(s, s.onDuty ? 'CLOCK_OUT' : 'CLOCK_IN')}
                        title="Record Clock In / Clock Out in Attendance ledger"
                      >
                        <Clock size={13} />
                        {s.onDuty ? 'Clock Out' : 'Clock In'}
                      </button>
                      {(workedHoursByMember.get(s.id) ?? 0) > 0 && (
                        <span className="k-muted" style={{ fontSize: 11 }}>
                          {Math.floor((workedHoursByMember.get(s.id) ?? 0) / 60)}h {(workedHoursByMember.get(s.id) ?? 0) % 60}m
                        </span>
                      )}
                    </div>
                  </td>
                  <td><StatusBadge status={s.status} /></td>
                  <td>
                    <div className="k-row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="k-btn k-btn-sm"
                        onClick={() => openEditStaff(s)}
                      >
                        <Shield size={13} /> Edit / Password
                      </button>
                      <button
                        type="button"
                        className={`k-btn k-btn-sm ${s.status === 'ACTIVE' ? 'k-btn-danger' : 'k-btn-success'}`}
                        onClick={() => setConfirmToggleTarget(s)}
                      >
                        {s.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={staffModal} title={`Create ${ROLE_OPTIONS.find((r) => r.value === newStaff.role)?.label ?? 'Panel'} Login`} onClose={() => setStaffModal(false)}>
        <form onSubmit={handleCreate}>
          <div className="k-banner k-banner-info" style={{ marginBottom: 12, fontSize: 12.5 }}>
            You can create multiple accounts for each panel (e.g. Cashier 1, Cashier 2, Tandoor Kitchen, Main Kitchen). Without an account created here, login is blocked.
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Name / Panel Label *</label>
              <input className="k-input" required placeholder="e.g. Cashier Counter 1 / Main Kitchen" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">Phone (optional)</label>
              <input className="k-input" placeholder="+91..." value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} />
            </div>
          </div>
          <div className="k-grid k-grid-2">
            <div className="k-field">
              <label className="k-label">Login Email *</label>
              <input className="k-input" type="email" required placeholder="cashier1@yourhotel.com" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} />
            </div>
            <div className="k-field">
              <label className="k-label">Password (min 6 chars) *</label>
              <div className="k-row" style={{ gap: 6 }}>
                <input
                  className="k-input"
                  type={showNewPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Set strong password"
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                />
                <button
                  type="button"
                  className="k-btn k-btn-sm"
                  title={showNewPass ? 'Hide password' : 'Show password'}
                  onClick={() => setShowNewPass((v) => !v)}
                >
                  {showNewPass ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button
                  type="button"
                  className="k-btn k-btn-sm"
                  title="Generate random password"
                  onClick={() => {
                    setNewStaff({ ...newStaff, password: generateStaffPassword() });
                    setShowNewPass(true);
                  }}
                >
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>
          </div>
          <div className="k-grid k-grid-3">
            <div className="k-field">
              <label className="k-label">Panel / Role *</label>
              <select
                className="k-select"
                value={newStaff.role}
                onChange={(e) => {
                  const nextRole = e.target.value;
                  const meta = ROLE_OPTIONS.find((r) => r.value === nextRole);
                  setNewStaff({
                    ...newStaff,
                    role: nextRole,
                    maxDiscountPercent: meta?.defaultDisc ?? newStaff.maxDiscountPercent,
                    maxRefundRupees: meta?.defaultRefund ?? newStaff.maxRefundRupees,
                  });
                }}
              >
                {ROLE_OPTIONS.filter((r) => r.value !== 'HOTEL_ADMIN').map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div className="k-field">
              <label className="k-label">Max Discount (%)</label>
              <input className="k-input" type="number" min={0} max={100} value={newStaff.maxDiscountPercent} onChange={(e) => setNewStaff({ ...newStaff, maxDiscountPercent: Number(e.target.value) })} />
            </div>
            <div className="k-field">
              <label className="k-label">Max Refund (₹)</label>
              <input className="k-input" type="number" min={0} step="10" value={newStaff.maxRefundRupees} onChange={(e) => setNewStaff({ ...newStaff, maxRefundRupees: Number(e.target.value) })} />
            </div>
          </div>
          <div className="k-field">
            <label className="k-label">Allowed Branches ({settings?.businessName ?? 'this hotel'}) *</label>
            <div className="k-row" style={{ gap: 12, flexWrap: 'wrap' }}>
              {branches.map((b) => {
                const checked = newStaff.branchIds.includes(b.id);
                return (
                  <label key={b.id} className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...newStaff.branchIds, b.id]
                          : newStaff.branchIds.filter((id) => id !== b.id);
                        setNewStaff({ ...newStaff, branchIds: next });
                      }}
                    />
                    {b.name} ({b.code})
                  </label>
                );
              })}
            </div>
          </div>
          <div className="k-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="k-btn" onClick={() => setStaffModal(false)}>Cancel</button>
            <button type="submit" className="k-btn k-btn-primary" disabled={savingNew}>
              {savingNew ? 'Creating...' : 'Create Login Account'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editingStaff)} title={`Manage ${editingStaff?.fullName ?? 'Staff'}`} onClose={() => setEditingStaff(null)}>
        {editingStaff && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSavingEdit(true);
                try {
                  await api.patch(`/api/v1/staff/${editingStaff.id}`, {
                    role: editStaffForm.role,
                    maxDiscountPercent: Math.max(0, Number(editStaffForm.maxDiscountPercent) || 0),
                    maxRefundMinor: Math.max(0, Math.round((Number(editStaffForm.maxRefundRupees) || 0) * 100)),
                    branchIds: editStaffForm.branchIds,
                  });
                  pushToast('Staff role, limits & branch access updated', 'success');
                  setEditingStaff(null);
                  await onReload();
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Unable to update staff', 'error');
                } finally {
                  setSavingEdit(false);
                }
              }}
            >
              <div className="k-grid k-grid-3">
                <div className="k-field">
                  <label className="k-label">Role</label>
                  <select className="k-select" value={editStaffForm.role} onChange={(e) => setEditStaffForm({ ...editStaffForm, role: e.target.value })}>
                    {ROLE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>{r.value.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
                <div className="k-field">
                  <label className="k-label">Max Discount (%)</label>
                  <input className="k-input" type="number" min={0} max={100} value={editStaffForm.maxDiscountPercent} onChange={(e) => setEditStaffForm({ ...editStaffForm, maxDiscountPercent: Number(e.target.value) })} />
                </div>
                <div className="k-field">
                  <label className="k-label">Max Refund (₹)</label>
                  <input className="k-input" type="number" min={0} step="10" value={editStaffForm.maxRefundRupees} onChange={(e) => setEditStaffForm({ ...editStaffForm, maxRefundRupees: Number(e.target.value) })} />
                </div>
              </div>
              <div className="k-field">
                <label className="k-label">Allowed Branches</label>
                <div className="k-row" style={{ gap: 12, flexWrap: 'wrap' }}>
                  {branches.map((b) => {
                    const checked = editStaffForm.branchIds.includes(b.id);
                    return (
                      <label key={b.id} className="k-row" style={{ fontSize: 13, cursor: 'pointer', gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...editStaffForm.branchIds, b.id]
                              : editStaffForm.branchIds.filter((id) => id !== b.id);
                            setEditStaffForm({ ...editStaffForm, branchIds: next });
                          }}
                        />
                        {b.name} ({b.code})
                      </label>
                    );
                  })}
                </div>
              </div>
              <button type="submit" className="k-btn k-btn-primary" disabled={savingEdit}>
                {savingEdit ? 'Saving...' : 'Save Role, Limits & Branches'}
              </button>
            </form>

            <form
              style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.post(`/api/v1/staff/${editingStaff.id}/reset-password`, {
                    newPassword: editStaffForm.resetPassword,
                  });
                  pushToast(`Password reset for ${editingStaff.email}`, 'success');
                  setEditStaffForm({ ...editStaffForm, resetPassword: '' });
                } catch (err) {
                  pushToast(err instanceof Error ? err.message : 'Unable to reset password', 'error');
                }
              }}
            >
              <div className="k-field">
                <label className="k-label">Reset Login Password (min 6 chars)</label>
                <div className="k-row">
                  <input
                    className="k-input"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Enter new password for staff"
                    value={editStaffForm.resetPassword}
                    onChange={(e) => setEditStaffForm({ ...editStaffForm, resetPassword: e.target.value })}
                  />
                  <button type="submit" className="k-btn">Reset Password</button>
                </div>
              </div>
            </form>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmToggleTarget)}
        title={confirmToggleTarget?.status === 'ACTIVE' ? 'Deactivate Staff Account?' : 'Reactivate Staff Account?'}
        message={
          confirmToggleTarget?.status === 'ACTIVE'
            ? `Deactivating ${confirmToggleTarget.fullName} will immediately sign them out and revoke active sessions across POS, Waiter, and KDS terminals.`
            : `Reactivate login access for ${confirmToggleTarget?.fullName ?? ''}?`
        }
        confirmLabel={confirmToggleTarget?.status === 'ACTIVE' ? 'Deactivate & Revoke' : 'Reactivate'}
        tone={confirmToggleTarget?.status === 'ACTIVE' ? 'danger' : 'success'}
        busy={togglingStatus}
        onConfirm={confirmDeactivateOrReactivate}
        onClose={() => setConfirmToggleTarget(null)}
      />

      <Modal open={Boolean(createdLogin)} title="Login Credentials Created" onClose={() => setCreatedLogin(null)}>
        {createdLogin && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="k-banner k-banner-success">
              Share these credentials with your staff member or configure them on the counter / kitchen screen.
            </div>
            <div className="k-card" style={{ background: 'var(--surface-muted)', padding: 14, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              <div><strong>Name / Label:</strong> {createdLogin.fullName}</div>
              <div><strong>Panel / Role:</strong> {createdLogin.roleLabel}</div>
              <div><strong>Login Path:</strong> <span className="k-mono">{createdLogin.panelPath}</span></div>
              <div><strong>Branches:</strong> {createdLogin.branchNames}</div>
              <div><strong>Email:</strong> <span className="k-mono">{createdLogin.email}</span></div>
              <div><strong>Password:</strong> <span className="k-mono">{createdLogin.password}</span></div>
            </div>
            <div className="k-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="k-btn"
                onClick={() => {
                  const text = `Panel: ${createdLogin.roleLabel} (${createdLogin.panelPath})\nLabel: ${createdLogin.fullName}\nBranches: ${createdLogin.branchNames}\nEmail: ${createdLogin.email}\nPassword: ${createdLogin.password}`;
                  void navigator.clipboard.writeText(text).then(() => pushToast('Credentials copied', 'success'));
                }}
              >
                <Copy size={14} /> Copy Credentials
              </button>
              <button type="button" className="k-btn k-btn-primary" onClick={() => setCreatedLogin(null)}>Done</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
