import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff
} from 'lucide-react';
import { AuthCitizenUser, citizenRegisterApi } from '../api/client';
import { CitizenProfile } from '../types';
import { AccLogo } from '../components/AccLogo';
import { PublicAuthView } from './HomePage';
import { VerifyAccountParams } from './VerifyAccountPage';
import '../styles/AuthAndHome.css';

interface RegisterPageProps {
  onAuthenticated: (token: string, user: AuthCitizenUser, profile: CitizenProfile) => void;
  onRequireVerification: (params: VerifyAccountParams) => void;
  onNavigate: (view: PublicAuthView) => void;
}

const KENYA_COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi',
  'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos',
  'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa', "Murang'a",
  'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri',
  'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans-Nzoia',
  'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'
];

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onAuthenticated,
  onRequireVerification,
  onNavigate
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const isPasswordValid = hasMinLength && hasUpper && hasNumber;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!fullName.trim() || !email.trim() || !phoneNumber.trim() || !password) {
      setError('Please fill in all required fields, including your mobile phone number.');
      return;
    }
    if (phoneNumber.replace(/\D/g, '').length < 9) {
      setError('Please enter a valid mobile phone number for SMS OTP verification.');
      return;
    }
    if (!isPasswordValid) {
      setError('Password must be at least 8 characters with an uppercase letter and a number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreedToTerms) {
      setError('Please accept the ACC Data Protection & Terms of Use to create an account.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await citizenRegisterApi({
        fullName: fullName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        county: county.trim() || 'Nairobi',
        password
      });
      if (res.requiresVerification) {
        onRequireVerification({
          email: res.email || email.trim(),
          phone: res.phone || phoneNumber.trim(),
          emailVerified: res.emailVerified,
          phoneVerified: res.phoneVerified,
          devEmailToken: res.devEmailToken,
          devPhoneOtp: res.devPhoneOtp
        });
      } else if (res.token && res.user && res.profile) {
        onAuthenticated(res.token, res.user, res.profile);
      }
    } catch (err: any) {
      setError(err?.message || 'Could not create your account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="acc-public-shell">
      <div className="acc-auth-viewport">
        <div className="auth-card auth-card--wide">
          <div className="auth-brand-row">
            <AccLogo size="sm" onClick={() => onNavigate('home')} />
            <button type="button" className="auth-back-link" onClick={() => onNavigate('home')}>
              <ArrowLeft size={14} />
              <span>Homepage</span>
            </button>
          </div>

          <div className="auth-header">
            <h1 className="auth-title">Create your ACC account</h1>
          </div>

          {error && (
            <div className="auth-error" role="alert">
              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            <div className="auth-field">
              <label className="auth-label" htmlFor="citizen-reg-name">
                Full Name <span className="auth-required">*</span>
              </label>
              <input
                id="citizen-reg-name"
                type="text"
                required
                placeholder="e.g., Grace Wanjiku Mwangi"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="auth-input"
                autoComplete="name"
                autoFocus
              />
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="citizen-reg-email">
                Email Address <span className="auth-required">*</span>
              </label>
              <input
                id="citizen-reg-email"
                type="email"
                required
                placeholder="grace@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="auth-input"
                autoComplete="email"
              />
            </div>

            <div className="auth-field-grid">
              <div className="auth-field">
                <label className="auth-label" htmlFor="citizen-reg-phone">
                  Phone Number <span className="auth-required">*</span>
                </label>
                <input
                  id="citizen-reg-phone"
                  type="tel"
                  required
                  placeholder="+254 712 345 678"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="auth-input"
                  autoComplete="tel"
                />
              </div>

              <div className="auth-field">
                <label className="auth-label" htmlFor="citizen-reg-county">
                  County
                </label>
                <input
                  id="citizen-reg-county"
                  type="text"
                  list="acc-citizen-counties"
                  placeholder="Nairobi"
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  className="auth-input"
                />
                <datalist id="acc-citizen-counties">
                  {KENYA_COUNTIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="auth-field">
              <label className="auth-label" htmlFor="citizen-reg-password">
                Password <span className="auth-required">*</span>
              </label>
              <div className="auth-input-wrap">
                <input
                  id="citizen-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Create a strong password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="auth-input auth-input--padded"
                  autoComplete="new-password"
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
              <label className="auth-label" htmlFor="citizen-reg-confirm">
                Confirm Password <span className="auth-required">*</span>
              </label>
              <div className="auth-input-wrap">
                <input
                  id="citizen-reg-confirm"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="auth-input auth-input--padded"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <label className="auth-consent">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => setAgreedToTerms(e.target.checked)}
              />
              <span>
                I consent to the Advocates Complaints Commission (ACC) processing my personal particulars
                strictly for complaint administration under the <strong>Kenya Data Protection Act (2019)</strong>.
              </span>
            </label>

            <button type="submit" disabled={isSubmitting} className="auth-submit">
              {isSubmitting ? (
                <>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  <span>Creating account...</span>
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <p className="auth-footer-text">
            Already have an account?{' '}
            <button type="button" className="auth-link" onClick={() => onNavigate('login')}>
              Sign in
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
