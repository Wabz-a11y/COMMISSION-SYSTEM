import React, { useState } from 'react';
import { CitizenProfile, DeliveryChannelSettings } from '../types';

interface SettingsPageProps {
  user: CitizenProfile;
  theme: 'light' | 'dark' | 'system';
  onThemeChange: (t: 'light' | 'dark' | 'system') => void;
  onUpdateUser: (updated: CitizenProfile) => void;
  onDispatchTestNotification: (settings: DeliveryChannelSettings) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  user,
  theme,
  onThemeChange,
  onUpdateUser,
  onDispatchTestNotification
}) => {
  const [notifSettings, setNotifSettings] = useState<DeliveryChannelSettings>(
    user.notification_settings
  );
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null
  );

  const toggleChannel = (key: keyof DeliveryChannelSettings['channels']) => {
    setNotifSettings((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [key]: !prev.channels[key]
      }
    }));
  };

  const toggleTrigger = (key: keyof DeliveryChannelSettings['triggers']) => {
    setNotifSettings((prev) => ({
      ...prev,
      triggers: {
        ...prev.triggers,
        [key]: !prev.triggers[key]
      }
    }));
  };

  const handleSaveAll = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const updatedUser: CitizenProfile = {
      ...user,
      theme,
      notification_settings: notifSettings
    };

    onUpdateUser(updatedUser);
    setStatusBanner({
      type: 'success',
      msg: 'Notification preferences saved.'
    });
    setTimeout(() => setStatusBanner(null), 4000);
  };

  const handleSendTestAlert = () => {
    const activeModes = Object.entries(notifSettings.channels)
      .filter(([_, active]) => active)
      .map(([k]) => k);

    if (activeModes.length === 0) {
      setStatusBanner({
        type: 'error',
        msg: 'Please enable at least one delivery channel first.'
      });
      return;
    }

    onDispatchTestNotification(notifSettings);
    setStatusBanner({
      type: 'success',
      msg: 'Test notification sent to your active delivery channels.'
    });
    setTimeout(() => setStatusBanner(null), 5000);
  };

  return (
    <div className="tab-view active">
      <div className="view-header">
        <h2>Delivery & Settings</h2>
        <p className="subtitle">Choose how you receive complaint progress notifications</p>
      </div>

      {statusBanner && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            background:
              statusBanner.type === 'success'
                ? 'var(--acc-green-soft)'
                : 'var(--acc-red-soft)',
            border:
              statusBanner.type === 'success'
                ? '1px solid var(--acc-green-border)'
                : '1px solid var(--acc-red-border)',
            color:
              statusBanner.type === 'success'
                ? 'var(--acc-green-text)'
                : 'var(--acc-red-text)',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '10px'
          }}
        >
          <i
            className={`fa-solid ${
              statusBanner.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'
            }`}
          ></i>
          <span>{statusBanner.msg}</span>
        </div>
      )}

      {/* CARD 1: DELIVERY CHANNELS */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <div style={{ marginBottom: '16px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--acc-brand-heading)' }}>
            <i className="fa-solid fa-tower-broadcast" style={{ color: 'var(--acc-accent)' }}></i>
            Delivery Channels
          </h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
          {/* Channel 1: In-App */}
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              background: notifSettings.channels.in_app
                ? 'var(--acc-accent-soft)'
                : 'var(--subtle-surface)',
              border: notifSettings.channels.in_app
                ? '1px solid var(--acc-accent-border)'
                : '1px solid var(--subtle-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="metric-icon-badge cyan">
                <i className="fa-solid fa-bell"></i>
              </div>
              <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>In-App Notification</span>
            </div>

            <button
              type="button"
              onClick={() => toggleChannel('in_app')}
              className={notifSettings.channels.in_app ? 'action-btn-primary' : 'action-btn-secondary'}
            >
              <i className={`fa-solid ${notifSettings.channels.in_app ? 'fa-toggle-on' : 'fa-toggle-off'}`}></i>
              <span>{notifSettings.channels.in_app ? 'Active' : 'Disabled'}</span>
            </button>
          </div>

          {/* Channel 2: SMS */}
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              background: notifSettings.channels.sms
                ? 'var(--acc-green-soft)'
                : 'var(--subtle-surface)',
              border: notifSettings.channels.sms
                ? '1px solid var(--acc-green-border)'
                : '1px solid var(--subtle-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="metric-icon-badge green">
                  <i className="fa-solid fa-comment-sms"></i>
                </div>
                <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>SMS Notification</span>
              </div>

              <button
                type="button"
                onClick={() => toggleChannel('sms')}
                className={notifSettings.channels.sms ? 'action-btn-primary' : 'action-btn-secondary'}
              >
                <i className={`fa-solid ${notifSettings.channels.sms ? 'fa-toggle-on' : 'fa-toggle-off'}`}></i>
                <span>{notifSettings.channels.sms ? 'Active' : 'Disabled'}</span>
              </button>
            </div>

            {notifSettings.channels.sms && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingLeft: '46px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Phone Number:</span>
                <input
                  type="text"
                  className="form-input"
                  style={{ maxWidth: '240px', padding: '7px 12px', fontSize: '0.84rem' }}
                  placeholder="+254 7XX XXX XXX"
                  value={notifSettings.phone_number}
                  onChange={(e) =>
                    setNotifSettings({ ...notifSettings, phone_number: e.target.value })
                  }
                />
              </div>
            )}
          </div>

          {/* Channel 3: Email */}
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              background: notifSettings.channels.email
                ? 'var(--acc-mahogany-soft)'
                : 'var(--subtle-surface)',
              border: notifSettings.channels.email
                ? '1px solid var(--acc-mahogany-border)'
                : '1px solid var(--subtle-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div className="metric-icon-badge lilac">
                  <i className="fa-solid fa-envelope"></i>
                </div>
                <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>Email Notification</span>
              </div>

              <button
                type="button"
                onClick={() => toggleChannel('email')}
                className={notifSettings.channels.email ? 'action-btn-primary' : 'action-btn-secondary'}
              >
                <i className={`fa-solid ${notifSettings.channels.email ? 'fa-toggle-on' : 'fa-toggle-off'}`}></i>
                <span>{notifSettings.channels.email ? 'Active' : 'Disabled'}</span>
              </button>
            </div>

            {notifSettings.channels.email && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingLeft: '46px' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Email:</span>
                <input
                  type="email"
                  className="form-input"
                  style={{ maxWidth: '280px', padding: '7px 12px', fontSize: '0.84rem' }}
                  placeholder="Enter email address"
                  value={notifSettings.custom_email}
                  onChange={(e) =>
                    setNotifSettings({
                      ...notifSettings,
                      email_mode: 'custom',
                      custom_email: e.target.value
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* Channel 4: USSD (Coming Soon) */}
          <div
            style={{
              padding: '12px 16px',
              borderRadius: '12px',
              background: 'var(--subtle-surface)',
              border: '1px solid var(--subtle-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              opacity: 0.8
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div className="metric-icon-badge gold">
                <i className="fa-solid fa-mobile-retro"></i>
              </div>
              <span style={{ fontSize: '0.92rem', fontWeight: 700 }}>
                USSD Notification (<code style={{ color: 'var(--acc-gold-text)' }}>*384*53#</code>)
              </span>
            </div>

            <span className="pill-tag gold" style={{ fontSize: '0.72rem', padding: '5px 12px' }}>
              <i className="fa-solid fa-clock"></i> Coming Soon
            </span>
          </div>
        </div>

        {/* Section 2: Milestone Triggers & Language */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '16px',
            marginBottom: '20px'
          }}
        >
          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: 'var(--subtle-surface)',
              border: '1px solid var(--subtle-border)'
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', marginBottom: '10px', color: 'var(--acc-accent)' }}>
              Notification Triggers
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(
                [
                  { key: 'stage_change', label: 'Stage Progress Updates' },
                  { key: 'ocr_verification', label: 'Evidence OCR Verification' },
                  { key: 'advocate_response', label: 'Advocate Response' },
                  { key: 'adr_hearing', label: 'ADR Mediation Invitations' },
                  { key: 'funds_recovery', label: 'Funds Recovery & Payouts' }
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.84rem', cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={notifSettings.triggers[item.key]}
                    onChange={() => toggleTrigger(item.key)}
                    style={{ width: '16px', height: '16px', accentColor: '#94510d' }}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: 'var(--subtle-surface)',
              border: '1px solid var(--subtle-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}
          >
            <div>
              <label className="form-label">Language</label>
              <select
                className="form-select"
                value={notifSettings.language}
                onChange={(e) =>
                  setNotifSettings({
                    ...notifSettings,
                    language: e.target.value as DeliveryChannelSettings['language']
                  })
                }
              >
                <option value="Bilingual (EN + SW)">Bilingual (English + Kiswahili)</option>
                <option value="English">English</option>
                <option value="Kiswahili">Kiswahili</option>
              </select>
            </div>

            <div>
              <label className="form-label">Schedule</label>
              <select
                className="form-select"
                value={notifSettings.frequency}
                onChange={(e) =>
                  setNotifSettings({
                    ...notifSettings,
                    frequency: e.target.value as DeliveryChannelSettings['frequency']
                  })
                }
              >
                <option value="instant">Instant Real-Time</option>
                <option value="daily_digest">Daily Digest (6:00 PM)</option>
                <option value="weekly_summary">Weekly Summary</option>
              </select>
            </div>
          </div>
        </div>

        {/* Save & Live Test Dispatch Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <button type="button" className="action-btn-secondary" onClick={handleSendTestAlert}>
            <i className="fa-solid fa-paper-plane" style={{ color: 'var(--acc-accent)' }}></i>
            <span>Send Test Notification Now</span>
          </button>

          <button type="button" className="action-btn-primary" onClick={() => handleSaveAll()}>
            <i className="fa-solid fa-floppy-disk"></i>
            <span>Save Preference</span>
          </button>
        </div>
      </div>

      {/* CARD 2: PLATFORM THEME */}
      <div className="glass-card" style={{ padding: '24px' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--acc-brand-heading)' }}>
          <i className="fa-solid fa-palette" style={{ color: 'var(--acc-accent)' }}></i>
          Platform Theme
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          {(['light', 'dark', 'system'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onThemeChange(t)}
              style={{
                padding: '12px',
                borderRadius: '10px',
                cursor: 'pointer',
                background: theme === t ? 'var(--acc-accent-soft)' : 'var(--subtle-surface)',
                border: theme === t ? '2px solid #94510d' : '1px solid var(--subtle-border)',
                color: 'var(--text-main)',
                fontWeight: 700,
                textTransform: 'capitalize',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px'
              }}
            >
              <i
                className={`fa-solid ${
                  t === 'light' ? 'fa-sun' : t === 'dark' ? 'fa-moon' : 'fa-desktop'
                }`}
                style={{ color: t === 'light' ? '#d97706' : 'var(--acc-accent)' }}
              ></i>
              <span>{t === 'light' ? 'Official Light' : t === 'dark' ? 'Mahogany Dark' : 'System'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
