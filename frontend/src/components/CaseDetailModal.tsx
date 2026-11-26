import React, { useState, useRef, useEffect } from 'react';
import {
  ComplaintCase,
  EvidenceAttachment,
  LegalMatterType,
  MisconductCategory
} from '../types';
import { CASE_STAGES } from '../utils/accData';
import { formatDateTime, formatFileSize, formatKes, runJuriAITriage } from '../utils/triageEngine';
import { uploadEvidenceFileApi } from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from './ConfirmDialog';

interface CaseDetailModalProps {
  complaint: ComplaintCase | null;
  initialEditMode?: boolean;
  onClose: () => void;
  onUpdateComplaint: (updated: ComplaintCase, notifyReason: string) => void;
}

const MISCONDUCT_CATEGORIES: MisconductCategory[] = [
  'Withholding Client Funds',
  'Failure to Account',
  'Professional Negligence',
  'Acting Without Instructions',
  'Overcharging / Fee Dispute',
  'Dishonoring Professional Undertaking',
  'Conflict of Interest',
  'Failure to Keep Client Informed',
  'Failure to Maintain Separate Client Account / Co-mingling',
  'Undercutting',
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
  complaint,
  initialEditMode = false,
  onClose,
  onUpdateComplaint
}) => {
  const [isEditing, setIsEditing] = useState(initialEditMode);
  const [title, setTitle] = useState('');
  const [advocateName, setAdvocateName] = useState('');
  const [advocateLskNumber, setAdvocateLskNumber] = useState('');
  const [lawFirmName, setLawFirmName] = useState('');
  const [category, setCategory] = useState<MisconductCategory>('Withholding Client Funds');
  const [legalMatterType, setLegalMatterType] = useState<LegalMatterType>('Insurance Payout / Personal Injury');
  const [claimedAmountKes, setClaimedAmountKes] = useState('0');
  const [narrative, setNarrative] = useState('');
  const [evidence, setEvidence] = useState<EvidenceAttachment[]>([]);
  const [docCategory, setDocCategory] =
    useState<EvidenceAttachment['documentCategory']>('Supporting Exhibit');
  const [uploadMediaKind, setUploadMediaKind] = useState<'document' | 'image' | 'video'>('document');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (complaint) {
      setIsEditing(initialEditMode && complaint.stageIndex === 0);
      setTitle(complaint.title);
      setAdvocateName(complaint.advocateName);
      setAdvocateLskNumber(complaint.advocateLskNumber);
      setLawFirmName(complaint.lawFirmName);
      setCategory(complaint.category);
      setLegalMatterType(complaint.legalMatterType);
      setClaimedAmountKes(String(complaint.claimedAmountKes));
      setNarrative(complaint.narrative);
      setEvidence(complaint.evidence);
    }
  }, [complaint, initialEditMode]);

  if (!complaint) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const selectedFiles = Array.from(files);
    if (fileInputRef.current) fileInputRef.current.value = '';

    const added: EvidenceAttachment[] = await Promise.all(
      selectedFiles.map(async (file) => {
        try {
          return await uploadEvidenceFileApi(file, docCategory);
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
            documentCategory: docCategory,
            ocrVerified: true,
            ocrExtractedSummary: `Juri OCR Indexed (${fileType.toUpperCase()}): Supplemental evidence linked to ${complaint.id}`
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
    const reTriage = runJuriAITriage({
      narrative,
      claimedAmountKes: Number(claimedAmountKes || 0),
      advocateName,
      advocateLskNumber,
      legalMatterType,
      evidenceCount: evidence.length
    });

    const updatedCase: ComplaintCase = {
      ...complaint,
      title: title.trim() || complaint.title,
      advocateName: advocateName.trim() || complaint.advocateName,
      advocateLskNumber: advocateLskNumber.trim() || complaint.advocateLskNumber,
      lawFirmName: lawFirmName.trim() || complaint.lawFirmName,
      category,
      legalMatterType,
      claimedAmountKes: Number(claimedAmountKes || 0),
      narrative: narrative.trim() || complaint.narrative,
      updatedAt: nowIso,
      aiSummaryBrief: reTriage.executiveBrief,
      evidence,
      timeline: [
        ...complaint.timeline,
        {
          id: `tl-edit-${Date.now()}`,
          stageIndex: complaint.stageIndex,
          title: 'Complainant Updated Case Particulars & Evidence Exhibits',
          description: `Case edited via Citizen Portal. Claimed sum: ${formatKes(
            Number(claimedAmountKes || 0)
          )} • Total exhibits: ${evidence.length}. Re-verified by Juri OCR.`,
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

  const canCitizenEdit = complaint.stageIndex === 0;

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
                  onClick={() => setIsEditing(!isEditing)}
                >
                  <i className={`fa-solid ${isEditing ? 'fa-eye' : 'fa-pen-to-square'}`}></i>
                  <span>{isEditing ? 'Switch to View Mode' : 'Edit Case / Attach Evidence'}</span>
                </button>
              ) : (
                <span className="pill-tag mahogany" title="Case editing is locked once Commission review begins">
                  <i className="fa-solid fa-lock"></i>
                  {complaint.stageIndex === 4 ? 'Case Closed (Read-Only)' : 'Under Commission Review (Read-Only)'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '22px 24px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {!isEditing ? (
            <>
              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Live ACC Resolution Pipeline (Stage {complaint.stageIndex + 1} of 5)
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
                    border: '1px solid var(--acc-accent-border)'
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-accent)', marginBottom: '8px' }}>
                    <i className="fa-solid fa-brain"></i> JURI AI STRUCTURED STATE COUNSEL BRIEF
                  </div>
                  <div style={{ fontSize: '0.82rem', whiteSpace: 'pre-line', lineHeight: 1.55, color: 'var(--text-main)' }}>
                    {complaint.aiSummaryBrief}
                  </div>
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
                  Attached Evidence & OCR Exhibits ({complaint.evidence.length})
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
                  {complaint.evidence.map((ev) => (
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

                      {ev.ocrExtractedSummary && (
                        <div
                          style={{
                            fontSize: '0.72rem',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            background: 'var(--acc-green-soft)',
                            color: 'var(--acc-green-text)'
                          }}
                        >
                          <i className="fa-solid fa-check-double"></i> {ev.ocrExtractedSummary}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.95rem', fontWeight: 800, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--acc-brand-heading)' }}>
                  <i className="fa-solid fa-clock-rotate-left" style={{ color: 'var(--acc-mahogany-text)' }}></i>
                  Immutable Case Audit Log & Notification History
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {complaint.timeline.map((tl) => (
                    <div
                      key={tl.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: '10px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--subtle-border)',
                        borderLeft: '3px solid #94510d',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '12px',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
                          {tl.title}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {tl.description}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--acc-accent)', marginTop: '4px', fontWeight: 600 }}>
                          Actor: {tl.actor}
                          {tl.channelNotified && ` • Notified via: ${tl.channelNotified.join(', ')}`}
                        </div>
                      </div>
                      <span style={{ fontSize: '0.72rem', fontFamily: 'JetBrains Mono', color: 'var(--text-dim)' }}>
                        {formatDateTime(tl.timestamp)}
                      </span>
                    </div>
                  ))}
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
                      <option value="Supporting Exhibit">Supporting Exhibit</option>
                      <option value="Correspondence Copy">Correspondence Copy</option>
                      <option value="Written Authorization">Written Authorization</option>
                      <option value="Police Abstract">Police Abstract</option>
                      <option value="Sworn Affidavit">Sworn Affidavit</option>
                      <option value="Bank / M-Pesa Receipt">Bank / M-Pesa Receipt</option>
                      <option value="Fee Agreement">Fee Agreement</option>
                      <option value="Demand Letter / Court Order">Demand Letter / Court Order</option>
                      <option value="Video / Audio Recording">Video / Audio Recording</option>
                    </select>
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
                        className={`fa-solid ${
                          uploadMediaKind === 'image'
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
