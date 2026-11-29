import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ComplaintCase, DocumentExhibitCategory, EvidenceAttachment, LegalMatterType } from '../types';
import {
  commissionRegisterIntakeApi,
  commissionUploadExhibitApi,
  formatDateTime,
  formatKes
} from '../api/client';
import { ACC_DIVISIONS, COMMISSION_STAGES } from '../components/CommissionCaseModal';

interface CasesDocketPageProps {
  complaints: ComplaintCase[];
  token: string;
  onSelectCase: (c: ComplaintCase) => void;
  onIntakeRegistered?: (c: ComplaintCase) => void;
}

const ITEMS_PER_PAGE = 6;

const KENYA_COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi',
  'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos',
  'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa', "Murang'a",
  'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri',
  'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans-Nzoia',
  'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'
];

const LEGAL_MATTER_TYPES: LegalMatterType[] = [
  'Conveyancing / Land Sale Proceeds',
  'Insurance Payout / Personal Injury',
  'Probate & Succession Estate',
  'Commercial / Civil Litigation',
  'Employment / Labor Award',
  'Matrimonial / Family Property',
  'Criminal Defence / Appeal',
  'Other'
];

const INTAKE_CHANNEL_OPTIONS: {
  value: 'Walk-In' | 'Email' | 'Outreach';
  label: string;
  sub: string;
  icon: string;
}[] = [
    {
      value: 'Walk-In',
      label: 'Walk-In Counter',
      sub: '20th Flr, Coop Bank Hse',
      icon: 'fa-solid fa-person-walking'
    },
    {
      value: 'Email',
      label: 'Email / Postal',
      sub: 'acc@ag.go.ke',
      icon: 'fa-solid fa-envelope-open-text'
    },
    {
      value: 'Outreach',
      label: 'Regional Outreach',
      sub: 'Legal Aid / County Clinic',
      icon: 'fa-solid fa-map-location-dot'
    }
  ];

const getShortStageBadge = (stageIndex: number): string => {
  switch (stageIndex) {
    case 0:
      return 'REGISTRY';
    case 1:
      return 'REVIEW & INV.';
    case 2:
      return 'IHADR / ADR';
    case 3:
      return 'PROSECUTION';
    case 4:
      return 'CLOSED';
    default:
      return 'IN PROGRESS';
  }
};

const getInferredDivision = (c: ComplaintCase): string =>
  c.currentDivision ||
  (c.stageIndex === 0
    ? 'Registry Division'
    : c.stageIndex === 1
      ? 'Review & Investigation Division'
      : c.stageIndex === 2
        ? 'IHADR Division'
        : c.stageIndex === 3
          ? 'Prosecution Division'
          : 'Closed / Archived');

