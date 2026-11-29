import React, { useState } from 'react';
import { Bell, CheckCircle2, Mail, MapPin, Save, ShieldCheck, Smartphone, User } from 'lucide-react';
import { CitizenProfile, DeliveryChannelSettings } from '../types';

interface ProfilePageProps {
  user: CitizenProfile;
  emailVerified: boolean;
  phoneVerified: boolean;
  complaintsCount: number;
  onSaveProfile: (updated: CitizenProfile) => Promise<void>;
  onLogout: () => void;
}

const KENYA_COUNTIES = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi',
  'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu', 'Machakos',
  'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa', "Murang'a",
  'Nairobi', 'Nakuru', 'Nandi', 'Narok', 'Nyamira', 'Nyandarua', 'Nyeri',
  'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River', 'Tharaka-Nithi', 'Trans-Nzoia',
  'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir', 'West Pokot'
];

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  emailVerified,
  phoneVerified,
  complaintsCount,
  onSaveProfile,
  onLogout
}) => {
  const [name, setName] = useState(user.name || '');
  const [nationalId, setNationalId] = useState(user.national_id || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [county, setCounty] = useState(user.county || 'Nairobi');
  const [language, setLanguage] = useState<DeliveryChannelSettings['language']>(
    user.notification_settings?.language || 'English'
  );
  const [inAppEnabled, setInAppEnabled] = useState(
    user.notification_settings?.channels?.in_app ?? true
  );
  const [emailEnabled, setEmailEnabled] = useState(
    user.notification_settings?.channels?.email ?? true
  );
  const [smsEnabled, setSmsEnabled] = useState(
    user.notification_settings?.channels?.sms ?? true
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState('');
  const [error, setError] = useState('');

  const initials = (user.name || 'C')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedBanner('');
    if (!name.trim()) {
      setError('Full name is required.');
      return;
    }
    setSaving(true);
    try {
      const updated: CitizenProfile = {
        ...user,
        name: name.trim(),
        national_id: nationalId.trim(),
        phone: phone.trim(),
        county: county.trim() || 'Nairobi',
        notification_settings: {
          ...user.notification_settings,
          language,
          phone_number: phone.trim() || user.notification_settings.phone_number,
          channels: {
            ...user.notification_settings.channels,
            in_app: inAppEnabled,
            email: emailEnabled,
            sms: smsEnabled
          }
        }
      };
      await onSaveProfile(updated);
      setSavedBanner('Profile updated! Your Help Form particulars will automatically use these details.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tab-view active" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Account Summary Header */}
      <div
        className="glass-card"
        style={{
          padding: '22px 24px',
          borderLeft: '5px solid #94510d',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '58px',
              height: '58px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #5c3a28 0%, #94510d 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'Plus Jakarta Sans',
              fontSize: '1.25rem',
              fontWeight: 800,
              flexShrink: 0
            }}
          >
            {initials || <User size={24} />}
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.24rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              {user.name || 'Citizen Account'}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '5px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Mail size={14} style={{ color: 'var(--acc-accent)' }} />
                {user.email}
              </span>
              {user.phone && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <Smartphone size={14} style={{ color: 'var(--acc-accent)' }} />
                  {user.phone}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <MapPin size={14} style={{ color: 'var(--acc-accent)' }} />
                {user.county || 'Nairobi'} County
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
              <span className={`pill-tag ${emailVerified ? 'green' : 'gold'}`}>
                <CheckCircle2 size={12} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                {emailVerified ? 'Email Verified' : 'Email Pending'}
              </span>
              <span className={`pill-tag ${phoneVerified ? 'green' : 'gold'}`}>
                <CheckCircle2 size={12} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                {phoneVerified ? 'Phone OTP Verified' : 'Phone Pending'}
              </span>
              <span className="pill-tag bronze">
                {complaintsCount} Submitted Complaint{complaintsCount === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="action-btn-secondary"
          onClick={onLogout}
          style={{ padding: '9px 16px', fontSize: '0.82rem', color: 'var(--acc-red-text)', borderColor: 'var(--acc-red-border)' }}
        >
          <i className="fa-solid fa-right-from-bracket"></i>
          <span>Sign Out</span>
        </button>
      </div>

      {/* Editable Profile & Notification Settings */}
      <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: '18px' }}>
        <div className="glass-card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <User size={18} style={{ color: 'var(--acc-accent)' }} />
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
              Personal Particulars
            </h3>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            These particulars automatically pre-fill Step 1 of your Official ACC Help Form when lodging a new complaint.
          </p>

          {error && (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--acc-red-soft)', border: '1px solid var(--acc-red-border)', color: 'var(--acc-red-text)', fontSize: '0.82rem', fontWeight: 600 }}>
              {error}
            </div>
          )}
          {savedBanner && (
            <div style={{ padding: '10px 12px', borderRadius: '10px', background: 'var(--acc-green-soft)', border: '1px solid var(--acc-green-border)', color: 'var(--acc-green-text)', fontSize: '0.82rem', fontWeight: 600 }}>
              {savedBanner}
            </div>
          )}

          <div className="form-grid-2">
            <div>
              <label className="form-label">Full Name *</label>
              <input
                type="text"
                className="form-input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">National ID / Passport Number</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g., 28491023"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Registered Email Address</label>
              <input
                type="email"
                className="form-input"
                value={user.email}
                disabled
                style={{ opacity: 0.72, cursor: 'not-allowed' }}
              />
            </div>
            <div>
              <label className="form-label">Mobile Phone Number</label>
              <input
                type="tel"
                className="form-input"
                placeholder="+254712345678"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">County of Residence</label>
              <input
                type="text"
                list="acc-profile-counties"
                className="form-input"
                value={county}
                onChange={(e) => setCounty(e.target.value)}
              />
              <datalist id="acc-profile-counties">
                {KENYA_COUNTIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="form-label">Preferred Portal Language</label>
              <select
                className="form-select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as DeliveryChannelSettings['language'])}
              >
                <option value="English">English</option>
                <option value="Kiswahili">Kiswahili</option>
                <option value="Bilingual (EN + SW)">Bilingual (EN + SW)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Bell size={18} style={{ color: 'var(--acc-accent)' }} />
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
                Notification Channels &amp; Security
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Choose how you receive ACC complaint stage progressions, ADR hearing invites, and Certificate of Good Standing alerts.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>In-App Notifications</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Real-time alerts in the portal bell</div>
                </div>
                <input type="checkbox" checked={inAppEnabled} onChange={(e) => setInAppEnabled(e.target.checked)} style={{ accentColor: '#94510d', width: '17px', height: '17px' }} />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>Email Alerts</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Receipts, notices &amp; rulings sent to {user.email}</div>
                </div>
                <input type="checkbox" checked={emailEnabled} onChange={(e) => setEmailEnabled(e.target.checked)} style={{ accentColor: '#94510d', width: '17px', height: '17px' }} />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', background: 'var(--subtle-surface)', border: '1px solid var(--subtle-border)', cursor: 'pointer' }}>
                <div>
                  <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>SMS Alerts</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Instant SMS updates sent to {phone || 'your phone'}</div>
                </div>
                <input type="checkbox" checked={smsEnabled} onChange={(e) => setSmsEnabled(e.target.checked)} style={{ accentColor: '#94510d', width: '17px', height: '17px' }} />
              </label>
            </div>

            <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--acc-accent-soft)', border: '1px solid var(--acc-accent-border)', fontSize: '0.78rem', color: 'var(--text-main)', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <ShieldCheck size={16} style={{ color: 'var(--acc-accent)', flexShrink: 0, marginTop: '2px' }} />
              <span>
                Your session is isolated to your verified account (<strong>{user.user_id}</strong>). Other citizens cannot view your complaints, drafts, or notifications.
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="action-btn-primary" disabled={saving} style={{ padding: '10px 20px', fontSize: '0.84rem' }}>
              <Save size={15} />
              <span>{saving ? 'Saving Profile...' : 'Save Profile Changes'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
