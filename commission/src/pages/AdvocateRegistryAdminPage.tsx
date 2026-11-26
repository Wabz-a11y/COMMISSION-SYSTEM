import React, { useState } from 'react';
import { AdvocateRecord } from '../types';
import {
  CommissionStaff,
  LskLiveAdvocate,
  commissionCreateAdvocateApi,
  commissionUpdateAdvocateApi,
  searchLskAdvocatesApi
} from '../api/client';
import { ConfirmDialog, ConfirmDialogState } from '../components/ConfirmDialog';

interface AdvocateRegistryAdminPageProps {
  advocates: AdvocateRecord[];
  token: string;
  staff: CommissionStaff;
  onAdvocateSaved: (adv: AdvocateRecord, isNew: boolean) => void;
}

export const AdvocateRegistryAdminPage: React.FC<AdvocateRegistryAdminPageProps> = ({
  advocates,
  token,
  staff,
  onAdvocateSaved
}) => {
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLsk, setNewLsk] = useState('LSK/2026/');
  const [newFirm, setNewFirm] = useState('');
  const [newCounty, setNewCounty] = useState('Nairobi');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [lskQuery, setLskQuery] = useState('');
  const [lskLoading, setLskLoading] = useState(false);
  const [lskError, setLskError] = useState<string | null>(null);
  const [lskResults, setLskResults] = useState<LskLiveAdvocate[]>([]);
  const [lskTotal, setLskTotal] = useState(0);
  const [lskSearched, setLskSearched] = useState(false);

  const handleLskLiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const qStr = lskQuery.trim();
    if (qStr.length < 2) {
      setLskError('Enter at least 2 characters to search the live LSK directory.');
      return;
    }
    setLskLoading(true);
    setLskError(null);
    setLskSearched(true);
    try {
      const res = await searchLskAdvocatesApi(qStr, 1);
      setLskResults(res.advocates || []);
      setLskTotal(res.total || 0);
    } catch (err: any) {
      setLskResults([]);
      setLskError(err?.message || 'Unable to query live LSK directory.');
    } finally {
      setLskLoading(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = advocates.filter(
    (a) =>
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.lskNumber.toLowerCase().includes(q) ||
      a.lawFirm.toLowerCase().includes(q) ||
      a.county.toLowerCase().includes(q)
  );

  const executeStatusChange = async (
    adv: AdvocateRecord,
    practisingStatus: AdvocateRecord['practisingStatus']
  ) => {
    setSavingId(adv.id);
    try {
      const riskLevel: AdvocateRecord['riskLevel'] =
        practisingStatus === 'Suspended' || practisingStatus === 'Under ACC Investigation'
          ? 'High Risk (Pattern Detected)'
          : adv.repeatOffenderFlag
          ? 'High Risk (Pattern Detected)'
          : 'Low';
      const updated = await commissionUpdateAdvocateApi(token, adv.id, {
        practisingStatus,
        riskLevel
      });
      onAdvocateSaved(updated, false);
    } catch (err: any) {
      alert(err?.message || 'Failed to update LSK standing.');
    } finally {
      setSavingId(null);
    }
  };

  const handleStatusChange = (
    adv: AdvocateRecord,
    practisingStatus: AdvocateRecord['practisingStatus']
  ) => {
    if (adv.practisingStatus === practisingStatus) return;
    setConfirmDialog({
      title: `Update Standing for ${adv.name}?`,
      message: `Change ${adv.name} (${adv.lskNumber}) from "${adv.practisingStatus}" to "${practisingStatus}"? This update will immediately reflect on the public Citizen Verification directory.`,
      confirmLabel: 'Update Standing',
      variant: practisingStatus === 'Suspended' ? 'danger' : 'primary',
      onConfirm: () => executeStatusChange(adv, practisingStatus)
    });
  };

  const executeToggleRepeatFlag = async (adv: AdvocateRecord) => {
    setSavingId(adv.id);
    try {
      const nextFlag = !adv.repeatOffenderFlag;
      const updated = await commissionUpdateAdvocateApi(token, adv.id, {
        repeatOffenderFlag: nextFlag,
        riskLevel: nextFlag ? 'High Risk (Pattern Detected)' : 'Moderate'
      });
      onAdvocateSaved(updated, false);
    } catch (err: any) {
      alert(err?.message || 'Failed to update repeat offender flag.');
    } finally {
      setSavingId(null);
    }
  };

  const handleToggleRepeatFlag = (adv: AdvocateRecord) => {
    const nextFlag = !adv.repeatOffenderFlag;
    setConfirmDialog({
      title: nextFlag ? `Flag ${adv.name} on Watchlist?` : `Clear Watchlist Flag for ${adv.name}?`,
      message: nextFlag
        ? `Mark ${adv.name} (${adv.lskNumber}) with a Repeat-Offender Alert across both the Commission and Citizen portals?`
        : `Remove the Repeat-Offender Watchlist flag from ${adv.name} (${adv.lskNumber})?`,
      confirmLabel: nextFlag ? 'Flag Advocate' : 'Clear Flag',
      variant: nextFlag ? 'danger' : 'primary',
      onConfirm: () => executeToggleRepeatFlag(adv)
    });
  };

  const handleCreateAdvocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newLsk.trim()) return;
    setSavingId('NEW');
    try {
      const created = await commissionCreateAdvocateApi(token, {
        name: newName.trim(),
        lskNumber: newLsk.trim(),
        lawFirm: newFirm.trim() || 'Independent Practice',
        county: newCounty.trim() || 'Nairobi',
        practisingStatus: 'Valid 2026',
        admissionYear: 2018,
        specialties: ['Civil Litigation', 'Conveyancing'],
        actor: `${staff.name} (${staff.role})`
      });
      onAdvocateSaved(created, true);
      setNewName('');
      setNewLsk('LSK/2026/');
      setNewFirm('');
      setShowAddForm(false);
    } catch (err: any) {
      alert(err?.message || 'Failed to enroll advocate.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="tab-view active">
      {/* Live LSK Directory Search-On-Demand Card */}
      <div className="glass-card" style={{ padding: '20px 24px', marginBottom: '18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <div>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
              Live LSK Roll of Advocates Lookup (online.lsk.or.ke)
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Query real-time practising certificates directly from LSK, cross-referenced with ACC complaint counts.
            </p>
          </div>
          <span className="pill-tag green" style={{ fontSize: '0.7rem' }}>
            <i className="fa-solid fa-satellite-dish"></i> Live LSK Feed
          </span>
        </div>

        <form onSubmit={handleLskLiveSearch} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="form-input"
            placeholder="Search live LSK by advocate name, P.105/..., or practice number..."
            value={lskQuery}
            onChange={(e) => setLskQuery(e.target.value)}
            style={{ flex: '1 1 260px' }}
          />
          <button type="submit" className="action-btn-primary" disabled={lskLoading}>
            <i className={`fa-solid ${lskLoading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'}`}></i>
            <span>{lskLoading ? 'Searching LSK...' : 'Search LSK Live'}</span>
          </button>
          {lskSearched && (
            <button
              type="button"
              className="action-btn-secondary"
              onClick={() => {
                setLskQuery('');
                setLskResults([]);
                setLskSearched(false);
                setLskError(null);
              }}
            >
              Clear
            </button>
          )}
        </form>

        {lskError && (
          <div style={{ marginTop: '10px', color: 'var(--acc-red-text)', fontSize: '0.8rem', fontWeight: 600 }}>
            {lskError}
          </div>
        )}

        {lskSearched && !lskLoading && lskResults.length > 0 && (
          <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Showing top <strong>{lskResults.length}</strong> of <strong>{lskTotal.toLocaleString()}</strong> live LSK matches:
            </div>
            {lskResults.slice(0, 6).map((adv) => (
              <div
                key={adv.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  background: 'var(--subtle-surface)',
                  border: '1px solid var(--subtle-border)',
                  fontSize: '0.82rem'
                }}
              >
                <div>
                  <strong style={{ color: 'var(--acc-brand-heading)' }}>{adv.name}</strong>{' '}
                  <span style={{ fontFamily: 'JetBrains Mono', fontSize: '0.74rem', color: 'var(--acc-accent)' }}>
                    ({adv.p105Number} • {adv.practiceNumber})
                  </span>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {adv.lawFirm} • {adv.town} • ACC Active Complaints: <strong>{adv.accActiveComplaints}</strong>
                  </div>
                </div>
                <span
                  className={`pill-tag ${
                    adv.practicingStatus.toLowerCase() === 'active'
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
          </div>
        )}
      </div>

      <div className="glass-card" style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--acc-brand-heading)', margin: 0 }}>
              LSK & ACC Advocate Standing Registry ({filtered.length})
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Changes made here synchronize immediately with the Citizen Advocate Verification Portal
            </p>
          </div>
          <button
            type="button"
            className="action-btn-primary"
            onClick={() => setShowAddForm(!showAddForm)}
          >
            <i className={`fa-solid ${showAddForm ? 'fa-xmark' : 'fa-user-plus'}`}></i>
            <span>{showAddForm ? 'Cancel' : 'Register Advocate'}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleCreateAdvocate}
            style={{
              padding: '16px',
              marginBottom: '16px',
              borderRadius: '12px',
              background: 'var(--subtle-surface)',
              border: '1px solid var(--acc-accent-border)'
            }}
          >
            <div className="form-grid-2">
              <div>
                <label className="form-label">Advocate Full Name *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Adv. Jane Wambui, Esq."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="form-label">LSK Practising Number *</label>
                <input
                  type="text"
                  className="form-input"
                  value={newLsk}
                  onChange={(e) => setNewLsk(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="form-label">Law Firm / Chambers *</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Wambui & Associates Advocates"
                  value={newFirm}
                  onChange={(e) => setNewFirm(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="form-label">Primary County *</label>
                <input
                  type="text"
                  className="form-input"
                  value={newCounty}
                  onChange={(e) => setNewCounty(e.target.value)}
                  required
                />
              </div>
            </div>
            <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="action-btn-primary" disabled={savingId === 'NEW'}>
                <i className="fa-solid fa-floppy-disk"></i>
                <span>{savingId === 'NEW' ? 'Saving...' : 'Save to LSK/ACC Registry'}</span>
              </button>
            </div>
          </form>
        )}

        <input
          type="text"
          className="form-input"
          placeholder="Search advocate by name, LSK number, law firm, or county..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ marginBottom: '16px' }}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {filtered.map((adv) => (
            <div
              key={adv.id}
              className="glass-card"
              style={{
                padding: '16px 18px',
                borderLeft: adv.repeatOffenderFlag ? '4px solid #b91c1c' : '4px solid #94510d',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '16px',
                flexWrap: 'wrap'
              }}
            >
              <div style={{ flex: '1 1 340px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.98rem', color: 'var(--acc-brand-heading)' }}>{adv.name}</strong>
                  <span className="pill-tag bronze">{adv.lskNumber}</span>
                  {adv.repeatOffenderFlag && (
                    <span className="pill-tag danger">
                      <i className="fa-solid fa-triangle-exclamation"></i> Repeat Pattern Flag
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {adv.lawFirm} • {adv.county} County • Admitted {adv.admissionYear}
                </div>
                <div style={{ fontSize: '0.78rem', marginTop: '4px', color: 'var(--text-main)' }}>
                  Active ACC Files: <strong>{adv.activeComplaintsCount}</strong> • Resolved: <strong>{adv.resolvedComplaintsCount}</strong>
                  {adv.patternNote ? ` • Note: ${adv.patternNote}` : ''}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <select
                  className="form-select"
                  value={adv.practisingStatus}
                  disabled={savingId === adv.id}
                  onChange={(e) =>
                    handleStatusChange(adv, e.target.value as AdvocateRecord['practisingStatus'])
                  }
                  style={{ width: 'auto', minWidth: '210px', fontSize: '0.8rem' }}
                >
                  <option value="Valid 2026">Valid 2026</option>
                  <option value="Under ACC Investigation">Under ACC Investigation</option>
                  <option value="Suspended">Suspended</option>
                  <option value="Inactive / Expired">Inactive / Expired</option>
                </select>

                <button
                  type="button"
                  className="action-btn-secondary"
                  disabled={savingId === adv.id}
                  onClick={() => handleToggleRepeatFlag(adv)}
                  style={{ padding: '8px 12px', fontSize: '0.76rem' }}
                >
                  <i className="fa-solid fa-flag" style={{ color: adv.repeatOffenderFlag ? 'var(--acc-red-text)' : 'var(--acc-accent)' }}></i>
                  <span>{adv.repeatOffenderFlag ? 'Clear Watchlist' : 'Flag Watchlist'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
