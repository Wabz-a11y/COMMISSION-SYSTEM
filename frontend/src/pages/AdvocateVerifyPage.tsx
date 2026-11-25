import React, { useState } from 'react';
import { AdvocateRecord } from '../types';

interface AdvocateVerifyPageProps {
  advocates: AdvocateRecord[];
  onSelectAdvocateForComplaint: (advocate: AdvocateRecord) => void;
}

export const AdvocateVerifyPage: React.FC<AdvocateVerifyPageProps> = ({
  advocates,
  onSelectAdvocateForComplaint
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const filtered = advocates.filter((a) => {
    const matchesQuery =
      !query.trim() ||
      a.name.toLowerCase().includes(query.toLowerCase()) ||
      a.lskNumber.toLowerCase().includes(query.toLowerCase()) ||
      a.lawFirm.toLowerCase().includes(query.toLowerCase()) ||
      a.county.toLowerCase().includes(query.toLowerCase());
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'REPEAT_OFFENDER' ? a.repeatOffenderFlag : a.practisingStatus === statusFilter);
    return matchesQuery && matchesStatus;
  });

  return (
    <div className="tab-view active">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '14px'
        }}
      >
        <div className="view-header">
          <h2>LSK Practising Certificate & Repeat-Offender Verification</h2>
          <p className="subtitle">
            Eliminate information asymmetry: verify whether an advocate holds a valid 2026 practising certificate and inspect ACC systemic misconduct alerts before filing.
          </p>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="glass-card" style={{ padding: '18px 22px', display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: '260px', position: 'relative' }}>
          <i
            className="fa-solid fa-magnifying-glass"
            style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--acc-accent)' }}
          ></i>
          <input
            type="text"
            className="form-input"
            placeholder="Search by Advocate Name, LSK Admission No. (e.g. LSK/2014/08942), Law Firm, or County..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: '38px' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { key: 'ALL', label: 'All Advocates' },
            { key: 'Valid 2026', label: 'Valid 2026 Certificate' },
            { key: 'REPEAT_OFFENDER', label: '⚠️ Repeat Offender Alerts' },
            { key: 'Suspended', label: 'Suspended' }
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={statusFilter === f.key ? 'action-btn-primary' : 'action-btn-secondary'}
              style={{ padding: '8px 14px', fontSize: '0.8rem' }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Advocate Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px' }}>
        {filtered.map((adv) => (
          <div
            key={adv.id}
            className="glass-card"
            style={{
              padding: '22px',
              border: adv.repeatOffenderFlag
                ? '1px solid var(--acc-red-border)'
                : '1px solid var(--glass-border)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: '14px'
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.78rem', color: 'var(--acc-accent)', fontWeight: 700 }}>
                    {adv.lskNumber}
                  </span>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: '4px 0 2px', color: 'var(--acc-brand-heading)' }}>
                    {adv.name}
                  </h3>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    <i className="fa-solid fa-building-columns" style={{ color: 'var(--acc-mahogany-text)' }}></i> {adv.lawFirm} • {adv.county}
                  </div>
                </div>

                <span
                  className={`pill-tag ${
                    adv.practisingStatus === 'Valid 2026'
                      ? 'green'
                      : adv.practisingStatus === 'Suspended'
                      ? 'danger'
                      : 'warning'
                  }`}
                >
                  <i
                    className={`fa-solid ${
                      adv.practisingStatus === 'Valid 2026' ? 'fa-certificate' : 'fa-triangle-exclamation'
                    }`}
                  ></i>
                  {adv.practisingStatus}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                {adv.specialties.map((sp) => (
                  <span key={sp} className="pill-tag lilac" style={{ fontSize: '0.68rem' }}>
                    {sp}
                  </span>
                ))}
                <span className="pill-tag cyan" style={{ fontSize: '0.68rem' }}>
                  Admitted: {adv.admissionYear}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 1fr)',
                  gap: '8px',
                  marginTop: '14px',
                  padding: '10px',
                  borderRadius: '10px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)'
                }}
              >
                <div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>Active ACC Files</span>
                  <strong
                    style={{
                      fontSize: '1rem',
                      fontFamily: 'JetBrains Mono',
                      color: adv.activeComplaintsCount > 2 ? 'var(--acc-red-text)' : 'var(--text-main)'
                    }}
                  >
                    {adv.activeComplaintsCount}
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>Resolved Files</span>
                  <strong style={{ fontSize: '1rem', fontFamily: 'JetBrains Mono', color: 'var(--acc-green-text)' }}>
                    {adv.resolvedComplaintsCount}
                  </strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>Predictive Risk</span>
                  <strong
                    style={{
                      fontSize: '0.78rem',
                      color: adv.repeatOffenderFlag ? 'var(--acc-red-text)' : 'var(--acc-green-text)'
                    }}
                  >
                    {adv.repeatOffenderFlag ? 'HIGH RISK' : 'LOW/MOD'}
                  </strong>
                </div>
              </div>

              {adv.patternNote && (
                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: adv.repeatOffenderFlag
                      ? 'var(--acc-red-soft)'
                      : 'var(--acc-accent-soft)',
                    border: adv.repeatOffenderFlag
                      ? '1px solid var(--acc-red-border)'
                      : '1px solid var(--acc-accent-border)',
                    fontSize: '0.78rem',
                    color: adv.repeatOffenderFlag ? 'var(--acc-red-text)' : 'var(--text-muted)',
                    lineHeight: 1.4
                  }}
                >
                  <i
                    className={`fa-solid ${
                      adv.repeatOffenderFlag ? 'fa-chart-network' : 'fa-circle-info'
                    }`}
                    style={{ marginRight: '6px' }}
                  ></i>
                  {adv.patternNote}
                </div>
              )}
            </div>

            <button
              className="action-btn-primary"
              onClick={() => onSelectAdvocateForComplaint(adv)}
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <i className="fa-solid fa-file-circle-plus"></i>
              <span>File Complaint Against {adv.name}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
