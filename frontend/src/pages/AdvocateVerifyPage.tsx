import React, { useState, useEffect, useCallback } from 'react';
import { AdvocateRecord } from '../types';
import {
  CertificateRequestRecord,
  LskLiveAdvocate,
  requestCertificateApi,
  searchLskAdvocatesApi,
  verifyCertificateApi
} from '../api/client';
import { PortalLanguage, tr, trBlock } from '../utils/i18n';

interface AdvocateVerifyPageProps {
  language?: PortalLanguage;
  advocates: AdvocateRecord[];
  onSelectAdvocateForComplaint: (advocate: AdvocateRecord) => void;
  onRefreshRegistry?: () => Promise<void> | void;
}

const mapLskStatusToRecordStatus = (status: string): AdvocateRecord['practisingStatus'] => {
  const s = (status || '').toLowerCase();
  if (s === 'active') return 'Valid 2026';
  if (s === 'suspended' || s === 'struck off') return 'Suspended';
  return 'Inactive / Expired';
};

const getStatusBadgeClass = (status: string): string => {
  const s = (status || '').toLowerCase();
  if (s === 'active') return 'green';
  if (s === 'suspended' || s === 'struck off' || s === 'deceased') return 'danger';
  return 'warning';
};

export const AdvocateVerifyPage: React.FC<AdvocateVerifyPageProps> = ({
  language = 'English',
  onSelectAdvocateForComplaint,
  onRefreshRegistry
}) => {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [results, setResults] = useState<LskLiveAdvocate[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedAdvocate, setSelectedAdvocate] = useState<LskLiveAdvocate | null>(null);

  // Certificate of Good Standing (Request & Public Verification)
  const [cgsTab, setCgsTab] = useState<'verify' | 'request'>('verify');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    message: string;
    certificate?: Partial<CertificateRequestRecord>;
  } | null>(null);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [reqName, setReqName] = useState('');
  const [reqLsk, setReqLsk] = useState('');
  const [reqFirm, setReqFirm] = useState('');
  const [reqEmail, setReqEmail] = useState('');
  const [reqPhone, setReqPhone] = useState('');
  const [reqPurpose, setReqPurpose] = useState('Practising Certificate Renewal / General Standing');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqCreated, setReqCreated] = useState<CertificateRequestRecord | null>(null);
  const [reqChannels, setReqChannels] = useState<string[]>([]);
  const [reqError, setReqError] = useState<string | null>(null);

  const handleVerifyCertCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setVerifyingCode(true);
    setVerifyResult(null);
    try {
      const res = await verifyCertificateApi(verifyCode.trim());
      setVerifyResult(res);
    } catch (err: any) {
      setVerifyResult({
        valid: false,
        message: err?.message || `No Certificate of Good Standing found for "${verifyCode.trim()}".`
      });
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleRequestCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqName.trim() || !reqLsk.trim()) return;
    setReqSubmitting(true);
    setReqError(null);
    setReqCreated(null);
    setReqChannels([]);
    try {
      const res = await requestCertificateApi({
        advocateName: reqName.trim(),
        lskNumber: reqLsk.trim(),
        lawFirm: reqFirm.trim(),
        email: reqEmail.trim(),
        phone: reqPhone.trim(),
        purpose: reqPurpose.trim()
      });
      setReqCreated(res.certificate);
      setReqChannels(res.channelsDispatched || ['In-App']);
      setReqName('');
      setReqLsk('');
      setReqFirm('');
      setReqEmail('');
      setReqPhone('');
      onRefreshRegistry?.();
    } catch (err: any) {
      setReqError(err?.message || 'Could not submit Certificate of Good Standing request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  const runLiveSearch = useCallback(async (searchTerm: string, targetPage = 1) => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) {
      setError('Please enter at least 2 characters (advocate name, P.105 number, or practice number).');
      return;
    }
    setLoading(true);
    setError(null);
    setHasSearched(true);
    setSubmittedQuery(trimmed);
    try {
      const res = await searchLskAdvocatesApi(trimmed, targetPage);
      setResults(res.advocates || []);
      setTotal(res.total || 0);
      setPage(res.page || targetPage);
      setLastPage(res.lastPage || 1);
      const vp = document.querySelector('.content-viewport');
      if (vp) vp.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setResults([]);
      setTotal(0);
      setError(
        err?.message ||
          'Could not reach the Law Society of Kenya directory. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runLiveSearch(query, 1);
  };

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedAdvocate(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const filteredResults = results.filter((adv) => {
    if (statusFilter === 'ALL') return true;
    return (adv.practicingStatus || '').toLowerCase() === statusFilter.toLowerCase();
  });

  const handleFileComplaintWithLskAdvocate = (adv: LskLiveAdvocate) => {
    const cleanVal = (v?: string) => {
      const s = (v || '').trim();
      if (!s || s === '-' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'not specified') return '';
      return s;
    };
    const resolvedLsk = cleanVal(adv.lskNumber) || cleanVal(adv.p105Number);
    const mapped: AdvocateRecord = {
      id: adv.id,
      name: adv.name,
      otherName: cleanVal(adv.otherName),
      lskNumber: resolvedLsk,
      p105Number: cleanVal(adv.p105Number),
      lawFirm: cleanVal(adv.lawFirm),
      county: adv.town || 'Kenya',
      town: adv.town && adv.town !== 'Kenya' ? adv.town : '',
      postalAddress: cleanVal(adv.postalAddress),
      postalCode: cleanVal(adv.postalCode),
      physicalAddress: cleanVal(adv.physicalAddress),
      building: cleanVal(adv.building),
      street: cleanVal(adv.street),
      practisingStatus: mapLskStatusToRecordStatus(adv.practicingStatus),
      admissionYear: Number(adv.practicingYear) || new Date().getFullYear(),
      specialties: adv.specialties,
      activeComplaintsCount: adv.accActiveComplaints,
      resolvedComplaintsCount: adv.accResolvedComplaints,
      repeatOffenderFlag: adv.repeatOffenderFlag,
      riskLevel: adv.repeatOffenderFlag ? 'High Risk (Pattern Detected)' : 'Low'
    };
    onSelectAdvocateForComplaint(mapped);
  };

  return (
    <div className="tab-view active">
      <div className="view-header">
        <h2>
          {tr(
            language,
            'Advocate Practising Certificate & Standing Verification',
            'Uhakiki wa Cheti cha Kazi na Hali ya Wakili (LSK)'
          )}
        </h2>
        <p className="subtitle">
          {trBlock(
            language,
            'Search advocates by name, P.105 admission number, or practice number to check practising status and ACC complaint records.',
            'Tafuta mawakili kwa jina, nambari ya usajili (P.105), au nambari ya leseni ili kuangalia hali yao ya kazi.'
          )}
        </p>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={handleFormSubmit}
        className="glass-card"
        style={{
          padding: '20px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}
      >
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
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
              placeholder={tr(
                language,
                'Search advocate by full name, surname, P.105/..., or practice number...',
                'Tafuta wakili kwa jina kamili, P.105/..., au nambari ya leseni...'
              )}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: '40px', paddingRight: query ? '38px' : '14px', height: '46px' }}
              aria-label="Search Advocate Directory"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSubmittedQuery('');
                  setResults([]);
                  setTotal(0);
                  setHasSearched(false);
                  setStatusFilter('ALL');
                  setError(null);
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
          </div>

          <button
            type="submit"
            className="action-btn-primary"
            disabled={loading}
            style={{ height: '46px', padding: '0 22px', whiteSpace: 'nowrap' }}
          >
            <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'}`}></i>
            <span>
              {loading
                ? tr(language, 'Searching...', 'Inatafuta...')
                : tr(language, 'Search Advocate', 'Tafuta Wakili')}
            </span>
          </button>
        </div>

        {/* Only show status filter pills once search results are returned */}
        {hasSearched && !loading && results.length > 0 && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' }}>
            {[
              { key: 'ALL', label: `${tr(language, 'All', 'Wote')} (${results.length})` },
              { key: 'Active', label: tr(language, 'Active', 'Hai / Kazini') },
              { key: 'Inactive', label: tr(language, 'Inactive', 'Hafanyi Kazi') },
              { key: 'Suspended', label: tr(language, 'Suspended', 'Amesimamishwa') },
              { key: 'Struck Off', label: tr(language, 'Struck Off', 'Amefutwa Orodhani') }
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={statusFilter === f.key ? 'action-btn-primary' : 'action-btn-secondary'}
                style={{ padding: '6px 12px', fontSize: '0.76rem' }}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </form>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            background: 'var(--acc-red-soft)',
            border: '1px solid var(--acc-red-border)',
            color: 'var(--acc-red-text)',
            fontSize: '0.84rem',
            fontWeight: 600
          }}
        >
          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '8px' }}></i>
          {error}
        </div>
      )}

      {/* Loading Spinner */}
      {loading && (
        <div className="glass-card" style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '1.6rem', color: 'var(--acc-accent)', marginBottom: '10px' }}></i>
          <div style={{ fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
            {tr(
              language,
              `Searching Law Society of Kenya for "${query}"...`,
              `Inatafuta katika Chama cha Mawakili Kenya (LSK) kwa "${query}"...`
            )}
          </div>
        </div>
      )}

      {/* No Matches */}
      {hasSearched && !loading && !error && filteredResults.length === 0 && (
        <div className="glass-card" style={{ padding: '32px 24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          <p style={{ marginBottom: '12px' }}>
            {tr(
              language,
              `No advocates matched "${submittedQuery}"${statusFilter !== 'ALL' ? ` with status "${statusFilter}"` : ''} on the LSK directory.`,
              `Hakuna mawakili waliolingana na "${submittedQuery}"${statusFilter !== 'ALL' ? ` wenye hali "${statusFilter}"` : ''} katika orodha ya LSK.`
            )}
          </p>
          {statusFilter !== 'ALL' && (
            <button type="button" className="action-btn-secondary" onClick={() => setStatusFilter('ALL')}>
              {tr(language, 'Show All Statuses', 'Onyesha Hali Zote')}
            </button>
          )}
        </div>
      )}

      {/* Results Header + Cards */}
      {hasSearched && !loading && filteredResults.length > 0 && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            <div>
              Showing <strong>{filteredResults.length}</strong> of <strong>{total.toLocaleString()}</strong> result(s) for <strong>"{submittedQuery}"</strong> (Page {page} of {lastPage})
            </div>
            {lastPage > 1 && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => runLiveSearch(submittedQuery, page - 1)}
                  style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                >
                  <i className="fa-solid fa-chevron-left"></i> Previous
                </button>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={page >= lastPage || loading}
                  onClick={() => runLiveSearch(submittedQuery, page + 1)}
                  style={{ padding: '6px 12px', fontSize: '0.78rem' }}
                >
                  Next <i className="fa-solid fa-chevron-right"></i>
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '18px' }}>
            {filteredResults.map((adv) => (
              <div
                key={adv.id}
                className="glass-card"
                style={{
                  padding: '22px',
                  border: adv.repeatOffenderFlag
                    ? '1px solid var(--acc-red-border)'
                    : '1px solid var(--glass-border)',
                  borderLeft:
                    adv.practicingStatus.toLowerCase() === 'active'
                      ? '4px solid var(--acc-green-text)'
                      : adv.practicingStatus.toLowerCase() === 'suspended' ||
                          adv.practicingStatus.toLowerCase() === 'struck off'
                        ? '4px solid #b91c1c'
                        : '4px solid #94510d',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px'
                }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontFamily: 'JetBrains Mono', fontSize: '0.76rem', color: 'var(--acc-accent)', fontWeight: 700 }}>
                        {adv.p105Number} {adv.practiceNumber && adv.practiceNumber !== '-' ? `• ${adv.practiceNumber}` : ''}
                      </div>
                      <h3 style={{ fontSize: '1.12rem', fontWeight: 800, margin: '4px 0 2px', color: 'var(--acc-brand-heading)' }}>
                        {adv.name}
                        {adv.specialDesignation ? ` (${adv.specialDesignation})` : ''}
                      </h3>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        <i className="fa-solid fa-building-columns" style={{ color: 'var(--acc-mahogany-text)', marginRight: '5px' }}></i>
                        {adv.lawFirm} • {adv.town}
                      </div>
                    </div>

                    <span className={`pill-tag ${getStatusBadgeClass(adv.practicingStatus)}`}>
                      <i
                        className={`fa-solid ${
                          adv.practicingStatus.toLowerCase() === 'active'
                            ? 'fa-certificate'
                            : 'fa-triangle-exclamation'
                        }`}
                      ></i>
                      {adv.practicingStatus} {adv.practicingYear ? `(${adv.practicingYear})` : ''}
                    </span>
                  </div>

                  {/* Addresses */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: '8px',
                      marginTop: '12px',
                      padding: '10px',
                      borderRadius: '8px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      fontSize: '0.76rem'
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.68rem' }}>
                        {tr(language, 'Physical Address', 'Eneo la Ofisi')}
                      </span>
                      <strong>{adv.physicalAddress}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.68rem' }}>
                        {tr(language, 'Postal Address', 'Anwani ya Posta')}
                      </span>
                      <strong>{adv.postalAddress}</strong>
                    </div>
                  </div>

                  {/* Specialties */}
                  {adv.specialties.length > 0 && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                      {adv.specialties.slice(0, 4).map((sp) => (
                        <span key={sp} className="pill-tag lilac" style={{ fontSize: '0.66rem' }}>
                          {sp}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* ACC Complaint Cross-Reference */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, 1fr)',
                      gap: '8px',
                      marginTop: '12px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: adv.repeatOffenderFlag ? 'var(--acc-red-soft)' : 'var(--subtle-surface)',
                      border: adv.repeatOffenderFlag
                        ? '1px solid var(--acc-red-border)'
                        : '1px solid var(--subtle-border)',
                      fontSize: '0.76rem'
                    }}
                  >
                    <div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>
                        {tr(language, 'Active ACC Complaints', 'Malalamiko Yanayoendelea (ACC)')}
                      </span>
                      <strong style={{ fontFamily: 'JetBrains Mono', color: adv.accActiveComplaints > 0 ? 'var(--acc-red-text)' : 'var(--text-main)' }}>
                        {adv.accActiveComplaints}
                      </strong>
                    </div>
                    <div>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'block' }}>
                        {tr(language, 'Resolved ACC Files', 'Faili Zilizotatuliwa (ACC)')}
                      </span>
                      <strong style={{ fontFamily: 'JetBrains Mono', color: 'var(--acc-green-text)' }}>
                        {adv.accResolvedComplaints}
                      </strong>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="action-btn-secondary"
                    onClick={() => setSelectedAdvocate(adv)}
                    style={{ flex: '1 1 auto', justifyContent: 'center', fontSize: '0.8rem' }}
                  >
                    <i className="fa-solid fa-clock-rotate-left"></i>
                    <span>{tr(language, 'PC & CPD History', 'Historia ya Leseni & CPD')}</span>
                  </button>
                  <button
                    type="button"
                    className="action-btn-primary"
                    onClick={() => handleFileComplaintWithLskAdvocate(adv)}
                    style={{ flex: '1 1 auto', justifyContent: 'center', fontSize: '0.8rem' }}
                  >
                    <i className="fa-solid fa-file-circle-plus"></i>
                    <span>{tr(language, 'File Complaint', 'Wasilisha Malalamiko')}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Bottom Pagination Bar (so users don't have to scroll back to the top) */}
          {lastPage > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '10px',
                padding: '12px 16px',
                borderRadius: '10px',
                background: 'var(--subtle-surface)',
                border: '1px solid var(--subtle-border)',
                fontSize: '0.82rem',
                color: 'var(--text-muted)'
              }}
            >
              <span>
                Page <strong>{page}</strong> of <strong>{lastPage}</strong> ({total.toLocaleString()} total matches)
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={page <= 1 || loading}
                  onClick={() => runLiveSearch(submittedQuery, page - 1)}
                  style={{ padding: '7px 14px', fontSize: '0.8rem' }}
                >
                  <i className="fa-solid fa-chevron-left"></i> Previous
                </button>
                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={page >= lastPage || loading}
                  onClick={() => runLiveSearch(submittedQuery, page + 1)}
                  style={{ padding: '7px 14px', fontSize: '0.8rem' }}
                >
                  Next <i className="fa-solid fa-chevron-right"></i>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Statutory Note (Advocates Act Cap 16 s.24) */}
      <div
        style={{
          padding: '12px 16px',
          borderRadius: '10px',
          background: 'var(--subtle-surface)',
          border: '1px solid var(--subtle-border)',
          fontSize: '0.76rem',
          color: 'var(--text-muted)',
          lineHeight: 1.5
        }}
      >
        <strong>{tr(language, 'Advocates Act (Cap 16), Section 24:', 'Sheria ya Mawakili (Sura 16), Kifungu 24:')}</strong>{' '}
        {tr(
          language,
          'The practising year runs from 1st January to 31st December.',
          'Mwaka wa kazi ya uwakili unaanzia tarehe 1 Januari hadi tarehe 31 Desemba.'
        )}
      </div>

      {/* Practising Certificate & CPD History Modal */}
      {selectedAdvocate && (
        <div className="modal-overlay" onClick={() => setSelectedAdvocate(null)}>
          <div
            className="glass-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '640px',
              maxHeight: '85vh',
              background: 'var(--bg-surface-lowest)',
              border: '1px solid var(--acc-accent-border)',
              borderRadius: '16px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--subtle-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--acc-brand-heading)' }}>
                  {selectedAdvocate.name}
                </h3>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontFamily: 'JetBrains Mono' }}>
                  {selectedAdvocate.p105Number} • {selectedAdvocate.practiceNumber}
                </div>
              </div>
              <button
                type="button"
                className="action-btn-secondary"
                onClick={() => setSelectedAdvocate(null)}
                style={{ width: '34px', height: '34px', padding: 0, justifyContent: 'center' }}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div style={{ padding: '18px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                LSK Practising Certificate & CPD Compliance History
              </div>
              {selectedAdvocate.certificateHistory.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No historical practising certificate records returned by LSK.
                </div>
              ) : (
                selectedAdvocate.certificateHistory.map((h, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '70px 1fr 1fr 90px',
                      gap: '10px',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: 'var(--subtle-surface)',
                      border: '1px solid var(--subtle-border)',
                      fontSize: '0.8rem'
                    }}
                  >
                    <strong>{h.year}</strong>
                    <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.74rem' }}>{h.practiceRefNo || '-'}</span>
                    <span className={`pill-tag ${h.status === 'Active' ? 'green' : 'danger'}`} style={{ width: 'fit-content', fontSize: '0.68rem' }}>
                      {h.status}
                    </span>
                    <span style={{ textAlign: 'right', color: 'var(--text-muted)' }}>{h.cpdPoints} CPD</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Certificate of Good Standing: Public Verification & Online Request */}
      <div
        className="glass-card"
        style={{
          padding: '20px 22px',
          marginTop: '18px',
          borderTop: '3px solid #94510d',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              <i className="fa-solid fa-certificate" style={{ color: 'var(--acc-accent)', marginRight: '8px' }}></i>
              {tr(language, 'Certificates of Good Standing (ACC)', 'Vyeti vya Mwenendo Mwema (ACC)')}
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              {trBlock(
                language,
                'Verify an issued ACC Certificate of Good Standing or submit a free online request.',
                'Hakiki Cheti cha Mwenendo Mwema cha ACC au omba cheti mtandaoni bila malipo.'
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              onClick={() => setCgsTab('verify')}
              className={cgsTab === 'verify' ? 'action-btn-primary' : 'action-btn-secondary'}
              style={{ padding: '7px 12px', fontSize: '0.78rem' }}
            >
              {tr(language, 'Verify Code', 'Hakiki Nambari')}
            </button>
            <button
              type="button"
              onClick={() => setCgsTab('request')}
              className={cgsTab === 'request' ? 'action-btn-primary' : 'action-btn-secondary'}
              style={{ padding: '7px 12px', fontSize: '0.78rem' }}
            >
              {tr(language, 'Request Certificate', 'Omba Cheti')}
            </button>
          </div>
        </div>

        {cgsTab === 'verify' ? (
          <form onSubmit={handleVerifyCertCode} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="form-input"
                style={{ flex: '1 1 260px' }}
                placeholder={tr(
                  language,
                  'Enter verification code (e.g., ACC-CGS-2026-XXXXXX) or CGS-2026-...',
                  'Weka nambari ya uhakiki (mf. ACC-CGS-2026-XXXXXX) au CGS-2026-...'
                )}
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                required
              />
              <button type="submit" className="action-btn-primary" disabled={verifyingCode}>
                <i className={`fa-solid ${verifyingCode ? 'fa-spinner fa-spin' : 'fa-shield-halved'}`}></i>
                <span>
                  {verifyingCode
                    ? tr(language, 'Verifying...', 'Inahakiki...')
                    : tr(language, 'Verify Certificate', 'Hakiki Cheti')}
                </span>
              </button>
            </div>
            {verifyResult && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: verifyResult.valid ? 'var(--acc-green-soft)' : 'var(--acc-red-soft)',
                  border: verifyResult.valid ? '1px solid var(--acc-green-border)' : '1px solid var(--acc-red-border)',
                  color: verifyResult.valid ? 'var(--acc-green-text)' : 'var(--acc-red-text)',
                  fontSize: '0.82rem'
                }}
              >
                <strong>{verifyResult.message}</strong>
                {verifyResult.certificate?.advocateName && (
                  <div style={{ marginTop: '4px', color: 'var(--text-main)' }}>
                    {tr(language, 'Advocate:', 'Wakili:')} <strong>{verifyResult.certificate.advocateName}</strong> ({verifyResult.certificate.lskNumber}) • {tr(language, 'Code:', 'Nambari:')}{' '}
                    <span style={{ fontFamily: 'JetBrains Mono' }}>{verifyResult.certificate.verificationCode}</span>
                  </div>
                )}
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleRequestCert} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px' }}>
              <div>
                <label className="form-label">{tr(language, 'Advocate Full Name *', 'Jina Kamili la Wakili *')}</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  placeholder={tr(language, 'e.g., Adv. Jane Wanjiku', 'mf. Wakili Jane Wanjiku')}
                  value={reqName}
                  onChange={(e) => setReqName(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{tr(language, 'LSK / P.105 Admission No. *', 'Nambari ya Usajili (LSK / P.105) *')}</label>
                <input
                  type="text"
                  className="form-input"
                  required
                  placeholder="e.g., P.105/12345/18"
                  value={reqLsk}
                  onChange={(e) => setReqLsk(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{tr(language, 'Law Firm', 'Kampuni ya Mawakili')}</label>
                <input
                  type="text"
                  className="form-input"
                  value={reqFirm}
                  onChange={(e) => setReqFirm(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{tr(language, 'Email Address (for Email alerts)', 'Barua Pepe (kwa taarifa)')}</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="advocate@firm.co.ke"
                  value={reqEmail}
                  onChange={(e) => setReqEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{tr(language, 'Mobile Phone (for SMS alerts)', 'Nambari ya Simu (kwa SMS)')}</label>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="+254712345678"
                  value={reqPhone}
                  onChange={(e) => setReqPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label">{tr(language, 'Purpose of Certificate', 'Madhumuni ya Cheti')}</label>
                <input
                  type="text"
                  className="form-input"
                  value={reqPurpose}
                  onChange={(e) => setReqPurpose(e.target.value)}
                />
              </div>
            </div>
            {reqError && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: 'var(--acc-red-soft)',
                  border: '1px solid var(--acc-red-border)',
                  color: 'var(--acc-red-text)',
                  fontSize: '0.8rem',
                  fontWeight: 700
                }}
              >
                <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
                {reqError}
              </div>
            )}
            {reqCreated && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  background: 'var(--acc-green-soft)',
                  border: '1px solid var(--acc-green-border)',
                  color: 'var(--acc-green-text)',
                  fontSize: '0.82rem'
                }}
              >
                <strong>
                  {tr(language, `Request Submitted (${reqCreated.id})!`, `Ombi Limewasilishwa (${reqCreated.id})!`)}
                </strong>{' '}
                {tr(language, 'Verification Code:', 'Nambari ya Uhakiki:')}{' '}
                <span style={{ fontFamily: 'JetBrains Mono', fontWeight: 800 }}>{reqCreated.verificationCode}</span>
                <div style={{ marginTop: '4px', color: 'var(--text-main)' }}>{reqCreated.autoScreeningNote}</div>
                {reqChannels.length > 0 && (
                  <div style={{ marginTop: '5px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <i className="fa-solid fa-bell" style={{ color: 'var(--acc-accent)', marginRight: '5px' }}></i>
                    {tr(language, 'Notifications dispatched via:', 'Taarifa zimetumwa kupitia:')}{' '}
                    <strong>{reqChannels.join(' • ')}</strong>
                  </div>
                )}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="action-btn-primary" disabled={reqSubmitting}>
                <i className="fa-solid fa-paper-plane"></i>
                <span>
                  {reqSubmitting
                    ? tr(language, 'Submitting...', 'Inawasilisha...')
                    : tr(language, 'Submit Good Standing Request', 'Wasilisha Ombi')}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
