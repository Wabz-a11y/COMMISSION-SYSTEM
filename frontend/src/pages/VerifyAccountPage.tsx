import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone
} from 'lucide-react';
import {
  AuthCitizenUser,
  citizenResendOtpApi,
  citizenVerifyEmailLinkApi,
  citizenVerifyOtpApi
} from '../api/client';
import { CitizenProfile } from '../types';
import { AccLogo } from '../components/AccLogo';
import { PublicAuthView } from './HomePage';
import '../styles/AuthAndHome.css';

export interface VerifyAccountParams {
  email: string;
  phone?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  emailToken?: string;
  devEmailToken?: string;
  devPhoneOtp?: string;
}

interface VerifyAccountPageProps {
  params: VerifyAccountParams;
  onAuthenticated: (token: string, user: AuthCitizenUser, profile: CitizenProfile) => void;
  onNavigate: (view: PublicAuthView) => void;
}

export const VerifyAccountPage: React.FC<VerifyAccountPageProps> = ({
  params,
  onAuthenticated,
  onNavigate
}) => {
  const [emailVerified, setEmailVerified] = useState(Boolean(params.emailVerified));
  const [phoneVerified, setPhoneVerified] = useState(Boolean(params.phoneVerified));
  const [phoneOtp, setPhoneOtp] = useState('');
  const [devEmailToken, setDevEmailToken] = useState(params.devEmailToken || '');
  const [devPhoneOtp, setDevPhoneOtp] = useState(params.devPhoneOtp || '');
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [isSubmittingPhone, setIsSubmittingPhone] = useState(false);
  const [resending, setResending] = useState<'both' | 'email' | 'phone' | null>(null);
  const [infoMsg, setInfoMsg] = useState('');
  const [error, setError] = useState('');

  // Auto-verify email when arriving via the emailed clickable verification link
  useEffect(() => {
    if (!params.email || !params.emailToken || emailVerified) return;
    setVerifyingEmail(true);
    setError('');
    citizenVerifyEmailLinkApi(params.email, params.emailToken)
      .then((res) => {
        setEmailVerified(Boolean(res.emailVerified));
        setPhoneVerified(Boolean(res.phoneVerified));
        if (res.verified && res.token && res.user && res.profile) {
          onAuthenticated(res.token, res.user, res.profile);
        } else {
          setInfoMsg(res.message || 'Email verified! Now enter your 6-digit Phone SMS OTP.');
        }
      })
      .catch((err: any) => {
        setError(err?.message || 'Email verification link is invalid or expired.');
      })
      .finally(() => setVerifyingEmail(false));
  }, [params.email, params.emailToken, emailVerified, onAuthenticated]);

  const handleDevVerifyEmail = async () => {
    if (!params.email || !devEmailToken) return;
    setVerifyingEmail(true);
    setError('');
    setInfoMsg('');
    try {
      const res = await citizenVerifyEmailLinkApi(params.email, devEmailToken);
      setEmailVerified(Boolean(res.emailVerified));
      setPhoneVerified(Boolean(res.phoneVerified));
      setDevEmailToken('');
      if (res.verified && res.token && res.user && res.profile) {
        onAuthenticated(res.token, res.user, res.profile);
      } else {
        setInfoMsg(res.message || 'Email verified! Now enter your 6-digit Phone SMS OTP.');
      }
    } catch (err: any) {
      setError(err?.message || 'Email verification failed.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleVerifyPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (!params.email) {
      setError('Missing account email. Please sign in or register again.');
      return;
    }
    if (!phoneVerified && phoneOtp.trim().length < 6) {
      setError('Please enter the 6-digit Phone SMS OTP code.');
      return;
    }

    setIsSubmittingPhone(true);
    try {
      const res = await citizenVerifyOtpApi({
        email: params.email,
        phoneOtp: phoneOtp.trim()
      });
      setEmailVerified(Boolean(res.emailVerified));
      setPhoneVerified(Boolean(res.phoneVerified));
      if (res.verified && res.token && res.user && res.profile) {
        onAuthenticated(res.token, res.user, res.profile);
      } else {
        setInfoMsg(
          res.message ||
            'Phone number verified! Please click the verification link sent to your email to continue.'
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Invalid Phone SMS OTP code.');
    } finally {
      setIsSubmittingPhone(false);
    }
  };

  const handleResend = async (channel: 'both' | 'email' | 'phone') => {
    if (!params.email) return;
    setResending(channel);
    setError('');
    setInfoMsg('');
    try {
      const res = await citizenResendOtpApi(params.email, channel);
      if (res.devEmailToken) setDevEmailToken(res.devEmailToken);
      if (res.devPhoneOtp) setDevPhoneOtp(res.devPhoneOtp);
      if (res.emailVerified !== undefined) setEmailVerified(res.emailVerified);
      if (res.phoneVerified !== undefined) setPhoneVerified(res.phoneVerified);
      setInfoMsg(res.message || 'Fresh verification link/OTP sent.');
    } catch (err: any) {
      setError(err?.message || 'Could not resend verification.');
    } finally {
      setResending(null);
    }
  };

  return (
    <div className="acc-public-shell">
      <div className="acc-auth-viewport">
        <div className="auth-card auth-card--wide">
          <div className="auth-brand-row">
            <AccLogo size="sm" onClick={() => onNavigate('home')} />
            <button type="button" className="auth-back-link" onClick={() => onNavigate('login')}>
              <ArrowLeft size={14} />
              <span>Sign In</span>
            </button>
          </div>

          <div className="auth-header">
            <div className="auth-badge">
              <ShieldCheck size={13} />
              <span>Account Verification Required</span>
            </div>
            <h1 className="auth-title">Verify your Email &amp; Phone</h1>
            <p className="auth-subtitle">
              Complete both steps below before accessing the ACC Citizen Portal.
            </p>
          </div>

          {error && (
            <div className="auth-error" role="alert">
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 13px',
                borderRadius: '10px',
                background: 'var(--acc-green-soft)',
                border: '1px solid var(--acc-green-border)',
                color: 'var(--acc-green-text)',
                fontSize: '0.82rem',
                fontWeight: 600
              }}
            >
              <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Step 1: Email Verification via Clickable Link */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '12px',
              background: emailVerified ? 'var(--acc-green-soft)' : 'var(--subtle-surface)',
              border: `1px solid ${emailVerified ? 'var(--acc-green-border)' : 'var(--subtle-border)'}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '0.86rem', color: 'var(--text-main)' }}>
                <Mail size={16} style={{ color: emailVerified ? 'var(--acc-green-text)' : 'var(--acc-accent)' }} />
                <span>1. Email Verification Link</span>
              </div>
              <span className={`pill-tag ${emailVerified ? 'green' : 'gold'}`} style={{ fontSize: '0.68rem' }}>
                {emailVerified ? 'Verified' : verifyingEmail ? 'Verifying...' : 'Pending'}
              </span>
            </div>

            {emailVerified ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--acc-green-text)', fontWeight: 600 }}>
                <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                <strong>{params.email}</strong> has been verified.
              </div>
            ) : (
              <>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  We sent a verification link to <strong>{params.email}</strong>. Open your inbox (or spam folder) and click <strong>Verify Email Address</strong>.
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    disabled={resending !== null}
                    onClick={() => handleResend('email')}
                    style={{ height: '34px', padding: '0 12px', fontSize: '0.76rem' }}
                  >
                    <RefreshCw size={13} />
                    <span>{resending === 'email' ? 'Sending...' : 'Resend Verification Link'}</span>
                  </button>
                  {devEmailToken && (
                    <button
                      type="button"
                      className="action-btn-primary"
                      disabled={verifyingEmail}
                      onClick={handleDevVerifyEmail}
                      style={{ height: '34px', padding: '0 12px', fontSize: '0.76rem' }}
                    >
                      <CheckCircle2 size={13} />
                      <span>{verifyingEmail ? 'Verifying...' : 'Verify Email Now (Local Dev)'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Step 2: Phone Verification via 6-Digit SMS OTP */}
          <div
            style={{
              padding: '14px 16px',
              borderRadius: '12px',
              background: phoneVerified ? 'var(--acc-green-soft)' : 'var(--subtle-surface)',
              border: `1px solid ${phoneVerified ? 'var(--acc-green-border)' : 'var(--subtle-border)'}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '0.86rem', color: 'var(--text-main)' }}>
                <Smartphone size={16} style={{ color: phoneVerified ? 'var(--acc-green-text)' : 'var(--acc-accent)' }} />
                <span>2. Phone SMS OTP Verification</span>
              </div>
              <span className={`pill-tag ${phoneVerified ? 'green' : 'gold'}`} style={{ fontSize: '0.68rem' }}>
                {phoneVerified ? 'Verified' : 'Pending'}
              </span>
            </div>

            {phoneVerified ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--acc-green-text)', fontWeight: 600 }}>
                <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                Phone number <strong>{params.phone || ''}</strong> has been verified.
              </div>
            ) : (
              <form onSubmit={handleVerifyPhone} className="auth-form" noValidate>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Enter the 6-digit OTP code sent via SMS to <strong>{params.phone || 'your registered phone'}</strong>.
                </div>
                {devPhoneOtp && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--acc-accent)', fontWeight: 700 }}>
                    Local Dev SMS OTP: <span style={{ fontFamily: 'JetBrains Mono' }}>{devPhoneOtp}</span>
                  </div>
                )}
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    id="verify-phone-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="6-digit SMS OTP"
                    value={phoneOtp}
                    onChange={(e) => setPhoneOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="auth-input"
                    style={{ fontFamily: 'JetBrains Mono', letterSpacing: '0.2em', fontWeight: 700, flex: 1 }}
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingPhone}
                    className="auth-submit"
                    style={{ padding: '0 16px', whiteSpace: 'nowrap' }}
                  >
                    {isSubmittingPhone ? (
                      <i className="fa-solid fa-spinner fa-spin"></i>
                    ) : (
                      <>
                        <span>Verify OTP</span>
                        <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                </div>
                <div>
                  <button
                    type="button"
                    className="auth-link"
                    disabled={resending !== null}
                    onClick={() => handleResend('phone')}
                    style={{ fontSize: '0.76rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                  >
                    <RefreshCw size={12} />
                    <span>{resending === 'phone' ? 'Sending SMS...' : 'Resend SMS OTP'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
