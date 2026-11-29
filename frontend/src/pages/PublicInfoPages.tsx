import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileCheck2,
  Gavel,
  Globe,
  Mail,
  MapPin,
  Phone,
  Scale,
  ShieldCheck,
  Users,
  XCircle
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import type { PublicAuthView } from './HomePage';

interface PublicPageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (view: PublicAuthView) => void;
}

/* ==========================================================================
   OFFICIAL DATA EXTRACTED FROM https://acc.go.ke/
   (Essential statutory, organizational, procedural & contact data only;
    manual paper complaint forms omitted as filing is automated online.)
   ========================================================================== */

const CORE_VALUES = [
  'Integrity',
  'Team Spirit',
  'Discipline',
  'Courtesy and Respect',
  'Professionalism'
];

const OPERATIONAL_DIVISIONS = [
  {
    icon: <FileCheck2 size={20} />,
    name: 'Registry & Support Services Division',
    sla: 'File Opening: 7 Days',
    summary:
      'Serves as the primary point of intake and records administration. Receives complaints, opens and digitizes official ACC files, manages document retrieval and retention, and handles statutory correspondence and pleadings.'
  },
  {
    icon: <ShieldCheck size={20} />,
    name: 'Review & Investigation (R&I) Division',
    sla: 'Preliminary Inquiry: 30 Days',
    summary:
      'State Counsel review each complaint against the Commission’s statutory mandate, seek formal written explanations from the respondent advocate, evaluate supporting exhibits, and recommend IHADR mediation, Tribunal prosecution, or closure.'
  },
  {
    icon: <Scale size={20} />,
    name: 'In-House Alternative Dispute Resolution (IHADR)',
    sla: 'Target Resolution: 90 Days',
    summary:
      'Facilitates voluntary, confidential reconciliation and negotiated settlement agreements between complainants and advocates. Where an advocate defaults on agreed settlement terms, the file is immediately escalated to Prosecution.'
  },
  {
    icon: <Gavel size={20} />,
    name: 'Prosecution Division',
    sla: 'Tribunal Prosecution: Continuous',
    summary:
      'Drafts formal Affidavits of Charge for substantiated professional misconduct, prosecutes errant advocates before the Advocates Disciplinary Tribunal, and monitors compliance with Tribunal orders and restitution sanctions.'
  }
];

const COMMISSIONERS_LEADERSHIP = [
  { name: 'Hon. Moses K. Cheboi', role: 'Chairperson' },
  { name: 'Mueni Kalola', role: 'Commissioner' },
  { name: 'Patrick Maina Muriuki', role: 'Commissioner' },
  { name: 'Peter E. Nyagah', role: 'Commissioner' },
  { name: 'Beryl Zoraima Nalo', role: 'Commissioner' },
  { name: 'George Nyakundi', role: 'Commission Secretary / CEO' }
];

const SERVICE_CHARTER_STANDARDS = [
  {
    stage: 'STAGE 01',
    service: 'Complaint Intake & File Opening',
    timeline: '7 Days',
    cost: 'Free',
    description:
      'Receipt of your online complaint, verification of completeness, and opening of an official ACC file with a unique tracking number.'
  },
  {
    stage: 'STAGE 02',
    service: 'Preliminary Inquiry & Mandate Review',
    timeline: '30 Days',
    cost: 'Free',
    description:
      'Initial legal assessment by State Counsel to confirm ACC jurisdiction, log issues in dispute, and request the respondent advocate’s formal explanation.'
  },
  {
    stage: 'STAGE 03',
    service: 'Substantive Investigation',
    timeline: 'Continuous',
    cost: 'Free',
    description:
      'Collection and verification of documentary evidence, financial statements, court records, and written responses from both parties.'
  },
  {
    stage: 'STAGE 04',
    service: 'In-House ADR (IHADR) Mediation',
    timeline: 'Within 90 Days',
    cost: 'Free',
    description:
      'Structured, confidential mediation aimed at recovering withheld client funds or documents and reaching a binding written settlement.'
  },
  {
    stage: 'STAGE 05',
    service: 'Tribunal Prosecution & Compliance',
    timeline: 'Continuous',
    cost: 'Free',
    description:
      'Filing of formal disciplinary charges before the Advocates Disciplinary Tribunal and follow-up on enforcement of Tribunal orders.'
  }
];

