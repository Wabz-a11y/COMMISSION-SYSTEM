import React, { useState } from 'react';
import { ComplaintCase } from '../types';
import { formatDateTime, formatKes } from '../api/client';
import { COMMISSION_STAGES } from '../components/CommissionCaseModal';

interface CasesDocketPageProps {
  complaints: ComplaintCase[];
  onSelectCase: (c: ComplaintCase) => void;
}

const ITEMS_PER_PAGE = 6;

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

export const CasesDocketPage: React.FC<CasesDocketPageProps> = ({ complaints, onSelectCase }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const q = searchQuery.trim().toLowerCase();
  const filtered = complaints.filter((c) => {
    const matchesSearch =
      !q ||
      c.id.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.complainantName.toLowerCase().includes(q) ||
      c.advocateName.toLowerCase().includes(q) ||
      c.advocateLskNumber.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q);
    const matchesStage = stageFilter === 'ALL' || String(c.stageIndex) === stageFilter;
    const matchesUrgency = urgencyFilter === 'ALL' || c.urgency === urgencyFilter;
    return matchesSearch && matchesStage && matchesUrgency;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  return (
    <div className="tab-view active">
      <div className="acc-submissions-box">
        <div className="acc-submissions-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
            <div>
              <h2 className="acc-submissions-title">Master ACC Complaints Docket ({filtered.length})</h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Inspect sworn Help Form particulars, review attached evidence, and issue stage progressions or rulings
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              alignItems: 'center'
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 320px', minWidth: '240px' }}>
              <i
                className="fa-solid fa-magnifying-glass"
                style={{
                  position: 'absolute',
                  left: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-dim)',
                  fontSize: '0.85rem',
                  pointerEvents: 'none'
                }}
              ></i>
              <input
                type="text"
                className="acc-submissions-search-input"
                style={{ paddingLeft: '38px', paddingRight: searchQuery ? '34px' : '16px' }}
                placeholder="Search by case ref, complainant, advocate, LSK no, or category..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  aria-label="Clear search"
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer'
                  }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <select
              className="form-select"
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', minWidth: '185px', height: '42px' }}
            >
              <option value="ALL">All 5 Stages</option>
              {COMMISSION_STAGES.map((s) => (
                <option key={s.index} value={String(s.index)}>
                  Stage {s.index + 1}: {s.shortLabel}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              value={urgencyFilter}
              onChange={(e) => {
                setUrgencyFilter(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', minWidth: '155px', height: '42px' }}
            >
              <option value="ALL">All Priorities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Standard">Standard</option>
            </select>
          </div>
        </div>

        <div className="acc-submissions-list">
          {pageItems.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No complaints match your current docket filters.
            </div>
          ) : (
            pageItems.map((c) => (
              <div key={c.id} className="acc-submission-row" onClick={() => onSelectCase(c)}>
                <div className="acc-submission-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <div className="acc-submission-id">{c.id}</div>
                    <div className="acc-stage-split-badge">
                      <span className="acc-stage-split-left">STAGE</span>
                      <span className={`acc-stage-split-right ${c.stageIndex < 4 ? 'in-progress' : ''}`}>
                        {getShortStageBadge(c.stageIndex)}
                      </span>
                    </div>
                    <span className={`pill-tag ${c.urgency === 'Critical' ? 'danger' : c.urgency === 'High' ? 'gold' : 'bronze'}`}>
                      {c.urgency}
                    </span>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {c.category} • <span style={{ color: 'var(--acc-accent)' }}>{formatKes(c.claimedAmountKes)}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                      Assigned: {c.assignedCounsel} • Filed {formatDateTime(c.submittedAt)}
                    </div>
                  </div>
                </div>

                <div className="acc-submission-highlight">
                  <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                    {c.title} • <strong>Complainant:</strong> {c.complainantName}
                    {c.advocateName && !c.title.toLowerCase().includes(c.advocateName.toLowerCase()) ? (
                      <>
                        {' '}vs. <strong>{c.advocateName}</strong> ({c.advocateLskNumber})
                      </>
                    ) : (
                      <> ({c.advocateLskNumber})</>
                    )}
                  </span>
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--acc-accent)', whiteSpace: 'nowrap' }}>
                    Open Counsel Modal <i className="fa-solid fa-arrow-up-right-from-square" style={{ fontSize: '0.68rem', marginLeft: '4px' }}></i>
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
            ))
          )}
        </div>

        <div className="acc-pagination-row">
          {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setCurrentPage(p)}
              className={`acc-page-btn ${safePage === p ? 'active' : ''}`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
