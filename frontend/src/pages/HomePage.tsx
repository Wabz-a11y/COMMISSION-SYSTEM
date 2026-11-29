import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Gavel,
  Lock,
  MessageSquare,
  Scale,
  Search,
  XCircle
} from 'lucide-react';
import { AccLogo } from '../components/AccLogo';
import '../styles/AuthAndHome.css';

export type PublicAuthView =
  | 'home'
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
    title: 'Official ACC Help Form Filing',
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
    title: 'Early ADR & Reconciliation (IHADR)',
    description:
      'Resolve fee disputes, withholding of documents, or client funds faster through Commission-facilitated mediation.'
  },
  {
    icon: <Lock size={20} />,
    title: 'Secure Evidence & Exhibit Vault',
    description:
      'Upload copies of fee agreements, bank/M-Pesa receipts, demand letters, and court records under Kenya Data Protection Act safeguards.'
  },
  {
    icon: <MessageSquare size={20} />,
    title: 'Juri Citizen AI Guide (EN & SW)',
    description:
      'Get instant procedural guidance in English or Kiswahili via chat or voice on filing steps, required exhibits, and statutory limits.'
  }
];

const STAGES = [
  {
    num: 'STAGE 01',
    title: 'Registry Intake',
    desc: 'Submit your signed Help Form & receive an official ACC file and tracking number.'
  },
  {
    num: 'STAGE 02',
    title: 'Review & Investigation',
    desc: 'State Counsel assesses jurisdiction and serves a 21-day inquiry notice on the advocate.'
  },
  {
    num: 'STAGE 03',
    title: 'IHADR / ADR Mediation',
    desc: 'Eligible matters are routed for facilitated reconciliation and swift restitution.'
  },
  {
    num: 'STAGE 04',
    title: 'Tribunal Prosecution',
    desc: 'Serious misconduct is prosecuted before the Advocates Disciplinary Tribunal.'
  },
  {
    num: 'STAGE 05',
    title: 'Ruling & Compliance',
    desc: 'Binding orders, funds recovery, or disciplinary sanctions are enforced and logged.'
  }
];

const ACC_HANDLES = [
  'Withholding client funds (insurance payouts, conveyancing proceeds, estate funds)',
  'Failure to account for client money or issue proper statements',
  'Failure to render professional services or neglect of client instructions',
  'Withholding client documents, title deeds, or case files unlawfully',
  'Dishonoring professional undertakings or issuing dishonoured cheques',
  'Acting without instructions, conflict of interest, or overcharging'
];

const ACC_LIMITS = [
  'Complaints against Judges or Magistrates — handled by the Judicial Service Commission (JSC)',
  'Complaints against Police Officers — handled by IPOA',
  'Matters where the advocate has already sued you for unpaid fees (Help Form Q11i)',
  'Disputes already pending before a Court of Law or Tribunal (sub judice)',
  'Civil compensation or general damages claims — only Courts can award damages',
  'Original documents should never be sent — submit clear copies only'
];

