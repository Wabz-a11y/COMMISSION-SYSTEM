import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound
} from 'lucide-react';
import { citizenConfirmPasswordResetApi } from '../api/client';
import { AccLogo } from '../components/AccLogo';
import { PublicAuthView } from './HomePage';
import '../styles/AuthAndHome.css';

interface ResetPasswordPageProps {
  token: string;
  email?: string;
  onNavigate: (view: PublicAuthView) => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({
  token,
  email,
  onNavigate
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const hasMinLength = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasNumber = /[0-9]/.test(newPassword);
  const isPasswordValid = hasMinLength && hasUpper && hasNumber;

  useEffect(() => {
    if (!token) {
      setError('Invalid or missing reset token. Please request a new password reset link.');
    }
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('Invalid reset token. Please request a new reset link.');
      return;
    }
    if (!isPasswordValid) {
      setError('Password must be at least 8 characters with an uppercase letter and a number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await citizenConfirmPasswordResetApi(token, newPassword);
      setSuccess(true);
      setTimeout(() => onNavigate('login'), 2800);
    } catch (err: any) {
      setError(err?.message || 'Reset failed. The link may have expired. Please request a new one.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="acc-public-shell">
      <div className="acc-auth-viewport">
        <div className="auth-card">
          <div className="auth-brand-row">
            <AccLogo size="sm" onClick={() => onNavigate('home')} />
            <button type="button" className="auth-back-link" onClick={() => onNavigate('home')}>
              <ArrowLeft size={14} />
              <span>Homepage</span>
            </button>
          </div>

          {success ? (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: '50%',
                  background: 'var(--acc-green-soft)',
                  border: '2px solid var(--acc-green-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px',
                  color: 'var(--acc-green-text)'
                }}
              >
                <CheckCircle2 size={28} />
              </div>
              <h2 className="auth-title" style={{ marginBottom: 8 }}>
                Password Reset Successful
              </h2>
              <p className="auth-subtitle" style={{ marginBottom: 20 }}>
                Your password has been updated. Redirecting you to sign in...
              </p>
              <button
                type="button"
                className="auth-submit"
                style={{ width: '100%' }}
                onClick={() => onNavigate('login')}
              >
                <span>Sign In Now</span>
                <ArrowRight size={17} />
              </button>
            </div>
          ) : (
            <>
              <div className="auth-header">
                <div className="auth-badge">
                  <KeyRound size={13} />
                  <span>New Password</span>
                </div>
                <h1 className="auth-title">Reset your password</h1>
                {email && (
                  <p className="auth-subtitle">
                    Setting a new password for <strong>{email}</strong>
                  </p>
                )}
              </div>

              {error && (
                <div className="auth-error" role="alert">
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="auth-form" noValidate>
                <div className="auth-field">
                  <label className="auth-label" htmlFor="citizen-reset-new">
                    New Password <span className="auth-required">*</span>
                  </label>
                  <div className="auth-input-wrap">
                    <input
                      id="citizen-reset-new"
                      type={showNew ? 'text' : 'password'}
                      required
                      placeholder="••••••••••••"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="auth-input auth-input--padded"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowNew((v) => !v)}
                      aria-label={showNew ? 'Hide password' : 'Show password'}
                    >
                      {showNew ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <div className="auth-pwd-rules">
                    <span className={hasMinLength ? 'pwd-rule pwd-rule--pass' : 'pwd-rule'}>
                      {hasMinLength ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                      8+ characters
                    </span>
                    <span className={hasUpper ? 'pwd-rule pwd-rule--pass' : 'pwd-rule'}>
                      {hasUpper ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                      Uppercase
                    </span>
                    <span className={hasNumber ? 'pwd-rule pwd-rule--pass' : 'pwd-rule'}>
                      {hasNumber ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                      Number
                    </span>
                  </div>
                </div>

                <div className="auth-field">
                  <label className="auth-label" htmlFor="citizen-reset-confirm">
                    Confirm Password <span className="auth-required">*</span>
                  </label>
                  <div className="auth-input-wrap">
                    <input
                      id="citizen-reset-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      required
                      placeholder="••••••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="auth-input auth-input--padded"
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="auth-eye-btn"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    >
                      {showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <button type="submit" disabled={isSubmitting || !token} className="auth-submit">
                  {isSubmitting ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      <span>Updating password...</span>
                    </>
                  ) : (
                    <>
                      <span>Update Password</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>

              <p className="auth-footer-text">
                Need a fresh link?{' '}
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => onNavigate('forgot-password')}
                >
                  Request password reset
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
