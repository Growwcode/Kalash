import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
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
  enableDemoLogin,
}: {
  panelTitle: string;
  panelDescription: string;
  demoAccounts?: DemoAccountPreset[];
  enableDemoLogin?: boolean;
}) {
  const { login, enableDemoLogin: contextDemoLogin } = useAuth();
  const showDemos = enableDemoLogin ?? contextDemoLogin;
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
      <div className="k-login-card">
        <div className="k-row" style={{ marginBottom: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'grid', placeItems: 'center' }}>
            <ShieldCheck size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{panelTitle}</h1>
            <div className="k-muted">{panelDescription}</div>
          </div>
        </div>

        {error && (
          <div className="k-banner k-banner-danger" role="alert">
            <span>{error}</span>
          </div>
        )}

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
          <button type="submit" className="k-btn k-btn-primary" style={{ width: '100%', padding: '10px 14px' }} disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {visibleDemos.length > 0 && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <div className="k-muted" style={{ marginBottom: 8 }}>Development Quick Sign-In</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {visibleDemos.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="k-btn"
                  style={{ justifyContent: 'space-between', width: '100%' }}
                  disabled={submitting}
                  onClick={() => void quickLogin(acc)}
                >
                  <span>{acc.label}</span>
                  <span className="k-mono k-muted">{acc.email}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
