import React, { useState } from 'react';
import { ComplaintCase, ComplaintDraft } from '../types';
import { CASE_STAGES } from '../utils/accData';
import { formatDateTime } from '../utils/triageEngine';
import { getLocalizedShortStageBadge, PortalLanguage, tr } from '../utils/i18n';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';

interface MyComplaintsPageProps {
  language?: PortalLanguage;
  complaints: ComplaintCase[];
  drafts: ComplaintDraft[];
  onOpenCaseDetail: (complaint: ComplaintCase, editMode?: boolean) => void;
  onStartNewComplaint: () => void;
  onResumeDraft: (draft: ComplaintDraft) => void;
  onDeleteDraft: (draftId: string) => void;
}

const ITEMS_PER_PAGE = 5;

export const MyComplaintsPage: React.FC<MyComplaintsPageProps> = ({
  language = 'English',
  complaints,
  drafts,
  onOpenCaseDetail,
  onStartNewComplaint,
  onResumeDraft,
  onDeleteDraft
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'in_progress' | 'resolved' | 'drafts'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const q = search.trim().toLowerCase();

  // Sort submitted complaints with IN PROGRESS first, then RESOLVED, newest first within each group
  const sortedComplaints = complaints.slice().sort((a, b) => {
    const aInProgress = a.stageIndex < 4 ? 0 : 1;
    const bInProgress = b.stageIndex < 4 ? 0 : 1;
    if (aInProgress !== bInProgress) return aInProgress - bInProgress;
    return (b.updatedAt || b.submittedAt).localeCompare(a.updatedAt || a.submittedAt);
  });

  const filteredDrafts = drafts.filter(
    (d) =>
      !q ||
      d.titlePreview.toLowerCase().includes(q) ||
      d.advocatePreview.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q)
  );

  const filteredComplaints = sortedComplaints.filter((c) => {
    if (filterMode === 'in_progress' && c.stageIndex >= 4) return false;
    if (filterMode === 'resolved' && c.stageIndex < 4) return false;
    if (filterMode === 'drafts') return false;
    return (
      !q ||
      c.id.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.advocateName.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
    );
  });

  const inProgressCount = complaints.filter((c) => c.stageIndex < 4).length;
  const resolvedCount = complaints.filter((c) => c.stageIndex === 4).length;

  const showDraftsSection = (filterMode === 'all' || filterMode === 'drafts') && filteredDrafts.length > 0;
  const totalPages = Math.max(1, Math.ceil(filteredComplaints.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filteredComplaints.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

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
              {tr(language, 'My Complaints & Saved Drafts', 'Malalamiko Yangu na Rasimu Zilizohifadhiwa')}
            </h2>

            <button type="button" className="action-btn-primary" onClick={onStartNewComplaint}>
              <i className="fa-solid fa-plus"></i>
              <span>{tr(language, 'New Complaint', 'Malalamiko Mapya')}</span>
            </button>
          </div>

          {/* Filter Pills + Search */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {[
              { id: 'all', label: `${tr(language, 'All', 'Yote')} (${complaints.length + drafts.length})` },
              { id: 'in_progress', label: `${tr(language, 'In Progress', 'Yanayoendelea')} (${inProgressCount})` },
              { id: 'resolved', label: `${tr(language, 'Resolved', 'Yaliyotatuliwa')} (${resolvedCount})` },
              { id: 'drafts', label: `${tr(language, 'Saved Drafts', 'Rasimu')} (${drafts.length})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFilterMode(tab.id as any);
                  setCurrentPage(1);
                }}
                className={filterMode === tab.id ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: '0.78rem' }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            className="acc-submissions-search"
            placeholder={tr(
              language,
              'Search by complaint reference, title, advocate, or draft...',
              'Tafuta kwa nambari ya kumbukumbu, kichwa, wakili, au rasimu...'
            )}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
          />

          {/* SAVED DRAFTS SECTION */}
          {showDraftsSection && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: 'var(--acc-accent)'
                }}
              >
                {tr(language, 'Saved Drafts', 'Rasimu Zilizohifadhiwa')} ({filteredDrafts.length})
              </div>
              <div className="acc-submissions-box">
                {filteredDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="acc-submission-row"
                    style={{ borderLeft: '4px solid #94510d' }}
                    onClick={() => onResumeDraft(draft)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onResumeDraft(draft);
                      }
                    }}
                  >
                    <div className="acc-submission-top">
                      <div>
                        <div className="acc-submission-id">
                          {draft.titlePreview || tr(language, 'Untitled Complaint Draft', 'Rasimu ya Malalamiko Isiyo na Kichwa')}
                        </div>
                        <div className="acc-stage-split-badge">
                          <span className="acc-stage-split-left">{tr(language, 'DRAFT', 'RASIMU')}</span>
                          <span className="acc-stage-split-right in-progress">
                            {tr(language, `STEP ${draft.currentStep} OF 6`, `HATUA ${draft.currentStep} KATI YA 6`)}
                          </span>
                        </div>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
                          {draft.advocatePreview === 'Advocate details pending' || !draft.advocatePreview
                            ? tr(language, 'Advocate details pending', 'Maelezo ya wakili hayajajazwa')
                            : draft.advocatePreview}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {tr(language, 'Last saved', 'Ilihifadhiwa mwisho')} {formatDateTime(draft.updatedAt)}
                        </div>
                      </div>
                    </div>

                    <div className="acc-submission-highlight" style={{ alignItems: 'center' }}>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                        {tr(language, 'Click to continue where you left off.', 'Bofya ili kuendelea ulipoishia.')}
                      </span>
                      <div style={{ display: 'flex', gap: '8px' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="action-btn-primary"
                          onClick={() => onResumeDraft(draft)}
                          style={{ padding: '7px 14px', fontSize: '0.76rem' }}
                        >
                          <i className="fa-solid fa-pen-to-square"></i>
                          <span>{tr(language, 'Continue Draft', 'Endelea na Rasimu')}</span>
                        </button>
                        <button
                          type="button"
                          className="action-btn-secondary"
                          onClick={() =>
                            setConfirmDialog({
                              title: tr(language, 'Delete Saved Draft?', 'Futa Rasimu Iliyohifadhiwa?'),
                              message: tr(
                                language,
                                `Are you sure you want to permanently delete "${draft.titlePreview || 'Untitled Complaint Draft'}"? All unsaved entries in this draft will be lost.`,
                                `Je, una uhakika unataka kufuta kabisa "${draft.titlePreview || 'Rasimu ya Malalamiko'}"? Maelezo yote katika rasimu hii yatapotea.`
                              ),
                              confirmLabel: tr(language, 'Delete Draft', 'Futa Rasimu'),
                              variant: 'danger',
                              onConfirm: () => onDeleteDraft(draft.id)
                            })
                          }
                          style={{
                            padding: '7px 12px',
                            fontSize: '0.76rem',
                            color: 'var(--acc-red-text)',
                            borderColor: 'var(--acc-red-border)'
                          }}
                          title={tr(language, 'Delete Draft', 'Futa Rasimu')}
                        >
                          <i className="fa-solid fa-trash-can"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUBMITTED COMPLAINTS SECTION */}
          {filterMode !== 'drafts' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {showDraftsSection && filteredComplaints.length > 0 && (
                <div
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    marginTop: '6px'
                  }}
                >
                  {tr(language, 'Submitted Complaints', 'Malalamiko Yaliyowasilishwa')} ({filteredComplaints.length})
                </div>
              )}

              <div className="acc-submissions-box">
                {paginated.length === 0 ? (
                  !showDraftsSection && (
                    <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      {search.trim()
                        ? tr(language, `No complaints matching "${search}".`, `Hakuna malalamiko yanayolingana na "${search}".`)
                        : tr(language, 'No complaints recorded yet. Click "New Complaint" to begin.', 'Bado hakuna malalamiko yaliyosajiliwa. Bofya "Malalamiko Mapya" kuanza.')}
                    </div>
                  )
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
                            <span className="acc-stage-split-left">{tr(language, 'STAGE', 'HATUA')}</span>
                            <span className={`acc-stage-split-right ${c.stageIndex < 4 ? 'in-progress' : ''}`}>
                              {getLocalizedShortStageBadge(language, c.stageIndex)}
                            </span>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-main)' }}>
                            {c.category}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {tr(language, 'Submitted', 'Iliwasilishwa')} {formatDateTime(c.submittedAt)}
                          </div>
                        </div>
                      </div>

                      <div className="acc-submission-highlight">
                        <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                          {c.title}
                          {c.advocateName &&
                            !c.title.toLowerCase().includes(c.advocateName.toLowerCase()) && (
                              <span style={{ color: 'var(--text-muted)' }}> • {c.advocateName}</span>
                            )}
                        </span>
                        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--acc-accent)', whiteSpace: 'nowrap' }}>
                          {tr(language, 'View Case', 'Tazama Kesi')}{' '}
                          <i className="fa-solid fa-arrow-up-right-from-square" style={{ fontSize: '0.68rem', marginLeft: '3px' }}></i>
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
                              <span className="acc-mini-step-label">{getLocalizedShortStageBadge(language, st.index)}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {filteredComplaints.length > ITEMS_PER_PAGE && (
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
              )}
            </div>
          )}

          {filterMode === 'drafts' && filteredDrafts.length === 0 && (
            <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              {tr(
                language,
                'You have no saved complaint drafts. Any unfinished complaint form is saved here automatically.',
                'Huna rasimu zozote za malalamiko zilizohifadhiwa. Fomu yoyote ambayo haijakamilika huhifadhiwa hapa kiotomatiki.'
              )}
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
