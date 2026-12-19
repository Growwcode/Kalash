import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from './AuthContext';

export interface DemoAccountPreset {
  label: string;
  email: string;
  password: string;
  roleHint?: string;
}

export function LoginView({
  panelTitle,
  panelDescription,
  demoAccounts = [],
}: {
  panelTitle: string;
  panelDescription: string;
  demoAccounts?: DemoAccountPreset[];
}) {
  const { login } = useAuth();
  const showDemos = (import.meta.env.VITE_ENABLE_DEMO_LOGIN as string | undefined) !== 'false';
  const visibleDemos = showDemos ? demoAccounts : [];

  const [email, setEmail] = useState(visibleDemos[0]?.email ?? '');
  const [password, setPassword] = useState(visibleDemos[0]?.password ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const quickLogin = async (preset: DemoAccountPreset) => {
    setEmail(preset.email);
    setPassword(preset.password);
    setSubmitting(true);
    setError(null);
    try {
      await login(preset.email, preset.password, preset.roleHint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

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
        <div className="k-row" style={{ marginBottom: 14 }}>
          <motion.div
            initial={{ scale: 0.7, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 20, delay: 0.08 }}
            style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center' }}
          >
            <ShieldCheck size={22} />
          </motion.div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{panelTitle}</h1>
            <div className="k-muted">{panelDescription}</div>
          </div>
        </div>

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

        <form onSubmit={handleSubmit}>
          <div className="k-field">
            <label className="k-label" htmlFor="login-email">Work Email</label>
            <input
              id="login-email"
              className="k-input"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="k-field">
            <label className="k-label" htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="k-input"
              type="password"
              required
              autoComplete="current-password"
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
            {submitting ? 'Signing in...' : 'Sign In'}
          </motion.button>
        </form>

        {visibleDemos.length > 0 && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div className="k-muted" style={{ marginBottom: 8 }}>Development Quick Sign-In</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {visibleDemos.map((acc, idx) => (
                <motion.button
                  key={acc.email}
                  type="button"
                  className="k-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  disabled={submitting}
                  onClick={() => void quickLogin(acc)}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.12 + idx * 0.04, duration: 0.24 }}
                  whileHover={{ x: 4 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <span>{acc.label}</span>
                  <span className="k-mono k-muted">{acc.email}</span>
                </motion.button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
