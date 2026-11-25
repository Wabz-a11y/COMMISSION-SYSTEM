import React, { useState } from 'react';
import { ComplaintCase, NavTab } from '../types';
import { CASE_STAGES } from '../utils/accData';
import { formatDateTime } from '../utils/triageEngine';

interface MyComplaintsPageProps {
  complaints: ComplaintCase[];
  onOpenCaseDetail: (complaint: ComplaintCase, editMode?: boolean) => void;
  onNavigateTab: (tab: NavTab) => void;
}

const ITEMS_PER_PAGE = 5;

const getShortStageBadge = (stageIndex: number): string => {
  switch (stageIndex) {
    case 0:
      return 'INTAKE & OCR';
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

export const MyComplaintsPage: React.FC<MyComplaintsPageProps> = ({
  complaints,
  onOpenCaseDetail,
  onNavigateTab
}) => {
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const q = search.trim().toLowerCase();
  const filtered = complaints.filter(
    (c) =>
      !q ||
      c.id.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.advocateName.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  return (
    <div className="tab-view active">
      <div className="glass-card" style={{ padding: '26px 28px' }}>
        <div className="acc-submissions-section">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              paddingBottom: '12px',
              borderBottom: '1px solid var(--subtle-border)'
            }}
          >
            <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              Your Past Submissions
            </h2>

            <button className="action-btn-primary" onClick={() => onNavigateTab('submit')}>
              <i className="fa-solid fa-plus"></i>
              <span>Submit Complaint</span>
            </button>
          </div>

          <input
            type="text"
            className="acc-submissions-search"
            placeholder="Search using complaint reference number..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
          />

          <div className="acc-submissions-box">
            {paginated.length === 0 ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                No submissions matching "{search}".
              </div>
            ) : (
              paginated.map((c) => (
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
                      <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        {c.category}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Submitted {formatDateTime(c.submittedAt)}
                      </div>
                    </div>
                  </div>

                  <div className="acc-submission-highlight">
                    <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                      {c.title} <span style={{ color: 'var(--text-muted)' }}>• {c.advocateName}</span>
                    </span>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--acc-accent)', whiteSpace: 'nowrap' }}>
                      View Case <i className="fa-solid fa-arrow-up-right-from-square" style={{ fontSize: '0.68rem', marginLeft: '3px' }}></i>
                    </span>
                  </div>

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
    </div>
  );
};
