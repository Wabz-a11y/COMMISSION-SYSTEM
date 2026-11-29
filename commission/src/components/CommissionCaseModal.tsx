import React, { useState, useEffect, useRef } from 'react';
import {
  AccDivision,
  CaseStageIndex,
  CaseStatusLabel,
  ComplaintCase,
  DocumentExhibitCategory,
  EvidenceAttachment,
  UrgencyLevel
} from '../types';
import {
  CommissionStaff,
  commissionDispatchNoticeApi,
  commissionRefreshBriefApi,
  commissionUpdateCaseApi,
  commissionUploadExhibitApi,
  formatDateTime,
  formatKes
} from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from './ConfirmDialog';

export const COMMISSION_STAGES: {
  index: CaseStageIndex;
  label: CaseStatusLabel;
  shortLabel: string;
}[] = [
    { index: 0, label: 'Registry Intake & File Opening', shortLabel: 'Registry' },
    { index: 1, label: 'Review & Investigation Division', shortLabel: 'Review & Inv.' },
    { index: 2, label: 'IHADR Division (Reconciliation)', shortLabel: 'IHADR / ADR' },
    { index: 3, label: 'Prosecution Division (Tribunal)', shortLabel: 'Prosecution' },
    { index: 4, label: 'Resolved / Orders Complied', shortLabel: 'Closed' }
  ];

export const ACC_DIVISIONS: AccDivision[] = [
  'Registry Division',
  'Review & Investigation Division',
  'IHADR Division',
  'Prosecution Division',
  'Closed / Archived'
];

const COUNSEL_OPTIONS = [
  'State Counsel Desk A (Nairobi)',
  'State Counsel Desk B (ADR & Mediation)',
  'Senior State Counsel (Conveyancing & Trusts)',
  'Deputy Chief State Counsel (Tribunal Prosecution)',
  'Regional ACC Desk (Mombasa / Kisumu)'
];

const EXHIBIT_CATEGORIES: DocumentExhibitCategory[] = [
  'Demand Letter / Court Order',
  'Correspondence Copy',
  'Sworn Affidavit',
  'Fee Agreement',
  'Bank / M-Pesa Receipt',
  'Supporting Exhibit'
];

interface CommissionCaseModalProps {
  complaint: ComplaintCase | null;
  token: string;
  staff: CommissionStaff;
  onClose: () => void;
  onCaseUpdated: (updated: ComplaintCase, summaryToast: string) => void;
  onAskJuriForCase: (prompt: string) => void;
}

