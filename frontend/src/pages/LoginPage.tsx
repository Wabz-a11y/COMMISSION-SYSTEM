import React, { useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AuthCitizenUser, citizenLoginApi } from '../api/client';
import { CitizenProfile } from '../types';
import { AccLogo } from '../components/AccLogo';
import { PublicAuthView } from './HomePage';
import { VerifyAccountParams } from './VerifyAccountPage';
import '../styles/AuthAndHome.css';

interface LoginPageProps {
  onAuthenticated: (token: string, user: AuthCitizenUser, profile: CitizenProfile) => void;
  onRequireVerification: (params: VerifyAccountParams) => void;
  onNavigate: (view: PublicAuthView) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onAuthenticated,
  onRequireVerification,
  onNavigate
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await citizenLoginApi({ email: email.trim(), password });
      onAuthenticated(res.token, res.user, res.profile);
    } catch (err: any) {
      if (err?.data?.requiresVerification) {
        onRequireVerification({
          email: err.data.email || email.trim(),
          phone: err.data.phone || '',
          emailVerified: Boolean(err.data.emailVerified),
          phoneVerified: Boolean(err.data.phoneVerified),
          devEmailToken: err.data.devEmailToken,
          devPhoneOtp: err.data.devPhoneOtp
        });
        return;
      }
      setError(err?.message || 'Sign in failed. Please check your credentials.');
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

          <div className="auth-header">
            <h1 className="auth-title">Sign in to your account</h1>
            <p className="auth-subtitle">
              Access your ACC complaint files, track stage progress, and verify advocates.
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
              <label className="auth-label" htmlFor="citizen-login-email">
                Email Address
              </label>
              <input
                id="citizen-login-email"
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

            <div className="auth-field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="auth-label" htmlFor="citizen-login-password">
                  Password
                </label>
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => onNavigate('forgot-password')}
                  style={{ fontSize: '0.78rem' }}
                >
                  Forgot password?
                </button>
              </div>
              <div className="auth-input-wrap">
                <input
                  id="citizen-login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="auth-input auth-input--padded"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={isSubmitting} className="auth-submit">
              {isSubmitting ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <p className="auth-footer-text">
            Don&apos;t have an account?{' '}
            <button type="button" className="auth-link" onClick={() => onNavigate('register')}>
              Create an account
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
