import React, { useState, useRef, useEffect } from 'react';
import {
  ComplaintCase,
  EvidenceAttachment,
  LegalMatterType,
  MisconductCategory
} from '../types';
import { CASE_STAGES } from '../utils/accData';
import { formatFileSize, formatKes, runJuriAITriage } from '../utils/triageEngine';
import { PortalLanguage, tr } from '../utils/i18n';
import { abandonComplaintApi, refreshComplaintBriefApi, uploadEvidenceFileApi } from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from './ConfirmDialog';

interface CaseDetailModalProps {
  language?: PortalLanguage;
  complaint: ComplaintCase | null;
  initialEditMode?: boolean;
  onClose: () => void;
  onUpdateComplaint: (updated: ComplaintCase, notifyReason: string) => void;
  onCaseAbandoned?: (abandoned: ComplaintCase) => void;
}

const MISCONDUCT_CATEGORIES: MisconductCategory[] = [
  'Withholding Client Funds',
  'Failure to Account',
  'Failure to Render Professional Services',
  'Failure to Keep Client Informed',
  'Withholding Clients’ Documents',
  'Professional Negligence',
  'Acting Without Instructions',
  'Overcharging / Fee Dispute',
  'Dishonoring Professional Undertaking',
  'Issuing a Dishonoured Cheque',
  'Practising Without a Licence',
  'Failure to Act with Integrity',
  'Conflict of Interest',
  'Breach of Confidentiality',
  'Failure to Maintain Separate Client Account / Co-mingling',
  'Undercutting',
  'Improper Advertising / Marketing',
  'Inappropriate Use of Social Media',
  'Failure to Respond to Commission Correspondence',
  'Delay / Failure to Prosecute Matter',
  'Other'
];

const LEGAL_MATTER_TYPES: LegalMatterType[] = [
  'Insurance Payout / Personal Injury',
  'Conveyancing / Land Sale Proceeds',
  'Probate & Succession Estate',
  'Commercial / Civil Litigation',
  'Employment / Labor Award',
  'Matrimonial / Family Property',
  'Criminal Defence / Appeal',
  'Other'
];

