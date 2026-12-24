import React, { useEffect, useState } from 'react';
import { BriefcaseBusiness, Building2, Calculator, Flame, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './AuthContext';
import {
  MANAGEMENT_PANELS,
  type ManagementPanelDefinition,
  type ManagementPanelId,
  getPanelById,
} from './panels';

const PANEL_ICONS: Record<ManagementPanelId, React.ReactNode> = {
  'hotel-admin': <Building2 size={14} />,
  manager: <BriefcaseBusiness size={14} />,
  cashier: <Calculator size={14} />,
  kitchen: <Flame size={14} />,
};

type AuthMode = 'PASSWORD' | 'OTP' | 'RESET';

export function LoginView({
  panelTitle,
  panelDescription,
  panels,
  selectedPanelId,
  onSelectPanel,
  onAuthenticated,
}: {
  panelTitle: string;
  panelDescription: string;
  panels?: readonly ManagementPanelDefinition[];
  selectedPanelId?: ManagementPanelId;
  onSelectPanel?: (panelId: ManagementPanelId) => void;
  onAuthenticated?: (panelId: ManagementPanelId, activeRole: string) => void;
}) {
  const { api, login, loginWithOtp } = useAuth();
  const hasPanelSelector = Boolean(panels && panels.length > 0 && selectedPanelId && onSelectPanel);
  const activePanel = hasPanelSelector ? getPanelById(selectedPanelId!) : null;
  const allowEmailOtp = activePanel?.id === 'hotel-admin';

  const [mode, setMode] = useState<AuthMode>('PASSWORD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!allowEmailOtp && mode !== 'PASSWORD') {
      setMode('PASSWORD');
      setNotice(null);
      setOtp('');
      setOtpSent(false);
      setNewPassword('');
    }
  }, [activePanel?.id, allowEmailOtp, mode]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setOtp('');
    setOtpSent(false);
    setNewPassword('');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const user = await login(
        email.trim(),
        password,
        activePanel?.preferredRole,
        activePanel?.allowedRoles
      );
      if (activePanel && onAuthenticated) {
        onAuthenticated(activePanel.id, user.activeRole);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendOtp = async (purpose: 'LOGIN' | 'RESET_PASSWORD') => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter your registered email address first.');
      return;
    }
    setSendingOtp(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ sent: boolean; delivery?: string }>('/api/v1/auth/otp/request', {
        email: cleanEmail,
        purpose,
      });
      setOtpSent(true);
      setCooldown(60);
      setNotice(
        res?.delivery === 'console'
          ? 'OTP generated! Check Mbackend terminal (SMTP not configured yet).'
          : `OTP sent to ${cleanEmail}. Check your inbox (valid 10 minutes).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const user = await loginWithOtp(
        email.trim().toLowerCase(),
        otp.trim(),
        activePanel?.preferredRole,
        activePanel?.allowedRoles
      );
      if (activePanel && onAuthenticated) {
        onAuthenticated(activePanel.id, user.activeRole);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await api.post('/api/v1/auth/password/reset-otp', {
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        newPassword,
      });
      setMode('PASSWORD');
      setPassword('');
      setOtp('');
      setNewPassword('');
      setOtpSent(false);
      setNotice('Password reset successfully. Sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayTitle =
    mode === 'RESET'
      ? 'Reset Password'
      : activePanel
        ? `${panelTitle} · ${activePanel.label}`
        : panelTitle;
  const displayDesc =
    mode === 'RESET'
      ? 'Verify your email with OTP to set a new password'
      : activePanel
        ? activePanel.description
        : panelDescription;

  return (
    <div className="k-login-page">
      <motion.div
        className="k-login-orb"
        style={{ width: 320, height: 320, top: '-80px', left: '-60px', background: 'rgba(217, 43, 43, 0.16)' }}
        animate={{ x: [0, 24, -10, 0], y: [0, 18, -12, 0], scale: [1, 1.08, 0.96, 1] }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        aria-hidden="true"
      />
      <motion.div
        className="k-login-orb"
        style={{ width: 280, height: 280, bottom: '-70px', right: '-50px', background: 'rgba(15, 118, 110, 0.14)' }}
        animate={{ x: [0, -22, 12, 0], y: [0, -18, 10, 0], scale: [1, 0.94, 1.06, 1] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        aria-hidden="true"
      />

      <motion.div
        className="k-login-card"
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', damping: 26, stiffness: 300 }}
      >
        <div className="k-row" style={{ marginBottom: 16 }}>
          <motion.div
            initial={{ scale: 0.7, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20, delay: 0.08 }}
            style={{ width: 42, height: 42, borderRadius: 10, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center', flexShrink: 0 }}
          >
            <ShieldCheck size={22} />
          </motion.div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{displayTitle}</h1>
            <div className="k-muted">{displayDesc}</div>
          </div>
        </div>

        {hasPanelSelector && mode !== 'RESET' && (
          <div className="k-field" style={{ marginBottom: 12 }}>
            <div className="k-label" style={{ marginBottom: 6 }}>Panel</div>
            <div className="k-panel-segmented" role="radiogroup" aria-label="Select panel to sign in">
              {(panels ?? MANAGEMENT_PANELS).map((panel) => {
                const isSelected = panel.id === selectedPanelId;
                return (
                  <button
                    key={panel.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    title={panel.label}
                    className={`k-panel-seg-btn${isSelected ? ' selected' : ''}`}
                    onClick={() => onSelectPanel?.(panel.id)}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="k-login-panel-pill"
                        className="k-panel-seg-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      />
                    )}
                    <span className="k-panel-seg-content">
                      {PANEL_ICONS[panel.id]}
                      <span>{panel.shortLabel}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {allowEmailOtp && mode !== 'RESET' && (
          <div className="k-tabs" style={{ marginBottom: 14, display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <button
              type="button"
              className={`k-tab${mode === 'PASSWORD' ? ' active' : ''}`}
              onClick={() => switchMode('PASSWORD')}
            >
              Password
            </button>
            <button
              type="button"
              className={`k-tab${mode === 'OTP' ? ' active' : ''}`}
              onClick={() => switchMode('OTP')}
            >
              Email OTP
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          {error && (
            <motion.div
              key={error}
              className="k-banner k-banner-danger"
              role="alert"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: [0, -8, 8, -5, 5, 0] }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              transition={{ duration: 0.35 }}
            >
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {notice && (
          <div className="k-banner k-banner-success" style={{ marginBottom: 12 }}>
            <span>{notice}</span>
          </div>
        )}

        {mode === 'PASSWORD' && (
          <form onSubmit={handlePasswordSubmit}>
            <div className="k-field">
              <label className="k-label" htmlFor="login-email">Work Email</label>
              <input
                id="login-email"
                className="k-input"
                type="email"
                required
                autoComplete="email"
                placeholder="Enter your assigned email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="k-field">
              <div className="k-between" style={{ marginBottom: 4 }}>
                <label className="k-label" htmlFor="login-password" style={{ margin: 0 }}>Password</label>
                {allowEmailOtp && (
                  <button
                    type="button"
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      fontSize: 12,
                      color: 'var(--primary)',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                    onClick={() => switchMode('RESET')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id="login-password"
                className="k-input"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <motion.button
              type="submit"
              className="k-btn k-btn-primary"
              style={{ width: '100%', padding: '10px 14px' }}
              disabled={submitting}
              whileHover={submitting ? undefined : { y: -1 }}
              whileTap={submitting ? undefined : { scale: 0.98 }}
            >
              {submitting
                ? 'Signing in...'
                : activePanel
                  ? `Sign In to ${activePanel.label}`
                  : 'Sign In'}
            </motion.button>
          </form>
        )}

        {mode === 'OTP' && (
          <form onSubmit={handleOtpLoginSubmit}>
            <div className="k-field">
              <label className="k-label" htmlFor="otp-email">Registered Email</label>
              <div className="k-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <input
                  id="otp-email"
                  className="k-input"
                  style={{ flex: 1, minWidth: 0 }}
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  type="button"
                  className="k-btn"
                  style={{ whiteSpace: 'nowrap' }}
                  disabled={sendingOtp || cooldown > 0}
                  onClick={() => void handleSendOtp('LOGIN')}
                >
                  {sendingOtp ? 'Sending...' : cooldown > 0 ? `${cooldown}s` : otpSent ? 'Resend OTP' : 'Send OTP'}
                </button>
              </div>
            </div>

            {otpSent && (
              <>
                <div className="k-field">
                  <label className="k-label" htmlFor="otp-code">6-Digit OTP</label>
                  <input
                    id="otp-code"
                    className="k-input k-mono"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </div>
                <motion.button
                  type="submit"
                  className="k-btn k-btn-primary"
                  style={{ width: '100%', padding: '10px 14px' }}
                  disabled={submitting || otp.length !== 6}
                  whileTap={submitting ? undefined : { scale: 0.98 }}
                >
                  {submitting
                    ? 'Verifying...'
                    : activePanel
                      ? `Verify & Sign In to ${activePanel.label}`
                      : 'Verify & Sign In'}
                </motion.button>
              </>
            )}
          </form>
        )}

        {mode === 'RESET' && (
          <form onSubmit={handleResetPasswordSubmit}>
            <div className="k-field">
              <label className="k-label" htmlFor="reset-email">Registered Email</label>
              <div className="k-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <input
                  id="reset-email"
                  className="k-input"
                  style={{ flex: 1, minWidth: 0 }}
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  type="button"
                  className="k-btn"
                  style={{ whiteSpace: 'nowrap' }}
                  disabled={sendingOtp || cooldown > 0}
                  onClick={() => void handleSendOtp('RESET_PASSWORD')}
                >
                  {sendingOtp ? 'Sending...' : cooldown > 0 ? `${cooldown}s` : otpSent ? 'Resend OTP' : 'Send OTP'}
                </button>
              </div>
            </div>

            {otpSent && (
              <>
                <div className="k-field">
                  <label className="k-label" htmlFor="reset-otp">6-Digit OTP</label>
                  <input
                    id="reset-otp"
                    className="k-input k-mono"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </div>
                <div className="k-field">
                  <label className="k-label" htmlFor="reset-new-pw">New Password (min 6 chars)</label>
                  <input
                    id="reset-new-pw"
                    className="k-input"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="k-btn k-btn-primary"
                  style={{ width: '100%', padding: '10px 14px', marginBottom: 10 }}
                  disabled={submitting || otp.length !== 6}
                >
                  {submitting ? 'Resetting...' : 'Reset Password'}
                </button>
              </>
            )}

            <button
              type="button"
              className="k-btn"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => switchMode('PASSWORD')}
            >
              Back to Sign In
            </button>
          </form>
        )}
      </motion.div>
    </div>
  );
}
