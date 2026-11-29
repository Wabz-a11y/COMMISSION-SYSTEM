import React from 'react';
import {
  ArrowRight,
  FileText,
  Gavel,
  Lock,
  MessageSquare,
  Scale,
  Search
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import '../styles/AuthAndHome.css';

export type PublicAuthView =
  | 'home'
  | 'about'
  | 'service-charter'
  | 'mandate'
  | 'faqs'
  | 'contact'
  | 'login'
  | 'register'
  | 'verify-account'
  | 'forgot-password'
  | 'reset-password';

interface HomePageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (view: PublicAuthView) => void;
}
const FEATURES = [
  {
    icon: <FileText size={20} />,
    title: 'Online ACC Complaint Filing',
    description:
      'Complete, e-sign, and lodge your statutory complaint against an advocate or law firm online — 100% free of charge.'
  },
  {
    icon: <Search size={20} />,
    title: 'Live LSK Advocate Verification',
    description:
      'Search the Law Society of Kenya (LSK) roll to verify an advocate’s current practising certificate and firm standing.'
  },
  {
    icon: <Gavel size={20} />,
    title: '5-Stage Live Case Tracking',
    description:
      'Track your file from Registry Intake through Review & Investigation, IHADR Mediation, Tribunal Prosecution, and Closure.'
  },
  {
    icon: <Scale size={20} />,
    title: 'In-House ADR Reconciliation (IHADR)',
    description:
      'Resolve fee disputes, withholding of documents, or client funds amicably through Commission-facilitated mediation within 90 days.'
  },
  {
    icon: <Lock size={20} />,
    title: 'Secure Evidence & Exhibit Vault',
    description:
      'Upload PDF documents and PNG scans of fee agreements, receipts, demand letters, and court records under Kenya Data Protection Act safeguards.'
  },
  {
    icon: <MessageSquare size={20} />,
    title: 'Juri Citizen AI Guide (EN & SW)',
    description:
      'Get instant procedural guidance in English or Kiswahili via chat or voice on filing steps, required exhibits, and statutory limits.'
  }
];

export const HomePage: React.FC<HomePageProps> = ({
  theme,
  onToggleTheme,
  onNavigate
}) => {
  return (
    <PublicLayout activeView="home" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-hero-section">
        <div className="acc-home-container">
          <div className="acc-hero-grid">
            <div>
              <h1 className="acc-hero-title">
                Accountable Legal Practice.<br />
                <span>Accessible Justice for Every Citizen.</span>
              </h1>
              <p className="acc-hero-subtitle">
                File complaints online. Verify advocates via LSK. Track your case in real time.
              </p>
              <p className="acc-hero-desc">
                The Advocates Complaints Commission (ACC) — a statutory department under the Office of the
                Attorney General &amp; Department of Justice — protects the public from professional misconduct
                by advocates and preserves public confidence in Kenya’s legal profession.
              </p>
              <div className="acc-hero-actions">
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={() => onNavigate('register')}
                  style={{ height: '46px', padding: '0 22px', fontSize: '0.92rem' }}
                >
                  <span>Get Started</span>
                  <ArrowRight size={17} />
                </button>
              </div>
            </div>

            <div className="acc-hero-stats-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '12px',
                    background: 'var(--coat-badge-bg, #ffffff)',
                    border: '1px solid var(--acc-accent-border)',
                    padding: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  <img
                    src="/acc-coat-of-arms.png"
                    alt="Republic of Kenya Coat of Arms"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase' }}>
                    Republic of Kenya
                  </div>
                  <div style={{ fontSize: '0.98rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                    ACC Citizen Self-Service Desk
                  </div>
                </div>
              </div>

              <div className="acc-hero-stat-grid">
                <div className="acc-hero-stat-item">
                  <div className="acc-hero-stat-value">KES 0</div>
                  <div className="acc-hero-stat-label">Statutory filing fee (Free)</div>
                </div>
                <div className="acc-hero-stat-item">
                  <div className="acc-hero-stat-value">7 / 30 / 90d</div>
                  <div className="acc-hero-stat-label">Official Service Charter SLAs</div>
                </div>
                <div className="acc-hero-stat-item">
                  <div className="acc-hero-stat-value">47 Counties</div>
                  <div className="acc-hero-stat-label">Nationwide online access</div>
                </div>
                <div className="acc-hero-stat-item">
                  <div className="acc-hero-stat-value">EN &amp; SW</div>
                  <div className="acc-hero-stat-label">Bilingual Juri AI guide</div>
                </div>
              </div>

              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                <i className="fa-solid fa-shield-halved" style={{ color: 'var(--acc-accent)', marginRight: '6px' }}></i>
                Protected under the <strong>Kenya Data Protection Act (2019)</strong>. Your complaint records and
                exhibits are confidential and accessible only to you and authorized ACC State Counsel.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Portal Capabilities */}
      <section id="services" className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Everything You Need to Lodge &amp; Track a Complaint</h2>
            <p className="acc-section-desc">
              Designed for clarity, fairness, and speed — whether you are verifying an advocate before
              hiring them or pursuing recovery of withheld client funds.
            </p>
          </div>
          <div className="acc-features-grid">
            {FEATURES.map((f) => (
              <div key={f.title} className="acc-feature-card">
                <div className="acc-feature-icon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};