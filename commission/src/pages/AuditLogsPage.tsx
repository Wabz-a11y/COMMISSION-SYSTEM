import React, { useState } from 'react';
import { AuditLogEntry, formatDateTime } from '../api/client';

interface AuditLogsPageProps {
  logs: AuditLogEntry[];
}

export const AuditLogsPage: React.FC<AuditLogsPageProps> = ({ logs }) => {
  const [portalFilter, setPortalFilter] = useState<'ALL' | 'citizen' | 'commission'>('ALL');
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const filtered = logs.filter((l) => {
    const matchesPortal = portalFilter === 'ALL' || l.portal === portalFilter;
    const matchesQuery =
      !q ||
      l.summary.toLowerCase().includes(q) ||
      l.actor.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      (l.caseId && l.caseId.toLowerCase().includes(q));
    return matchesPortal && matchesQuery;
  });

  return (
    <div className="tab-view active">
      <div className="glass-card" style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
              Immutable Cross-Portal Audit Trail ({filtered.length})
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Every Citizen filing, OCR exhibit upload, and State Counsel stage ruling recorded in the registry
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            {(['ALL', 'commission', 'citizen'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPortalFilter(p)}
                className={portalFilter === p ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '7px 14px', fontSize: '0.78rem' }}
              >
                {p === 'ALL' ? 'All Portals' : p === 'commission' ? 'Commission Actions' : 'Citizen Filings'}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          className="form-input"
          placeholder="Filter audit log by Case ID, Counsel/Citizen actor, or action type..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginBottom: '16px' }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
              No audit log entries match your filter. Perform any action in the Citizen or Commission portal to see live entries.
            </div>
          ) : (
            filtered.map((entry) => (
              <div
                key={entry.id}
                className="glass-card"
                style={{
                  padding: '12px 16px',
                  borderLeft: entry.portal === 'commission' ? '4px solid #94510d' : '4px solid #15803d',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span className={`pill-tag ${entry.portal === 'commission' ? 'bronze' : 'green'}`}>
                      {entry.portal.toUpperCase()}
                    </span>
                    <span className="pill-tag mahogany">{entry.action}</span>
                    {entry.caseId && (
                      <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.78rem', fontWeight: 800, color: 'var(--acc-accent)' }}>
                        {entry.caseId}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-main)', marginTop: '5px' }}>
                    {entry.summary}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Actor: {entry.actor}
                  </div>
                </div>

                <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {formatDateTime(entry.timestamp)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
