import React, { useState, useEffect } from 'react';
import { CitizenProfile, ComplaintCase, NavTab } from '../types';
import { CASE_STAGES } from '../utils/accData';
import { formatDateTime } from '../utils/triageEngine';
import { getLocalizedGreeting, getLocalizedShortStageBadge, tr, trBlock } from '../utils/i18n';

interface DashboardPageProps {
  user: CitizenProfile;
  complaints: ComplaintCase[];
  draftsCount: number;
  onNavigateTab: (tab: NavTab) => void;
  onOpenCaseDetail: (complaint: ComplaintCase, editMode?: boolean) => void;
  onOpenVoiceAgent: () => void;
  onAskJuriQuick: (prompt: string) => void;
}

const ITEMS_PER_PAGE = 5;

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  complaints,
  draftsCount,
  onNavigateTab,
  onOpenCaseDetail
}) => {
  const lang = user.notification_settings.language;
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [greeting, setGreeting] = useState<string>(() => getLocalizedGreeting(lang));

  useEffect(() => {
    const updateClock = () => setGreeting(getLocalizedGreeting(lang, new Date()));
    updateClock();
    const timer = setInterval(updateClock, 30000);
    return () => clearInterval(timer);
  }, [lang]);

  const inProgressComplaints = complaints.filter((c) => c.stageIndex < 4);
  const activeCount = inProgressComplaints.length;
  const resolvedCount = complaints.filter((c) => c.stageIndex === 4).length;
  const adrCount = complaints.filter((c) => c.adrEligible).length;

  const q = searchQuery.trim().toLowerCase();
  const filteredComplaints = inProgressComplaints.filter(
    (c) =>
      !q ||
      c.id.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.advocateName.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
  );

  const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedComplaints = filteredComplaints.slice(
    (safePage - 1) * ITEMS_PER_PAGE,
    safePage * ITEMS_PER_PAGE
  );

  return (
    <div className="tab-view active">
      {/* Top Official ACC Citizen Accountability Banner with Embedded Summary Metrics */}
      <div
        className="glass-card"
        style={{
          padding: '20px 24px',
          background: 'linear-gradient(135deg, var(--acc-accent-soft) 0%, var(--acc-mahogany-soft) 100%)',
          border: '1px solid var(--acc-accent-border)',
          borderLeft: '5px solid #94510d',
          borderRight: '5px solid #94510d',
          display: 'flex',
          alignItems: 'stretch',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '18px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: '1 1 320px', minWidth: 0 }}>
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              background: 'var(--coat-badge-bg, #ffffff)',
              border: '1px solid var(--acc-accent-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '5px',
              flexShrink: 0,
              boxShadow: '0 4px 12px rgba(92, 58, 40, 0.12)'
            }}
          >
            <img
              src="/acc-coat-of-arms.png"
              alt="Republic of Kenya Coat of Arms"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
          <div>
            <div
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.09em',
                color: 'var(--acc-accent)',
                textTransform: 'uppercase',
                marginBottom: '2px'
              }}
            >
              {tr(
                lang,
                'Republic of Kenya • Advocates Complaints Commission',
                'Jamhuri ya Kenya • Tume ya Malalamiko ya Mawakili (ACC)'
              )}
            </div>
            <h2
              style={{
                fontSize: '1.22rem',
                fontWeight: 800,
                margin: 0,
                fontFamily: 'Plus Jakarta Sans',
                color: 'var(--acc-brand-heading)'
              }}
            >
              {greeting}! {tr(lang, 'Welcome to Dejury (Digital Evidence & Justice Registry)', 'Karibu Dejury (Sajili ya Kidijitali ya Ushahidi na Haki)')}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '3px' }}>
              {trBlock(
                lang,
                'Submit complaints, attach digital evidence, and track your case progress in real time.',
                'Wasilisha malalamiko, ambatanisha ushahidi wa kidijitali, na fuatilia maendeleo ya kesi yako.'
              )}
            </p>
          </div>
        </div>

        {/* Embedded Compact Metrics */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: '12px',
            flex: '1 1 420px',
            minWidth: 0
          }}
        >
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '14px',
              background: 'var(--glass-bg)',
              border: '1px solid var(--glass-border)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '4px'
            }}
          >
            <div className="metric-header">
              <span className="metric-title" style={{ fontSize: '0.72rem' }}>
                {tr(lang, 'ACTIVE & RESOLVED COMPLAINTS', 'MALALAMIKO YANAYOENDELEA NA YALIYOTATULIWA')}
              </span>
              <div className="metric-icon-badge cyan" style={{ width: '28px', height: '28px', fontSize: '0.82rem' }}>
                <i className="fa-solid fa-folder-tree"></i>
              </div>
            </div>
            <div className="metric-value" style={{ fontSize: '1.22rem', margin: '2px 0' }}>
              {activeCount} {tr(lang, 'Active', 'Yanayoendelea')}{' '}
              <span style={{ fontSize: '0.88rem', color: 'var(--acc-green-text)' }}>
                / {resolvedCount} {tr(lang, 'Resolved', 'Yaliyotatuliwa')}
              </span>
            </div>
          </div>

          <div
            style={{
              padding: '12px 16px',
              borderRadius: '14px',
              background: 'var(--glass-bg)',
              border: '1px solid var(--glass-border)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '4px'
            }}
          >
            <div className="metric-header">
              <span className="metric-title" style={{ fontSize: '0.72rem' }}>
                {tr(lang, 'ELIGIBLE FOR QUICK MEDIATION', 'YANAYOSTAHILI USULUHISHI WA HARAKA')}
              </span>
              <div className="metric-icon-badge lilac" style={{ width: '28px', height: '28px', fontSize: '0.82rem' }}>
                <i className="fa-solid fa-handshake-simple"></i>
              </div>
            </div>
            <div className="metric-value" style={{ fontSize: '1.22rem', margin: '2px 0' }}>
              {adrCount} {tr(lang, 'of', 'kati ya')} {complaints.length} {tr(lang, 'Cases', 'Kesi')}
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="acc-dashboard-main-grid">
        {/* LEFT COLUMN: Active / In-Progress Complaints Only */}
        <div className="glass-card" style={{ padding: '24px' }}>
          <div className="acc-submissions-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 className="acc-submissions-heading" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                {tr(lang, 'Complaints In Progress', 'Malalamiko Yanayoendelea')} ({activeCount})
              </h3>
              {draftsCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('cases')}
                  style={{
                    background: 'transparent',
                    color: 'var(--acc-accent)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {tr(lang, 'View All & Drafts', 'Tazama Yote na Rasimu')} ({draftsCount}) →
                </button>
              )}
            </div>

            <input
              type="text"
              className="acc-submissions-search"
              placeholder={tr(
                lang,
                'Filter active complaints by reference number or advocate...',
                'Tafuta malalamiko kwa nambari ya kumbukumbu au wakili...'
              )}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
            />

            <div className="acc-submissions-box">
              {paginatedComplaints.length === 0 ? (
                <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                  {searchQuery.trim() ? (
                    <>No in-progress complaints matching "{searchQuery}".</>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                      <span>
                        {tr(
                          lang,
                          'You have no complaints currently in progress.',
                          'Huna malalamiko yanayoendelea kwa sasa.'
                        )}
                      </span>
                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="action-btn-primary"
                          onClick={() => onNavigateTab('submit')}
                        >
                          <i className="fa-solid fa-plus"></i>
                          <span>{tr(lang, 'Submit Complaint', 'Wasilisha Malalamiko')}</span>
                        </button>
                        <button
                          type="button"
                          className="action-btn-secondary"
                          onClick={() => onNavigateTab('cases')}
                        >
                          <span>{tr(lang, 'View My Complaints', 'Tazama Malalamiko Yangu')}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                paginatedComplaints.map((c) => (
                  <div
                    key={c.id}
                    className="acc-submission-row"
                    onClick={() => onOpenCaseDetail(c, false)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenCaseDetail(c, false);
                      }
                    }}
                  >
                    {/* Top Row: ID + Split Stage Badge on Left, Category + Submitted Time on Right */}
                    <div className="acc-submission-top">
                      <div>
                        <div className="acc-submission-id">{c.id}</div>
                        <div className="acc-stage-split-badge">
                          <span className="acc-stage-split-left">{tr(lang, 'STAGE', 'HATUA')}</span>
                          <span className={`acc-stage-split-right ${c.stageIndex < 4 ? 'in-progress' : ''}`}>
                            {getLocalizedShortStageBadge(lang, c.stageIndex)}
                          </span>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-main)' }}>
                          {c.category}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          Submitted {formatDateTime(c.submittedAt)}
                        </div>
                      </div>
                    </div>

                    {/* Concise Highlight + Modal Trigger Hint */}
                    <div className="acc-submission-highlight">
                      <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                        {c.title}
                        {c.advocateName &&
                          !c.title.toLowerCase().includes(c.advocateName.toLowerCase()) && (
                            <span style={{ color: 'var(--text-muted)' }}> • {c.advocateName}</span>
                          )}
                      </span>
                      <span
                        style={{
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          color: 'var(--acc-accent)',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {tr(lang, 'View Case', 'Tazama Kesi')}{' '}
                        <i className="fa-solid fa-arrow-up-right-from-square" style={{ fontSize: '0.68rem', marginLeft: '3px' }}></i>
                      </span>
                    </div>

                    {/* Clean 5-Step Progress Indicator */}
                    <div className="acc-mini-stepper">
                      {CASE_STAGES.map((st) => {
                        const isDone = st.index < c.stageIndex || c.stageIndex === 4;
                        const isCurrent = st.index === c.stageIndex && c.stageIndex !== 4;
                        return (
                          <div
                            key={st.index}
                            className={`acc-mini-step ${isDone ? 'done' : isCurrent ? 'current' : ''}`}
                          >
                            <div className="acc-mini-step-bar" />
                            <span className="acc-mini-step-label">{st.shortLabel}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Pagination Row matching Picha.jpeg */}
            <div className="acc-pagination-row">
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  className={`acc-page-btn ${safePage === pageNum ? 'active' : ''}`}
                >
                  {pageNum}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Official ACC Secretariat Contact Card */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Official ACC Secretariat Contact Details Card */}
          <div className="glass-card" style={{ padding: '20px 22px', borderTop: '3px solid #94510d' }}>
            <h4 style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: '12px', color: 'var(--acc-brand-heading)' }}>
              {tr(lang, 'Official ACC Secretariat Desk', 'Dawati Rasmi la Sekretarieti ya ACC')}
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    background: '#684034',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.85rem',
                    flexShrink: 0
                  }}
                >
                  <i className="fa-regular fa-clock"></i>
                </div>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)' }}>Mon to Fri 8:00-5:00</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Working hours</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    background: '#684034',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.85rem',
                    flexShrink: 0
                  }}
                >
                  <i className="fa-solid fa-location-dot"></i>
                </div>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)' }}>Coop Bank Hse, 20th Floor</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Haile Selassie Ave, Nairobi • Location</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    background: '#684034',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.85rem',
                    flexShrink: 0
                  }}
                >
                  <i className="fa-solid fa-phone"></i>
                </div>
                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-main)' }}>0181804317 / 0181804319</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>acc@ag.go.ke • +254-20-2224029</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