export const CasesDocketPage: React.FC<CasesDocketPageProps> = ({
  complaints,
  token,
  onSelectCase,
  onIntakeRegistered
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [divisionFilter, setDivisionFilter] = useState<string>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [intakeChannel, setIntakeChannel] = useState<'Walk-In' | 'Email' | 'Outreach'>('Walk-In');
  const [wComplainant, setWComplainant] = useState('');
  const [wIdNum, setWIdNum] = useState('');
  const [wPhone, setWPhone] = useState('');
  const [wEmail, setWEmail] = useState('');
  const [wCounty, setWCounty] = useState('Nairobi');
  const [wAdvocate, setWAdvocate] = useState('');
  const [wLsk, setWLsk] = useState('');
  const [wLawFirm, setWLawFirm] = useState('');
  const [wCategory, setWCategory] = useState('Withholding Client Funds');
  const [wMatterType, setWMatterType] = useState<LegalMatterType>('Conveyancing / Land Sale Proceeds');
  const [wIncidentDate, setWIncidentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wClaimed, setWClaimed] = useState('0');
  const [wNarrative, setWNarrative] = useState('');
  const [wExhibitCategory, setWExhibitCategory] = useState<DocumentExhibitCategory>('Sworn Affidavit');
  const [wAttachments, setWAttachments] = useState<EvidenceAttachment[]>([]);
  const [uploadingWalkInFile, setUploadingWalkInFile] = useState(false);
  const [savingWalkIn, setSavingWalkIn] = useState(false);
  const [walkInError, setWalkInError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const resultsListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showWalkInModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingWalkIn && !uploadingWalkInFile) {
        setShowWalkInModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showWalkInModal, savingWalkIn, uploadingWalkInFile]);

  const resetWalkInForm = () => {
    setIntakeChannel('Walk-In');
    setWComplainant('');
    setWIdNum('');
    setWPhone('');
    setWEmail('');
    setWCounty('Nairobi');
    setWAdvocate('');
    setWLsk('');
    setWLawFirm('');
    setWCategory('Withholding Client Funds');
    setWMatterType('Conveyancing / Land Sale Proceeds');
    setWIncidentDate(new Date().toISOString().slice(0, 10));
    setWClaimed('0');
    setWNarrative('');
    setWExhibitCategory('Sworn Affidavit');
    setWAttachments([]);
    setWalkInError(null);
  };

  const handleWalkInFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingWalkInFile(true);
    setWalkInError(null);
    try {
      const uploaded: EvidenceAttachment[] = [];
      for (const file of files) {
        const attachment = await commissionUploadExhibitApi(file, wExhibitCategory);
        uploaded.push(attachment);
      }
      setWAttachments((prev) => [...prev, ...uploaded]);
    } catch (err: any) {
      setWalkInError(err?.message || 'Failed to upload scanned document. Please try again.');
    } finally {
      setUploadingWalkInFile(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    stageFilter !== 'ALL' ||
    divisionFilter !== 'ALL' ||
    urgencyFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchQuery('');
    setStageFilter('ALL');
    setDivisionFilter('ALL');
    setUrgencyFilter('ALL');
    setCurrentPage(1);
    searchInputRef.current?.focus();
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      searchInputRef.current?.focus();
      setCurrentPage(1);
      return;
    }
    setSearchQuery(trimmed);
    setCurrentPage(1);
    resultsListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleRegisterWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wComplainant.trim() || !wAdvocate.trim() || !wNarrative.trim()) {
      setWalkInError('Please complete Complainant Full Name, Respondent Advocate Name, and Complaint Summary.');
      return;
    }
    setSavingWalkIn(true);
    setWalkInError(null);
    try {
      const res = await commissionRegisterIntakeApi(token, {
        complainantName: wComplainant.trim(),
        complainantIdNumber: wIdNum.trim(),
        complainantPhone: wPhone.trim(),
        complainantEmail: wEmail.trim(),
        complainantCounty: wCounty.trim() || 'Nairobi',
        advocateName: wAdvocate.trim(),
        advocateLskNumber: wLsk.trim() || 'LSK/PENDING',
        lawFirmName: wLawFirm.trim() || undefined,
        category: wCategory,
        legalMatterType: wMatterType,
        incidentDate: wIncidentDate || undefined,
        claimedAmountKes: Number(wClaimed || 0),
        narrative: wNarrative.trim(),
        intakeChannel,
        evidence: wAttachments.length > 0 ? wAttachments : undefined
      });
      onIntakeRegistered?.(res.complaint);
      setShowWalkInModal(false);
      resetWalkInForm();
      setSearchQuery('');
      setStageFilter('ALL');
      setDivisionFilter('ALL');
      setUrgencyFilter('ALL');
      setCurrentPage(1);
    } catch (err: any) {
      setWalkInError(err?.message || 'Failed to log offline complaint.');
    } finally {
      setSavingWalkIn(false);
    }
  };

  const filtered = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    return complaints.filter((c) => {
      const inferredDiv = getInferredDivision(c);
      let matchesSearch = true;

      if (tokens.length > 0) {
        const searchableText = [
          c.id,
          c.trackingNumber,
          c.title,
          c.complainantName,
          c.complainantEmail,
          c.complainantPhone,
          c.complainantIdNumber,
          c.complainantCounty,
          c.advocateName,
          c.advocateLskNumber,
          c.lawFirmName,
          c.category,
          c.legalMatterType,
          c.assignedCounsel,
          c.status,
          c.urgency,
          c.intakeChannel,
          inferredDiv,
          c.narrative
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        matchesSearch = tokens.every((tok) => searchableText.includes(tok));
      }

      const matchesStage = stageFilter === 'ALL' || String(c.stageIndex) === stageFilter;
      const matchesDivision = divisionFilter === 'ALL' || inferredDiv === divisionFilter;
      const matchesUrgency = urgencyFilter === 'ALL' || c.urgency === urgencyFilter;
      return matchesSearch && matchesStage && matchesDivision && matchesUrgency;
    });
  }, [complaints, searchQuery, stageFilter, divisionFilter, urgencyFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  return (
    <div className="tab-view active">
      <div className="acc-submissions-box">
        <div className="acc-submissions-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '14px' }}>
            <div>
              <h2 className="acc-submissions-title">
                Master ACC Complaints Docket ({filtered.length}
                {hasActiveFilters ? ` of ${complaints.length}` : ''})
              </h2>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Inspect sworn Help Form particulars, review attached evidence, and issue stage progressions or rulings
              </div>
            </div>
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => {
                setWalkInError(null);
                setShowWalkInModal(true);
              }}
              title="Register a complaint received at the Registry walk-in counter, by email, or during regional outreach"
              style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            >
              <i className="fa-solid fa-file-circle-plus"></i>
              <span>Register Walk-In / Email Intake</span>
            </button>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px',
              alignItems: 'center'
            }}
          >
            <div style={{ display: 'flex', flex: '1 1 360px', minWidth: '240px', gap: '8px', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1 }}>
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
                  ref={searchInputRef}
                  type="text"
                  className="acc-submissions-search-input"
                  style={{ paddingLeft: '38px', paddingRight: searchQuery ? '34px' : '16px' }}
                  placeholder="Search by case ref, tracking no, complainant, advocate, LSK no, county, or category..."
                  aria-label="Search Master ACC Complaints Docket"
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
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    title="Clear search"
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
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer'
                    }}
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="action-btn-primary"
                style={{ height: '42px', padding: '0 16px', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                aria-label="Search complaints"
              >
                <i className="fa-solid fa-magnifying-glass"></i>
                <span>Search</span>
              </button>
            </div>

            <select
              className="form-select"
              aria-label="Filter by stage"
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
              aria-label="Filter by division"
              value={divisionFilter}
              onChange={(e) => {
                setDivisionFilter(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', minWidth: '195px', height: '42px' }}
            >
              <option value="ALL">All ACC Divisions</option>
              {ACC_DIVISIONS.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>

            <select
              className="form-select"
              aria-label="Filter by priority"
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

            {hasActiveFilters && (
              <button
                type="button"
                className="action-btn-secondary"
                onClick={handleResetFilters}
                style={{ height: '42px', padding: '0 14px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
              >
                <i className="fa-solid fa-rotate-left"></i>
                <span>Reset</span>
              </button>
            )}
          </form>
        </div>

        <div ref={resultsListRef} className="acc-submissions-list">
          {pageItems.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <div style={{ marginBottom: hasActiveFilters ? '12px' : 0 }}>
                {complaints.length === 0
                  ? 'No complaints have been registered in the ACC docket yet.'
                  : 'No complaints match your current docket search or filters.'}
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="action-btn-secondary"
                  onClick={handleResetFilters}
                  style={{ padding: '8px 16px', fontSize: '0.8rem' }}
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>Reset Search &amp; Filters</span>
                </button>
              )}
            </div>
          ) : (
            pageItems.map((c) => {
              const safeTitle = c.title || c.category || 'Complaint';
              const displayTitle = c.advocateName
                ? safeTitle
                  .replace(
                    new RegExp(`\\s*[—–\\-|•]\\s*${c.advocateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'),
                    ''
                  )
                  .trim() || c.category
                : safeTitle;

              return (
                <div
                  key={c.id}
                  className="acc-submission-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectCase(c)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCase(c);
                    }
                  }}
                >
                  <div className="acc-submission-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <div className="acc-submission-id">{c.id}</div>
                      <div className="acc-stage-split-badge">
                        <span className="acc-stage-split-left">STAGE</span>
                        <span
                          className={`acc-stage-split-right ${c.stageIndex < 4 && !c.abandonedByComplainant ? 'in-progress' : ''}`}
                          style={c.abandonedByComplainant ? { background: '#b91c1c' } : undefined}
                        >
                          {c.abandonedByComplainant ? 'ABANDONED' : getShortStageBadge(c.stageIndex)}
                        </span>
                      </div>
                      {c.abandonedByComplainant && (
                        <span className="pill-tag danger" title={c.abandonReason || 'Withdrawn by complainant'}>
                          Abandoned by Complainant
                        </span>
                      )}
                      {c.currentDivision && (
                        <span className="pill-tag mahogany" style={{ fontSize: '0.7rem' }}>
                          {c.currentDivision}
                        </span>
                      )}
                      <span className={`pill-tag ${c.urgency === 'Critical' ? 'danger' : c.urgency === 'High' ? 'gold' : 'bronze'}`}>
                        {c.urgency}
                      </span>
                      {c.intakeChannel && c.intakeChannel !== 'Online' && (
                        <span className="pill-tag bronze">{c.intakeChannel}</span>
                      )}
                      {c.duplicateWarning && (
                        <span className="pill-tag danger" title={c.duplicateWarning.reason}>
                          Possible Duplicate
                        </span>
                      )}
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        {c.category} • <span style={{ color: 'var(--acc-accent)' }}>{formatKes(c.claimedAmountKes)}</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Assigned: {c.assignedCounsel || 'Unassigned'} • Filed {formatDateTime(c.submittedAt)}
                      </div>
                    </div>
                  </div>

                  <div className="acc-submission-highlight">
                    <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                      {displayTitle} • <strong>Complainant:</strong> {c.complainantName} vs.{' '}
                      <strong>{c.advocateName}</strong> ({c.advocateLskNumber || 'LSK Pending'})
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
              );
            })
          )}
        </div>

        {filtered.length > 0 && (
          <div className="acc-pagination-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              Showing {(safePage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(safePage * ITEMS_PER_PAGE, filtered.length)} of{' '}
              {filtered.length} complaint{filtered.length === 1 ? '' : 's'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {totalPages > 1 && (
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="acc-page-btn"
                  aria-label="Previous page"
                  style={{ opacity: safePage <= 1 ? 0.45 : 1, cursor: safePage <= 1 ? 'not-allowed' : 'pointer' }}
                >
                  <i className="fa-solid fa-chevron-left"></i>
                </button>
              )}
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
              {totalPages > 1 && (
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  className="acc-page-btn"
                  aria-label="Next page"
                  style={{ opacity: safePage >= totalPages ? 0.45 : 1, cursor: safePage >= totalPages ? 'not-allowed' : 'pointer' }}
                >
                  <i className="fa-solid fa-chevron-right"></i>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {showWalkInModal && (
        <div
          className="modal-overlay"
          onClick={() => {
            if (!savingWalkIn && !uploadingWalkInFile) setShowWalkInModal(false);
          }}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '720px', width: '95%', maxHeight: '90vh', padding: '24px 26px', gap: '16px', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                  Register Walk-In / Email / Outreach Complaint
                </h3>
                <div style={{ fontSize: '0.79rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                  Record a complaint received at the Registry counter, by email (acc@ag.go.ke), or during regional outreach. File numbering and Juri AI triage run automatically.
                </div>
              </div>
              <button
                type="button"
                className="action-btn-secondary"
                disabled={savingWalkIn || uploadingWalkInFile}
                onClick={() => setShowWalkInModal(false)}
                aria-label="Close modal"
                style={{ width: '32px', height: '32px', padding: 0, justifyContent: 'center', flexShrink: 0 }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            {walkInError && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'var(--acc-red-soft)',
                  border: '1px solid var(--acc-red-border)',
                  color: 'var(--acc-red-text)',
                  fontSize: '0.82rem',
                  fontWeight: 600
                }}
              >
                {walkInError}
              </div>
            )}

            <form onSubmit={handleRegisterWalkIn} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* 1. Intake Channel */}
              <div>
                <label className="form-label" style={{ marginBottom: '6px', display: 'block' }}>
                  1. Intake Channel *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
                  {INTAKE_CHANNEL_OPTIONS.map((opt) => {
                    const active = intakeChannel === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setIntakeChannel(opt.value)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: active ? '1.5px solid var(--acc-accent)' : '1px solid var(--subtle-border)',
                          background: active ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                          color: 'var(--text-main)',
                          textAlign: 'left',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <i
                          className={opt.icon}
                          style={{
                            color: active ? 'var(--acc-accent)' : 'var(--text-muted)',
                            fontSize: '0.95rem',
                            width: '18px',
                            textAlign: 'center'
                          }}
                        ></i>
                        <div>
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, lineHeight: 1.2 }}>{opt.label}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>{opt.sub}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Complainant Particulars */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  2. Complainant Particulars
                </div>
                <div className="form-grid-2">
                  <div>
                    <label className="form-label">Complainant Full Name *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Grace Wanjiku Mwangi"
                      required
                      value={wComplainant}
                      onChange={(e) => setWComplainant(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">National ID / Passport</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., 28491023"
                      value={wIdNum}
                      onChange={(e) => setWIdNum(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Mobile Phone (for SMS updates)</label>
                    <input
                      type="tel"
                      className="form-input"
                      placeholder="e.g., +254712345678"
                      value={wPhone}
                      onChange={(e) => setWPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Email Address (for receipt)</label>
                    <input
                      type="email"
                      className="form-input"
                      placeholder="e.g., complainant@email.com"
                      value={wEmail}
                      onChange={(e) => setWEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">County</label>
                    <input
                      type="text"
                      list="acc-kenya-counties-list"
                      className="form-input"
                      placeholder="Select or type county"
                      value={wCounty}
                      onChange={(e) => setWCounty(e.target.value)}
                    />
                    <datalist id="acc-kenya-counties-list">
                      {KENYA_COUNTIES.map((county) => (
                        <option key={county} value={county} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="form-label">Date of Incident</label>
                    <input
                      type="date"
                      className="form-input"
                      value={wIncidentDate}
                      onChange={(e) => setWIncidentDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* 3. Respondent Advocate & Matter Classification */}
              <div
                style={{
                  padding: '14px',
                  borderRadius: '12px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  3. Respondent Advocate &amp; Claim Details
                </div>
                <div className="form-grid-2">
                  <div>
                    <label className="form-label">Respondent Advocate Name *</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Adv. John Kamau"
                      required
                      value={wAdvocate}
                      onChange={(e) => setWAdvocate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">LSK / P.105 Number</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., P.105/12345/18"
                      value={wLsk}
                      onChange={(e) => setWLsk(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Law Firm Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Kamau & Associates Advocates"
                      value={wLawFirm}
                      onChange={(e) => setWLawFirm(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Claimed Amount (KES)</label>
                    <input
                      type="number"
                      min={0}
                      className="form-input"
                      value={wClaimed}
                      onChange={(e) => setWClaimed(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label">Misconduct Category</label>
                    <select
                      className="form-select"
                      value={wCategory}
                      onChange={(e) => setWCategory(e.target.value)}
                    >
                      <option value="Withholding Client Funds">Withholding Client Funds</option>
                      <option value="Failure to Account">Failure to Account</option>
                      <option value="Failure to Render Professional Services">Failure to Render Professional Services</option>
                      <option value="Failure to Keep Client Informed">Failure to Keep Client Informed</option>
                      <option value="Withholding Clients’ Documents">Withholding Clients’ Documents</option>
                      <option value="Overcharging / Fee Dispute">Overcharging / Fee Dispute</option>
                      <option value="Dishonoring Professional Undertaking">Dishonoring Professional Undertaking</option>
                      <option value="Acting Without Instructions">Acting Without Instructions</option>
                      <option value="Professional Negligence">Professional Negligence</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="form-label">Legal Matter Type</label>
                    <select
                      className="form-select"
                      value={wMatterType}
                      onChange={(e) => setWMatterType(e.target.value as LegalMatterType)}
                    >
                      {LEGAL_MATTER_TYPES.map((mt) => (
                        <option key={mt} value={mt}>
                          {mt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 4. Summary & Scanned Exhibits */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <label className="form-label">4. Summary of Complaint *</label>
                  <textarea
                    rows={3}
                    className="form-textarea"
                    placeholder="Summarize the facts from the physical Help Form, email, or outreach interview..."
                    required
                    value={wNarrative}
                    onChange={(e) => setWNarrative(e.target.value)}
                  />
                </div>

                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: '10px',
                    background: 'var(--subtle-surface)',
                    border: '1px dashed var(--acc-accent-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)' }}>
                        Attach Scanned Help Form or Supporting Exhibits (Optional)
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        PDF, JPG, or PNG scans submitted at the counter or via email
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <select
                        className="form-select"
                        aria-label="Document category"
                        value={wExhibitCategory}
                        onChange={(e) => setWExhibitCategory(e.target.value as DocumentExhibitCategory)}
                        style={{ width: 'auto', height: '34px', fontSize: '0.76rem', padding: '0 10px' }}
                      >
                        <option value="Sworn Affidavit">Signed Help Form / Affidavit</option>
                        <option value="National ID / Passport Copy">National ID / Passport Copy</option>
                        <option value="Bank / M-Pesa Receipt">Bank / M-Pesa Receipt</option>
                        <option value="Correspondence Copy">Correspondence / Email</option>
                        <option value="Demand Letter / Court Order">Demand Letter / Court Order</option>
                        <option value="Supporting Exhibit">Supporting Exhibit</option>
                      </select>
                      <label
                        className="action-btn-secondary"
                        style={{
                          height: '34px',
                          padding: '0 12px',
                          fontSize: '0.76rem',
                          cursor: uploadingWalkInFile ? 'wait' : 'pointer',
                          margin: 0
                        }}
                      >
                        <i className={`fa-solid ${uploadingWalkInFile ? 'fa-spinner fa-spin' : 'fa-paperclip'}`}></i>
                        <span>{uploadingWalkInFile ? 'Uploading...' : 'Attach File'}</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,image/*"
                          disabled={uploadingWalkInFile || savingWalkIn}
                          onChange={handleWalkInFileUpload}
                          style={{ display: 'none' }}
                        />
                      </label>
                    </div>
                  </div>

                  {wAttachments.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {wAttachments.map((att) => (
                        <span
                          key={att.id}
                          className="pill-tag bronze"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px' }}
                        >
                          <i className="fa-solid fa-file-lines"></i>
                          <span>{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setWAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                            aria-label={`Remove ${att.name}`}
                            style={{ background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}
                          >
                            <i className="fa-solid fa-xmark"></i>
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', paddingTop: '4px' }}>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={savingWalkIn || uploadingWalkInFile}
                  onClick={() => setShowWalkInModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="action-btn-primary"
                  disabled={savingWalkIn || uploadingWalkInFile}
                >
                  <i className={`fa-solid ${savingWalkIn ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                  <span>{savingWalkIn ? 'Registering & Running Juri Triage...' : 'Register Complaint'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