const ONLINE_PROCESS_STEPS = [
  {
    num: 'STEP 01',
    title: 'Create & Verify Your Citizen Account',
    desc: 'Register with your email and mobile number, then complete email link and SMS OTP verification to activate your isolated account.'
  },
  {
    num: 'STEP 02',
    title: 'Verify Advocate & Lodge Online',
    desc: 'Look up the advocate against the live LSK Roll and complete the guided online ACC Help Form — no manual paper forms required.'
  },
  {
    num: 'STEP 03',
    title: 'Attach Copies of Supporting Exhibits',
    desc: 'Upload clear PDF documents or PNG scans of fee agreements, receipts, demand letters, or court records (never hand over originals).'
  },
  {
    num: 'STEP 04',
    title: 'Track Progress & Receive Alerts',
    desc: 'Follow every stage from Registry Intake through Investigation, IHADR Mediation, and Tribunal Prosecution with real-time notifications.'
  }
];

const KEY_STATUTORY_FUNCTIONS = [
  {
    title: 'Receive & Inquire into Complaints',
    desc: 'Receive, evaluate, and investigate complaints of professional misconduct lodged against any advocate, law firm, or employee of a law firm.'
  },
  {
    title: 'Prosecute Before the Disciplinary Tribunal',
    desc: 'Frame formal charges and prosecute substantiated cases of professional misconduct before the Advocates Disciplinary Tribunal.'
  },
  {
    title: 'Facilitate In-House ADR (IHADR)',
    desc: 'Promote amicable, timely resolution of advocate-client disputes through voluntary reconciliation and structured settlement agreements.'
  },
  {
    title: 'Public Education & Advisory',
    desc: 'Educate members of the public on their rights when engaging legal counsel and issue official Certificates of Good Standing and background advisories.'
  }
];

const ACC_HANDLES = [
  'Withholding or misappropriating client funds (insurance payouts, conveyancing proceeds, estate or settlement funds)',
  'Failure to account for client money or render proper financial statements',
  'Failure to render professional services, gross delays, or neglect of client instructions',
  'Unlawfully withholding client documents, title deeds, or case files',
  'Dishonouring professional undertakings or issuing dishonoured cheques',
  'Acting without instructions, conflict of interest, overcharging, or undercutting'
];

const ACC_LIMITS = [
  'Complaints against Judges or Magistrates — handled by the Judicial Service Commission (JSC)',
  'Complaints against Police Officers — handled by the Independent Policing Oversight Authority (IPOA)',
  'Matters where the advocate has already sued you for unpaid legal fees (Help Form Q11i)',
  'Disputes currently pending before a Court of Law or another Tribunal (sub judice)',
  'Claims for civil compensation or general damages — only Courts of Law can award damages',
  'Original documents should never be surrendered; always submit clear PDF or PNG copies only'
];

const OFFICIAL_FAQS = [
  {
    q: 'Are Advocates Complaints Commission (ACC) services free?',
    a: 'Yes. All services offered by the ACC — including lodging a complaint online, preliminary inquiry, investigation, In-House ADR mediation, prosecution before the Advocates Disciplinary Tribunal, and Certificates of Good Standing — are completely free of charge.'
  },
  {
    q: 'Who can lodge a complaint with the ACC?',
    a: 'Any member of the public, client, or authorized representative who has an advocate-client relationship (or is affected by an advocate’s professional undertaking) can lodge a complaint against an advocate, law firm, or employee of a law firm.'
  },
  {
    q: 'What constitutes professional misconduct by an advocate?',
    a: 'Common grounds include withholding or misappropriating client funds, failure to account, failure to render professional services after receiving instructions or fees, unlawfully withholding client documents or title deeds, dishonouring professional undertakings or cheques, acting without instructions, and conflict of interest.'
  },
  {
    q: 'How long does the ACC take to process a complaint?',
    a: 'Under the official ACC Service Charter, file opening takes 7 days, preliminary inquiry takes 30 days, and In-House Alternative Dispute Resolution (IHADR) is targeted for completion within 90 days. Substantive investigations and Disciplinary Tribunal prosecutions proceed continuously until determination.'
  },
  {
    q: 'What happens if an advocate fails to honour an IHADR settlement agreement?',
    a: 'If an advocate defaults on the agreed settlement terms reached during In-House ADR, the file is immediately escalated to the Prosecution Division for formal disciplinary charges before the Advocates Disciplinary Tribunal.'
  },
  {
    q: 'Do I need to download and submit a physical paper complaint form?',
    a: 'No. This Citizen Portal fully automates the official ACC Help Form online. Simply create and verify your account, complete the guided digital steps, attach clear PDF or PNG copies of your supporting documents, and e-sign your submission.'
  },
  {
    q: 'What documents should I attach when filing a complaint?',
    a: 'Attach clear PDF documents or PNG scans of any evidence supporting your complaint — such as fee agreements, payment receipts, M-PESA or bank transfer confirmations, correspondence or demand letters, court pleadings, or professional undertakings. Never hand over original documents.'
  },
  {
    q: 'Can I verify an advocate or check Good Standing through this portal?',
    a: 'Yes. Once signed in, you can search any Kenyan advocate against the live Law Society of Kenya (LSK) roll to check their current practising status and firm details.'
  },
  {
    q: 'Can I withdraw or abandon a complaint I already submitted?',
    a: 'Yes. If your matter has been resolved amicably or you no longer wish to proceed, you can open your complaint in My Complaints and formally abandon/withdraw it by providing a brief reason, which immediately updates the Commission docket.'
  }
];

