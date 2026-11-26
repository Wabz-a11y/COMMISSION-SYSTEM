import React, { useState } from 'react';
import { CommissionStaff, staffHasPermission } from '../api/client';
import { AccLogo } from './AccLogo';

export type CommissionTab = 'overview' | 'cases' | 'adr' | 'advocates' | 'audit' | 'team';

interface CommissionHeaderProps {
  currentTab: CommissionTab;
  activeQueueCount: number;
  adrCount: number;
  staff: CommissionStaff;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateTab: (tab: CommissionTab) => void;
  onOpenVoiceAgent: () => void;
  onLogout: () => void;
}

export const CommissionHeader: React.FC<CommissionHeaderProps> = ({
  currentTab,
  activeQueueCount,
  adrCount,
  staff,
  theme,
  onToggleTheme,
  onNavigateTab,
  onOpenVoiceAgent,
  onLogout
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleSelect = (t: CommissionTab) => {
    onNavigateTab(t);
    setMobileNavOpen(false);
  };

  return (
    <header className="acc-header-shell">
      <div className="acc-header-brand-row">
        <AccLogo size="lg" onClick={() => handleSelect('overview')} />

        <div className="acc-header-info-pills">
          <div className="acc-header-info-item">
            <div className="acc-header-info-icon">
              <i className="fa-solid fa-gavel"></i>
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                {staff.name}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--acc-accent)', fontWeight: 700 }}>
                {staff.role}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          <button
            type="button"
            onClick={onOpenVoiceAgent}
            style={{
              height: '38px',
              padding: '0 14px',
              borderRadius: '10px',
              background: 'var(--acc-mahogany-soft)',
              border: '1px solid var(--acc-mahogany-border)',
              color: 'var(--acc-mahogany-text)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '0.8rem'
            }}
            title="Open Juri Counsel Voice Assistant"
          >
            <i className="fa-solid fa-microphone-lines" style={{ color: 'var(--acc-accent)' }}></i>
            <span>Juri Voice</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              background: 'var(--header-btn-bg)',
              border: '1px solid var(--header-btn-border)',
              color: 'var(--text-main)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
            title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Official Light Mode'}
          >
            <i
              className={`fa-solid ${theme === 'light' ? 'fa-moon' : 'fa-sun'}`}
              style={{ color: 'var(--acc-accent)' }}
            ></i>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="action-btn-secondary"
            style={{ height: '38px', padding: '0 12px', fontSize: '0.78rem' }}
            title="Sign out of Commission Console"
          >
            <i className="fa-solid fa-right-from-bracket" style={{ color: 'var(--acc-red-text)' }}></i>
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      <nav className="acc-header-navbar" aria-label="Commission Console Navigation">
        <button
          type="button"
          className="mobile-nav-toggle"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          <i className={`fa-solid ${mobileNavOpen ? 'fa-xmark' : 'fa-bars'}`}></i>
          <span>Commission Menu</span>
        </button>

        <div className={`acc-nav-links ${mobileNavOpen ? 'mobile-open' : ''}`}>
          {staffHasPermission(staff, 'overview') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'overview' ? 'active' : ''}`}
              onClick={() => handleSelect('overview')}
            >
              <i className="fa-solid fa-chart-pie"></i>
              <span>Command Overview</span>
            </button>
          )}

          {staffHasPermission(staff, 'cases') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'cases' ? 'active' : ''}`}
              onClick={() => handleSelect('cases')}
            >
              <i className="fa-solid fa-folder-tree"></i>
              <span>Complaints Docket</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  background: currentTab === 'cases' ? '#94510d' : 'rgba(255, 255, 255, 0.22)',
                  color: '#ffffff',
                  padding: '1px 7px',
                  borderRadius: '999px',
                  fontWeight: 700,
                  fontFamily: 'JetBrains Mono'
                }}
              >
                {activeQueueCount}
              </span>
            </button>
          )}

          {staffHasPermission(staff, 'adr') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'adr' ? 'active' : ''}`}
              onClick={() => handleSelect('adr')}
            >
              <i className="fa-solid fa-handshake-simple"></i>
              <span>ADR & Restitution Desk</span>
              <span
                style={{
                  fontSize: '0.68rem',
                  background: currentTab === 'adr' ? '#94510d' : 'rgba(255, 255, 255, 0.22)',
                  color: '#ffffff',
                  padding: '1px 7px',
                  borderRadius: '999px',
                  fontWeight: 700,
                  fontFamily: 'JetBrains Mono'
                }}
              >
                {adrCount}
              </span>
            </button>
          )}

          {staffHasPermission(staff, 'advocates') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'advocates' ? 'active' : ''}`}
              onClick={() => handleSelect('advocates')}
            >
              <i className="fa-solid fa-user-shield"></i>
              <span>LSK Advocate Registry</span>
            </button>
          )}

          {staffHasPermission(staff, 'audit') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'audit' ? 'active' : ''}`}
              onClick={() => handleSelect('audit')}
            >
              <i className="fa-solid fa-clock-rotate-left"></i>
              <span>Audit Trail</span>
            </button>
          )}

          {staffHasPermission(staff, 'team') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'team' ? 'active' : ''}`}
              onClick={() => handleSelect('team')}
            >
              <i className="fa-solid fa-users-gear"></i>
              <span>Roles &amp; Staff</span>
            </button>
          )}
        </div>
      </nav>
    </header>
  );
};
