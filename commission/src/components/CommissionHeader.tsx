import React, { useState, useRef, useEffect } from 'react';
import { CommissionStaff, StaffNotification, staffHasPermission } from '../api/client';
import { AccLogo } from './AccLogo';

export type CommissionTab = 'overview' | 'cases' | 'adr' | 'advocates' | 'audit' | 'team';

interface CommissionHeaderProps {
  currentTab: CommissionTab;
  activeQueueCount: number;
  adrCount: number;
  staff: CommissionStaff;
  notifications: StaffNotification[];
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification: (id: string) => void;
  onClearNotifications: () => void;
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
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onDeleteNotification,
  onClearNotifications,
  theme,
  onToggleTheme,
  onNavigateTab,
  onOpenVoiceAgent,
  onLogout
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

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
          {staffHasPermission(staff, 'juri_counsel') && (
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
          )}

          {/* Per-Staff Isolated Notifications Bell */}
          <div ref={notifRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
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
                cursor: 'pointer',
                position: 'relative'
              }}
              title={`My Notifications (${unreadCount} unread)`}
              aria-label="My Notifications"
            >
              <i className="fa-solid fa-bell" style={{ color: 'var(--acc-accent)' }}></i>
              {unreadCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-4px',
                    minWidth: '18px',
                    height: '18px',
                    padding: '0 4px',
                    borderRadius: '999px',
                    background: '#b91c1c',
                    color: '#ffffff',
                    fontSize: '0.66rem',
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '44px',
                  right: 0,
                  width: '340px',
                  maxWidth: '90vw',
                  maxHeight: '420px',
                  overflowY: 'auto',
                  background: 'var(--dropdown-bg, var(--card-bg))',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '12px',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.22)',
                  zIndex: 2400,
                  padding: '12px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: '8px',
                    marginBottom: '8px',
                    borderBottom: '1px solid var(--subtle-border)'
                  }}
                >
                  <strong style={{ fontSize: '0.84rem', color: 'var(--acc-brand-heading)' }}>
                    My Notifications ({notifications.length})
                  </strong>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--acc-accent)',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Mark all read
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearNotifications}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--acc-red-text)',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {notifications.length === 0 ? (
                  <div style={{ padding: '18px 8px', textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    No notifications for your account yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: '10px',
                          borderRadius: '8px',
                          background: n.read ? 'var(--subtle-surface)' : 'var(--acc-accent-soft)',
                          border: '1px solid var(--subtle-border)',
                          fontSize: '0.78rem'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px' }}>
                          <strong style={{ color: 'var(--text-main)' }}>{n.title}</strong>
                          <button
                            type="button"
                            onClick={() => onDeleteNotification(n.id)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              fontSize: '0.72rem',
                              padding: '0 2px'
                            }}
                            title="Dismiss"
                          >
                            <i className="fa-solid fa-xmark"></i>
                          </button>
                        </div>
                        <div style={{ color: 'var(--text-muted)', marginTop: '3px', lineHeight: 1.4 }}>{n.message}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                          <span>{new Date(n.time).toLocaleString()}</span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(n.id)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--acc-accent)',
                                fontWeight: 700,
                                cursor: 'pointer',
                                fontSize: '0.7rem'
                              }}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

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
