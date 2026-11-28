import React, { useState } from 'react';
import { ComplaintCase } from '../types';
import { CommissionStaff, commissionDispatchNoticeApi, commissionUpdateCaseApi, formatKes } from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';

interface AdrDeskPageProps {
  complaints: ComplaintCase[];
  token: string;
  staff: CommissionStaff;
  onSelectCase: (c: ComplaintCase) => void;
  onCaseUpdated: (updated: ComplaintCase, toast: string) => void;
}

export const AdrDeskPage: React.FC<AdrDeskPageProps> = ({
  complaints,
  token,
  staff,
  onSelectCase,
  onCaseUpdated
}) => {
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [schedulingCase, setSchedulingCase] = useState<ComplaintCase | null>(null);
  const [schedDate, setSchedDate] = useState('');
  const [schedMode, setSchedMode] = useState<'In-Person' | 'Virtual'>('In-Person');
  const [schedVenue, setSchedVenue] = useState('20th Floor, Co-operative Bank House, Nairobi');
  const [schedMediator, setSchedMediator] = useState(staff.name);
  const [schedComplianceDue, setSchedComplianceDue] = useState('');
  const [schedIssues, setSchedIssues] = useState('');
  const [schedSettlementExecuted, setSchedSettlementExecuted] = useState(false);
  const [summonEmailEnabled, setSummonEmailEnabled] = useState(true);
  const [summonSmsEnabled, setSummonSmsEnabled] = useState(true);
  const [summonAdvEmail, setSummonAdvEmail] = useState('');
  const [summonAdvPhone, setSummonAdvPhone] = useState('');
  const [summonCcComplainant, setSummonCcComplainant] = useState(true);
  const [summonCompEmail, setSummonCompEmail] = useState('');
  const [summonCompPhone, setSummonCompPhone] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  const openScheduleModal = (c: ComplaintCase) => {
    setSchedulingCase(c);
    setSchedDate(c.ihadrSession?.scheduledDate || '');
    setSchedMode(c.ihadrSession?.mode || 'In-Person');
    setSchedVenue(c.ihadrSession?.venueOrLink || '20th Floor, Co-operative Bank House, Nairobi');
    setSchedMediator(c.ihadrSession?.mediator || staff.name);
    setSchedComplianceDue(c.ihadrSession?.complianceDueDate || '');
    setSchedIssues(c.ihadrSession?.issuesForDetermination || '');
    setSchedSettlementExecuted(Boolean(c.ihadrSession?.settlementExecuted));
    setSummonEmailEnabled(true);
    setSummonSmsEnabled(true);
    setSummonAdvEmail(c.helpFormDetails?.advocateEmail || '');
    setSummonAdvPhone(c.helpFormDetails?.advocateMobilePhone || c.helpFormDetails?.advocateOfficePhone || '');
    setSummonCcComplainant(true);
    setSummonCompEmail(c.complainantEmail || '');
    setSummonCompPhone(c.complainantPhone || '');
  };

  const handleSaveIhadrSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingCase || !schedDate) return;
    setSavingSchedule(true);
    try {
      const res = await commissionUpdateCaseApi(token, schedulingCase.id, {
        stageIndex: Math.max(schedulingCase.stageIndex, 2) as any,
        currentDivision: 'IHADR Division',
        status: 'IHADR Division (Reconciliation)',
        adrEligible: true,
        adrStatus: 'In ADR Mediation',
        reviewOutcome: 'Refer to IHADR',
        ihadrSession: {
          scheduledDate: schedDate,
          mode: schedMode,
          venueOrLink: schedVenue.trim(),
          mediator: schedMediator.trim() || staff.name,
          issuesForDetermination: schedIssues.trim() || undefined,
          settlementExecuted: schedSettlementExecuted,
          outcome: 'Pending',
          complianceDueDate: schedComplianceDue || undefined
        },
        timelineTitle: `IHADR Division Session Scheduled (${schedDate})`,
        timelineNote: `Division Diary: ${schedMode} (${schedVenue.trim()}) • Mediator: ${schedMediator.trim() || staff.name}${schedIssues.trim() ? ` • Issues: ${schedIssues.trim()}` : ''}.`,
        notifyReason: `Your IHADR Division session for ${schedulingCase.id} is scheduled for ${schedDate} (${schedMode}: ${schedVenue.trim()}).`,
        actor: `${staff.name} (${staff.role})`
      });

      let latestCase = res.complaint;
      let toastMsg = `IHADR session scheduled for ${schedulingCase.id}.`;

      const hasEmailTarget = summonEmailEnabled && Boolean(summonAdvEmail.trim() || (summonCcComplainant && summonCompEmail.trim()));
      const hasSmsTarget = summonSmsEnabled && Boolean(summonAdvPhone.trim() || (summonCcComplainant && summonCompPhone.trim()));
      if (hasEmailTarget || hasSmsTarget) {
        try {
          const subject = `IHADR Division Summons & Invitation — ${schedulingCase.id}`;
          const letterBody =
            `REPUBLIC OF KENYA\nADVOCATES COMPLAINTS COMMISSION — IHADR DIVISION\n\n` +
            `FILE REF: ${schedulingCase.id}\n` +
            `PARTIES: ${schedulingCase.complainantName} (Complainant) vs. ${schedulingCase.advocateName} (${schedulingCase.advocateLskNumber})\n\n` +
            `RE: SUMMONS / INVITATION TO IN-HOUSE ALTERNATIVE DISPUTE RESOLUTION (IHADR) SESSION\n\n` +
            `Pursuant to Section 53 of the Advocates Act (Cap 16), you are hereby invited to attend an IHADR reconciliation session:\n` +
            `- Date & Time: ${schedDate}\n` +
            `- Mode / Venue: ${schedMode} — ${schedVenue.trim()}\n` +
            `- Assigned Mediator: ${schedMediator.trim() || staff.name}\n` +
            `${schedIssues.trim() ? `- Issues for Determination: ${schedIssues.trim()}\n` : ''}\n` +
            `Please attend with all relevant supporting documents.\n\n` +
            `${staff.name}\n${staff.role}, Advocates Complaints Commission`;
          const smsText = `ACC IHADR Summons (${schedulingCase.id}): Attend reconciliation session on ${schedDate} (${schedMode}: ${schedVenue.trim()}). Mediator: ${schedMediator.trim() || staff.name}.`;
          const disp = await commissionDispatchNoticeApi(token, schedulingCase.id, {
            noticeType: 'IHADR Summons',
            subject,
            body: letterBody,
            smsText,
            sendEmail: hasEmailTarget,
            sendSms: hasSmsTarget,
            advocateEmail: summonAdvEmail.trim(),
            advocatePhone: summonAdvPhone.trim(),
            ccComplainant: summonCcComplainant,
            complainantEmail: summonCompEmail.trim(),
            complainantPhone: summonCompPhone.trim()
          });
          latestCase = disp.complaint;
          toastMsg = `IHADR scheduled & summons dispatched (${disp.summary})`;
        } catch (dispErr: any) {
          toastMsg = `IHADR scheduled for ${schedulingCase.id}, but advocate summons dispatch failed: ${dispErr?.message || 'check contacts'}`;
        }
      }

      onCaseUpdated(latestCase, toastMsg);
      setSchedulingCase(null);
    } catch (err: any) {
      alert(err?.message || 'Failed to schedule IHADR session.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleEscalateNonSettlement = (c: ComplaintCase) => {
    setConfirmDialog({
      title: `Escalate ${c.id} to Prosecution?`,
      message: `Record IHADR Non-Settlement for ${c.id} and refer this complaint to Stage 4 (Investigation & Disciplinary Tribunal Prosecution)?`,
      confirmLabel: 'Escalate to Prosecution',
      variant: 'danger',
      onConfirm: async () => {
        try {
          const res = await commissionUpdateCaseApi(token, c.id, {
            stageIndex: 3,
            currentDivision: 'Prosecution Division',
            status: 'Prosecution Division (Tribunal)',
            adrEligible: false,
            adrStatus: 'Formal Investigation Required',
            reviewOutcome: 'Refer to Prosecution',
            ihadrSession: {
              ...(c.ihadrSession || {}),
              outcome: 'Non-Settlement'
            },
            timelineTitle: 'Advocate Default / IHADR Non-Settlement — Referred to Prosecution Division',
            timelineNote: `No amicable compliance achieved at IHADR Division. Referred to Prosecution Division for Affidavit of Charge under Section 60 by ${staff.name}.`,
            notifyReason: `Your complaint ${c.id} has been referred from IHADR Division to the Prosecution Division for Disciplinary Tribunal action.`,
            actor: `${staff.name} (${staff.role})`
          });
          onCaseUpdated(res.complaint, `Escalated ${c.id} to Disciplinary Tribunal Prosecution.`);
        } catch (err: any) {
          alert(err?.message || 'Could not escalate complaint.');
        }
      }
    });
  };
  const adrFiles = complaints.filter(
    (c) => c.adrEligible || c.adrStatus === 'In ADR Mediation' || c.adrStatus === 'ADR Settlement Reached'
  );
  const totalAdrClaimed = adrFiles.reduce((acc, c) => acc + (c.claimedAmountKes || 0), 0);
  const totalAdrRecovered = adrFiles.reduce((acc, c) => acc + (c.recoveredAmountKes || 0), 0);

  const executeRecordSettlement = async (c: ComplaintCase) => {
    const fullAmount = c.claimedAmountKes || 0;
    try {
      const res = await commissionUpdateCaseApi(token, c.id, {
        stageIndex: 4,
        status: 'Resolved / Funds Recovered',
        adrEligible: true,
        adrStatus: 'ADR Settlement Reached',
        recoveredAmountKes: fullAmount,
        timelineTitle: 'ADR Consent Settlement Recorded & Full Restitution Verified',
        timelineNote: `ADR Mediation Desk (${staff.name}) recorded settlement and verified restitution of ${formatKes(fullAmount)}.`,
        notifyReason: `ADR Settlement reached on ${c.id}! Restitution of ${formatKes(fullAmount)} verified and case marked Resolved.`,
        actor: `${staff.name} (${staff.role})`
      });
      onCaseUpdated(res.complaint, `ADR Settlement recorded for ${c.id} (${formatKes(fullAmount)}).`);
    } catch (err: any) {
      alert(err?.message || 'Failed to record ADR settlement.');
    }
  };

  const handleRecordSettlement = (c: ComplaintCase) => {
    const fullAmount = c.claimedAmountKes || 0;
    setConfirmDialog({
      title: `Confirm ADR Settlement for ${c.id}?`,
      message: `Record full ADR settlement and verified restitution of ${formatKes(fullAmount)} for ${c.complainantName} vs. ${c.advocateName}? This will mark the case as Resolved and notify the complainant.`,
      confirmLabel: 'Confirm Settlement',
      variant: 'primary',
      onConfirm: () => executeRecordSettlement(c)
    });
  };

  return (
    <div className="tab-view active">
      <div className="metrics-grid">
        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">ADR MEDIATION DOCKET</span>
            <div className="metric-icon-badge cyan">
              <i className="fa-solid fa-handshake-simple"></i>
            </div>
          </div>
          <div className="metric-value">{adrFiles.length} Files</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Section 53(3A) Early Dispute Resolution Track
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">ADR CLAIMED VALUE</span>
            <div className="metric-icon-badge gold">
              <i className="fa-solid fa-scale-unbalanced"></i>
            </div>
          </div>
          <div className="metric-value">{formatKes(totalAdrClaimed)}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Fee disputes, delayed accounts & undertakings
          </div>
        </div>

        <div className="glass-card metric-card">
          <div className="metric-header">
            <span className="metric-title">RESTITUTION RECOVERED</span>
            <div className="metric-icon-badge green">
              <i className="fa-solid fa-sack-dollar"></i>
            </div>
          </div>
          <div className="metric-value">{formatKes(totalAdrRecovered)}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--acc-green-text)', fontWeight: 700 }}>
            Direct citizen restitution recorded
          </div>
        </div>
      </div>

      <div className="acc-submissions-box">
        <div className="acc-submissions-header">
          <h3 className="acc-submissions-title">Early ADR & Restitution Mediation Queue</h3>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            Convene virtual/in-person mediation sessions or record verified M-Pesa/RTGS restitution payouts
          </div>
        </div>

        <div className="acc-submissions-list">
          {adrFiles.map((c) => {
            const outstanding = Math.max(0, (c.claimedAmountKes || 0) - (c.recoveredAmountKes || 0));
            return (
              <div key={c.id} className="acc-submission-row" onClick={() => onSelectCase(c)}>
                <div className="acc-submission-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span className="acc-submission-id">{c.id}</span>
                    <span className={`pill-tag ${c.stageIndex === 4 ? 'green' : 'gold'}`}>{c.adrStatus}</span>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                      Claimed: {formatKes(c.claimedAmountKes)} • Recovered:{' '}
                      <span style={{ color: 'var(--acc-green-text)' }}>{formatKes(c.recoveredAmountKes)}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Outstanding Balance: {formatKes(outstanding)}
                    </div>
                  </div>
                </div>

                <div className="acc-submission-highlight" style={{ alignItems: 'center' }}>
                  <span>
                    <strong>{c.complainantName}</strong> vs. <strong>{c.advocateName}</strong> —{' '}
                    {c.advocateName
                      ? c.title
                          .replace(new RegExp(`\\s*[—–\\-|•]\\s*${c.advocateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '')
                          .trim() || c.category
                      : c.title}
                  </span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                    {c.stageIndex < 4 && (
                      <>
                        <button
                          type="button"
                          className="action-btn-secondary"
                          onClick={() => openScheduleModal(c)}
                          style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                        >
                          <i className="fa-regular fa-calendar-plus" style={{ color: 'var(--acc-accent)' }}></i>
                          <span>{c.ihadrSession?.scheduledDate ? 'Reschedule IHADR' : 'Schedule IHADR'}</span>
                        </button>
                        <button
                          type="button"
                          className="action-btn-primary"
                          onClick={() => handleRecordSettlement(c)}
                          style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                        >
                          <i className="fa-solid fa-check-circle"></i>
                          <span>Record Settlement</span>
                        </button>
                        <button
                          type="button"
                          className="action-btn-secondary"
                          onClick={() => handleEscalateNonSettlement(c)}
                          style={{
                            padding: '7px 12px',
                            fontSize: '0.75rem',
                            color: 'var(--acc-red-text)',
                            borderColor: 'var(--acc-red-border)'
                          }}
                        >
                          <i className="fa-solid fa-gavel"></i>
                          <span>Advocate Default / Non-Settlement → Prosecution</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="action-btn-secondary"
                      onClick={() => onSelectCase(c)}
                      style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                    >
                      <span>Manage ADR</span>
                    </button>
                  </div>
                </div>
                {c.ihadrSession?.scheduledDate && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--acc-accent)', fontWeight: 700, marginTop: '4px' }}>
                    <i className="fa-regular fa-calendar-check" style={{ marginRight: '5px' }}></i>
                    IHADR Diary: {c.ihadrSession.scheduledDate} ({c.ihadrSession.mode}: {c.ihadrSession.venueOrLink})
                    {c.ihadrSession.complianceDueDate ? ` • Compliance Due: ${c.ihadrSession.complianceDueDate}` : ''}
                    {c.ihadrSession.settlementExecuted ? ' • Settlement Agreement Executed' : ''}
                  </div>
                )}
                {c.ihadrSession?.issuesForDetermination && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                    <strong>Issues for Determination:</strong> {c.ihadrSession.issuesForDetermination}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {schedulingCase && (
        <div className="modal-overlay" onClick={() => setSchedulingCase(null)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '540px', width: '94%', padding: '22px 24px', gap: '14px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Schedule IHADR Session — {schedulingCase.id}
              </h3>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setSchedulingCase(null)}
                style={{ width: '32px', height: '32px', padding: 0, justifyContent: 'center' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <form onSubmit={handleSaveIhadrSchedule} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-grid-2">
                <div>
                  <label className="form-label">Session Date &amp; Time *</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    required
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Session Mode</label>
                  <select
                    className="form-select"
                    value={schedMode}
                    onChange={(e) => setSchedMode(e.target.value as 'In-Person' | 'Virtual')}
                  >
                    <option value="In-Person">In-Person (ACC Nairobi)</option>
                    <option value="Virtual">Virtual (Online Video Link)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="form-label">Venue / Virtual Meeting Link *</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  value={schedVenue}
                  onChange={(e) => setSchedVenue(e.target.value)}
                />
              </div>
              <div className="form-grid-2">
                <div>
                  <label className="form-label">Assigned Mediator</label>
                  <input
                    type="text"
                    className="form-input"
                    value={schedMediator}
                    onChange={(e) => setSchedMediator(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label">Settlement Compliance Due Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={schedComplianceDue}
                    onChange={(e) => setSchedComplianceDue(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="form-label">Issues for Determination (IHADR Session)</label>
                <textarea
                  rows={2}
                  className="form-textarea"
                  placeholder="Identify specific issues for determination during the IHADR session (e.g., refund of KES 258,000, return of title deed)..."
                  value={schedIssues}
                  onChange={(e) => setSchedIssues(e.target.value)}
                />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={schedSettlementExecuted}
                  onChange={(e) => setSchedSettlementExecuted(e.target.checked)}
                />
                <span>Settlement Agreement entered into and executed by both parties</span>
              </label>

              {/* Dispatch IHADR Summons to Advocate (Email / SMS) */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--acc-accent-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <span style={{ fontSize: '0.73rem', fontWeight: 800, color: 'var(--acc-accent)', textTransform: 'uppercase' }}>
                    <i className="fa-solid fa-paper-plane" style={{ marginRight: '5px' }}></i>
                    Dispatch IHADR Summons to Advocate
                  </span>
                  <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem', fontWeight: 700 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={summonEmailEnabled}
                        onChange={(e) => setSummonEmailEnabled(e.target.checked)}
                      />
                      <span>Email</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={summonSmsEnabled}
                        onChange={(e) => setSummonSmsEnabled(e.target.checked)}
                      />
                      <span>SMS</span>
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={summonCcComplainant}
                        onChange={(e) => setSummonCcComplainant(e.target.checked)}
                      />
                      <span>CC Complainant</span>
                    </label>
                  </div>
                </div>
                {(summonEmailEnabled || summonSmsEnabled) && (
                  <div className="form-grid-2">
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Advocate Email (Editable)</label>
                      <input
                        type="email"
                        className="form-input"
                        placeholder="Enter advocate email..."
                        value={summonAdvEmail}
                        onChange={(e) => setSummonAdvEmail(e.target.value)}
                        disabled={!summonEmailEnabled}
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Advocate Phone / SMS (Editable)</label>
                      <input
                        type="tel"
                        className="form-input"
                        placeholder="Enter advocate phone..."
                        value={summonAdvPhone}
                        onChange={(e) => setSummonAdvPhone(e.target.value)}
                        disabled={!summonSmsEnabled}
                      />
                    </div>
                  </div>
                )}
                {summonCcComplainant && (summonEmailEnabled || summonSmsEnabled) && (
                  <div className="form-grid-2">
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Complainant CC Email (Editable)</label>
                      <input
                        type="email"
                        className="form-input"
                        value={summonCompEmail}
                        onChange={(e) => setSummonCompEmail(e.target.value)}
                        disabled={!summonEmailEnabled}
                      />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: '0.72rem' }}>Complainant CC Phone (Editable)</label>
                      <input
                        type="tel"
                        className="form-input"
                        value={summonCompPhone}
                        onChange={(e) => setSummonCompPhone(e.target.value)}
                        disabled={!summonSmsEnabled}
                      />
                    </div>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="action-btn-secondary" onClick={() => setSchedulingCase(null)}>
                  Cancel
                </button>
                <button type="submit" className="action-btn-primary" disabled={savingSchedule}>
                  <i className="fa-solid fa-calendar-check"></i>
                  <span>{savingSchedule ? 'Scheduling...' : 'Confirm & Notify Parties'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
