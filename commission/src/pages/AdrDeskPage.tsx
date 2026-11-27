import React, { useState } from 'react';
import { ComplaintCase } from '../types';
import { CommissionStaff, commissionUpdateCaseApi, formatKes } from '../api/client';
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
                  <div style={{ display: 'flex', gap: '8px' }} onClick={(e) => e.stopPropagation()}>
                    {c.stageIndex < 4 && (
                      <button
                        type="button"
                        className="action-btn-primary"
                        onClick={() => handleRecordSettlement(c)}
                        style={{ padding: '7px 12px', fontSize: '0.75rem' }}
                      >
                        <i className="fa-solid fa-check-circle"></i>
                        <span>Record Full Settlement</span>
                      </button>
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
              </div>
            );
          })}
        </div>
      </div>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
