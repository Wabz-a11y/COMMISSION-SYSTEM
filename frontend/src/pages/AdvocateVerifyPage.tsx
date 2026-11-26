import React, { useState, useRef, useEffect } from 'react';
import { AdvocateRecord } from '../types';

interface AdvocateVerifyPageProps {
  advocates: AdvocateRecord[];
  onSelectAdvocateForComplaint: (advocate: AdvocateRecord) => void;
  onRefreshRegistry?: () => Promise<void> | void;
}

export const AdvocateVerifyPage: React.FC<AdvocateVerifyPageProps> = ({
  advocates,
  onSelectAdvocateForComplaint,
  onRefreshRegistry
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const q = query.trim().toLowerCase();

  const matchesSearch = (a: AdvocateRecord) => {
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      a.lskNumber.toLowerCase().includes(q) ||
      a.lawFirm.toLowerCase().includes(q) ||
      a.county.toLowerCase().includes(q) ||
      String(a.admissionYear || '').includes(q) ||
      (a.specialties || []).some((s) => s.toLowerCase().includes(q))
    );
  };

  const suggestions = q ? advocates.filter(matchesSearch).slice(0, 6) : advocates.slice(0, 5);

  const filtered = advocates.filter((a) => {
    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'REPEAT_OFFENDER' ? a.repeatOffenderFlag : a.practisingStatus === statusFilter);
    return matchesSearch(a) && matchesStatus;
  });

  // Dynamic quick-search chips built strictly from live Commission-registered advocates
  const uniqueCounties = Array.from(new Set(advocates.map((a) => a.county).filter(Boolean))).slice(0, 4);

  const handleRefresh = async () => {
    if (!onRefreshRegistry) return;
    setRefreshing(true);
    try {
      await onRefreshRegistry();
    } finally {
      setTimeout(() => setRefreshing(false), 350);
    }
  };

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
            Search live advocate records registered by the Advocates Complaints Commission by name, LSK admission number, law firm, county, or practice area.
          </p>
        </div>

        {onRefreshRegistry && (
          <button
            type="button"
            className="action-btn-secondary"
            onClick={handleRefresh}
            disabled={refreshing}
            style={{ padding: '9px 14px', fontSize: '0.8rem' }}
          >
            <i className={`fa-solid fa-arrows-rotate ${refreshing ? 'fa-spin' : ''}`} style={{ color: 'var(--acc-accent)' }}></i>
            <span>{refreshing ? 'Syncing Registry...' : `Refresh Registry (${advocates.length})`}</span>
          </button>
        )}
      </div>

      {/* Search with Live Autocomplete Suggestions & Filter Pills */}
      <div
        className="glass-card"
        style={{
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          position: 'relative',
          zIndex: 20
        }}
      >
        <div ref={searchWrapRef} style={{ position: 'relative', width: '100%' }}>
          <i
            className="fa-solid fa-magnifying-glass"
            style={{
              position: 'absolute',
              left: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--acc-accent)',
              pointerEvents: 'none'
            }}
          ></i>
          <input
            type="text"
            className="form-input"
            placeholder="Search by advocate name, LSK admission number, law firm, county, or specialty..."
            value={query}
            onFocus={() => setShowSuggestions(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowSuggestions(true);
            }}
            style={{ paddingLeft: '40px', paddingRight: query ? '38px' : '14px', height: '44px' }}
            aria-label="Search LSK Advocate Registry"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setShowSuggestions(false);
              }}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '26px',
                height: '26px',
                borderRadius: '50%',
                background: 'var(--subtle-surface)',
                color: 'var(--text-muted)',
                cursor: 'pointer'
              }}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          )}

          {/* Live Autocomplete Suggestions Dropdown */}
          {showSuggestions && advocates.length > 0 && suggestions.length > 0 && (
            <div
              className="glass-card"
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                left: 0,
                right: 0,
                background: 'var(--dropdown-bg)',
                border: '1px solid var(--acc-accent-border)',
                borderRadius: '14px',
                boxShadow: 'var(--dropdown-shadow)',
                padding: '8px',
                zIndex: 40,
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                maxHeight: '300px',
                overflowY: 'auto'
              }}
            >
              <div
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--text-dim)',
                  padding: '4px 10px'
                }}
              >
                {q ? `Matching Advocates (${suggestions.length})` : 'Registered Advocates — Quick Select'}
              </div>
              {suggestions.map((adv) => (
                <button
                  key={adv.id}
                  type="button"
                  onClick={() => {
                    setQuery(adv.lskNumber || adv.name);
                    setShowSuggestions(false);
                  }}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    background: 'transparent',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    textAlign: 'left',
                    transition: 'background 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--acc-accent-soft)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {adv.name}{' '}
                      <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.74rem', color: 'var(--acc-accent)' }}>
                        • {adv.lskNumber}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {adv.lawFirm} • {adv.county} • Admitted {adv.admissionYear}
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
                    style={{ fontSize: '0.66rem', whiteSpace: 'nowrap' }}
                  >
                    {adv.practisingStatus}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Status Filters + Dynamic County Quick Chips */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              { key: 'ALL', label: `All (${advocates.length})` },
              { key: 'Valid 2026', label: 'Valid 2026 Certificate' },
              { key: 'Under ACC Investigation', label: 'Under Investigation' },
              { key: 'REPEAT_OFFENDER', label: 'Repeat Offender Alerts' },
              { key: 'Suspended', label: 'Suspended' }
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={statusFilter === f.key ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '7px 13px', fontSize: '0.78rem' }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {uniqueCounties.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-dim)' }}>Counties:</span>
              {uniqueCounties.map((county) => (
                <button
                  key={county}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setQuery(county);
                    setShowSuggestions(false);
                  }}
                >
                  {county}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Empty States or Live Advocate Cards */}
      {advocates.length === 0 ? (
        <div
          className="glass-card"
          style={{
            padding: '42px 24px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}
        >
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '16px',
              background: 'var(--acc-accent-soft)',
              color: 'var(--acc-accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.4rem'
            }}
          >
            <i className="fa-solid fa-user-shield"></i>
          </div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
            No Advocates Registered Yet
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: '460px', margin: 0 }}>
            This directory pulls live records directly from the Advocates Complaints Commission. Once advocates are registered on the Commission platform, you can search and verify them here by name or LSK admission number.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card" style={{ padding: '32px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ marginBottom: '12px' }}>
            No registered advocates matched <strong>"{query}"</strong> under the selected filter.
          </p>
          <button
            type="button"
            className="action-btn-secondary"
            onClick={() => {
              setQuery('');
              setStatusFilter('ALL');
            }}
          >
            Clear Search & Filters
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '18px' }}>
          {filtered.map((adv) => (
            <div
              key={adv.id}
              className="glass-card"
              style={{
                padding: '22px',
                border: adv.repeatOffenderFlag
                  ? '1px solid var(--acc-red-border)'
                  : '1px solid var(--glass-border)',
                borderLeft: adv.repeatOffenderFlag ? '4px solid #b91c1c' : '4px solid #94510d',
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
                  {(adv.specialties || []).map((sp) => (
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
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>Risk Standing</span>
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
                        adv.repeatOffenderFlag ? 'fa-triangle-exclamation' : 'fa-circle-info'
                      }`}
                      style={{ marginRight: '6px' }}
                    ></i>
                    {adv.patternNote}
                  </div>
                )}
              </div>

              <button
                type="button"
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
      )}
    </div>
  );
};