export const CaseDetailModal: React.FC<CaseDetailModalProps> = ({
  language = 'English',
  complaint,
  initialEditMode = false,
  onClose,
  onUpdateComplaint,
  onCaseAbandoned
}) => {
  const [isEditing, setIsEditing] = useState(initialEditMode);
  const [showAbandonBox, setShowAbandonBox] = useState(false);
  const [abandonReason, setAbandonReason] = useState('');
  const [abandoning, setAbandoning] = useState(false);
  const [abandonError, setAbandonError] = useState('');
  const [title, setTitle] = useState('');
  const [advocateName, setAdvocateName] = useState('');
  const [advocateLskNumber, setAdvocateLskNumber] = useState('');
  const [lawFirmName, setLawFirmName] = useState('');
  const [category, setCategory] = useState<MisconductCategory>('Withholding Client Funds');
  const [categoryOtherText, setCategoryOtherText] = useState('');
  const [legalMatterType, setLegalMatterType] = useState<LegalMatterType>('Insurance Payout / Personal Injury');
  const [legalMatterOtherText, setLegalMatterOtherText] = useState('');
  const [claimedAmountKes, setClaimedAmountKes] = useState('0');
  const [narrative, setNarrative] = useState('');
  const [evidence, setEvidence] = useState<EvidenceAttachment[]>([]);
  const [docCategory, setDocCategory] =
    useState<EvidenceAttachment['documentCategory']>('Supporting Exhibit');
  const [docCategoryOtherText, setDocCategoryOtherText] = useState('');
  const [uploadMediaKind, setUploadMediaKind] = useState<'document' | 'image' | 'video'>('document');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [refreshingBrief, setRefreshingBrief] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastLoadedCaseIdRef = useRef<string | null>(null);

  const hydrateEditFields = (c: ComplaintCase) => {
    setTitle(c.title);
    setAdvocateName(c.advocateName);
    setAdvocateLskNumber(c.advocateLskNumber);
    setLawFirmName(c.lawFirmName);
    if (MISCONDUCT_CATEGORIES.includes(c.category)) {
      setCategory(c.category);
      setCategoryOtherText(
        c.category === 'Other' ? c.helpFormDetails?.misconductOtherText || '' : ''
      );
    } else {
      setCategory('Other');
      setCategoryOtherText(c.category);
    }
    if (LEGAL_MATTER_TYPES.includes(c.legalMatterType)) {
      setLegalMatterType(c.legalMatterType);
      setLegalMatterOtherText(
        c.legalMatterType === 'Other' ? c.helpFormDetails?.legalMatterOtherText || '' : ''
      );
    } else {
      setLegalMatterType('Other');
      setLegalMatterOtherText(c.legalMatterType);
    }
    setClaimedAmountKes(String(c.claimedAmountKes));
    setNarrative(c.narrative);
    setEvidence(c.evidence);
  };

  const cleanExhibitSummary = (summary?: string): string | null => {
    if (!summary) return null;
    const cleaned = summary
      .replace(/Juri\s+OCR\s+Verified\s+Copy/gi, 'Attached Copy')
      .replace(/Juri\s+OCR\s+Indexed/gi, 'Attached Copy')
      .replace(/\bOCR\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned || null;
  };

  const cleanLegacyBrief = (raw?: string): string => {
    if (!raw) return 'Awaiting Juri review.';
    return raw
      .replace(/•\s*\*\*([^*]+)\*\*\s*/g, '$1 ')
      .replace(/\*\*/g, '')
      .replace(/—\s*Confidence:\s*\d+%?/gi, '')
      .trim();
  };

  const handleRefreshBrief = async () => {
    if (!complaint || refreshingBrief) return;
    setRefreshingBrief(true);
    try {
      const res = await refreshComplaintBriefApi(complaint.id);
      if (res?.complaint) {
        onUpdateComplaint(res.complaint, `Juri refreshed the case brief for ${complaint.id}.`);
      }
    } catch {
      // Ignore network errors quietly
    } finally {
      setRefreshingBrief(false);
    }
  };

  const hasCommissionActed = (c: ComplaintCase): boolean => {
    if (c.commissionActed || c.stageIndex > 0) return true;
    return (c.timeline || []).some((ev) => {
      const t = (ev.title || '').toLowerCase();
      const a = (ev.actor || '').toLowerCase();
      return (
        t.startsWith('commission') ||
        t.startsWith('acc commission') ||
        t.startsWith('official commission') ||
        t.startsWith('advanced to stage') ||
        t.startsWith('adr consent') ||
        a.includes('counsel') ||
        a.includes('commissioner') ||
        a.includes('administrator') ||
        a.includes('registry') ||
        a.includes('mediator')
      );
    });
  };

  useEffect(() => {
    if (!complaint) {
      lastLoadedCaseIdRef.current = null;
      return;
    }
    // If Commission acts while modal is open, immediately exit edit mode
    if (hasCommissionActed(complaint) && isEditing) {
      setIsEditing(false);
    }
    // Only reset edit mode & form fields when opening a DIFFERENT complaint
    // (prevents the 8-second poll and file-picker window-focus sync from kicking users out of Edit mode)
    if (lastLoadedCaseIdRef.current !== complaint.id) {
      lastLoadedCaseIdRef.current = complaint.id;
      setIsEditing(initialEditMode && !hasCommissionActed(complaint));
      hydrateEditFields(complaint);
    }
  }, [complaint, initialEditMode, isEditing]);

  if (!complaint) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selectedFiles = Array.from(files);
    if (fileInputRef.current) fileInputRef.current.value = '';
    const resolvedDocCategory: EvidenceAttachment['documentCategory'] =
      docCategory === 'Other' ? docCategoryOtherText.trim() || 'Other' : docCategory;

    const added: EvidenceAttachment[] = await Promise.all(
      selectedFiles.map(async (file) => {
        try {
          return await uploadEvidenceFileApi(file, resolvedDocCategory);
        } catch {
          const mime = file.type || '';
          let fileType: 'pdf' | 'image' | 'video' = 'pdf';
          if (mime.startsWith('image/') || file.name.match(/\.(jpg|jpeg|png|webp|gif)$/i)) {
            fileType = 'image';
          } else if (mime.startsWith('video/') || file.name.match(/\.(mp4|webm|mov|avi)$/i)) {
            fileType = 'video';
          }
          return {
            id: `ev-edit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: file.name,
            type: fileType,
            mimeType: mime || 'application/octet-stream',
            sizeBytes: file.size,
            uploadedAt: new Date().toISOString(),
            url: URL.createObjectURL(file),
            documentCategory: resolvedDocCategory,
            ocrVerified: true,
            ocrExtractedSummary: `Attached Copy (${resolvedDocCategory})`
          };
        }
      })
    );

    setEvidence((prev) => [...prev, ...added]);
  };

  const handleRemoveEvidence = (id: string) => {
    const target = evidence.find((item) => item.id === id);
    setConfirmDialog({
      title: 'Remove Evidence Exhibit?',
      message: `Are you sure you want to remove "${target?.name || 'this exhibit'}" from complaint ${complaint.id}?`,
      confirmLabel: 'Remove Exhibit',
      variant: 'danger',
      onConfirm: () => setEvidence((prev) => prev.filter((item) => item.id !== id))
    });
  };

  const executeSaveEdits = () => {
    const nowIso = new Date().toISOString();
    const resolvedCategory: MisconductCategory =
      category === 'Other' && categoryOtherText.trim() ? categoryOtherText.trim() : category;
    const resolvedLegalMatter: LegalMatterType =
      legalMatterType === 'Other' && legalMatterOtherText.trim()
        ? legalMatterOtherText.trim()
        : legalMatterType;

    const reTriage = runJuriAITriage({
      narrative,
      claimedAmountKes: Number(claimedAmountKes || 0),
      advocateName,
      advocateLskNumber,
      legalMatterType: resolvedLegalMatter,
      evidenceCount: evidence.length
    });

    const updatedCase: ComplaintCase = {
      ...complaint,
      title: title.trim() || complaint.title,
      advocateName: advocateName.trim() || complaint.advocateName,
      advocateLskNumber: advocateLskNumber.trim() || complaint.advocateLskNumber,
      lawFirmName: lawFirmName.trim() || complaint.lawFirmName,
      category: resolvedCategory,
      legalMatterType: resolvedLegalMatter,
      claimedAmountKes: Number(claimedAmountKes || 0),
      narrative: narrative.trim() || complaint.narrative,
      updatedAt: nowIso,
      aiSummaryBrief: reTriage.executiveBrief,
      helpFormDetails: complaint.helpFormDetails
        ? {
          ...complaint.helpFormDetails,
          misconductOtherText: category === 'Other' ? categoryOtherText.trim() || undefined : undefined,
          legalMatterOtherText: legalMatterType === 'Other' ? legalMatterOtherText.trim() || undefined : undefined
        }
        : undefined,
      evidence,
      timeline: [
        ...complaint.timeline,
        {
          id: `tl-edit-${Date.now()}`,
          stageIndex: complaint.stageIndex,
          title: 'Complainant Updated Case Particulars & Evidence Exhibits',
          description: `Case edited via Citizen Portal. Claimed sum: ${formatKes(
            Number(claimedAmountKes || 0)
          )} • Total exhibits: ${evidence.length}.`,
          timestamp: nowIso,
          actor: `${complaint.complainantName} (Complainant)`
        }
      ]
    };

    onUpdateComplaint(
      updatedCase,
      `Your edits and evidence updates for case ${complaint.id} have been saved and logged to the ACC immutable audit trail.`
    );
    setIsEditing(false);
  };

  const handleSaveEdits = (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmDialog({
      title: `Save Updates to ${complaint.id}?`,
      message: 'Confirm saving your updated complaint particulars and evidence exhibits. The Advocates Complaints Commission will be notified of your changes.',
      confirmLabel: 'Save Changes',
      variant: 'primary',
      onConfirm: executeSaveEdits
    });
  };

  const canCitizenEdit = !hasCommissionActed(complaint);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="glass-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '860px',
          maxWidth: '100%',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--dropdown-bg)',
          border: '1px solid var(--acc-accent-border)',
          borderTop: '4px solid #94510d',
          borderRadius: '20px',
          overflow: 'hidden'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--header-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'JetBrains Mono',
                  fontWeight: 800,
                  fontSize: '1rem',
                  color: 'var(--acc-accent)'
                }}
              >
                {complaint.id}
              </span>
              <span className={`pill-tag ${complaint.urgency === 'Critical' ? 'danger' : 'warning'}`}>
                {complaint.urgency} Priority
              </span>
              <span className="pill-tag lilac">{complaint.category}</span>
              <span className="pill-tag green">{complaint.status}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              title="Close Modal"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'var(--subtle-surface)',
                border: '1px solid var(--subtle-border)',
                color: 'var(--text-main)',
                fontSize: '1rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--acc-brand-heading)' }}>
              {complaint.title}
            </h3>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {canCitizenEdit ? (
                <button
                  type="button"
                  className={isEditing ? 'action-btn-secondary' : 'action-btn-primary'}
                  onClick={() => {
                    if (!isEditing) {
                      hydrateEditFields(complaint);
                      setIsEditing(true);
                    } else {
                      setIsEditing(false);
                    }
                  }}
                >
                  <i className={`fa-solid ${isEditing ? 'fa-eye' : 'fa-pen-to-square'}`}></i>
                  <span>{isEditing ? 'Switch to View Mode' : 'Edit Case / Attach Evidence'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    title="Editing is locked because the Commission has begun acting on this complaint"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: '10px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      color: 'var(--text-dim)',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      opacity: 0.55,
                      cursor: 'not-allowed',
                      pointerEvents: 'none'
                    }}
                  >
                    <i className="fa-solid fa-lock"></i>
                    <span>Edit Case</span>
                  </button>
                  <span className="pill-tag mahogany" title="Case editing is locked once Commission review begins">
                    {complaint.abandonedByComplainant
                      ? 'Abandoned / Withdrawn'
                      : complaint.stageIndex === 4
                        ? 'Case Closed'
                        : 'Under Commission Review'}
                  </span>
                </>
              )}

              {complaint.stageIndex < 4 && !complaint.abandonedByComplainant && (
                <button
                  type="button"
                  className="action-btn-secondary"
                  onClick={() => {
                    setAbandonError('');
                    setShowAbandonBox((v) => !v);
                  }}
                  style={{
                    padding: '8px 13px',
                    fontSize: '0.78rem',
                    color: 'var(--acc-red-text)',
                    borderColor: 'var(--acc-red-border)'
                  }}
                  title="Withdraw / abandon this complaint so it does not proceed further"
                >
                  <i className="fa-solid fa-ban"></i>
                  <span>Abandon Case</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '22px 24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {complaint.abandonedByComplainant && (
            <div
              style={{
                padding: '13px 16px',
                borderRadius: '12px',
                background: 'var(--acc-red-soft)',
                border: '1px solid var(--acc-red-border)',
                color: 'var(--acc-red-text)',
                fontSize: '0.84rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
            >
              <strong>
                <i className="fa-solid fa-ban" style={{ marginRight: '7px' }}></i>
                Case Abandoned / Withdrawn by Complainant
              </strong>
              <span style={{ color: 'var(--text-main)' }}>
                This complaint has been withdrawn and closed so it will not proceed further at the Commission.
                {complaint.abandonReason ? ` Reason: ${complaint.abandonReason}` : ''}
              </span>
            </div>
          )}

          {showAbandonBox && complaint.stageIndex < 4 && !complaint.abandonedByComplainant && (
            <div
              style={{
                padding: '16px',
                borderRadius: '12px',
                background: 'var(--acc-red-soft)',
                border: '1px solid var(--acc-red-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px'
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '0.9rem', color: 'var(--acc-red-text)' }}>
                <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '7px' }}></i>
                Confirm Abandoning / Withdrawing Complaint {complaint.id}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-main)', lineHeight: 1.5 }}>
                Once abandoned, this complaint will immediately close and the Advocates Complaints Commission (ACC) will be notified not to proceed further.
              </div>
              <div>
                <label className="form-label" htmlFor="abandon-case-reason" style={{ color: 'var(--acc-red-text)' }}>
                  Reason for Abandoning / Withdrawing Complaint *
                </label>
                <textarea
                  id="abandon-case-reason"
                  rows={2}
                  required
                  className="form-textarea"
                  placeholder="Please state why you are abandoning / withdrawing this complaint (e.g., matter settled privately with the advocate)..."
                  value={abandonReason}
                  onChange={(e) => {
                    setAbandonReason(e.target.value);
                    if (abandonError) setAbandonError('');
                  }}
                />
              </div>
              {abandonError && (
                <div style={{ fontSize: '0.78rem', color: 'var(--acc-red-text)', fontWeight: 700 }}>{abandonError}</div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={abandoning}
                  onClick={() => {
                    setShowAbandonBox(false);
                    setAbandonReason('');
                    setAbandonError('');
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={abandoning}
                  onClick={async () => {
                    const trimmedReason = abandonReason.trim();
                    if (trimmedReason.length < 5) {
                      setAbandonError('Please provide a reason (at least 5 characters) for abandoning this complaint.');
                      document.getElementById('abandon-case-reason')?.focus();
                      return;
                    }
                    setAbandoning(true);
                    setAbandonError('');
                    try {
                      const res = await abandonComplaintApi(complaint.id, trimmedReason);
                      setShowAbandonBox(false);
                      setAbandonReason('');
                      setIsEditing(false);
                      onCaseAbandoned?.(res.complaint);
                    } catch (err: any) {
                      setAbandonError(err?.message || 'Failed to abandon complaint.');
                    } finally {
                      setAbandoning(false);
                    }
                  }}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '10px',
                    background: '#b91c1c',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: abandoning ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <i className={`fa-solid ${abandoning ? 'fa-spinner fa-spin' : 'fa-ban'}`}></i>
                  <span>{abandoning ? 'Abandoning...' : 'Confirm Abandon Case'}</span>
                </button>
              </div>
            </div>
          )}
          {!isEditing ? (
            <>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  {tr(
                    language,
                    `Case Progress (Stage ${complaint.stageIndex + 1} of 5)`,
                    `Maendeleo ya Kesi (Hatua ${complaint.stageIndex + 1} kati ya 5)`
                  )}
                </div>
                <div className="stage-stepper">
                  {CASE_STAGES.map((st) => {
                    const isCompleted = st.index < complaint.stageIndex || complaint.stageIndex === 4;
                    const isCurrent = st.index === complaint.stageIndex && complaint.stageIndex !== 4;
                    return (
                      <div
                        key={st.index}
                        className={`stage-step ${isCompleted ? 'completed' : isCurrent ? 'current' : ''}`}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span
                            style={{
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              color: isCompleted
                                ? 'var(--acc-green-text)'
                                : isCurrent
                                  ? 'var(--acc-accent)'
                                  : 'var(--text-dim)'
                            }}
                          >
                            {st.shortLabel}
                          </span>
                          <i
                            className={`fa-solid ${isCompleted ? 'fa-circle-check' : isCurrent ? 'fa-spinner fa-spin' : 'fa-circle'
                              }`}
                            style={{
                              fontSize: '0.75rem',
                              color: isCompleted
                                ? 'var(--acc-green-text)'
                                : isCurrent
                                  ? 'var(--acc-accent)'
                                  : 'var(--text-dim)'
                            }}
                          ></i>
                        </div>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{st.description}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Respondent Advocate</span>
                  <strong style={{ fontSize: '0.92rem', color: 'var(--acc-brand-heading)' }}>{complaint.advocateName}</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--acc-accent)', display: 'block', fontFamily: 'JetBrains Mono' }}>
                    {complaint.advocateLskNumber} • {complaint.lawFirmName}
                  </span>
                </div>

                <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Assigned ACC State Counsel</span>
                  <strong style={{ fontSize: '0.92rem', color: 'var(--acc-brand-heading)' }}>{complaint.assignedCounsel}</strong>
                  <span style={{ fontSize: '0.75rem', color: 'var(--acc-mahogany-text)', display: 'block' }}>
                    {complaint.adrStatus}
                  </span>
                </div>

                <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Claimed vs Recovered</span>
                  <strong style={{ fontSize: '0.95rem', fontFamily: 'JetBrains Mono', color: 'var(--acc-brand-heading)' }}>
                    {formatKes(complaint.claimedAmountKes)}
                  </strong>
                  <span style={{ fontSize: '0.76rem', color: 'var(--acc-green-text)', display: 'block', fontFamily: 'JetBrains Mono' }}>
                    Recovered: {formatKes(complaint.recoveredAmountKes)}
                  </span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: 'var(--acc-accent-soft)',
                    border: '1px solid var(--acc-accent-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-accent)' }}>
                      <i className="fa-solid fa-scale-balanced" style={{ marginRight: '6px' }}></i>
                      JURI CASE BRIEF &amp; NEXT STEPS
                    </div>
                    <button
                      type="button"
                      onClick={handleRefreshBrief}
                      disabled={refreshingBrief}
                      className="action-btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '0.7rem' }}
                      title="Ask Juri to review this complaint and refresh the brief"
                    >
                      <i className={`fa-solid ${refreshingBrief ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                      <span>{refreshingBrief ? 'Reviewing...' : 'Refresh Brief'}</span>
                    </button>
                  </div>

                  {complaint.juriCitizenAssessment ? (
                    <>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <span
                          className={`pill-tag ${complaint.juriCitizenAssessment.accJurisdictionValid ? 'green' : 'danger'}`}
                          style={{ fontSize: '0.7rem' }}
                        >
                          {complaint.juriCitizenAssessment.accJurisdictionValid
                            ? 'Eligible for ACC Review'
                            : 'Jurisdiction Alert'}
                        </span>
                        <span className="pill-tag bronze" style={{ fontSize: '0.7rem' }}>
                          {complaint.juriCitizenAssessment.priorityTier} Priority
                        </span>
                      </div>

                      <div style={{ fontSize: '0.83rem', lineHeight: 1.55, color: 'var(--text-main)' }}>
                        {complaint.juriCitizenAssessment.summary}
                      </div>

                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                        <strong style={{ color: 'var(--acc-brand-heading)' }}>Assessment: </strong>
                        {complaint.juriCitizenAssessment.jurisdictionVerdict}
                      </div>

                      {complaint.juriCitizenAssessment.nextStepsForComplainant?.length > 0 && (
                        <div>
                          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-brand-heading)', marginBottom: '4px' }}>
                            Recommended Next Steps
                          </div>
                          <ul style={{ margin: '0 0 0 16px', padding: 0, fontSize: '0.79rem', lineHeight: 1.5, color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            {complaint.juriCitizenAssessment.nextStepsForComplainant.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  ) : (
                    <div style={{ fontSize: '0.83rem', lineHeight: 1.55, color: 'var(--text-main)' }}>
                      {cleanLegacyBrief(complaint.aiSummaryBrief)}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)'
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-mahogany-text)', marginBottom: '8px' }}>
                    <i className="fa-solid fa-align-left"></i> COMPLAINANT STATEMENT OF FACTS
                  </div>
                  <p style={{ fontSize: '0.84rem', lineHeight: 1.55, color: 'var(--text-main)', whiteSpace: 'pre-line' }}>
                    {complaint.narrative}
                  </p>
                </div>
              </div>

              {complaint.helpFormDetails && (
                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--acc-accent-border)'
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-accent)', marginBottom: '10px' }}>
                    <i className="fa-solid fa-file-lines"></i> OFFICIAL ACC HELP FORM SUMMARY (SECTIONS 1–6)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', fontSize: '0.8rem' }}>
                    <div>
                      <strong style={{ color: 'var(--acc-brand-heading)' }}>Relationship & Prior Notice (Q9–Q11):</strong>
                      <div style={{ color: 'var(--text-muted)' }}>
                        {complaint.helpFormDetails.relationshipToAdvocate}
                        {complaint.helpFormDetails.relationshipOtherText ? ` (${complaint.helpFormDetails.relationshipOtherText})` : ''} • Raised in writing:{' '}
                        {complaint.helpFormDetails.raisedInWriting ? 'Yes' : 'No'}
                        {complaint.helpFormDetails.advocateCeasedActing ? ' • Advocate ceased acting' : ''}
                      </div>
                    </div>
                    <div>
                      <strong style={{ color: 'var(--acc-brand-heading)' }}>Fees & Proceedings (Q11e–Q11i):</strong>
                      <div style={{ color: 'var(--text-muted)' }}>
                        Written Agreement: {complaint.helpFormDetails.hadWrittenFeeAgreement ? 'Yes' : 'No'} • Paid:{' '}
                        {complaint.helpFormDetails.paidAnyFee
                          ? formatKes(complaint.helpFormDetails.amountFeePaidKes || 0)
                          : 'None'}{' '}
                        • Sued for fees: {complaint.helpFormDetails.suedForUnpaidFees}
                        {complaint.helpFormDetails.suedCommencementDate ? ` (${complaint.helpFormDetails.suedCommencementDate})` : ''}
                      </div>
                    </div>
                    <div>
                      <strong style={{ color: 'var(--acc-brand-heading)' }}>Work Instructed (Q15):</strong>
                      <div style={{ color: 'var(--text-muted)' }}>{complaint.helpFormDetails.workInstructedDescription}</div>
                    </div>
                    <div>
                      <strong style={{ color: 'var(--acc-brand-heading)' }}>Remedies Sought (Q23):</strong>
                      <div style={{ color: 'var(--text-muted)' }}>
                        {[
                          ...complaint.helpFormDetails.remediesSought,
                          complaint.helpFormDetails.otherRemedySpecification
                        ]
                          .filter(Boolean)
                          .join('; ')}
                      </div>
                    </div>
                  </div>
                  {(complaint.helpFormDetails.suedForUnpaidFees === 'Yes' ||
                    complaint.helpFormDetails.alreadyBeforeCourtOrTribunal === 'Yes') && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          background: 'var(--acc-red-soft)',
                          border: '1px solid var(--acc-red-border)',
                          color: 'var(--acc-red-text)',
                          fontSize: '0.78rem',
                          fontWeight: 600
                        }}
                      >
                        <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                        Jurisdictional Flag:{' '}
                        {complaint.helpFormDetails.suedForUnpaidFees === 'Yes'
                          ? `Advocate sued for unpaid fees (${complaint.helpFormDetails.suedCommencementDate || 'date not given'}). `
                          : ''}
                        {complaint.helpFormDetails.alreadyBeforeCourtOrTribunal === 'Yes'
                          ? `Matter already before Court/Tribunal (${complaint.helpFormDetails.alreadyBeforeCourtDetails || 'details pending'}).`
                          : ''}
                      </div>
                    )}
                  {complaint.helpFormDetails.signatureDataUrl && (
                    <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <img
                        src={complaint.helpFormDetails.signatureDataUrl}
                        alt="Electronic Signature"
                        style={{ height: '42px', background: '#fff', borderRadius: '4px', border: '1px solid var(--subtle-border)', padding: '2px' }}
                      />
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Signed by <strong>{complaint.helpFormDetails.signatureName}</strong> on {complaint.helpFormDetails.signatureDate}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 800, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--acc-brand-heading)' }}>
                  <i className="fa-solid fa-paperclip" style={{ color: 'var(--acc-accent)' }}></i>
                  Attached Evidence ({complaint.evidence.length})
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                  {complaint.evidence.map((ev) => {
                    const summaryText = cleanExhibitSummary(ev.ocrExtractedSummary);
                    return (
                      <div
                        key={ev.id}
                        style={{
                          padding: '12px',
                          borderRadius: '12px',
                          background: 'var(--subtle-surface)',
                          border: '1px solid var(--subtle-border)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <i
                            className={`fa-solid ${ev.type === 'pdf'
                              ? 'fa-file-pdf'
                              : ev.type === 'image'
                                ? 'fa-file-image'
                                : 'fa-file-video'
                              }`}
                            style={{
                              fontSize: '1.2rem',
                              color:
                                ev.type === 'pdf'
                                  ? 'var(--acc-red-text)'
                                  : ev.type === 'image'
                                    ? 'var(--acc-accent)'
                                    : 'var(--acc-mahogany-text)'
                            }}
                          ></i>
                          <div style={{ overflow: 'hidden' }}>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {ev.name}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {ev.documentCategory} • {formatFileSize(ev.sizeBytes)}
                            </div>
                          </div>
                        </div>

                        {ev.type === 'image' && (
                          <img
                            src={ev.url}
                            alt={ev.name}
                            style={{ width: '100%', height: '130px', objectFit: 'cover', borderRadius: '8px' }}
                          />
                        )}

                        {ev.type === 'video' && (
                          <video
                            src={ev.url}
                            controls
                            style={{ width: '100%', height: '130px', borderRadius: '8px', background: '#000' }}
                          />
                        )}

                        {summaryText && (
                          <div
                            style={{
                              fontSize: '0.72rem',
                              padding: '6px 8px',
                              borderRadius: '6px',
                              background: 'var(--acc-green-soft)',
                              color: 'var(--acc-green-text)'
                            }}
                          >
                            <i className="fa-solid fa-check-double"></i> {summaryText}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <form onSubmit={handleSaveEdits} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '10px',
                  background: 'var(--acc-mahogany-soft)',
                  border: '1px solid var(--acc-mahogany-border)',
                  fontSize: '0.82rem',
                  color: 'var(--acc-mahogany-text)'
                }}
              >
                <i className="fa-solid fa-pen-to-square" style={{ marginRight: '8px' }}></i>
                <strong>Editing Case {complaint.id}:</strong> Modify complaint particulars, update the claimed amount, or attach supplemental PDF, image, or video evidence. All amendments are recorded in the ACC audit log.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
                <div style={{ gridColumn: 'span 2' }}>
                  <label className="form-label">Complaint Title *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label">Respondent Advocate *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={advocateName}
                    onChange={(e) => setAdvocateName(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label">LSK Number</label>
                  <input
                    type="text"
                    className="form-input"
                    value={advocateLskNumber}
                    onChange={(e) => setAdvocateLskNumber(e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">Law Firm Name</label>
                  <input
                    type="text"
                    className="form-input"
                    value={lawFirmName}
                    onChange={(e) => setLawFirmName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">Claimed Amount (KES)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={claimedAmountKes}
                    onChange={(e) => setClaimedAmountKes(e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">Misconduct Category</label>
                  <select
                    className="form-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MisconductCategory)}
                  >
                    {MISCONDUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {category === 'Other' && (
                    <input
                      type="text"
                      className="form-input"
                      style={{ marginTop: '8px' }}
                      placeholder="Specify misconduct type..."
                      value={categoryOtherText}
                      onChange={(e) => setCategoryOtherText(e.target.value)}
                      required
                    />
                  )}
                </div>

                <div>
                  <label className="form-label">Legal Matter Type</label>
                  <select
                    className="form-select"
                    value={legalMatterType}
                    onChange={(e) => setLegalMatterType(e.target.value as LegalMatterType)}
                  >
                    {LEGAL_MATTER_TYPES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  {legalMatterType === 'Other' && (
                    <input
                      type="text"
                      className="form-input"
                      style={{ marginTop: '8px' }}
                      placeholder="Specify nature of legal matter..."
                      value={legalMatterOtherText}
                      onChange={(e) => setLegalMatterOtherText(e.target.value)}
                      required
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="form-label">Statement of Facts / Narrative *</label>
                <textarea
                  className="form-textarea"
                  rows={4}
                  value={narrative}
                  onChange={(e) => setNarrative(e.target.value)}
                  required
                />
              </div>

              <div
                style={{
                  padding: '16px',
                  borderRadius: '12px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--acc-accent-border)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                    Manage Evidence Exhibits ({evidence.length} files)
                  </span>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <select
                      className="form-select"
                      style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
                      value={uploadMediaKind}
                      onChange={(e) => {
                        const kind = e.target.value as 'document' | 'image' | 'video';
                        setUploadMediaKind(kind);
                        if (kind === 'video') setDocCategory('Video / Audio Recording');
                      }}
                      aria-label="Select media type to upload"
                    >
                      <option value="document">Document / File (PDF, DOC)</option>
                      <option value="image">Image / Photo</option>
                      <option value="video">Video Clip</option>
                    </select>
                    <select
                      className="form-select"
                      style={{ width: 'auto', padding: '6px 10px', fontSize: '0.78rem' }}
                      value={docCategory}
                      onChange={(e) => setDocCategory(e.target.value as EvidenceAttachment['documentCategory'])}
                    >
                      <option value="National ID / Passport Copy">National ID / Passport Copy</option>
                      <option value="Written Authorization">Written Authorization</option>
                      <option value="Instruction Notes">Instruction Notes</option>
                      <option value="Bank / M-Pesa Receipt">Bank / M-Pesa Receipt</option>
                      <option value="Correspondence Copy">Correspondence Copy</option>
                      <option value="Police Abstract">Police Abstract</option>
                      <option value="Title Documents">Title Documents</option>
                      <option value="Contractual Agreement">Contractual Agreement</option>
                      <option value="Demand Letter / Court Order">Demand Letter / Court Order</option>
                      <option value="Fee Agreement">Fee Agreement</option>
                      <option value="Sworn Affidavit">Sworn Affidavit</option>
                      <option value="Video / Audio Recording">Video / Audio Recording</option>
                      <option value="Supporting Exhibit">Supporting Exhibit</option>
                      <option value="Other">Other</option>
                    </select>
                    {docCategory === 'Other' && (
                      <input
                        type="text"
                        className="form-input"
                        style={{ width: '200px', padding: '6px 10px', fontSize: '0.78rem' }}
                        placeholder="Specify exhibit category..."
                        value={docCategoryOtherText}
                        onChange={(e) => setDocCategoryOtherText(e.target.value)}
                      />
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept={
                        uploadMediaKind === 'image'
                          ? 'image/*'
                          : uploadMediaKind === 'video'
                            ? 'video/*'
                            : '.pdf,.doc,.docx,.txt'
                      }
                      onChange={handleFileUpload}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      className="action-btn-secondary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <i
                        className={`fa-solid ${uploadMediaKind === 'image'
                            ? 'fa-file-image'
                            : uploadMediaKind === 'video'
                              ? 'fa-film'
                              : 'fa-file-pdf'
                          }`}
                        style={{ color: 'var(--acc-accent)' }}
                      ></i>
                      <span>
                        {uploadMediaKind === 'image'
                          ? 'Upload Image(s)'
                          : uploadMediaKind === 'video'
                            ? 'Upload Video Clip(s)'
                            : 'Upload Document(s)'}
                      </span>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {evidence.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'var(--bg-surface-lowest)',
                        border: '1px solid var(--subtle-border)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <i
                          className={`fa-solid ${ev.type === 'pdf'
                            ? 'fa-file-pdf'
                            : ev.type === 'image'
                              ? 'fa-file-image'
                              : 'fa-file-video'
                            }`}
                          style={{ color: 'var(--acc-accent)' }}
                        ></i>
                        <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{ev.name}</span>
                        <span className="pill-tag cyan" style={{ fontSize: '0.65rem' }}>
                          {ev.documentCategory}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveEvidence(ev.id)}
                        style={{ background: 'transparent', color: 'var(--acc-red-text)', cursor: 'pointer', fontWeight: 600 }}
                      >
                        <i className="fa-solid fa-trash-can"></i> Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="action-btn-secondary" onClick={() => setIsEditing(false)}>
                  Cancel
                </button>
                <button type="submit" className="action-btn-primary">
                  <i className="fa-solid fa-floppy-disk"></i>
                  <span>Save Changes & Update Audit Log</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
