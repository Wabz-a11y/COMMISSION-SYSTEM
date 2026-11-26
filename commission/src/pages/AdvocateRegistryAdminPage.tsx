import React, { useState } from 'react';
import { AdvocateRecord } from '../types';
import {
  CommissionStaff,
  LskLiveAdvocate,
  searchLskAdvocatesApi
} from '../api/client';

interface AdvocateRegistryAdminPageProps {
  advocates: AdvocateRecord[];
  token: string;
  staff: CommissionStaff;
  onAdvocateSaved: (adv: AdvocateRecord, isNew: boolean) => void;
}

export const AdvocateRegistryAdminPage: React.FC<AdvocateRegistryAdminPageProps> = () => {
  const [lskQuery, setLskQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [lskLoading, setLskLoading] = useState(false);
  const [lskError, setLskError] = useState<string | null>(null);
  const [lskResults, setLskResults] = useState<LskLiveAdvocate[]>([]);
  const [lskTotal, setLskTotal] = useState(0);
  const [lskPage, setLskPage] = useState(1);
  const [lskLastPage, setLskLastPage] = useState(1);
  const [lskSearched, setLskSearched] = useState(false);

  const runSearch = async (term: string, targetPage = 1) => {
    const qStr = term.trim();
    if (qStr.length < 2) {
      setLskError('Enter at least 2 characters (name, P.105 number, or practice number).');
      return;
    }
    setLskLoading(true);
    setLskError(null);
    setLskSearched(true);
    setSubmittedQuery(qStr);
    try {
      const res = await searchLskAdvocatesApi(qStr, targetPage);
      setLskResults(res.advocates || []);
      setLskTotal(res.total || 0);
      setLskPage(res.page || targetPage);
      setLskLastPage(res.lastPage || 1);
    } catch (err: any) {
      setLskResults([]);
      setLskTotal(0);
      setLskError(err?.message || 'Unable to query the Law Society of Kenya directory.');
    } finally {
      setLskLoading(false);
    }
  };

  const handleLskLiveSearch = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(lskQuery, 1);
  };

  return (
    <div className="tab-view active">
      <div className="glass-card" style={{ padding: '22px 24px' }}>
        <div style={{ marginBottom: '14px' }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
            Advocate Roll Lookup
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '3px' }}>
            Search practising certificates through the Law Society of Kenya, cross-referenced with ACC complaint records.
          </p>
        </div>

        <form onSubmit={handleLskLiveSearch} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-input"
            placeholder="Search by advocate name, P.105/..., or LSK practice number..."
            value={lskQuery}
            onChange={(e) => setLskQuery(e.target.value)}
            style={{ flex: '1 1 280px', height: '44px' }}
          />
          <button type="submit" className="action-btn-primary" disabled={lskLoading} style={{ height: '44px', padding: '0 20px' }}>
            <i className={`fa-solid ${lskLoading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'}`}></i>
            <span>{lskLoading ? 'Searching LSK...' : 'Search Advocate'}</span>
          </button>
          {lskSearched && (
            <button
              type="button"
              className="action-btn-secondary"
              onClick={() => {
                setLskQuery('');
                setSubmittedQuery('');
                setLskResults([]);
                setLskTotal(0);
                setLskSearched(false);
                setLskError(null);
              }}
              style={{ height: '44px' }}
            >
              Clear
            </button>
          )}
        </form>

        {lskError && (
          <div style={{ marginTop: '12px', color: 'var(--acc-red-text)', fontSize: '0.82rem', fontWeight: 600 }}>
            {lskError}
          </div>
        )}

        {lskSearched && !lskLoading && !lskError && lskResults.length === 0 && (
          <div style={{ marginTop: '18px', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            No advocates matched <strong>"{submittedQuery}"</strong> on the LSK directory.
          </div>
        )}

        {lskSearched && !lskLoading && lskResults.length > 0 && (
          <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              <span>
                Showing <strong>{lskResults.length}</strong> of <strong>{lskTotal.toLocaleString()}</strong> matches for <strong>"{submittedQuery}"</strong> (Page {lskPage} of {lskLastPage})
              </span>
              {lskLastPage > 1 && (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    disabled={lskPage <= 1 || lskLoading}
                    onClick={() => runSearch(submittedQuery, lskPage - 1)}
                    style={{ padding: '5px 11px', fontSize: '0.76rem' }}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    disabled={lskPage >= lskLastPage || lskLoading}
                    onClick={() => runSearch(submittedQuery, lskPage + 1)}
                    style={{ padding: '5px 11px', fontSize: '0.76rem' }}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>

            {lskResults.map((adv) => (
              <div
                key={adv.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  fontSize: '0.84rem'
                }}
              >
                <div>
                  <strong style={{ color: 'var(--acc-brand-heading)' }}>{adv.name}</strong>{' '}
                  <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.75rem', color: 'var(--acc-accent)' }}>
                    ({adv.p105Number} • {adv.practiceNumber})
                  </span>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {adv.lawFirm} • {adv.town} • Physical: {adv.physicalAddress} • Postal: {adv.postalAddress}
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    ACC Active Complaints: <strong style={{ color: adv.accActiveComplaints > 0 ? 'var(--acc-red-text)' : 'var(--text-main)' }}>{adv.accActiveComplaints}</strong> • Resolved: <strong>{adv.accResolvedComplaints}</strong>
                  </div>
                </div>
                <span
                  className={`pill-tag ${adv.practicingStatus.toLowerCase() === 'active'
                      ? 'green'
                      : adv.practicingStatus.toLowerCase() === 'suspended' ||
                        adv.practicingStatus.toLowerCase() === 'struck off'
                        ? 'danger'
                        : 'warning'
                    }`}
                >
                  {adv.practicingStatus} ({adv.practicingYear})
                </span>
              </div>
            ))}

            {lskLastPage > 1 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--subtle-border)',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)'
                }}
              >
                <span>
                  Page <strong>{lskPage}</strong> of <strong>{lskLastPage}</strong>
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    disabled={lskPage <= 1 || lskLoading}
                    onClick={() => runSearch(submittedQuery, lskPage - 1)}
                    style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    disabled={lskPage >= lskLastPage || lskLoading}
                    onClick={() => runSearch(submittedQuery, lskPage + 1)}
                    style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
