import React, { useState } from 'react';
import { ComplaintCase } from '../types';
import { commissionRegisterIntakeApi, formatDateTime, formatKes } from '../api/client';
import { ACC_DIVISIONS, COMMISSION_STAGES } from '../components/CommissionCaseModal';

interface CasesDocketPageProps {
  complaints: ComplaintCase[];
  token: string;
  onSelectCase: (c: ComplaintCase) => void;
  onIntakeRegistered?: (c: ComplaintCase) => void;
}

const ITEMS_PER_PAGE = 6;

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
  const [wCategory, setWCategory] = useState('Withholding Client Funds');
  const [wClaimed, setWClaimed] = useState('0');
  const [wNarrative, setWNarrative] = useState('');
  const [savingWalkIn, setSavingWalkIn] = useState(false);

  const handleRegisterWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wComplainant.trim() || !wAdvocate.trim() || !wNarrative.trim()) return;
    setSavingWalkIn(true);
    try {
      const res = await commissionRegisterIntakeApi(token, {
        complainantName: wComplainant.trim(),
        complainantIdNumber: wIdNum.trim(),
        complainantPhone: wPhone.trim(),
        complainantEmail: wEmail.trim(),
        complainantCounty: wCounty.trim() || 'Nairobi',
        advocateName: wAdvocate.trim(),
        advocateLskNumber: wLsk.trim() || 'LSK/PENDING',
        category: wCategory,
        legalMatterType: 'Other',
        claimedAmountKes: Number(wClaimed || 0),
        narrative: wNarrative.trim(),
        intakeChannel
      });
      onIntakeRegistered?.(res.complaint);
      setShowWalkInModal(false);
      setWComplainant('');
      setWIdNum('');
      setWPhone('');
      setWEmail('');
      setWAdvocate('');
      setWLsk('');
      setWClaimed('0');
      setWNarrative('');
    } catch (err: any) {
      alert(err?.message || 'Failed to register walk-in complaint.');
    } finally {
      setSavingWalkIn(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = complaints.filter((c) => {
    const matchesSearch =
      !q ||
      c.id.toLowerCase().includes(q) ||
      (c.trackingNumber || '').toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.complainantName.toLowerCase().includes(q) ||
      c.advocateName.toLowerCase().includes(q) ||
      c.advocateLskNumber.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q);
    const matchesStage = stageFilter === 'ALL' || String(c.stageIndex) === stageFilter;
    const inferredDiv =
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
    const matchesDivision = divisionFilter === 'ALL' || inferredDiv === divisionFilter;
    const matchesUrgency = urgencyFilter === 'ALL' || c.urgency === urgencyFilter;
    return matchesSearch && matchesStage && matchesDivision && matchesUrgency;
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
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => setShowWalkInModal(true)}
              style={{ padding: '8px 14px', fontSize: '0.78rem' }}
            >
              <i className="fa-solid fa-file-circle-plus"></i>
              <span>Register Walk-In / Email Intake</span>
            </button>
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
                      Assigned: {c.assignedCounsel} • Filed {formatDateTime(c.submittedAt)}
                    </div>
                  </div>
                </div>

                <div className="acc-submission-highlight">
                  <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                    {c.advocateName
                      ? c.title
                          .replace(new RegExp(`\\s*[—–\\-|•]\\s*${c.advocateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '')
                          .trim() || c.category
                      : c.title}{' '}
                    • <strong>Complainant:</strong> {c.complainantName} vs. <strong>{c.advocateName}</strong> ({c.advocateLskNumber})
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
      {showWalkInModal && (
        <div className="modal-overlay" onClick={() => setShowWalkInModal(false)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '640px', width: '94%', padding: '22px 24px', gap: '14px', overflowY: 'auto' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Register Walk-In / Email / Outreach Complaint
              </h3>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setShowWalkInModal(false)}
                style={{ width: '32px', height: '32px', padding: 0, justifyContent: 'center' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleRegisterWalkIn} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-grid-2">
                <div>
                  <label className="form-label">Intake Channel *</label>
                  <select
                    className="form-select"
                    value={intakeChannel}
                    onChange={(e) => setIntakeChannel(e.target.value as any)}
                  >
                    <option value="Walk-In">Walk-In Counter (20th Flr Coop Bank Hse)</option>
                    <option value="Email">Email Intake (acc@ag.go.ke)</option>
                    <option value="Outreach">Regional / Legal Aid Outreach</option>
                  </select>
                </div>
                <div>
                  <label className="form-label">Complainant County</label>
                  <input
                    type="text"
                    className="form-input"
                    value={wCounty}
                    onChange={(e) => setWCounty(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Complainant Full Name *</label>
                  <input
                    type="text"
                    className="form-input"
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
                    value={wIdNum}
                    onChange={(e) => setWIdNum(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Complainant Phone</label>
                  <input
                    type="tel"
                    className="form-input"
                    value={wPhone}
                    onChange={(e) => setWPhone(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Complainant Email</label>
                  <input
                    type="email"
                    className="form-input"
                    value={wEmail}
                    onChange={(e) => setWEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Respondent Advocate / Firm *</label>
                  <input
                    type="text"
                    className="form-input"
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
                    <option value="Other">Other</option>
                  </select>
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
              </div>
              <div>
                <label className="form-label">Summary of Complaint *</label>
                <textarea
                  rows={3}
                  className="form-textarea"
                  required
                  value={wNarrative}
                  onChange={(e) => setWNarrative(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="action-btn-secondary" onClick={() => setShowWalkInModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="action-btn-primary" disabled={savingWalkIn}>
                  <i className="fa-solid fa-check"></i>
                  <span>{savingWalkIn ? 'Registering...' : 'Register Complaint'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
