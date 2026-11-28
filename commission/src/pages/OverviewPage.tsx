import React from 'react';
import { ComplaintCase } from '../types';
import { API_BASE_URL, CommissionAnalytics, CommissionStaff, formatDateTime, formatKes } from '../api/client';
import { CommissionTab } from '../components/CommissionHeader';
import { COMMISSION_STAGES } from '../components/CommissionCaseModal';

interface OverviewPageProps {
  staff: CommissionStaff;
  complaints: ComplaintCase[];
  analytics: CommissionAnalytics | null;
  onSelectCase: (c: ComplaintCase) => void;
  onNavigateTab: (tab: CommissionTab) => void;
}

const getShortStageBadge = (stageIndex: number): string => {
  switch (stageIndex) {
    case 0:
      return 'INTAKE & REVIEW';
    case 1:
      return 'ASSESSMENT';
    case 2:
      return 'ADR ROUTING';
    case 3:
      return 'INVESTIGATION';
    case 4:
      return 'RESOLVED';
    default:
      return 'IN PROGRESS';
  }
};

export const OverviewPage: React.FC<OverviewPageProps> = ({
  staff,
  complaints,
  analytics,
  onSelectCase,
  onNavigateTab
}) => {
  const activeCases = complaints.filter((c) => c.stageIndex < 4);
  const resolvedCases = complaints.filter((c) => c.stageIndex === 4);
  const criticalCases = complaints.filter((c) => c.urgency === 'Critical' && c.stageIndex < 4);
  const totalClaimed = complaints.reduce((acc, c) => acc + (c.claimedAmountKes || 0), 0);
  const totalRecovered = complaints.reduce((acc, c) => acc + (c.recoveredAmountKes || 0), 0);

  const stageCounts = COMMISSION_STAGES.map((st) => ({
    ...st,
    count: complaints.filter((c) => c.stageIndex === st.index).length
  }));

  const priorityQueue = complaints
    .slice()
    .sort((a, b) => {
      if (a.stageIndex === 4 && b.stageIndex !== 4) return 1;
      if (b.stageIndex === 4 && a.stageIndex !== 4) return -1;
      if (a.urgency === 'Critical' && b.urgency !== 'Critical') return -1;
      if (b.urgency === 'Critical' && a.urgency !== 'Critical') return 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    })
    .slice(0, 4);

  return (
    <div className="tab-view active">
      {/* Top Official ACC Commission Banner with matching Left & Right #94510d Borders */}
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
              Office of the Attorney General • Advocates Complaints Commission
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
              Commission Command Desk — {staff.name}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '3px' }}>
              Triage citizen complaints, issue Section 53 Show Cause orders, oversee Early ADR mediation, and enforce advocate restitution.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 215px), 1fr))',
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
                NATIONAL DOCKET QUEUE
              </span>
              <div className="metric-icon-badge cyan" style={{ width: '28px', height: '28px', fontSize: '0.82rem' }}>
                <i className="fa-solid fa-gavel"></i>
              </div>
            </div>
            <div className="metric-value" style={{ fontSize: '1.22rem', margin: '2px 0' }}>
              {activeCases.length} Active{' '}
              <span style={{ fontSize: '0.88rem', color: 'var(--acc-red-text)' }}>
                ({criticalCases.length} Critical)
              </span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Total Docket: {complaints.length}</span>
              <span style={{ color: 'var(--acc-green-text)', fontWeight: 700 }}>{resolvedCases.length} Closed</span>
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
                CLIENT FUNDS RESTITUTION
              </span>
              <div className="metric-icon-badge green" style={{ width: '28px', height: '28px', fontSize: '0.82rem' }}>
                <i className="fa-solid fa-coins"></i>
              </div>
            </div>
            <div className="metric-value" style={{ fontSize: '1.16rem', margin: '2px 0' }}>
              {formatKes(totalRecovered)}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Claimed: {formatKes(totalClaimed)}</span>
              <span style={{ color: 'var(--acc-accent)', fontWeight: 700 }}>
                {analytics?.kpis.repeatOffendersCount ?? 0} Repeat Alerts
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5-Stage Pipeline Distribution Bar */}
      <div className="glass-card" style={{ padding: '18px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 style={{ fontSize: '0.98rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
              Live 5-Stage Statutory Pipeline Distribution
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Live statutory stage distribution across all submitted citizen complaints
            </div>
          </div>
          <button
            type="button"
            className="action-btn-secondary"
            onClick={() => onNavigateTab('cases')}
            style={{ padding: '7px 14px', fontSize: '0.78rem' }}
          >
            <span>Open Full Docket</span>
            <i className="fa-solid fa-arrow-right"></i>
          </button>
        </div>

        <div className="stage-stepper" style={{ margin: 0 }}>
          {stageCounts.map((st) => (
            <div
              key={st.index}
              className={`stage-step ${st.count > 0 && st.index < 4 ? 'current' : st.index === 4 && st.count > 0 ? 'completed' : ''}`}
              onClick={() => onNavigateTab('cases')}
              style={{ cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.68rem', fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--text-muted)' }}>
                  STAGE 0{st.index + 1}
                </span>
                <span
                  style={{
                    fontFamily: 'JetBrains Mono',
                    fontSize: '0.95rem',
                    fontWeight: 800,
                    color: 'var(--acc-brand-heading)'
                  }}
                >
                  {st.count}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)' }}>{st.shortLabel}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Priority Queue & Recent Audit Activity */}
      <div className="dashboard-columns">
        <div className="acc-submissions-box">
          <div className="acc-submissions-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 className="acc-submissions-title">Priority Counsel Action Queue</h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Click any complaint to review exhibits, advance its stage, or record an official ruling
              </div>
            </div>
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => onNavigateTab('cases')}
              style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            >
              <i className="fa-solid fa-folder-open"></i>
              <span>All {complaints.length} Cases</span>
            </button>
          </div>

          <div className="acc-submissions-list">
            {priorityQueue.map((c) => (
              <div
                key={c.id}
                className="acc-submission-row"
                onClick={() => onSelectCase(c)}
              >
                <div className="acc-submission-top">
                  <div>
                    <div className="acc-submission-id">{c.id}</div>
                    <div className="acc-stage-split-badge">
                      <span className="acc-stage-split-left">STAGE</span>
                      <span className={`acc-stage-split-right ${c.stageIndex < 4 ? 'in-progress' : ''}`}>
                        {getShortStageBadge(c.stageIndex)}
                      </span>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {c.category} • <span style={{ color: 'var(--acc-accent)' }}>{formatKes(c.claimedAmountKes)}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Complainant: {c.complainantName} • Updated {formatDateTime(c.updatedAt)}
                    </div>
                  </div>
                </div>

                <div className="acc-submission-highlight">
                  <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                    {c.advocateName
                      ? c.title
                          .replace(new RegExp(`\\s*[—–\\-|•]\\s*${c.advocateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '')
                          .trim() || c.category
                      : c.title}
                    {c.advocateName && (
                      <span style={{ color: 'var(--text-muted)' }}> • Respondent: {c.advocateName}</span>
                    )}
                  </span>
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--acc-accent)', whiteSpace: 'nowrap' }}>
                    Review & Act <i className="fa-solid fa-gavel" style={{ fontSize: '0.7rem', marginLeft: '4px' }}></i>
                  </span>
                </div>

                <div className="acc-mini-stepper">
                  {COMMISSION_STAGES.map((st) => {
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
            ))}
          </div>
        </div>

        {/* Right Column: Live Audit Feed & Quick Links */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="glass-card" style={{ padding: '20px 22px', borderTop: '3px solid #94510d' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h4 style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
                Recent Cross-Portal Activity
              </h4>
              <button
                type="button"
                onClick={() => onNavigateTab('audit')}
                style={{ background: 'transparent', color: 'var(--acc-accent)', fontSize: '0.74rem', fontWeight: 700, cursor: 'pointer' }}
              >
                Full Log →
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(analytics?.auditLogs || []).slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '9px 11px',
                    borderRadius: '10px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    <span style={{ fontWeight: 800, color: log.portal === 'commission' ? 'var(--acc-accent)' : 'var(--acc-green-text)' }}>
                      {log.portal.toUpperCase()}
                    </span>
                    <span>{formatDateTime(log.timestamp)}</span>
                  </div>
                  <div style={{ fontSize: '0.79rem', fontWeight: 600, color: 'var(--text-main)', marginTop: '3px' }}>
                    {log.summary}
                  </div>
                </div>
              ))}
              {(!analytics?.auditLogs || analytics.auditLogs.length === 0) && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Cross-portal events from Citizen & Commission desks appear here automatically.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* Ageing, Counsel Workload, County & Misconduct Analytics + Quarterly Export */}
      <div className="glass-card" style={{ padding: '20px 22px', marginTop: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              ACCMIS Executive Reporting — Case Ageing, Workload &amp; County Analytics
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Live operational breakdowns for OAG reporting, SLA tracking, and resource allocation
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="action-btn-primary"
              style={{ padding: '7px 13px', fontSize: '0.76rem' }}
              onClick={() => {
                const headers = ['Case ID', 'Complainant', 'County', 'Advocate', 'LSK No', 'Category', 'Stage', 'Urgency', 'Claimed KES', 'Recovered KES', 'Channel', 'Submitted At'];
                const rows = complaints.map((c) => [
                  c.id,
                  `"${(c.complainantName || '').replace(/"/g, '""')}"`,
                  `"${(c.complainantCounty || '').replace(/"/g, '""')}"`,
                  `"${(c.advocateName || '').replace(/"/g, '""')}"`,
                  c.advocateLskNumber || '',
                  `"${(c.category || '').replace(/"/g, '""')}"`,
                  `"${(c.status || '').replace(/"/g, '""')}"`,
                  c.urgency,
                  c.claimedAmountKes || 0,
                  c.recoveredAmountKes || 0,
                  c.intakeChannel || 'Online',
                  c.submittedAt || ''
                ]);
                const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `ACCMIS_Quarterly_Report_${new Date().toISOString().slice(0, 10)}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <i className="fa-solid fa-file-csv"></i>
              <span>Export Quarterly Report (CSV)</span>
            </button>
            <a
              href={`${API_BASE_URL}/docs`}
              target="_blank"
              rel="noreferrer"
              className="action-btn-secondary"
              style={{ textDecoration: 'none', padding: '7px 13px', fontSize: '0.76rem' }}
            >
              <i className="fa-solid fa-code"></i>
              <span>OpenAPI Docs</span>
            </a>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
          {/* Case Ageing */}
          <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
              Open Case Ageing
            </div>
            {(analytics?.ageingBuckets || []).map((b) => (
              <div key={b.bucket} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '4px 0', borderBottom: '1px dashed var(--subtle-border)' }}>
                <span>{b.bucket}</span>
                <strong>{b.count}</strong>
              </div>
            ))}
          </div>

          {/* Counsel Workload */}
          <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
              Counsel Workload (Active / Total)
            </div>
            {(analytics?.counselWorkload || []).slice(0, 5).map((w) => (
              <div key={w.counsel} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.78rem', padding: '4px 0', borderBottom: '1px dashed var(--subtle-border)' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.counsel}</span>
                <strong>{w.active} / {w.total}</strong>
              </div>
            ))}
          </div>

          {/* Complaints by County */}
          <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
              Complaints by County
            </div>
            {(analytics?.byCounty || []).slice(0, 5).map((cty) => (
              <div key={cty.county} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', padding: '4px 0', borderBottom: '1px dashed var(--subtle-border)' }}>
                <span>{cty.county}</span>
                <strong>{cty.count}</strong>
              </div>
            ))}
          </div>

          {/* Top Misconduct Types */}
          <div style={{ padding: '14px', borderRadius: '12px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
              Top Misconduct Categories
            </div>
            {(analytics?.byMisconductCategory || []).slice(0, 5).map((cat) => (
              <div key={cat.category} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.78rem', padding: '4px 0', borderBottom: '1px dashed var(--subtle-border)' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.category}</span>
                <strong>{cat.count}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
