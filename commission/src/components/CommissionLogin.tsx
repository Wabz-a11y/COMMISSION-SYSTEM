import React, { useState } from 'react';
import {
  commissionLoginApi,
  commissionRegisterApi,
  CommissionStaff
} from '../api/client';
import { AccLogo } from './AccLogo';

interface CommissionLoginProps {
  onAuthenticated: (token: string, staff: CommissionStaff) => void;
}

type AuthMode = 'login' | 'register';

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROLE_OPTIONS = [
  'State Counsel',
  'Senior State Counsel',
  'Deputy Chief State Counsel',
  'ADR Mediation Counsel',
  'Commission Chairperson',
  'Registry Officer'
];

export const CommissionLogin: React.FC<CommissionLoginProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('State Counsel');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setServerError(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (mode === 'register' && trimmedName.length < 2) {
      errors.name = 'Enter your full name (at least 2 characters).';
    }

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address (e.g. name@ag.go.ke).';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (mode === 'register') {
      if (password.length < 8) {
        errors.password = 'Password must be at least 8 characters.';
      } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        errors.password = 'Password must include at least one letter and one number.';
      }
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    if (mode === 'register') {
      if (!confirmPassword) {
        errors.confirmPassword = 'Please confirm your password.';
      } else if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    }

    return errors;
  };

  const clearFieldError = (field: keyof FieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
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
      if (mode === 'login') {
        const res = await commissionLoginApi(email.trim().toLowerCase(), password);
        onAuthenticated(res.token, res.staff);
      } else {
        const res = await commissionRegisterApi({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          role,
          department: 'Complaints & Investigations',
          password
        });
        onAuthenticated(res.token, res.staff);
      }
    } catch (err: any) {
      setServerError(err?.message || 'Authentication failed. Please try again.');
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
        WebkitOverflowScrolling: 'touch',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        padding: '28px 16px 40px',
        position: 'relative',
        zIndex: 10
      }}
    >
      <div
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '450px',
          margin: 'auto 0',
          padding: '26px 28px',
          borderLeft: '5px solid #94510d',
          borderRight: '5px solid #94510d',
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
          flexShrink: 0
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <AccLogo size="md" />
        </div>

        {/* Sign In / Register Mode Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            padding: '4px',
            borderRadius: '12px',
            background: 'var(--subtle-surface)',
            border: '1px solid var(--subtle-border)'
          }}
        >
          <button
            type="button"
            onClick={() => switchMode('login')}
            style={{
              padding: '9px 12px',
              borderRadius: '9px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              background: mode === 'login' ? 'linear-gradient(135deg, #94510d 0%, #5c3a28 100%)' : 'transparent',
              color: mode === 'login' ? '#ffffff' : 'var(--text-muted)'
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            style={{
              padding: '9px 12px',
              borderRadius: '9px',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'all 0.18s ease',
              background: mode === 'register' ? 'linear-gradient(135deg, #94510d 0%, #5c3a28 100%)' : 'transparent',
              color: mode === 'register' ? '#ffffff' : 'var(--text-muted)'
            }}
          >
            Register
          </button>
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
          {mode === 'register' && (
            <>
              <div>
                <label className="form-label" htmlFor="comm-name">
                  Full Name *
                </label>
                <input
                  id="comm-name"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Adv. Grace Wanjiku"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError('name');
                  }}
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && (
                  <div style={fieldErrorStyle}>{fieldErrors.name}</div>
                )}
              </div>

              <div>
                <label className="form-label" htmlFor="comm-role">
                  Commission Role *
                </label>
                <select
                  id="comm-role"
                  className="form-select"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div>
            <label className="form-label" htmlFor="comm-email">
              Email Address *
            </label>
            <input
              id="comm-email"
              type="email"
              className="form-input"
              placeholder="name@ag.go.ke"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && (
              <div style={fieldErrorStyle}>{fieldErrors.email}</div>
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
                placeholder={mode === 'register' ? 'Min. 8 chars with letters & numbers' : 'Enter your password'}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                style={{ paddingRight: '42px' }}
                aria-invalid={Boolean(fieldErrors.password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                style={eyeToggleBtnStyle}
              >
                <i className={`fa-regular ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
            {fieldErrors.password && (
              <div style={fieldErrorStyle}>{fieldErrors.password}</div>
            )}
          </div>

          {mode === 'register' && (
            <div>
              <label className="form-label" htmlFor="comm-confirm-password">
                Confirm Password *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="comm-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError('confirmPassword');
                  }}
                  style={{ paddingRight: '42px' }}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  style={eyeToggleBtnStyle}
                >
                  <i className={`fa-regular ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <div style={fieldErrorStyle}>{fieldErrors.confirmPassword}</div>
              )}
            </div>
          )}

          <button
            type="submit"
            className="action-btn-primary"
            disabled={loading}
            style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: '0.9rem', marginTop: '4px' }}
          >
            <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : mode === 'login' ? 'fa-right-to-bracket' : 'fa-user-plus'}`}></i>
            <span>
              {loading
                ? mode === 'login'
                  ? 'Signing In...'
                  : 'Creating Account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};

const eyeToggleBtnStyle: React.CSSProperties = {
  position: 'absolute',
  right: '8px',
  top: '50%',
  transform: 'translateY(-50%)',
  width: '30px',
  height: '30px',
  borderRadius: '8px',
  background: 'transparent',
  color: 'var(--text-muted)',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  fontSize: '0.92rem'
};

const fieldErrorStyle: React.CSSProperties = {
  marginTop: '5px',
  fontSize: '0.76rem',
  fontWeight: 600,
  color: 'var(--acc-red-text)'
};
