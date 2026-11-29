import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { citizenRequestPasswordResetApi } from '../api/client';
import { AccLogo } from '../components/AccLogo';
import { PublicAuthView } from './HomePage';
import '../styles/AuthAndHome.css';

interface ForgotPasswordPageProps {
  onNavigate: (view: PublicAuthView, params?: { token?: string; email?: string }) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({ onNavigate }) => {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await citizenRequestPasswordResetApi(email.trim());
      if (res.devResetToken) {
        setDevResetToken(res.devResetToken);
      }
      setSubmitted(true);
    } catch {
      // Prevent email enumeration on network/server response
      setSubmitted(true);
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

          {submitted ? (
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
                Check Your Email
              </h2>
              <p className="auth-subtitle" style={{ marginBottom: 16 }}>
                If an account exists for <strong>{email}</strong>, we have sent a password reset link.
                Please check your inbox (and spam folder).
              </p>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginBottom: 20 }}>
                The reset link expires in <strong>1 hour</strong>.
              </p>

              {devResetToken && (
                <div style={{ marginBottom: 12 }}>
                  <button
                    type="button"
                    className="auth-submit"
                    style={{ width: '100%' }}
                    onClick={() =>
                      onNavigate('reset-password', { token: devResetToken, email: email.trim() })
                    }
                  >
                    <span>Continue to Reset Password</span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              )}

              <button
                type="button"
                className={devResetToken ? 'action-btn-secondary' : 'auth-submit'}
                style={{ width: '100%', justifyContent: 'center', height: '42px' }}
                onClick={() => onNavigate('login')}
              >
                <ArrowLeft size={16} />
                <span>Back to Sign In</span>
              </button>
            </div>
          ) : (
            <>
              <div className="auth-header">
                <div className="auth-badge">
                  <Mail size={13} />
                  <span>Password Reset</span>
                </div>
                <h1 className="auth-title">Forgot your password?</h1>
                <p className="auth-subtitle">
                  Enter your registered email address and we&apos;ll send you a secure link to reset your password.
                </p>
              </div>

              {error && (
                <div className="auth-error" role="alert">
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="auth-form" noValidate>
                <div className="auth-field">
                  <label className="auth-label" htmlFor="citizen-forgot-email">
                    Email Address <span className="auth-required">*</span>
                  </label>
                  <input
                    id="citizen-forgot-email"
                    type="email"
                    required
                    placeholder="citizen@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="auth-input"
                    autoComplete="email"
                    autoFocus
                  />
                </div>

                <button type="submit" disabled={isSubmitting} className="auth-submit">
                  {isSubmitting ? (
                    <>
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      <span>Sending reset link...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Reset Link</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </form>

              <p className="auth-footer-text">
                Remembered your password?{' '}
                <button type="button" className="auth-link" onClick={() => onNavigate('login')}>
                  Sign in
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
