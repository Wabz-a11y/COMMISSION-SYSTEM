import React, { useState } from 'react';
import { commissionLoginApi, CommissionStaff } from '../api/client';
import { AccLogo } from './AccLogo';

interface CommissionLoginProps {
  onAuthenticated: (token: string, staff: CommissionStaff) => void;
}

interface FieldErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const CommissionLogin: React.FC<CommissionLoginProps> = ({ onAuthenticated }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address (e.g. counsel@ag.go.ke).';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    return errors;
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    if (fieldErrors[field]) setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    if (serverError) setServerError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const res = await commissionLoginApi(email.trim().toLowerCase(), password);
      onAuthenticated(res.token, res.staff);
    } catch (err: any) {
      setServerError(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '100%',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '28px 16px 40px',
        position: 'relative',
        zIndex: 10
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '440px',
          padding: '28px 30px',
          borderLeft: '5px solid #94510d',
          borderRight: '5px solid #94510d',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <AccLogo size="md" />
        </div>

        <div style={{ textAlign: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            ACC Commission Portal Sign In
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Authorized Commission Administrator &amp; Assigned Personnel Only
          </p>
        </div>

        {serverError && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'var(--acc-red-soft)',
              border: '1px solid var(--acc-red-border)',
              color: 'var(--acc-red-text)',
              fontSize: '0.82rem',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}
          >
            <i className="fa-solid fa-circle-exclamation"></i>
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label className="form-label" htmlFor="comm-email">
              Official Commission Email *
            </label>
            <input
              id="comm-email"
              type="email"
              className="form-input"
              placeholder="counsel@ag.go.ke"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              autoComplete="username"
            />
            {fieldErrors.email && (
              <div style={{ color: 'var(--acc-red-text)', fontSize: '0.74rem', fontWeight: 600, marginTop: '4px' }}>
                {fieldErrors.email}
              </div>
            )}
          </div>

          <div>
            <label className="form-label" htmlFor="comm-password">
              Password *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="comm-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                aria-invalid={Boolean(fieldErrors.password)}
                autoComplete="current-password"
                style={{ paddingRight: '42px' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer'
                }}
              >
                <i className={`fa-solid ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
            {fieldErrors.password && (
              <div style={{ color: 'var(--acc-red-text)', fontSize: '0.74rem', fontWeight: 600, marginTop: '4px' }}>
                {fieldErrors.password}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="action-btn-primary"
            disabled={loading}
            style={{ width: '100%', justifyContent: 'center', height: '44px', marginTop: '4px' }}
          >
            <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : 'fa-right-to-bracket'}`}></i>
            <span>{loading ? 'Signing In...' : 'Sign In to Commission Console'}</span>
          </button>
        </form>

        <div
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--subtle-surface)',
            border: '1px solid var(--subtle-border)',
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
            textAlign: 'center',
            lineHeight: 1.45
          }}
        >
          <i className="fa-solid fa-lock" style={{ color: 'var(--acc-accent)', marginRight: '6px' }}></i>
          Public self-registration is disabled. New staff accounts and roles are created and assigned exclusively by the Commission Administrator.
        </div>
      </div>
    </div>
  );
};