export const CommissionCaseModal: React.FC<CommissionCaseModalProps> = ({
  complaint,
  token,
  staff,
  onClose,
  onCaseUpdated,
  onAskJuriForCase
}) => {
  const [stageIndex, setStageIndex] = useState<CaseStageIndex>(0);
  const [currentDivision, setCurrentDivision] = useState<AccDivision>('Review & Investigation Division');
  const [urgency, setUrgency] = useState<UrgencyLevel>('High');
  const [assignedCounsel, setAssignedCounsel] = useState('');
  const [adrEligible, setAdrEligible] = useState(true);
  const [adrStatus, setAdrStatus] = useState<ComplaintCase['adrStatus']>('Recommended for Early ADR');
  const [recoveredAmountKes, setRecoveredAmountKes] = useState<number>(0);
  const [reviewOutcome, setReviewOutcome] = useState<NonNullable<ComplaintCase['reviewOutcome']>>('Pending Review');
  const [approvalStatus, setApprovalStatus] = useState<NonNullable<ComplaintCase['approvalStatus']>>('Draft');
  const [approvalNote, setApprovalNote] = useState('');
  const [dtcCaseNumber, setDtcCaseNumber] = useState('');
  const [prosecutionStage, setProsecutionStage] = useState<
    NonNullable<NonNullable<ComplaintCase['tribunalRecord']>['prosecutionStage']>
  >('Drafting Affidavit of Charge');
  const [complianceStatus, setComplianceStatus] = useState<
    NonNullable<NonNullable<ComplaintCase['tribunalRecord']>['complianceStatus']>
  >('Pending');
  const [hearingDate, setHearingDate] = useState('');
  const [tribunalDisposition, setTribunalDisposition] = useState<
    NonNullable<NonNullable<ComplaintCase['tribunalRecord']>['disposition']>
  >('Pending');
  const [sanctionType, setSanctionType] = useState<
    NonNullable<NonNullable<ComplaintCase['tribunalRecord']>['sanctionType']>
  >('None');
  const [sanctionDetail, setSanctionDetail] = useState('');
  const [letterTemplateOpen, setLetterTemplateOpen] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<
    'acknowledgement' | 'preliminary_inquiry' | 'ihadr_invite' | 'affidavit_of_charge' | 'determination' | 'custom'
  >('preliminary_inquiry');
  const [editableLetterSubject, setEditableLetterSubject] = useState('');
  const [editableLetterBody, setEditableLetterBody] = useState('');
  const [editableSmsText, setEditableSmsText] = useState('');
  const [letterHasCustomEdits, setLetterHasCustomEdits] = useState(false);
  const [dispatchEmailEnabled, setDispatchEmailEnabled] = useState(true);
  const [dispatchSmsEnabled, setDispatchSmsEnabled] = useState(true);
  const [dispatchAdvocateEmail, setDispatchAdvocateEmail] = useState('');
  const [dispatchAdvocatePhone, setDispatchAdvocatePhone] = useState('');
  const [dispatchCcComplainant, setDispatchCcComplainant] = useState(false);
  const [dispatchComplainantEmail, setDispatchComplainantEmail] = useState('');
  const [dispatchComplainantPhone, setDispatchComplainantPhone] = useState('');
  const [dispatchingNotice, setDispatchingNotice] = useState(false);
  const [dispatchStatusBanner, setDispatchStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [timelineTitle, setTimelineTitle] = useState('');
  const [timelineNote, setTimelineNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshingBrief, setRefreshingBrief] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<DocumentExhibitCategory>('Demand Letter / Court Order');
  const [activeSubTab, setActiveSubTab] = useState<'action' | 'particulars' | 'exhibits' | 'timeline'>('action');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [previewExhibit, setPreviewExhibit] = useState<EvidenceAttachment | null>(null);
  const lastLoadedCaseIdRef = useRef<string | null>(null);

  const formatFileSize = (bytes?: number): string => {
    const b = Number(bytes || 0);
    if (!b) return '';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  };

  useEffect(() => {
    if (!complaint) {
      lastLoadedCaseIdRef.current = null;
      return;
    }
    // Only reset sub-tab & editable draft fields when opening a DIFFERENT complaint
    // (prevents the 8-second background docket poll from kicking users off sub-tabs)
    if (lastLoadedCaseIdRef.current !== complaint.id) {
      lastLoadedCaseIdRef.current = complaint.id;
      setStageIndex(complaint.stageIndex);
      setCurrentDivision(
        complaint.currentDivision ||
          (complaint.stageIndex === 0
            ? 'Registry Division'
            : complaint.stageIndex === 1
              ? 'Review & Investigation Division'
              : complaint.stageIndex === 2
                ? 'IHADR Division'
                : complaint.stageIndex === 3
                  ? 'Prosecution Division'
                  : 'Closed / Archived')
      );
      setUrgency(complaint.urgency);
      setAssignedCounsel(complaint.assignedCounsel || COUNSEL_OPTIONS[0]);
      setAdrEligible(complaint.adrEligible);
      setAdrStatus(complaint.adrStatus);
      setRecoveredAmountKes(complaint.recoveredAmountKes || 0);
      setReviewOutcome(complaint.reviewOutcome || 'Pending Review');
      setApprovalStatus(complaint.approvalStatus || 'Draft');
      setApprovalNote(complaint.approvalNote || '');
      setDtcCaseNumber(complaint.tribunalRecord?.dtcCaseNumber || '');
      setProsecutionStage(complaint.tribunalRecord?.prosecutionStage || 'Drafting Affidavit of Charge');
      setComplianceStatus(complaint.tribunalRecord?.complianceStatus || 'Pending');
      setHearingDate(complaint.tribunalRecord?.hearingDate || '');
      setTribunalDisposition(complaint.tribunalRecord?.disposition || 'Pending');
      setSanctionType(complaint.tribunalRecord?.sanctionType || 'None');
      setSanctionDetail(complaint.tribunalRecord?.sanctionDetail || '');
      setTimelineTitle('');
      setTimelineNote('');
      setActiveSubTab('action');
      setPreviewExhibit(null);
      setDispatchAdvocateEmail(complaint.helpFormDetails?.advocateEmail || '');
      setDispatchAdvocatePhone(
        complaint.helpFormDetails?.advocateMobilePhone || complaint.helpFormDetails?.advocateOfficePhone || ''
      );
      setDispatchComplainantEmail(complaint.complainantEmail || '');
      setDispatchComplainantPhone(complaint.complainantPhone || '');
      setDispatchStatusBanner(null);
    }
  }, [complaint]);

  if (!complaint) return null;

  const cleanExhibitNote = (note?: string): string | null => {
    if (!note) return null;
    const cleaned = note
      .replace(/Juri\s+OCR\s+Verified\s+Copy/gi, 'Attached Copy')
      .replace(/Juri\s+OCR\s+Indexed/gi, 'Attached Copy')
      .replace(/\bOCR\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return cleaned || null;
  };

  const parseLegacyBriefItems = (raw?: string): { label: string; value: string }[] => {
    if (!raw) return [];
    const lines = raw
      .split(/\n+|(?=\s*•\s*\*\*)/)
      .map((l) => l.trim())
      .filter(Boolean);
    const items: { label: string; value: string }[] = [];
    for (const line of lines) {
      const m = line.match(/^[•\-*]?\s*\*\*([^*:]+):?\*\*\s*(.+)$/);
      if (m) {
        const label = m[1].replace(/:$/, '').trim();
        const value = m[2]
          .replace(/—\s*Confidence:\s*\d+%?\.?/gi, '')
          .replace(/\*\*/g, '')
          .trim();
        if (label && value) items.push({ label, value });
      }
    }
    return items;
  };

  const handleRefreshCounselBrief = async () => {
    setRefreshingBrief(true);
    try {
      const res = await commissionRefreshBriefApi(token, complaint.id);
      if (res?.complaint) {
        onCaseUpdated(res.complaint, `Juri Counsel re-verified ${complaint.id} and updated the brief.`);
      }
    } catch (err: any) {
      alert(err?.message || 'Could not refresh Juri Counsel brief.');
    } finally {
      setRefreshingBrief(false);
    }
  };

  const renderJuriCounselBriefCard = () => {
    const cb = complaint.juriCounselBrief;
    const ca = complaint.juriCitizenAssessment;
    return (
      <div
        style={{
          padding: '14px 16px',
          borderRadius: '12px',
          background: 'var(--subtle-surface)',
          border: '1px solid var(--acc-accent-border)',
          borderLeft: '4px solid #94510d',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase' }}>
            <i className="fa-solid fa-scale-balanced" style={{ marginRight: '6px' }}></i>
            Juri Counsel Curated Brief &amp; Action Plan
          </div>
          <button
            type="button"
            onClick={handleRefreshCounselBrief}
            disabled={refreshingBrief}
            className="action-btn-secondary"
            style={{ padding: '4px 10px', fontSize: '0.72rem' }}
          >
            <i className={`fa-solid ${refreshingBrief ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
            <span>{refreshingBrief ? 'Verifying...' : 'Re-Verify with Juri Counsel'}</span>
          </button>
        </div>

        {cb ? (
          <>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <span className="pill-tag bronze" style={{ fontSize: '0.7rem' }}>
                Track: {cb.recommendedTrack}
              </span>
              {ca && (
                <span
                  className={`pill-tag ${ca.accJurisdictionValid ? 'green' : 'danger'}`}
                  style={{ fontSize: '0.7rem' }}
                >
                  {ca.accJurisdictionValid ? 'ACC Jurisdiction Confirmed' : 'Jurisdictional Flag'}
                </span>
              )}
            </div>

            <div style={{ fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: 1.55 }}>
              {cb.executiveSummary}
            </div>

            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              <strong style={{ color: 'var(--acc-brand-heading)' }}>Independent Verification: </strong>
              {cb.verificationVerdict}
            </div>

            {cb.recommendedActions?.length > 0 && (
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: 'var(--acc-brand-heading)', marginBottom: '4px' }}>
                  Recommended Commission Actions
                </div>
                <ol style={{ margin: '0 0 0 18px', padding: 0, fontSize: '0.8rem', lineHeight: 1.5, color: 'var(--text-main)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {cb.recommendedActions.map((act, i) => (
                    <li key={i}>{act}</li>
                  ))}
                </ol>
              </div>
            )}

            {cb.riskFlags?.length > 0 && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'var(--acc-red-soft)',
                  border: '1px solid var(--acc-red-border)',
                  color: 'var(--acc-red-text)',
                  fontSize: '0.78rem',
                  lineHeight: 1.45
                }}
              >
                <strong>Flags to Verify: </strong>
                {cb.riskFlags.join(' • ')}
              </div>
            )}
          </>
        ) : (
          (() => {
            const legacyItems = parseLegacyBriefItems(complaint.aiSummaryBrief);
            if (legacyItems.length > 0) {
              return (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                  {legacyItems.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'var(--bg-surface-lowest)',
                        border: '1px solid var(--subtle-border)'
                      }}
                    >
                      <div style={{ fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--acc-accent)', marginBottom: '3px' }}>
                        {item.label}
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-main)', lineHeight: 1.45 }}>
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            }
            return (
              <div style={{ fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: 1.55 }}>
                {(complaint.aiSummaryBrief || 'Click "Re-Verify with Juri Counsel" to generate a structured case brief.')
                  .replace(/\*\*/g, '')
                  .replace(/—\s*Confidence:\s*\d+%?\.?/gi, '')
                  .trim()}
              </div>
            );
          })()
        )}
      </div>
    );
  };

  const buildOfficialLetterText = (): { subject: string; body: string } => {
    const today = new Date().toLocaleDateString('en-KE', { day: '2-digit', month: 'long', year: 'numeric' });
    const refLine = `OUR REF: ${complaint.id}\nDATE: ${today}\n`;
    if (selectedTemplate === 'acknowledgement') {
      return {
        subject: `Acknowledgement of Complaint — ${complaint.id}`,
        body:
          `REPUBLIC OF KENYA\nOFFICE OF THE ATTORNEY GENERAL\nADVOCATES COMPLAINTS COMMISSION (ACC)\n20th Floor, Co-operative Bank House, Nairobi | Tel: 0181804317 / 0181804319 | acc@ag.go.ke\n\n` +
          `${refLine}\nTO: ${complaint.complainantName}\n${complaint.complainantEmail || complaint.complainantPhone}\n\n` +
          `RE: ACKNOWLEDGEMENT OF COMPLAINT AGAINST ${complaint.advocateName.toUpperCase()} (${complaint.advocateLskNumber})\n\n` +
          `Dear ${complaint.complainantName},\n\n` +
          `The Advocates Complaints Commission acknowledges receipt of your complaint registered under Reference No. ${complaint.id} ` +
          `regarding ${complaint.category} (${complaint.legalMatterType}).\n\n` +
          `Your complaint has been assigned to ${assignedCounsel} for preliminary inquiry under Section 53(1) of the Advocates Act (Cap 16). ` +
          `Please note that all ACC services are free of charge. Quote Reference No. ${complaint.id} in all future correspondence.\n\n` +
          `Yours faithfully,\n${staff.name}\n${staff.role}, Advocates Complaints Commission`
      };
    }
    if (selectedTemplate === 'preliminary_inquiry') {
      return {
        subject: `21-Day Preliminary Inquiry & Show Cause Notice — ${complaint.id}`,
        body:
          `REPUBLIC OF KENYA\nADVOCATES COMPLAINTS COMMISSION (CAP 16, SECTION 53)\n\n${refLine}\n` +
          `TO: ${complaint.advocateName} (${complaint.advocateLskNumber})\n${complaint.lawFirmName}\n\n` +
          `RE: COMPLAINT BY ${complaint.complainantName.toUpperCase()} — 21-DAY NOTICE TO RESPOND\n\n` +
          `Take notice that the Commission has received a formal complaint alleging ${complaint.category} ` +
          `involving ${formatKes(complaint.claimedAmountKes)}.\n\n` +
          `Summary of Allegations:\n${complaint.narrative}\n\n` +
          `You are hereby required within TWENTY-ONE (21) DAYS of the date hereof to submit a comprehensive written response ` +
          `supported by client account statements, fee agreements, and receipts. Failure to respond constitutes professional misconduct.\n\n` +
          `${staff.name}\n${staff.role}, For: Secretary, Advocates Complaints Commission`
      };
    }
    if (selectedTemplate === 'ihadr_invite') {
      return {
        subject: `Notice of In-House Alternative Dispute Resolution (IHADR) Session — ${complaint.id}`,
        body:
          `REPUBLIC OF KENYA\nADVOCATES COMPLAINTS COMMISSION — IHADR DESK\n\n${refLine}\n` +
          `PARTIES: ${complaint.complainantName} (Complainant) vs. ${complaint.advocateName} (Respondent)\n\n` +
          `RE: INVITATION TO RECONCILIATION / IHADR SESSION\n\n` +
          `Pursuant to Section 53 of the Advocates Act (Cap 16), this matter has been scheduled for In-House Alternative Dispute Resolution (IHADR).\n` +
          `Scheduled Date: ${complaint.ihadrSession?.scheduledDate || 'To be confirmed'}\n` +
          `Mode / Venue: ${complaint.ihadrSession?.mode || 'In-Person'} — ${complaint.ihadrSession?.venueOrLink || '20th Floor, Co-operative Bank House, Nairobi'}\n` +
          `Mediator: ${complaint.ihadrSession?.mediator || assignedCounsel}\n\n` +
          `Both parties are requested to attend with all relevant supporting documents to facilitate an amicable settlement.\n\n` +
          `${staff.name}\n${staff.role}, Advocates Complaints Commission`
      };
    }
    if (selectedTemplate === 'affidavit_of_charge') {
      return {
        subject: `Draft Affidavit of Charge — Advocates Disciplinary Tribunal (${complaint.id})`,
        body:
          `REPUBLIC OF KENYA\nIN THE ADVOCATES DISCIPLINARY TRIBUNAL AT NAIROBI\n` +
          `DISCIPLINARY TRIBUNAL CAUSE NO. ${dtcCaseNumber || 'DTC / 2026 (PENDING)'}\n\n` +
          `IN THE MATTER OF THE ADVOCATES ACT (CAP 16, SECTION 60)\nAND IN THE MATTER OF ${complaint.advocateName.toUpperCase()} (${complaint.advocateLskNumber})\n\n` +
          `AFFIDAVIT OF CHARGE\n\n` +
          `1. The Advocates Complaints Commission charges ${complaint.advocateName} of ${complaint.lawFirmName} with professional misconduct contrary to Section 60(1) of the Advocates Act (Cap 16) and the SOPPEC Code.\n` +
          `2. Particulars of Offence: ${complaint.category} in respect of ${complaint.legalMatterType}, involving ${formatKes(complaint.claimedAmountKes)} belonging to ${complaint.complainantName}.\n` +
          `3. Facts Relied Upon: ${complaint.narrative}\n\n` +
          `DRAWN & FILED BY:\n${staff.name} (${staff.role})\nAdvocates Complaints Commission, Nairobi`
      };
    }
    return {
      subject: `Written Determination & Outcome Notice — ${complaint.id}`,
      body:
        `REPUBLIC OF KENYA\nADVOCATES COMPLAINTS COMMISSION\n\n${refLine}\n` +
        `TO: ${complaint.complainantName}\n\n` +
        `RE: COMMISSION DETERMINATION ON COMPLAINT ${complaint.id}\n\n` +
        `Following review of your complaint against ${complaint.advocateName}, the Commission has recorded the following outcome:\n` +
        `- Review Outcome: ${reviewOutcome}\n` +
        `- Current Stage: ${selectedStageMeta.label}\n` +
        `- Restitution Recorded: ${formatKes(recoveredAmountKes)}\n` +
        `${sanctionType !== 'None' ? `- Tribunal Sanction: ${sanctionType} ${sanctionDetail ? `(${sanctionDetail})` : ''}\n` : ''}\n` +
        `${approvalNote || timelineNote || 'Please contact the Commission Secretariat should you require further clarification.'}\n\n` +
        `${staff.name}\n${staff.role}, Advocates Complaints Commission`
    };
  };

  const selectedStageMeta =
    COMMISSION_STAGES.find((s) => s.index === stageIndex) || COMMISSION_STAGES[0];

  const executeSaveCommissionAction = async () => {
    setSaving(true);
    try {
      const actionHeading =
        timelineTitle.trim() ||
        (stageIndex !== complaint.stageIndex
          ? `Commission Advanced File to: ${selectedStageMeta.label}`
          : `Commission Docket Action (${staff.role})`);
      const actionDescription =
        timelineNote.trim() ||
        `File updated by ${staff.name} (${staff.role}). Current stage: ${selectedStageMeta.label}; Urgency: ${urgency}; Assigned: ${assignedCounsel}.`;

      const tribunalPayload =
        stageIndex >= 3 ||
        currentDivision === 'Prosecution Division' ||
        reviewOutcome === 'Refer to Prosecution' ||
        dtcCaseNumber.trim() ||
        hearingDate ||
        sanctionType !== 'None' ||
        tribunalDisposition !== 'Pending'
          ? {
              dtcCaseNumber: dtcCaseNumber.trim() || undefined,
              prosecutionStage,
              complianceStatus,
              hearingDate: hearingDate || undefined,
              disposition: tribunalDisposition,
              sanctionType,
              sanctionDetail: sanctionDetail.trim() || undefined,
              effectiveDate: new Date().toISOString().slice(0, 10)
            }
          : complaint.tribunalRecord;

      const res = await commissionUpdateCaseApi(token, complaint.id, {
        stageIndex,
        currentDivision,
        status: selectedStageMeta.label,
        urgency,
        assignedCounsel,
        adrEligible,
        adrStatus,
        recoveredAmountKes: Number(recoveredAmountKes) || 0,
        reviewOutcome,
        approvalStatus,
        approvedBy: approvalStatus === 'Approved' ? staff.name : complaint.approvedBy,
        approvalNote: approvalNote.trim() || undefined,
        tribunalRecord: tribunalPayload,
        timelineTitle: actionHeading,
        timelineNote: actionDescription,
        notifyReason: `${complaint.id}: ${actionHeading} — ${actionDescription}`,
        actor: `${staff.name} (${staff.role})`
      });
      setTimelineTitle('');
      setTimelineNote('');
      onCaseUpdated(
        res.complaint,
        `Case ${complaint.id} updated & citizen notified in real time!`
      );
    } catch (err: any) {
      alert(err?.message || 'Failed to update complaint on backend.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCommissionAction = (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmDialog({
      title: `Confirm Update on ${complaint.id}`,
      message: `Commit these official Commission updates (Stage: "${selectedStageMeta.label}", Priority: ${urgency}, Restitution: ${formatKes(recoveredAmountKes)})? The complainant will be notified immediately.`,
      confirmLabel: 'Confirm & Notify Citizen',
      variant: 'primary',
      onConfirm: executeSaveCommissionAction
    });
  };

  const executeQuickAdvanceStage = async () => {
    if (complaint.stageIndex >= 4) return;
    const nextIdx = (complaint.stageIndex + 1) as CaseStageIndex;
    const nextMeta = COMMISSION_STAGES[nextIdx];
    setSaving(true);
    try {
      const res = await commissionUpdateCaseApi(token, complaint.id, {
        stageIndex: nextIdx,
        status: nextMeta.label,
        timelineTitle: `Advanced to Stage ${nextIdx + 1}: ${nextMeta.label}`,
        timelineNote: `Official stage progression authorized by ${staff.name} (${staff.role}).`,
        notifyReason: `Your complaint ${complaint.id} has advanced to Stage ${nextIdx + 1}: ${nextMeta.label}.`,
        actor: `${staff.name} (${staff.role})`
      });
      onCaseUpdated(
        res.complaint,
        `Advanced ${complaint.id} to "${nextMeta.label}" and notified complainant.`
      );
    } catch (err: any) {
      alert(err?.message || 'Could not advance stage.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAdvanceStage = () => {
    if (complaint.stageIndex >= 4) return;
    const nextIdx = (complaint.stageIndex + 1) as CaseStageIndex;
    const nextMeta = COMMISSION_STAGES[nextIdx];
    setConfirmDialog({
      title: `Advance ${complaint.id} to Stage ${nextIdx + 1}?`,
      message: `Are you sure you want to advance this complaint to "${nextMeta.label}"? An instant progress notification will be sent to ${complaint.complainantName}.`,
      confirmLabel: `Advance to Stage ${nextIdx + 1}`,
      variant: 'primary',
      onConfirm: executeQuickAdvanceStage
    });
  };

  const handleOfficialUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const uploaded = await commissionUploadExhibitApi(file, uploadCategory);
      const nextEvidence = [...(complaint.evidence || []), uploaded];
      const res = await commissionUpdateCaseApi(token, complaint.id, {
        evidence: nextEvidence,
        timelineTitle: `Official Commission Document Attached (${uploadCategory})`,
        timelineNote: `${staff.name} uploaded "${uploaded.name}" to the digital case file.`,
        notifyReason: `ACC State Counsel attached "${uploaded.name}" (${uploadCategory}) to ${complaint.id}.`,
        actor: `${staff.name} (${staff.role})`
      });
      onCaseUpdated(res.complaint, `Attached official order "${uploaded.name}" to ${complaint.id}.`);
    } catch (err: any) {
      alert(err?.message || 'Upload failed.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: '940px', width: '96%' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--subtle-border)',
            background: 'linear-gradient(135deg, var(--acc-accent-soft) 0%, var(--acc-mahogany-soft) 100%)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '16px',
            flexWrap: 'wrap'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'JetBrains Mono',
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  color: 'var(--acc-accent)'
                }}
              >
                {complaint.id}
              </span>
              {complaint.trackingNumber && (
                <span className="pill-tag bronze" style={{ fontFamily: 'JetBrains Mono', fontSize: '0.7rem' }}>
                  {complaint.trackingNumber}
                </span>
              )}
              {complaint.currentDivision && (
                <span className="pill-tag mahogany" style={{ fontSize: '0.7rem' }}>
                  <i className="fa-solid fa-building-columns" style={{ marginRight: '5px' }}></i>
                  {complaint.currentDivision}
                </span>
              )}
              <span className={`pill-tag ${complaint.urgency === 'Critical' ? 'danger' : complaint.urgency === 'High' ? 'gold' : 'bronze'}`}>
                {complaint.urgency} Priority
              </span>
              <span className={`pill-tag ${complaint.abandonedByComplainant ? 'danger' : complaint.stageIndex === 4 ? 'green' : 'mahogany'}`}>
                {complaint.status}
              </span>
            </div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--acc-brand-heading)', marginTop: '6px' }}>
              {complaint.advocateName
                ? complaint.title
                    .replace(new RegExp(`\\s*[—–\\-|•]\\s*${complaint.advocateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '')
                    .trim() || complaint.category
                : complaint.title}
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '3px' }}>
              Complainant: <strong>{complaint.complainantName}</strong> ({complaint.complainantPhone}) • Respondent:{' '}
              <strong>{complaint.advocateName}</strong> ({complaint.advocateLskNumber})
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {complaint.stageIndex < 4 && !complaint.abandonedByComplainant && (
              <button
                type="button"
                className="action-btn-primary"
                disabled={saving}
                onClick={handleQuickAdvanceStage}
                style={{ padding: '8px 14px', fontSize: '0.78rem' }}
              >
                <i className="fa-solid fa-forward-step"></i>
                <span>Advance to Stage {complaint.stageIndex + 2}</span>
              </button>
            )}
            <button
              type="button"
              className="action-btn-secondary"
              onClick={() => setLetterTemplateOpen(true)}
              style={{ padding: '8px 12px', fontSize: '0.78rem' }}
            >
              <i className="fa-solid fa-envelope-open-text" style={{ color: 'var(--acc-accent)' }}></i>
              <span>Letters &amp; Templates</span>
            </button>
            <button
              type="button"
              className="action-btn-secondary"
              onClick={() => {
                onClose();
                onAskJuriForCase(`Draft Show Cause notice for ${complaint.id}`);
              }}
              style={{ padding: '8px 12px', fontSize: '0.78rem' }}
            >
              <i className="fa-solid fa-wand-magic-sparkles" style={{ color: 'var(--acc-accent)' }}></i>
              <span>Draft Show Cause</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="action-btn-secondary"
              style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center' }}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        </div>

        {complaint.abandonedByComplainant && (
          <div
            style={{
              margin: '14px 24px 0',
              padding: '12px 16px',
              borderRadius: '12px',
              background: 'var(--acc-red-soft)',
              border: '1px solid var(--acc-red-border)',
              color: 'var(--acc-red-text)',
              fontSize: '0.83rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '3px'
            }}
          >
            <strong>
              <i className="fa-solid fa-ban" style={{ marginRight: '7px' }}></i>
              Case Abandoned / Withdrawn by Complainant
              {complaint.abandonedAt ? ` (${formatDateTime(complaint.abandonedAt)})` : ''}
            </strong>
            <span style={{ color: 'var(--text-main)' }}>
              The complainant formally withdrew this matter so it must not proceed further.
              {complaint.abandonReason ? ` Reason: ${complaint.abandonReason}` : ''}
            </span>
          </div>
        )}

        {/* 5-Stage Animated Stepper */}
        <div style={{ padding: '14px 24px 6px' }}>
          <div className="stage-stepper" style={{ margin: '0 0 8px' }}>
            {COMMISSION_STAGES.map((st) => {
              const isCompleted = st.index < complaint.stageIndex || complaint.stageIndex === 4;
              const isCurrent = st.index === complaint.stageIndex && complaint.stageIndex !== 4;
              return (
                <div
                  key={st.index}
                  className={`stage-step ${isCompleted ? 'completed' : isCurrent ? 'current' : ''}`}
                  onClick={() => setStageIndex(st.index)}
                  style={{ cursor: 'pointer' }}
                  title={`Click to select Stage ${st.index + 1}: ${st.label}`}
                >
                  <div style={{ fontSize: '0.68rem', fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--text-muted)' }}>
                    STAGE 0{st.index + 1}
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-main)' }}>
                    {st.shortLabel}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sub-navigation tabs */}
          <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--subtle-border)', paddingBottom: '10px', flexWrap: 'wrap' }}>
            {[
              { id: 'action', label: 'Commission Action & Ruling', icon: 'fa-gavel' },
              { id: 'particulars', label: 'Case & Help Form Particulars', icon: 'fa-file-invoice' },
              { id: 'exhibits', label: `Digital Exhibits (${complaint.evidence?.length || 0})`, icon: 'fa-paperclip' },
              { id: 'timeline', label: `Docket Logs (${complaint.timeline?.length || 0})`, icon: 'fa-clock-rotate-left' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveSubTab(t.id as any)}
                className={activeSubTab === t.id ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: '0.78rem' }}
              >
                <i className={`fa-solid ${t.icon}`}></i>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '18px 24px 26px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {activeSubTab === 'action' && (
            complaint.stageIndex === 4 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div
                  style={{
                    padding: '16px 18px',
                    borderRadius: '12px',
                    background: 'var(--acc-green-soft)',
                    border: '1px solid var(--acc-green-border)',
                    color: 'var(--acc-green-text)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px'
                  }}
                >
                  <i className="fa-solid fa-circle-check" style={{ fontSize: '1.3rem' }}></i>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                      Case Resolved &amp; Archived
                    </div>
                    <div style={{ fontSize: '0.8rem', marginTop: '2px', color: 'var(--text-main)' }}>
                      Final restitution recorded: <strong>{formatKes(complaint.recoveredAmountKes)}</strong> of{' '}
                      <strong>{formatKes(complaint.claimedAmountKes)}</strong> ({complaint.adrStatus}).
                    </div>
                  </div>
                </div>
                {renderJuriCounselBriefCard()}
              </div>
            ) : (
              <form onSubmit={handleSaveCommissionAction} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {complaint.duplicateWarning && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      background: 'var(--acc-red-soft)',
                      border: '1px solid var(--acc-red-border)',
                      color: 'var(--acc-red-text)',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}
                  >
                    <i className="fa-solid fa-clone" style={{ marginRight: '6px' }}></i>
                    Possible Duplicate Detected ({complaint.duplicateWarning.possibleDuplicateOf}):{' '}
                    {complaint.duplicateWarning.reason}
                  </div>
                )}
                {renderJuriCounselBriefCard()}

                <div className="form-grid-2">
                  <div>
                    <label className="form-label">Official Pipeline Stage *</label>
                    <select
                      className="form-select"
                      value={stageIndex}
                      onChange={(e) => {
                        const idx = Number(e.target.value) as CaseStageIndex;
                        setStageIndex(idx);
                        if (idx === 0) setCurrentDivision('Registry Division');
                        else if (idx === 1) setCurrentDivision('Review & Investigation Division');
                        else if (idx === 2) setCurrentDivision('IHADR Division');
                        else if (idx === 3) setCurrentDivision('Prosecution Division');
                        else setCurrentDivision('Closed / Archived');
                      }}
                    >
                      {COMMISSION_STAGES.map((st) => (
                        <option key={st.index} value={st.index}>
                          Stage {st.index + 1}: {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Current ACC Division *</label>
                    <select
                      className="form-select"
                      value={currentDivision}
                      onChange={(e) => setCurrentDivision(e.target.value as AccDivision)}
                    >
                      {ACC_DIVISIONS.map((div) => (
                        <option key={div} value={div}>
                          {div}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Urgency Classification *</label>
                    <select
                      className="form-select"
                      value={urgency}
                      onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                    >
                      <option value="Critical">Critical (Fiduciary / Repeat Pattern)</option>
                      <option value="High">High Priority</option>
                      <option value="Medium">Medium Priority</option>
                      <option value="Standard">Standard Docket</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Assigned State Counsel / Desk *</label>
                    <select
                      className="form-select"
                      value={assignedCounsel}
                      onChange={(e) => setAssignedCounsel(e.target.value)}
                    >
                      {COUNSEL_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="form-label">ADR / Investigation Track *</label>
                    <select
                      className="form-select"
                      value={adrStatus}
                      onChange={(e) => {
                        const val = e.target.value as ComplaintCase['adrStatus'];
                        setAdrStatus(val);
                        setAdrEligible(val !== 'Formal Investigation Required');
                      }}
                    >
                      <option value="Recommended for Early ADR">Recommended for Early ADR</option>
                      <option value="In ADR Mediation">In ADR Mediation</option>
                      <option value="ADR Settlement Reached">ADR Settlement Reached</option>
                      <option value="Formal Investigation Required">Formal Investigation / Tribunal Prosecution</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Claimed Amount (KES)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formatKes(complaint.claimedAmountKes)}
                      disabled
                    />
                  </div>

                  <div>
                    <label className="form-label">Verified Restitution / Recovered Funds (KES)</label>
                    <input
                      type="number"
                      min={0}
                      className="form-input"
                      value={recoveredAmountKes}
                      onChange={(e) => setRecoveredAmountKes(Number(e.target.value))}
                    />
                  </div>

                  <div>
                    <label className="form-label">Preliminary Review Outcome</label>
                    <select
                      className="form-select"
                      value={reviewOutcome}
                      onChange={(e) => setReviewOutcome(e.target.value as any)}
                    >
                      <option value="Pending Review">Pending Review</option>
                      <option value="Refer to IHADR">Refer to IHADR (Reconciliation)</option>
                      <option value="Refer to Prosecution">Refer to Prosecution (Disciplinary Tribunal)</option>
                      <option value="Advise Alternative Recourse">Advise Alternative Recourse</option>
                      <option value="Reject Complaint">Reject Complaint</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Supervisory Approval Status</label>
                    <select
                      className="form-select"
                      value={approvalStatus}
                      onChange={(e) => setApprovalStatus(e.target.value as any)}
                    >
                      <option value="Draft">Draft (Counsel Working)</option>
                      <option value="Pending Supervisor Approval">Pending Supervisor Approval</option>
                      <option value="Approved">Approved by Supervisor</option>
                      <option value="Returned for Revision">Returned for Revision</option>
                    </select>
                  </div>
                </div>

                {(stageIndex >= 3 || currentDivision === 'Prosecution Division' || reviewOutcome === 'Refer to Prosecution' || Boolean(dtcCaseNumber)) && (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: '12px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--acc-accent-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}
                  >
                    <div style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase' }}>
                      <i className="fa-solid fa-gavel" style={{ marginRight: '6px' }}></i>
                      Prosecution Division — Disciplinary Tribunal &amp; Statutory Sanctions (Section 60)
                    </div>
                    <div className="form-grid-2">
                      <div>
                        <label className="form-label">Prosecution Milestone</label>
                        <select
                          className="form-select"
                          value={prosecutionStage}
                          onChange={(e) => setProsecutionStage(e.target.value as any)}
                        >
                          <option value="Drafting Affidavit of Charge">1. Drafting Affidavit of Charge</option>
                          <option value="Filed at Tribunal (Awaiting Prima Facie)">2. Filed at Tribunal (Awaiting Prima Facie)</option>
                          <option value="Plea Taking Listed">3. Plea Taking Listed</option>
                          <option value="Hearing in Progress">4. Hearing in Progress</option>
                          <option value="Judgment Delivered">5. Judgment / Findings Delivered</option>
                          <option value="Sentence / Order Compliance Follow-up">6. Sentence / Order Compliance Follow-up</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label">Sentence / Order Compliance</label>
                        <select
                          className="form-select"
                          value={complianceStatus}
                          onChange={(e) => setComplianceStatus(e.target.value as any)}
                        >
                          <option value="Pending">Pending Judgment / Orders</option>
                          <option value="In Progress">Follow-up In Progress</option>
                          <option value="Complied">Complied</option>
                          <option value="Defaulted">Advocate Defaulted</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label">Tribunal Cause No. (DTC)</label>
                        <input
                          type="text"
                          className="form-input"
                          placeholder="e.g., DTC 134/2026"
                          value={dtcCaseNumber}
                          onChange={(e) => setDtcCaseNumber(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label">Scheduled Tribunal Hearing Date</label>
                        <input
                          type="date"
                          className="form-input"
                          value={hearingDate}
                          onChange={(e) => setHearingDate(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="form-label">Tribunal Disposition</label>
                        <select
                          className="form-select"
                          value={tribunalDisposition}
                          onChange={(e) => setTribunalDisposition(e.target.value as any)}
                        >
                          <option value="Pending">Pending Hearing</option>
                          <option value="Settled">Settled</option>
                          <option value="Conviction">Conviction</option>
                          <option value="Withdrawn">Withdrawn</option>
                          <option value="Abated">Abated</option>
                          <option value="Dismissed / Acquittal">Dismissed / Acquittal</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label">Statutory Sanction (s.60(4))</label>
                        <select
                          className="form-select"
                          value={sanctionType}
                          onChange={(e) => setSanctionType(e.target.value as any)}
                        >
                          <option value="None">None / Pending</option>
                          <option value="Admonishment">Admonishment</option>
                          <option value="Suspension (6 months – 5 years)">Suspension (6 months – 5 years)</option>
                          <option value="Strike Off from Roll of Advocates">Strike Off from Roll of Advocates</option>
                          <option value="Fine (up to KES 1M)">Fine (not exceeding KES 1M)</option>
                          <option value="Reimbursement / Compensation (up to KES 5M)">Reimbursement / Compensation (not exceeding KES 5M)</option>
                          <option value="Combination of Orders">Combination of Orders</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="form-label">Sanction Terms / Orders Detail</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., 2-year suspension w.e.f. 01/12/2026 + KES 250,000 reimbursement"
                        value={sanctionDetail}
                        onChange={(e) => setSanctionDetail(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="form-label">Supervisor / Approval Minute (Optional)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Optional supervisory approval note or revision instruction..."
                    value={approvalNote}
                    onChange={(e) => setApprovalNote(e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">Official Ruling / Directive Heading</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., 21-Day Show Cause Notice Issued Under Section 53(3A) OR ADR Consent Recorded"
                    value={timelineTitle}
                    onChange={(e) => setTimelineTitle(e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label">State Counsel Minute & Citizen Notification Message</label>
                  <textarea
                    rows={3}
                    className="form-textarea"
                    placeholder="Enter official State Counsel directions. Saving immediately updates the case file and notifies the citizen portal..."
                    value={timelineNote}
                    onChange={(e) => setTimelineNote(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button type="button" className="action-btn-secondary" onClick={onClose}>
                    Close
                  </button>
                  <button type="submit" className="action-btn-primary" disabled={saving}>
                    <i className={`fa-solid ${saving ? 'fa-spinner fa-spin' : 'fa-check-double'}`}></i>
                    <span>{saving ? 'Recording Official Action...' : 'Commit Commission Action & Notify Citizen'}</span>
                  </button>
                </div>
              </form>
            )
          )}

          {activeSubTab === 'particulars' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-grid-2">
                <div className="glass-card" style={{ padding: '14px 16px' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Section 1: Complainant Particulars
                  </div>
                  <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div><strong>Full Name:</strong> {complaint.complainantName}</div>
                    <div><strong>National ID / Passport:</strong> {complaint.complainantIdNumber}</div>
                    <div><strong>Phone:</strong> {complaint.complainantPhone}</div>
                    <div><strong>Email:</strong> {complaint.complainantEmail}</div>
                    <div><strong>County:</strong> {complaint.complainantCounty}</div>
                  </div>
                </div>

                <div className="glass-card" style={{ padding: '14px 16px' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '8px' }}>
                    Section 2: Respondent Advocate & Firm
                  </div>
                  <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div><strong>Advocate:</strong> {complaint.advocateName}</div>
                    <div><strong>Practising No:</strong> <span style={{ fontFamily: 'JetBrains Mono' }}>{complaint.advocateLskNumber}</span></div>
                    <div><strong>Law Firm:</strong> {complaint.lawFirmName}</div>
                    <div>
                      <strong>Legal Matter:</strong>{' '}
                      {complaint.legalMatterType === 'Other' && complaint.helpFormDetails?.legalMatterOtherText
                        ? complaint.helpFormDetails.legalMatterOtherText
                        : complaint.legalMatterType}
                    </div>
                    <div>
                      <strong>Alleged Misconduct:</strong>{' '}
                      {complaint.category === 'Other' && complaint.helpFormDetails?.misconductOtherText
                        ? complaint.helpFormDetails.misconductOtherText
                        : complaint.category}
                    </div>
                  </div>
                </div>
              </div>

              <div className="glass-card" style={{ padding: '16px' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase', marginBottom: '6px' }}>
                  Sworn Complaint Narrative & Dissatisfaction Statement
                </div>
                <p style={{ fontSize: '0.86rem', lineHeight: 1.6, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                  {complaint.narrative}
                </p>
                {complaint.helpFormDetails && (
                  <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--subtle-border)', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.82rem' }}>
                    {(complaint.helpFormDetails.suedForUnpaidFees === 'Yes' ||
                      complaint.helpFormDetails.alreadyBeforeCourtOrTribunal === 'Yes') && (
                        <div
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: 'var(--acc-red-soft)',
                            border: '1px solid var(--acc-red-border)',
                            color: 'var(--acc-red-text)',
                            fontWeight: 700
                          }}
                        >
                          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                          JURISDICTIONAL SCREENING ALERT:{' '}
                          {complaint.helpFormDetails.suedForUnpaidFees === 'Yes'
                            ? `Advocate sued for unpaid fees on ${complaint.helpFormDetails.suedCommencementDate || 'unspecified date'} (Q11i). `
                            : ''}
                          {complaint.helpFormDetails.alreadyBeforeCourtOrTribunal === 'Yes'
                            ? `Matter already before Court/Tribunal (${complaint.helpFormDetails.alreadyBeforeCourtDetails || 'see file'}).`
                            : ''}
                        </div>
                      )}

                    <div className="form-grid-2">
                      <div>
                        <strong>Prior Steps & Fees (Q11):</strong>
                        <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                          Raised in writing: {complaint.helpFormDetails.raisedInWriting ? 'Yes' : 'No'} • Firm size:{' '}
                          {complaint.helpFormDetails.advocateFirmSize} • Written fee agreement:{' '}
                          {complaint.helpFormDetails.hadWrittenFeeAgreement ? 'Yes' : 'No'} • Sued for fees:{' '}
                          {complaint.helpFormDetails.suedForUnpaidFees}
                        </div>
                      </div>
                      <div>
                        <strong>Work & Suit Particulars (Q15):</strong>
                        <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>
                          {complaint.helpFormDetails.workInstructedDescription}
                          {complaint.helpFormDetails.suitParticulars ? ` — ${complaint.helpFormDetails.suitParticulars}` : ''}
                        </div>
                      </div>
                    </div>

                    {((complaint.helpFormDetails.remediesSought && complaint.helpFormDetails.remediesSought.length > 0) ||
                      complaint.helpFormDetails.otherRemedySpecification) && (
                        <div>
                          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '6px' }}>
                            Remedies Sought (Help Form Section 6):
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {(complaint.helpFormDetails.remediesSought || []).map((r, idx) => (
                              <span key={idx} className="pill-tag bronze">{r}</span>
                            ))}
                            {complaint.helpFormDetails.otherRemedySpecification && (
                              <span className="pill-tag bronze">
                                Other: {complaint.helpFormDetails.otherRemedySpecification}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                    {complaint.helpFormDetails.signatureDataUrl && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <img
                          src={complaint.helpFormDetails.signatureDataUrl}
                          alt="Complainant Signature"
                          style={{ height: '44px', background: '#fff', borderRadius: '6px', border: '1px solid var(--subtle-border)', padding: '3px' }}
                        />
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          Digitally Signed by <strong>{complaint.helpFormDetails.signatureName}</strong> ({complaint.helpFormDetails.signatureDate})
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSubTab === 'exhibits' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                className="glass-card"
                style={{
                  padding: '14px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                    Upload Official ACC Order, Summons, or Mediation Consent
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Uploaded files are persisted in the registry and immediately visible to the complainant.
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    className="form-select"
                    style={{ width: 'auto', padding: '7px 10px', fontSize: '0.78rem' }}
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as DocumentExhibitCategory)}
                  >
                    {EXHIBIT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <label className="action-btn-primary" style={{ cursor: 'pointer', padding: '8px 14px', fontSize: '0.78rem' }}>
                    <i className={`fa-solid ${uploadingFile ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-up'}`}></i>
                    <span>{uploadingFile ? 'Uploading...' : 'Attach Official File'}</span>
                    <input type="file" style={{ display: 'none' }} onChange={handleOfficialUpload} disabled={uploadingFile} />
                  </label>
                </div>
              </div>

              {(!complaint.evidence || complaint.evidence.length === 0) ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No digital exhibits attached to this docket yet.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {complaint.evidence.map((ev) => {
                    const isImage =
                      ev.type === 'image' ||
                      (ev.mimeType || '').startsWith('image/') ||
                      /\.(png|jpe?g|webp|gif)$/i.test(ev.name || '');
                    const isVideo =
                      ev.type === 'video' ||
                      (ev.mimeType || '').startsWith('video/') ||
                      /\.(mp4|webm|mov|avi)$/i.test(ev.name || '');
                    const canPreview = Boolean(ev.url && ev.url !== '#');
                    const sizeLabel = formatFileSize(ev.sizeBytes);
                    return (
                      <div
                        key={ev.id}
                        className="glass-card"
                        style={{
                          padding: '12px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                          flexWrap: 'wrap'
                        }}
                      >
                        <div
                          onClick={() => canPreview && setPreviewExhibit(ev)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            minWidth: 0,
                            flex: '1 1 240px',
                            cursor: canPreview ? 'pointer' : 'default'
                          }}
                          title={canPreview ? 'Click to preview exhibit' : undefined}
                        >
                          {isImage && canPreview ? (
                            <img
                              src={ev.url}
                              alt={ev.name}
                              style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '8px',
                                objectFit: 'cover',
                                border: '1px solid var(--acc-accent-border)',
                                flexShrink: 0
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '8px',
                                background: 'var(--acc-accent-soft)',
                                border: '1px solid var(--acc-accent-border)',
                                color: 'var(--acc-accent)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '1.15rem',
                                flexShrink: 0
                              }}
                            >
                              <i className={`fa-solid ${isVideo ? 'fa-film' : 'fa-file-pdf'}`}></i>
                            </div>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.86rem', color: 'var(--text-main)' }}>{ev.name}</strong>
                              <span className="pill-tag bronze">{ev.documentCategory}</span>
                            </div>
                            {sizeLabel && (
                              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                                {sizeLabel}
                              </div>
                            )}
                          </div>
                        </div>

                        {canPreview && (
                          <button
                            type="button"
                            onClick={() => setPreviewExhibit(ev)}
                            className="action-btn-secondary"
                            style={{ padding: '7px 13px', fontSize: '0.76rem' }}
                          >
                            <i className="fa-solid fa-eye" style={{ color: 'var(--acc-accent)' }}></i>
                            <span>Preview</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'timeline' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {(complaint.timeline || [])
                .slice()
                .reverse()
                .map((ev) => (
                  <div
                    key={ev.id}
                    className="glass-card"
                    style={{
                      padding: '12px 16px',
                      borderLeft: '3px solid #94510d'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.86rem', color: 'var(--acc-brand-heading)' }}>{ev.title}</strong>
                      <span style={{ fontSize: '0.74rem', fontFamily: 'JetBrains Mono', color: 'var(--text-muted)' }}>
                        {formatDateTime(ev.timestamp)}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-main)', margin: '4px 0' }}>{ev.description}</p>
                    <div style={{ fontSize: '0.73rem', color: 'var(--acc-accent)', fontWeight: 700 }}>
                      Actor: {ev.actor}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
      {previewExhibit && (
        <div
          className="modal-overlay"
          style={{ zIndex: 2700 }}
          onClick={() => setPreviewExhibit(null)}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '860px', width: '94%', maxHeight: '90vh' }}
          >
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--subtle-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: '0.94rem',
                    color: 'var(--acc-brand-heading)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {previewExhibit.name}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {previewExhibit.documentCategory}
                  {formatFileSize(previewExhibit.sizeBytes) ? ` • ${formatFileSize(previewExhibit.sizeBytes)}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {previewExhibit.url && previewExhibit.url !== '#' && (
                  <a
                    href={previewExhibit.url}
                    download={previewExhibit.name}
                    className="action-btn-secondary"
                    style={{ textDecoration: 'none', padding: '6px 12px', fontSize: '0.76rem' }}
                  >
                    <i className="fa-solid fa-download"></i>
                    <span>Download</span>
                  </a>
                )}
                <button
                  type="button"
                  className="action-btn-secondary"
                  onClick={() => setPreviewExhibit(null)}
                  style={{ width: '34px', height: '34px', padding: 0, justifyContent: 'center' }}
                  aria-label="Close preview"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: '340px',
                padding: '16px',
                overflow: 'auto',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--subtle-surface)'
              }}
            >
              {previewExhibit.type === 'image' ||
              (previewExhibit.mimeType || '').startsWith('image/') ||
              /\.(png|jpe?g|webp|gif)$/i.test(previewExhibit.name || '') ? (
                <img
                  src={previewExhibit.url}
                  alt={previewExhibit.name}
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '10px', objectFit: 'contain' }}
                />
              ) : previewExhibit.type === 'video' ||
                (previewExhibit.mimeType || '').startsWith('video/') ||
                /\.(mp4|webm|mov|avi)$/i.test(previewExhibit.name || '') ? (
                <video
                  src={previewExhibit.url}
                  controls
                  style={{ maxWidth: '100%', maxHeight: '72vh', borderRadius: '10px', background: '#000' }}
                />
              ) : previewExhibit.url && previewExhibit.url !== '#' ? (
                <iframe
                  src={previewExhibit.url}
                  title={previewExhibit.name}
                  style={{ width: '100%', height: '70vh', border: 'none', borderRadius: '10px', background: '#ffffff' }}
                />
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                  Preview unavailable for this file.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {letterTemplateOpen && (
        <div
          className="modal-overlay"
          style={{ zIndex: 2750 }}
          onClick={() => setLetterTemplateOpen(false)}
        >
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '760px', width: '94%', maxHeight: '90vh', padding: '20px 24px', gap: '14px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                  Official ACC Letter &amp; Notice Templates — {complaint.id}
                </h3>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Auto-populated from the electronic case file. Copy or print as PDF for dispatch.
                </div>
              </div>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setLetterTemplateOpen(false)}
                style={{ width: '34px', height: '34px', padding: 0, justifyContent: 'center' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { id: 'preliminary_inquiry', label: '21-Day Show Cause', ccDefault: false },
                { id: 'ihadr_invite', label: 'IHADR Summons', ccDefault: true },
                { id: 'determination', label: 'Determination Letter', ccDefault: true },
                { id: 'affidavit_of_charge', label: 'Affidavit of Charge', ccDefault: false },
                { id: 'acknowledgement', label: 'Acknowledgement', ccDefault: true },
                { id: 'custom', label: 'Custom Message', ccDefault: false }
              ].map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedTemplate(tpl.id as any);
                    setDispatchCcComplainant(tpl.ccDefault);
                    setLetterHasCustomEdits(false);
                    setEditableLetterSubject('');
                    setEditableLetterBody('');
                    setEditableSmsText('');
                    setDispatchStatusBanner(null);
                  }}
                  className={selectedTemplate === tpl.id ? 'action-btn-primary' : 'action-btn-secondary'}
                  style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            {(() => {
              const templateLabels: Record<typeof selectedTemplate, string> = {
                acknowledgement: 'Acknowledgement Notice',
                preliminary_inquiry: '21-Day Show Cause Notice',
                ihadr_invite: 'IHADR Summons & Invitation',
                affidavit_of_charge: 'Affidavit of Charge',
                determination: 'Determination Letter',
                custom: 'Custom Commission Notice'
              };
              const baseDoc =
                selectedTemplate === 'custom'
                  ? {
                      subject: `Official Notice from ACC — ${complaint.id}`,
                      body:
                        `REPUBLIC OF KENYA\nADVOCATES COMPLAINTS COMMISSION (ACC)\nFILE REF: ${complaint.id}\n\n` +
                        `TO: ${complaint.advocateName} (${complaint.advocateLskNumber})\n${complaint.lawFirmName}\n\n` +
                        `Dear Counsel,\n\n[Write your custom directive or message here]\n\n` +
                        `Yours faithfully,\n${staff.name}\n${staff.role}, Advocates Complaints Commission`
                    }
                  : buildOfficialLetterText();

              const defaultSms =
                selectedTemplate === 'preliminary_inquiry'
                  ? `ACC 21-Day Show Cause (${complaint.id}): Formal complaint by ${complaint.complainantName} (${complaint.category}). Submit written response within 21 days to acc@ag.go.ke quoting ${complaint.id}.`
                  : selectedTemplate === 'ihadr_invite'
                    ? `ACC IHADR Summons (${complaint.id}): You are invited to an IHADR reconciliation session on ${complaint.ihadrSession?.scheduledDate || 'scheduled date'} (${complaint.ihadrSession?.mode || 'In-Person'}: ${complaint.ihadrSession?.venueOrLink || '20th Flr Coop Bank Hse'}).`
                    : `ACC Official ${templateLabels[selectedTemplate]} (${complaint.id}): ${baseDoc.subject}. Check your email or contact ACC quoting ${complaint.id}.`;

              const activeSubject = letterHasCustomEdits ? editableLetterSubject : baseDoc.subject;
              const activeBody = letterHasCustomEdits ? editableLetterBody : baseDoc.body;
              const activeSms = letterHasCustomEdits ? editableSmsText : defaultSms;

              const ensureEditableInit = (overrides: { subject?: string; body?: string; sms?: string }) => {
                setEditableLetterSubject(overrides.subject !== undefined ? overrides.subject : activeSubject);
                setEditableLetterBody(overrides.body !== undefined ? overrides.body : activeBody);
                setEditableSmsText(overrides.sms !== undefined ? overrides.sms : activeSms);
                setLetterHasCustomEdits(true);
              };

              const advHadPrefill = Boolean(
                complaint.helpFormDetails?.advocateEmail ||
                  complaint.helpFormDetails?.advocateMobilePhone ||
                  complaint.helpFormDetails?.advocateOfficePhone
              );

              const handleSendNotice = async () => {
                if (!dispatchEmailEnabled && !dispatchSmsEnabled) {
                  setDispatchStatusBanner({ ok: false, text: 'Select at least one channel (Email or SMS).' });
                  return;
                }
                if (dispatchEmailEnabled && !dispatchAdvocateEmail.trim() && !(dispatchCcComplainant && dispatchComplainantEmail.trim())) {
                  setDispatchStatusBanner({ ok: false, text: 'Enter an Advocate Email (or uncheck Email) before sending.' });
                  return;
                }
                if (dispatchSmsEnabled && !dispatchAdvocatePhone.trim() && !(dispatchCcComplainant && dispatchComplainantPhone.trim())) {
                  setDispatchStatusBanner({ ok: false, text: 'Enter an Advocate Phone Number (or uncheck SMS) before sending.' });
                  return;
                }
                if (!activeSubject.trim() || !activeBody.trim()) {
                  setDispatchStatusBanner({ ok: false, text: 'Subject and Letter Body cannot be empty.' });
                  return;
                }
                setDispatchingNotice(true);
                setDispatchStatusBanner(null);
                try {
                  const res = await commissionDispatchNoticeApi(token, complaint.id, {
                    noticeType: templateLabels[selectedTemplate],
                    subject: activeSubject.trim(),
                    body: activeBody.trim(),
                    smsText: activeSms.trim(),
                    sendEmail: dispatchEmailEnabled,
                    sendSms: dispatchSmsEnabled,
                    advocateEmail: dispatchAdvocateEmail.trim(),
                    advocatePhone: dispatchAdvocatePhone.trim(),
                    ccComplainant: dispatchCcComplainant,
                    complainantEmail: dispatchComplainantEmail.trim(),
                    complainantPhone: dispatchComplainantPhone.trim()
                  });
                  setDispatchStatusBanner({ ok: true, text: `Dispatched: ${res.summary}` });
                  onCaseUpdated(res.complaint, `${templateLabels[selectedTemplate]} dispatched (${res.summary})`);
                } catch (err: any) {
                  setDispatchStatusBanner({ ok: false, text: err?.message || 'Failed to dispatch official notice.' });
                } finally {
                  setDispatchingNotice(false);
                }
              };

              return (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <label className="form-label" style={{ margin: 0, fontSize: '0.75rem' }}>
                        Letter Subject (Editable)
                      </label>
                      {letterHasCustomEdits && (
                        <button
                          type="button"
                          onClick={() => {
                            setLetterHasCustomEdits(false);
                            setEditableLetterSubject('');
                            setEditableLetterBody('');
                            setEditableSmsText('');
                          }}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--acc-accent)',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          <i className="fa-solid fa-rotate-left" style={{ marginRight: '4px' }}></i>
                          Reset to Default Template
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      className="form-input"
                      value={activeSubject}
                      onChange={(e) => ensureEditableInit({ subject: e.target.value })}
                    />

                    <label className="form-label" style={{ margin: '2px 0 0', fontSize: '0.75rem' }}>
                      Letter / Email Body (Editable before sending or printing)
                    </label>
                    <textarea
                      className="form-textarea"
                      rows={8}
                      value={activeBody}
                      onChange={(e) => ensureEditableInit({ body: e.target.value })}
                      style={{ fontSize: '0.82rem', lineHeight: 1.55 }}
                    />

                    {dispatchSmsEnabled && (
                      <>
                        <label className="form-label" style={{ margin: '2px 0 0', fontSize: '0.75rem' }}>
                          SMS Message Preview (Editable • {activeSms.length}/440 chars)
                        </label>
                        <textarea
                          className="form-textarea"
                          rows={2}
                          maxLength={440}
                          value={activeSms}
                          onChange={(e) => ensureEditableInit({ sms: e.target.value })}
                          style={{ fontSize: '0.78rem', lineHeight: 1.45 }}
                        />
                      </>
                    )}
                  </div>

                  {/* One-Click Dispatch to Advocate (Email + SMS) */}
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: '10px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--acc-accent-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase' }}>
                        <i className="fa-solid fa-paper-plane" style={{ marginRight: '6px' }}></i>
                        Dispatch to Respondent Advocate ({advHadPrefill ? 'Pre-filled from Help Form — Editable' : 'Enter Contacts Manually'})
                      </div>
                      <div style={{ display: 'flex', gap: '14px', alignItems: 'center', fontSize: '0.78rem', fontWeight: 700 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={dispatchEmailEnabled}
                            onChange={(e) => setDispatchEmailEnabled(e.target.checked)}
                          />
                          <span>Email</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={dispatchSmsEnabled}
                            onChange={(e) => setDispatchSmsEnabled(e.target.checked)}
                          />
                          <span>SMS</span>
                        </label>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={dispatchCcComplainant}
                            onChange={(e) => setDispatchCcComplainant(e.target.checked)}
                          />
                          <span>CC Complainant</span>
                        </label>
                      </div>
                    </div>

                    <div className="form-grid-2">
                      <div>
                        <label className="form-label" style={{ fontSize: '0.73rem' }}>Advocate Email (Editable)</label>
                        <input
                          type="email"
                          className="form-input"
                          placeholder="e.g., advocate@lawfirm.co.ke"
                          value={dispatchAdvocateEmail}
                          onChange={(e) => setDispatchAdvocateEmail(e.target.value)}
                          disabled={!dispatchEmailEnabled}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.73rem' }}>Advocate Phone / SMS (Editable)</label>
                        <input
                          type="tel"
                          className="form-input"
                          placeholder="e.g., 0712345678 or +2547..."
                          value={dispatchAdvocatePhone}
                          onChange={(e) => setDispatchAdvocatePhone(e.target.value)}
                          disabled={!dispatchSmsEnabled}
                        />
                      </div>
                    </div>

                    {dispatchCcComplainant && (
                      <div className="form-grid-2">
                        <div>
                          <label className="form-label" style={{ fontSize: '0.73rem' }}>Complainant CC Email (Editable)</label>
                          <input
                            type="email"
                            className="form-input"
                            placeholder="Complainant email..."
                            value={dispatchComplainantEmail}
                            onChange={(e) => setDispatchComplainantEmail(e.target.value)}
                            disabled={!dispatchEmailEnabled}
                          />
                        </div>
                        <div>
                          <label className="form-label" style={{ fontSize: '0.73rem' }}>Complainant CC Phone / SMS (Editable)</label>
                          <input
                            type="tel"
                            className="form-input"
                            placeholder="Complainant phone..."
                            value={dispatchComplainantPhone}
                            onChange={(e) => setDispatchComplainantPhone(e.target.value)}
                            disabled={!dispatchSmsEnabled}
                          />
                        </div>
                      </div>
                    )}

                    {dispatchStatusBanner && (
                      <div
                        style={{
                          padding: '8px 12px',
                          borderRadius: '8px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          background: dispatchStatusBanner.ok ? 'var(--acc-green-soft)' : 'var(--acc-red-soft)',
                          border: `1px solid ${dispatchStatusBanner.ok ? 'var(--acc-green-border)' : 'var(--acc-red-border)'}`,
                          color: dispatchStatusBanner.ok ? 'var(--acc-green-text)' : 'var(--acc-red-text)'
                        }}
                      >
                        {dispatchStatusBanner.text}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="action-btn-secondary"
                        onClick={() => {
                          navigator.clipboard?.writeText(activeBody);
                        }}
                      >
                        <i className="fa-regular fa-copy"></i>
                        <span>Copy Letter</span>
                      </button>
                      <button
                        type="button"
                        className="action-btn-secondary"
                        onClick={() => {
                          const w = window.open('', '_blank', 'width=820,height=900');
                          if (w) {
                            w.document.write(
                              `<html><head><title>${activeSubject}</title></head><body style="font-family:Georgia,serif;padding:40px;line-height:1.65;white-space:pre-wrap;">${activeBody.replace(/</g, '&lt;')}</body></html>`
                            );
                            w.document.close();
                            w.print();
                          }
                        }}
                      >
                        <i className="fa-solid fa-print"></i>
                        <span>Print / Save PDF</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      className="action-btn-primary"
                      disabled={dispatchingNotice || (!dispatchEmailEnabled && !dispatchSmsEnabled)}
                      onClick={handleSendNotice}
                    >
                      <i className={`fa-solid ${dispatchingNotice ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                      <span>
                        {dispatchingNotice
                          ? 'Dispatching...'
                          : `Send to Advocate (${[dispatchEmailEnabled && 'Email', dispatchSmsEnabled && 'SMS'].filter(Boolean).join(' + ') || 'Select Channel'})`}
                      </span>
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