export const HomePage: React.FC<HomePageProps> = ({
  theme,
  onToggleTheme,
  onNavigate
}) => {
  return (
    <div className="acc-public-shell">
      {/* Top Utility Bar */}
      <div className="acc-utility-bar">
        <div className="acc-utility-group">
          <span className="acc-utility-item">
            <i className="fa-solid fa-building-columns"></i>
            <span>Office of the Attorney General • Advocates Complaints Commission</span>
          </span>
          <a href="mailto:acc@ag.go.ke" className="acc-utility-item">
            <i className="fa-solid fa-envelope"></i>
            <span>acc@ag.go.ke</span>
          </a>
        </div>
        <div className="acc-utility-group acc-utility-hide-mobile">
          <span className="acc-utility-item">
            <i className="fa-regular fa-clock"></i>
            <span>Mon–Fri 8:00 AM – 5:00 PM</span>
          </span>
          <span className="acc-utility-item">
            <i className="fa-solid fa-location-dot"></i>
            <span>Coop Bank Hse, 20th Flr, Nairobi</span>
          </span>
        </div>
      </div>

      {/* Public Navbar */}
      <header className="acc-public-nav">
        <div className="acc-public-nav-inner">
          <AccLogo size="md" onClick={() => onNavigate('home')} />

          <nav className="acc-public-nav-links" aria-label="Homepage sections">
            <a href="#services" className="acc-public-nav-link">Services</a>
            <a href="#how-it-works" className="acc-public-nav-link">How It Works</a>
            <a href="#mandate" className="acc-public-nav-link">Mandate &amp; Limits</a>
            <a href="#contact" className="acc-public-nav-link">Contact</a>
          </nav>

          <div className="acc-public-nav-actions">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light/dark theme"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'var(--header-btn-bg)',
                border: '1px solid var(--header-btn-border)',
                color: 'var(--text-main)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <i className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`} style={{ color: 'var(--acc-accent)' }}></i>
            </button>
            <button
              type="button"
              className="action-btn-secondary"
              onClick={() => onNavigate('login')}
              style={{ height: '38px', padding: '0 14px', fontSize: '0.82rem' }}
            >
              Sign In
            </button>
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => onNavigate('register')}
              style={{ height: '38px', padding: '0 16px', fontSize: '0.82rem' }}
            >
              <span>Create Account</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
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
                The Advocates Complaints Commission (ACC) Citizen Portal lets members of the public lodge
                professional misconduct complaints against advocates or law firms across Kenya, attach
                supporting evidence, and follow every statutory stage — completely free of charge.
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
                  <div className="acc-hero-stat-value">47 Counties</div>
                  <div className="acc-hero-stat-label">Nationwide online access</div>
                </div>
                <div className="acc-hero-stat-item">
                  <div className="acc-hero-stat-value">5 Stages</div>
                  <div className="acc-hero-stat-label">Transparent live tracking</div>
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
      <section id="services" className="acc-home-section">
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

      {/* How It Works */}
      <section id="how-it-works" className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">How ACC Processes Your Complaint</h2>
            <p className="acc-section-desc">
              Every complaint follows a structured 5-stage statutory pipeline under Section 53(1) of the Advocates Act.
            </p>
          </div>
          <div className="acc-process-grid">
            {STAGES.map((st) => (
              <div key={st.num} className="acc-process-step">
                <span className="acc-process-num">{st.num}</span>
                <h4>{st.title}</h4>
                <p>{st.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mandate & Statutory Limits */}
      <section id="mandate" className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">What ACC Can &amp; Cannot Handle</h2>
            <p className="acc-section-desc">
              Before lodging a complaint, review our statutory mandate so your matter reaches the right authority.
            </p>
          </div>
          <div className="acc-mandate-grid">
            <div className="acc-mandate-card" style={{ borderTop: '3px solid #15803d' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--acc-green-text)' }}>
                Within ACC Mandate (Advocates &amp; Law Firms)
              </h3>
              <ul className="acc-mandate-list">
                {ACC_HANDLES.map((item) => (
                  <li key={item}>
                    <CheckCircle2 size={16} style={{ color: 'var(--acc-green-text)', flexShrink: 0, marginTop: '2px' }} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="acc-mandate-card" style={{ borderTop: '3px solid #b91c1c' }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--acc-red-text)' }}>
                Outside ACC Mandate (Referrals &amp; Limits)
              </h3>
              <ul className="acc-mandate-list">
                {ACC_LIMITS.map((item) => (
                  <li key={item}>
                    <XCircle size={16} style={{ color: 'var(--acc-red-text)', flexShrink: 0, marginTop: '2px' }} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Minimal Footer */}
      <footer id="contact" className="acc-public-footer">
        <div className="acc-home-container acc-public-footer-inner">
          <div style={{ maxWidth: '420px' }}>
            <AccLogo size="md" onClick={() => onNavigate('home')} />
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '10px', lineHeight: 1.6 }}>
              Advocates Complaints Commission (ACC), Office of the Attorney General &amp; Department of Justice,
              20th Floor, Cooperative Bank House, Haile Selassie Avenue, Nairobi.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--acc-brand-heading)', fontSize: '0.86rem' }}>Secretariat Contacts</strong>
            <span>Email: acc@ag.go.ke</span>
            <span>Hours: Monday – Friday, 8:00 AM – 5:00 PM EAT</span>
            <span>Service Fee: Free of Charge (Statutory Public Service)</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
