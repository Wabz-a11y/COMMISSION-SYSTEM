import React, { useState } from 'react';
import { commissionLoginApi, CommissionStaff } from '../api/client';
import { AccLogo } from './AccLogo';

interface CommissionLoginProps {
  onAuthenticated: (token: string, staff: CommissionStaff) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Deputy Chief State Counsel', email: 'counsel@ag.go.ke', pw: 'acc2026' },
  { label: 'Commission Chairperson', email: 'chairperson@ag.go.ke', pw: 'acc2026' },
  { label: 'ADR Mediation Counsel', email: 'adr@ag.go.ke', pw: 'acc2026' }
];

export const CommissionLogin: React.FC<CommissionLoginProps> = ({ onAuthenticated }) => {
  const [email, setEmail] = useState('counsel@ag.go.ke');
  const [password, setPassword] = useState('acc2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await commissionLoginApi(email, password);
      onAuthenticated(res.token, res.staff);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to ACC Backend API.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        position: 'relative',
        zIndex: 10
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '460px',
          padding: '32px 30px',
          borderLeft: '5px solid #94510d',
          borderRight: '5px solid #94510d',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <AccLogo size="lg" />
        </div>

        <div style={{ textAlign: 'center' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
            Official Commission Staff Sign-In
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Office of the Attorney General & Department of Justice • Cooperative Bank House, 20th Floor
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'var(--acc-red-soft)',
              border: '1px solid var(--acc-red-border)',
              color: 'var(--acc-red-text)',
              fontSize: '0.82rem',
              fontWeight: 600
            }}
          >
            <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '6px' }}></i>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label className="form-label">Official OAG / ACC Email *</label>
            <input
              type="email"
              className="form-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="form-label">Access Passcode *</label>
            <input
              type="password"
              className="form-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="action-btn-primary"
            disabled={loading}
            style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: '0.9rem', marginTop: '4px' }}
          >
            <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : 'fa-shield-halved'}`}></i>
            <span>{loading ? 'Authenticating...' : 'Access Commission Console'}</span>
          </button>
        </form>

        <div style={{ borderTop: '1px solid var(--subtle-border)', paddingTop: '14px' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>
            Quick Desk Switcher (Demo Accounts):
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                className="action-btn-secondary"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pw);
                }}
                style={{ justifyContent: 'space-between', width: '100%', fontSize: '0.76rem', padding: '7px 12px' }}
              >
                <span>{acc.label}</span>
                <span style={{ fontFamily: 'JetBrains Mono', color: 'var(--acc-accent)', fontSize: '0.72rem' }}>
                  {acc.email}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