/* ── 1. About ACC Page ── */
export const AboutAccPage: React.FC<PublicPageProps> = ({ theme, onToggleTheme, onNavigate }) => {
  return (
    <PublicLayout activeView="about" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-page-banner">
        <div className="acc-home-container">
          <h1 className="acc-page-banner-title">About the Advocates Complaints Commission</h1>
          <p className="acc-page-banner-desc">
            A statutory department within the Office of the Attorney General and Department of Justice,
            mandated to inquire into complaints of professional misconduct against advocates in Kenya.
          </p>
        </div>
      </section>

      {/* Background */}
      <section className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Background &amp; Establishment</h2>
          </div>
          <div className="glass-card" style={{ padding: '24px 26px', lineHeight: 1.7, color: 'var(--text-main)', fontSize: '0.93rem' }}>
            <p style={{ margin: '0 0 14px' }}>
              The <strong>Advocates Complaints Commission (ACC)</strong> was established in <strong>1989</strong> under{' '}
              <strong>Section 53 of the Advocates Act (Cap. 16 of the Laws of Kenya)</strong> and operates as a
              specialized department within the State Law Office (Office of the Attorney General and Department of Justice).
            </p>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              The Commission was instituted in response to public concern over the limitations of self-regulation in
              disciplining errant legal practitioners. Its core purpose is to safeguard the public interest by
              independently inquiring into, investigating, mediating, and prosecuting complaints of professional
              misconduct against advocates, law firms, and their employees — ensuring accountability and upholding
              ethical standards across Kenya’s legal profession.
            </p>
          </div>
        </div>
      </section>

      {/* Vision, Mission & Core Values */}
      <section className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Vision, Mission &amp; Core Values</h2>
          </div>

          <div className="acc-mandate-grid">
            <div className="acc-feature-card" style={{ borderTop: '3px solid #94510d' }}>
              <h3>Our Vision</h3>
              <p style={{ fontSize: '0.96rem', color: 'var(--text-main)', fontWeight: 600 }}>
                “To inspire greater public confidence in the legal profession.”
              </p>
            </div>
            <div className="acc-feature-card" style={{ borderTop: '3px solid #5c3a28' }}>
              <h3>Our Mission</h3>
              <p style={{ fontSize: '0.96rem', color: 'var(--text-main)', fontWeight: 600 }}>
                “To provide efficient and effective services in the handling of complaints of professional misconduct against advocates.”
              </p>
            </div>
          </div>

          <div style={{ marginTop: '20px', display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Core Values:
            </span>
            {CORE_VALUES.map((val) => (
              <span key={val} className="pill-tag bronze" style={{ fontSize: '0.78rem', padding: '5px 13px' }}>
                {val}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Operational Divisions */}
      <section className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Operational Divisions</h2>
            <p className="acc-section-desc">
              Complaints are handled through four specialized divisions that guide each file from intake to final compliance.
            </p>
          </div>
          <div className="acc-features-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {OPERATIONAL_DIVISIONS.map((div) => (
              <div key={div.name} className="acc-feature-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div className="acc-feature-icon">{div.icon}</div>
                  <span className="pill-tag bronze" style={{ fontSize: '0.7rem', padding: '3px 9px' }}>
                    {div.sla}
                  </span>
                </div>
                <h3>{div.name}</h3>
                <p>{div.summary}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Commissioners & Leadership */}
      <section className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Commissioners &amp; Leadership</h2>
            <p className="acc-section-desc">
              Statutory leadership overseeing the Commission’s quasi-judicial inquiry, mediation, and prosecution functions.
            </p>
          </div>
          <div className="acc-features-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            {COMMISSIONERS_LEADERSHIP.map((member) => (
              <div key={member.name} className="acc-feature-card" style={{ gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '40px', height: '40px', flexShrink: 0 }}>
                    <Users size={18} />
                  </div>
                  <div>
                    <h3 style={{ fontSize: '0.95rem', marginBottom: '2px' }}>{member.name}</h3>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--acc-accent)' }}>
                      {member.role}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ── 2. Service Charter & Process Page ── */
export const ServiceCharterPage: React.FC<PublicPageProps> = ({ theme, onToggleTheme, onNavigate }) => {
  return (
    <PublicLayout activeView="service-charter" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-page-banner">
        <div className="acc-home-container">
          <h1 className="acc-page-banner-title">Service Charter &amp; Complaint Process</h1>
          <p className="acc-page-banner-desc">
            Our official service delivery timelines and streamlined online complaint workflow — 100% free of charge.
          </p>
        </div>
      </section>

      {/* Official Service Charter Standards */}
      <section className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Official Service Charter Timelines</h2>
            <p className="acc-section-desc">
              Every complaint lodged with the Commission follows these published turnaround commitments.
            </p>
          </div>
          <div className="acc-process-grid">
            {SERVICE_CHARTER_STANDARDS.map((item) => (
              <div key={item.stage} className="acc-process-step">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <span className="acc-process-num">{item.stage}</span>
                  <span className="pill-tag bronze" style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                    {item.timeline}
                  </span>
                </div>
                <h4>{item.service}</h4>
                <p>{item.description}</p>
                <div style={{ marginTop: 'auto', paddingTop: '8px', fontSize: '0.74rem', fontWeight: 700, color: 'var(--acc-green-text)' }}>
                  Fee: {item.cost}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Online Filing Workflow */}
      <section className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">How to Make a Complaint Online</h2>
            <p className="acc-section-desc">
              Complaint filing is fully automated on this portal — no paper forms or physical visits are needed to lodge your case.
            </p>
          </div>

          <div className="acc-features-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            {ONLINE_PROCESS_STEPS.map((step) => (
              <div key={step.num} className="acc-feature-card">
                <span className="acc-process-num">{step.num}</span>
                <h3>{step.title}</h3>
                <p>{step.desc}</p>
              </div>
            ))}
          </div>

          <div
            className="glass-card"
            style={{
              marginTop: '28px',
              padding: '22px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '16px',
              borderLeft: '4px solid #94510d'
            }}
          >
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.02rem', color: 'var(--acc-brand-heading)' }}>
                Ready to Lodge a Complaint Online?
              </h3>
              <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                Create your verified citizen account to file, attach PDF/PNG evidence, and track your case in real time.
              </p>
            </div>
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => onNavigate('register')}
              style={{ height: '42px', padding: '0 20px', fontSize: '0.88rem' }}
            >
              <span>Get Started</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ── 3. Mandate & Limits Page ── */
export const MandateLimitsPage: React.FC<PublicPageProps> = ({ theme, onToggleTheme, onNavigate }) => {
  return (
    <PublicLayout activeView="mandate" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-page-banner">
        <div className="acc-home-container">
          <h1 className="acc-page-banner-title">Statutory Mandate &amp; Jurisdiction Limits</h1>
          <p className="acc-page-banner-desc">
            Under Section 53(1) of the Advocates Act (Cap. 16), the ACC handles complaints of professional misconduct
            against advocates, law firms, and their employees.
          </p>
        </div>
      </section>

      {/* Core Statutory Functions */}
      <section className="acc-home-section">
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">Core Statutory Functions</h2>
          </div>
          <div className="acc-features-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))' }}>
            {KEY_STATUTORY_FUNCTIONS.map((fn) => (
              <div key={fn.title} className="acc-feature-card">
                <h3>{fn.title}</h3>
                <p>{fn.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Within vs Outside Mandate */}
      <section className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div className="acc-section-heading-wrap">
            <h2 className="acc-section-title">What ACC Can &amp; Cannot Handle</h2>
            <p className="acc-section-desc">
              Review these jurisdiction guidelines before lodging your complaint so your matter is directed to the right authority.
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
                Outside ACC Mandate (Referrals &amp; Statutory Limits)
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
    </PublicLayout>
  );
};

/* ── 4. FAQs Page ── */
export const FaqsPage: React.FC<PublicPageProps> = ({ theme, onToggleTheme, onNavigate }) => {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  return (
    <PublicLayout activeView="faqs" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-page-banner">
        <div className="acc-home-container">
          <h1 className="acc-page-banner-title">Frequently Asked Questions</h1>
          <p className="acc-page-banner-desc">
            Essential answers grounded in official Advocates Complaints Commission guidelines and procedures.
          </p>
        </div>
      </section>

      <section className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxWidth: '880px' }}>
            {OFFICIAL_FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className="glass-card"
                  style={{
                    padding: '15px 20px',
                    borderColor: isOpen ? 'var(--acc-accent-border)' : 'var(--glass-border)'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    style={{
                      width: '100%',
                      background: 'transparent',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      textAlign: 'left',
                      color: 'var(--acc-brand-heading)',
                      fontWeight: 700,
                      fontSize: '0.94rem',
                      cursor: 'pointer'
                    }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={17}
                      style={{
                        color: 'var(--acc-accent)',
                        flexShrink: 0,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.18s ease'
                      }}
                    />
                  </button>
                  {isOpen && (
                    <p style={{ margin: '10px 0 0', fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div
            className="glass-card"
            style={{
              marginTop: '28px',
              maxWidth: '880px',
              padding: '20px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '14px'
            }}
          >
            <div>
              <strong style={{ color: 'var(--acc-brand-heading)', fontSize: '0.96rem' }}>
                Still have questions about your specific complaint?
              </strong>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Sign in to ask Juri Citizen AI in English or Kiswahili, or reach the ACC Secretariat directly.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => onNavigate('contact')}
                style={{ height: '40px', padding: '0 16px', fontSize: '0.84rem' }}
              >
                Contact Secretariat
              </button>
              <button
                type="button"
                className="action-btn-primary"
                onClick={() => onNavigate('register')}
                style={{ height: '40px', padding: '0 18px', fontSize: '0.84rem' }}
              >
                <span>Get Started</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};

/* ── 5. Contact Us Page ── */
export const ContactUsPage: React.FC<PublicPageProps> = ({ theme, onToggleTheme, onNavigate }) => {
  return (
    <PublicLayout activeView="contact" theme={theme} onToggleTheme={onToggleTheme} onNavigate={onNavigate}>
      <section className="acc-page-banner">
        <div className="acc-home-container">
          <h1 className="acc-page-banner-title">Contact the Advocates Complaints Commission</h1>
          <p className="acc-page-banner-desc">
            Official Nairobi Head Office contacts, working hours, and 24/7 online self-service access across all 47 counties.
          </p>
        </div>
      </section>

      <section className="acc-home-section" style={{ borderBottom: 'none' }}>
        <div className="acc-home-container">
          <div className="acc-mandate-grid">
            {/* Head Office Contacts */}
            <div className="acc-mandate-card" style={{ borderTop: '3px solid #94510d' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Nairobi Head Office Secretariat
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                    <MapPin size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>Physical Address</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      Co-operative Bank House, 20th Floor,<br />
                      Haile Selassie Avenue, Nairobi, Kenya
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                    <Building2 size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>Postal Address</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      P.O. Box 48048 – 00100, Nairobi
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                    <Phone size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>Telephone</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      +254-20-2224029 / 251915
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                    <Mail size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>Official Email</div>
                    <a href="mailto:acc@ag.go.ke" style={{ fontSize: '0.86rem', color: 'var(--acc-accent)', fontWeight: 600 }}>
                      acc@ag.go.ke
                    </a>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '36px', height: '36px', flexShrink: 0 }}>
                    <Clock size={16} />
                  </div>
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>Office Working Hours</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      Monday – Friday, 8:00 AM – 5:00 PM EAT (excluding public holidays)
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Online Nationwide Access Card */}
            <div className="acc-mandate-card" style={{ borderTop: '3px solid #5c3a28', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div className="acc-feature-icon" style={{ width: '40px', height: '40px', flexShrink: 0 }}>
                    <Globe size={18} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                      Nationwide Online Filing (All 47 Counties)
                    </h3>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.65 }}>
                  The Advocates Complaints Commission operates centrally from its Nairobi Head Office and serves
                  citizens across all 47 counties online through this portal. You do not need to travel to Nairobi
                  or fill out paper forms to lodge a complaint, submit PDF/PNG evidence, verify an advocate, or
                  track your case status.
                </p>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)',
                    fontSize: '0.84rem',
                    color: 'var(--text-main)',
                    lineHeight: 1.55
                  }}
                >
                  <strong>All ACC services are completely free of charge.</strong> Do not pay any facilitation fee
                  to lodge a complaint, attend IHADR mediation, or request status updates.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
