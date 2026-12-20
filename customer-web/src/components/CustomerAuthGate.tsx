import React, { useState } from 'react';
import { LoginView } from '../core/ui';

export function CustomerAuthGate({
  selectedTenantId,
  onRegisterCustomer,
  onGuestMode,
  pushToast,
}: {
  selectedTenantId?: string;
  onRegisterCustomer: (input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    tenantId?: string;
    marketingOptIn: boolean;
  }) => Promise<unknown>;
  onGuestMode: () => void;
  pushToast: (msg: string, kind?: 'info' | 'success' | 'error') => void;
}) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [regForm, setRegForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    marketingOptIn: true,
  });

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onRegisterCustomer({
        ...regForm,
        tenantId: selectedTenantId,
      });
      pushToast('Customer account created & signed in!', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Registration failed', 'error');
    }
  };

  return (
    <div className="k-login-page">
      <div style={{ width: '100%', maxWidth: 460 }}>
        <div className="k-row" style={{ justifyContent: 'center', marginBottom: 14 }}>
          <button type="button" className={`k-btn ${authTab === 'login' ? 'k-btn-primary' : ''}`} onClick={() => setAuthTab('login')}>
            Customer Sign In
          </button>
          <button type="button" className={`k-btn ${authTab === 'register' ? 'k-btn-primary' : ''}`} onClick={() => setAuthTab('register')}>
            Create Account
          </button>
          <button type="button" className="k-btn" onClick={onGuestMode}>
            Continue as Guest
          </button>
        </div>
        {authTab === 'login' ? (
          <LoginView
            panelTitle="Kalas Dining — Customer"
            panelDescription="Browse restaurants, place orders, track fulfillment & earn loyalty points"
          />
        ) : (
          <form className="k-login-card" onSubmit={handleRegister}>
            <h1 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 700 }}>Create Customer Account</h1>
            <div className="k-muted" style={{ marginBottom: 14 }}>Earn loyalty points and track all your dining orders.</div>
            <div className="k-field"><label className="k-label">Full Name</label><input className="k-input" required value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Email</label><input className="k-input" type="email" required value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Phone</label><input className="k-input" required value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} /></div>
            <div className="k-field"><label className="k-label">Password</label><input className="k-input" type="password" required value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} /></div>
            <label className="k-row" style={{ marginBottom: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={regForm.marketingOptIn} onChange={(e) => setRegForm({ ...regForm, marketingOptIn: e.target.checked })} />
              <span>Send me loyalty offers and restaurant updates</span>
            </label>
            <button type="submit" className="k-btn k-btn-primary" style={{ width: '100%', padding: '10px 14px' }}>
              Create Account & Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
