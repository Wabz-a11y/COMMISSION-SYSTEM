import React, { useState, useRef, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { ComplaintCase, DeliveryChannelSettings, NavTab, SystemNotification } from '../types';
import { formatDateTime, formatRelativeTime } from '../utils/triageEngine';
import { tr } from '../utils/i18n';
import { AccLogo } from './AccLogo';
import { ConfirmDialog, ConfirmDialogState } from './ConfirmDialog';

type PortalLanguage = DeliveryChannelSettings['language'];

const LANGUAGE_OPTIONS: { value: PortalLanguage; shortLabel: string; label: string }[] = [
  { value: 'English', shortLabel: 'EN', label: 'English' },
  { value: 'Kiswahili', shortLabel: 'SW', label: 'Kiswahili' },
  { value: 'Bilingual (EN + SW)', shortLabel: 'EN/SW', label: 'Bilingual (EN + SW)' }
];

interface HeaderProps {
  currentTab: NavTab;
  activeCasesCount: number;
  complaints: ComplaintCase[];
  notifications: SystemNotification[];
  theme: 'light' | 'dark';
  language: PortalLanguage;
  userName?: string;
  onToggleTheme: () => void;
  onLanguageChange: (lang: PortalLanguage) => void;
  onOpenCaseDetail: (c: ComplaintCase, editMode?: boolean) => void;
  onOpenVoiceAgent: () => void;
  onNavigateTab: (tab: NavTab) => void;
  onMarkAllRead: () => void;
  onClearNotifications: () => void;
  onToggleNotificationRead: (id: string) => void;
  onDeleteNotification: (id: string) => void;
  onLogout?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  activeCasesCount,
  complaints,
  notifications,
  theme,
  language,
  userName,
  onToggleTheme,
  onLanguageChange,
  onOpenCaseDetail,
  onOpenVoiceAgent,
  onNavigateTab,
  onMarkAllRead,
  onClearNotifications,
  onToggleNotificationRead,
  onDeleteNotification,
  onLogout
}) => {
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [showLangDropdown, setShowLangDropdown] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [selectedNotif, setSelectedNotif] = useState<SystemNotification | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const langContainerRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const filteredNotifications = notifications.filter((n) => (notifFilter === 'unread' ? !n.read : true));
  const currentLangMeta = LANGUAGE_OPTIONS.find((l) => l.value === language) || LANGUAGE_OPTIONS[2];

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target as Node)) {
        setShowNotifDropdown(false);
      }
      if (langContainerRef.current && !langContainerRef.current.contains(e.target as Node)) {
        setShowLangDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleNavSelect = (tab: NavTab) => {
    onNavigateTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <header className="acc-header-shell">
      {/* Row 1: Official ACC Coat of Arms Logo + Secretariat Info + Juri Voice & Notifications */}
      <div className="acc-header-brand-row">
        <AccLogo size="lg" onClick={() => handleNavSelect('dashboard')} />

        {/* Official ACC Header Info Pills (mirrors ACC Reference Screenshot) */}
        <div className="acc-header-info-pills">
          <div className="acc-header-info-item">
            <div className="acc-header-info-icon">
              <i className="fa-regular fa-clock"></i>
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                Mon to Fri 8:00-5:00
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {tr(language, 'Working hours', 'Saa za kazi')}
              </div>
            </div>
          </div>

          <div className="acc-header-info-item">
            <div className="acc-header-info-icon">
              <i className="fa-solid fa-location-dot"></i>
            </div>
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-main)', lineHeight: 1.2 }}>
                Coop Bank Hse, 20th Floor
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {tr(language, 'Location', 'Mahali')}
              </div>
            </div>
          </div>
        </div>

        {/* Right Controls: Juri Voice, Language Selector, Theme Toggle & Notifications */}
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
            title="Launch Juri Voice Assistant"
          >
            <i className="fa-solid fa-microphone-lines" style={{ color: 'var(--acc-accent)' }}></i>
            <span>Juri Voice</span>
          </button>

          {/* Language Selector Dropdown */}
          <div ref={langContainerRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => {
                setShowLangDropdown((prev) => !prev);
                setShowNotifDropdown(false);
              }}
              style={{
                height: '38px',
                padding: '0 12px',
                borderRadius: '10px',
                background: 'var(--header-btn-bg)',
                border: '1px solid var(--header-btn-border)',
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.78rem'
              }}
              title="Select Notification & Portal Language"
              aria-haspopup="listbox"
              aria-expanded={showLangDropdown}
            >
              <i className="fa-solid fa-globe" style={{ color: 'var(--acc-accent)' }}></i>
              <span>{currentLangMeta.shortLabel}</span>
              <i
                className={`fa-solid fa-chevron-${showLangDropdown ? 'up' : 'down'}`}
                style={{ fontSize: '0.62rem', color: 'var(--text-dim)' }}
              ></i>
            </button>

            {showLangDropdown && (
              <div
                className="glass-card"
                role="listbox"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  minWidth: '195px',
                  background: 'var(--dropdown-bg)',
                  border: '1px solid var(--dropdown-border)',
                  borderRadius: '12px',
                  padding: '6px',
                  boxShadow: 'var(--dropdown-shadow)',
                  zIndex: 1250,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}
              >
                {LANGUAGE_OPTIONS.map((opt) => {
                  const selected = opt.value === language;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onLanguageChange(opt.value);
                        setShowLangDropdown(false);
                      }}
                      style={{
                        width: '100%',
                        padding: '8px 11px',
                        borderRadius: '8px',
                        background: selected ? 'var(--acc-accent-soft)' : 'transparent',
                        color: selected ? 'var(--acc-accent)' : 'var(--text-main)',
                        fontWeight: selected ? 700 : 500,
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <span>{opt.label}</span>
                      {selected && <i className="fa-solid fa-check" style={{ fontSize: '0.72rem' }}></i>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Theme Toggle Button (Matches Commission Header) */}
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

          {/* Notification Bell */}
          <div ref={notifContainerRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setShowNotifDropdown(!showNotifDropdown)}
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
              title="Case Progress Notifications"
            >
              <i
                className="fa-solid fa-bell"
                style={{ color: unreadCount > 0 ? 'var(--acc-accent)' : 'var(--text-dim)' }}
              ></i>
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
                    justifyContent: 'center',
                    boxShadow: '0 2px 6px rgba(185, 28, 28, 0.45)'
                  }}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifDropdown && (
              <div
                className="notification-dropdown glass-card"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 10px)',
                  right: 0,
                  width: '390px',
                  maxWidth: '92vw',
                  maxHeight: '480px',
                  background: 'var(--dropdown-bg)',
                  border: '1px solid var(--dropdown-border)',
                  borderRadius: '16px',
                  padding: '16px',
                  boxShadow: 'var(--dropdown-shadow)',
                  zIndex: 1200,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px'
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderBottom: '1px solid var(--header-border)',
                    paddingBottom: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                      {tr(language, 'Notifications', 'Arifa')}
                    </h4>
                    {unreadCount > 0 && (
                      <span className="pill-tag cyan">
                        {unreadCount} {tr(language, 'UNREAD', 'HAJASOMWA')}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllRead}
                        style={{
                          background: 'transparent',
                          color: 'var(--acc-accent)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          fontWeight: 700
                        }}
                      >
                        {tr(language, 'Mark read', 'Soma zote')}
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDialog({
                            title: tr(language, 'Clear All Notifications?', 'Futa Arifa Zote?'),
                            message: tr(
                              language,
                              `Are you sure you want to permanently clear all ${notifications.length} notification(s) from your inbox?`,
                              `Una uhakika unataka kufuta kabisa arifa zote ${notifications.length}?`
                            ),
                            confirmLabel: tr(language, 'Clear All', 'Futa Zote'),
                            variant: 'danger',
                            onConfirm: () => {
                              onClearNotifications();
                              setShowNotifDropdown(false);
                            }
                          })
                        }
                        style={{
                          background: 'transparent',
                          color: 'var(--acc-red-text)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          fontWeight: 700
                        }}
                      >
                        {tr(language, 'Clear all', 'Futa zote')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNotifDropdown(false)}
                      style={{
                        width: '26px',
                        height: '26px',
                        borderRadius: '6px',
                        background: 'var(--subtle-surface)',
                        border: '1px solid var(--subtle-border)',
                        color: 'var(--text-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        fontSize: '0.85rem'
                      }}
                      title="Close Notifications"
                    >
                      <i className="fa-solid fa-xmark"></i>
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setNotifFilter('all')}
                    style={{
                      flex: 1,
                      padding: '5px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      background: notifFilter === 'all' ? 'var(--acc-accent-soft)' : 'transparent',
                      color: notifFilter === 'all' ? 'var(--acc-accent)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    {tr(language, 'All', 'Zote')} ({notifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotifFilter('unread')}
                    style={{
                      flex: 1,
                      padding: '5px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      background: notifFilter === 'unread' ? 'var(--acc-accent-soft)' : 'transparent',
                      color: notifFilter === 'unread' ? 'var(--acc-accent)' : 'var(--text-muted)',
                      cursor: 'pointer'
                    }}
                  >
                    {tr(language, 'Unread', 'Hajasomwa')} ({unreadCount})
                  </button>
                </div>

                <div
                  style={{
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    maxHeight: '290px'
                  }}
                >
                  {filteredNotifications.length === 0 ? (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                      No notifications to display.
                    </div>
                  ) : (
                    filteredNotifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          if (!n.read) onToggleNotificationRead(n.id);
                          setSelectedNotif({ ...n, read: true });
                          setShowNotifDropdown(false);
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: n.read ? 'var(--notif-read-bg)' : 'var(--notif-unread-bg)',
                          border: n.read
                            ? '1px solid var(--header-border)'
                            : '1px solid var(--acc-accent-border)',
                          cursor: 'pointer',
                          display: 'flex',
                          gap: '10px',
                          alignItems: 'flex-start'
                        }}
                      >
                        <div
                          style={{
                            width: '28px',
                            height: '28px',
                            borderRadius: '8px',
                            background:
                              n.type === 'warning'
                                ? 'var(--acc-red-soft)'
                                : n.type === 'success'
                                ? 'var(--acc-green-soft)'
                                : 'var(--acc-accent-soft)',
                            color:
                              n.type === 'warning'
                                ? 'var(--acc-red-text)'
                                : n.type === 'success'
                                ? 'var(--acc-green-text)'
                                : 'var(--acc-accent)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.8rem',
                            flexShrink: 0,
                            marginTop: '2px'
                          }}
                        >
                          <i
                            className={
                              n.type === 'warning'
                                ? 'fa-solid fa-triangle-exclamation'
                                : n.type === 'success'
                                ? 'fa-solid fa-circle-check'
                                : 'fa-solid fa-scale-balanced'
                            }
                          ></i>
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                            <span
                              style={{
                                fontSize: '0.8rem',
                                fontWeight: 700,
                                color: 'var(--text-main)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {n.title}
                            </span>
                            <span style={{ fontSize: '0.65rem', color: 'var(--text-dim)', fontFamily: 'JetBrains Mono', whiteSpace: 'nowrap' }}>
                              {formatRelativeTime(n.time)}
                            </span>
                          </div>
                          <p
                            style={{
                              fontSize: '0.76rem',
                              color: 'var(--text-muted)',
                              marginTop: '4px',
                              lineHeight: 1.35,
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden'
                            }}
                          >
                            {n.message}
                          </p>
                        </div>
                        <div
                          style={{ display: 'flex', gap: '4px', flexShrink: 0 }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onToggleNotificationRead(n.id)}
                            style={{
                              background: 'transparent',
                              color: 'var(--acc-accent)',
                              cursor: 'pointer',
                              fontSize: '0.75rem',
                              padding: '2px 4px'
                            }}
                            title={n.read ? 'Mark as unread' : 'Mark as read'}
                          >
                            <i className={n.read ? 'fa-regular fa-envelope-open' : 'fa-solid fa-envelope'}></i>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDialog({
                                title: 'Delete Notification?',
                                message: `Remove "${n.title}" from your notifications?`,
                                confirmLabel: 'Delete',
                                variant: 'danger',
                                onConfirm: () => {
                                  onDeleteNotification(n.id);
                                  if (selectedNotif?.id === n.id) setSelectedNotif(null);
                                }
                              })
                            }
                            style={{
                              background: 'transparent',
                              color: 'var(--acc-red-text)',
                              cursor: 'pointer',
                              fontSize: '0.75rem',
                              padding: '2px 4px'
                            }}
                            title="Delete notification"
                          >
                            <i className="fa-solid fa-trash-can"></i>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {onLogout && (
            <>
              <button
                type="button"
                onClick={() => handleNavSelect('profile')}
                title={userName ? `My Profile (${userName})` : 'My Profile'}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  background: currentTab === 'profile' ? 'var(--acc-accent-soft)' : 'var(--header-btn-bg)',
                  border: `1px solid ${currentTab === 'profile' ? 'var(--acc-accent-border)' : 'var(--header-btn-border)'}`,
                  color: currentTab === 'profile' ? 'var(--acc-accent)' : 'var(--text-main)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.78rem'
                }}
              >
                <i className="fa-solid fa-user-circle" style={{ color: 'var(--acc-accent)' }}></i>
                <span className="acc-utility-hide-mobile">
                  {userName ? userName.split(' ')[0] : 'Profile'}
                </span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                title={userName ? `Sign out (${userName})` : 'Sign out'}
                style={{
                  height: '38px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  background: 'var(--header-btn-bg)',
                  border: '1px solid var(--header-btn-border)',
                  color: 'var(--text-main)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.78rem'
                }}
              >
                <i className="fa-solid fa-right-from-bracket" style={{ color: 'var(--acc-red-text)' }}></i>
                <span className="acc-utility-hide-mobile">Sign Out</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Row 2: Official ACC Bronze Navigation Bar (#94510d) */}
      <nav className="acc-header-navbar" aria-label="Citizen Portal Navigation">
        <button
          type="button"
          className="mobile-nav-toggle"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
        >
          <i className={`fa-solid ${mobileNavOpen ? 'fa-xmark' : 'fa-bars'}`}></i>
          <span>Portal Navigation Menu</span>
        </button>

        <div className={`acc-nav-links ${mobileNavOpen ? 'mobile-open' : ''}`}>
          <button
            type="button"
            className={`acc-top-nav-btn ${currentTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => handleNavSelect('dashboard')}
          >
            <i className="fa-solid fa-gauge-high"></i>
            <span>{tr(language, 'Dashboard & Progress', 'Dashibodi na Maendeleo')}</span>
          </button>

          <button
            type="button"
            className={`acc-top-nav-btn ${currentTab === 'submit' ? 'active' : ''}`}
            onClick={() => handleNavSelect('submit')}
          >
            <i className="fa-solid fa-file-circle-plus"></i>
            <span>{tr(language, 'Submit Complaint', 'Wasilisha Malalamiko')}</span>
          </button>

          <button
            type="button"
            className={`acc-top-nav-btn ${currentTab === 'cases' ? 'active' : ''}`}
            onClick={() => handleNavSelect('cases')}
          >
            <i className="fa-solid fa-folder-open"></i>
            <span>{tr(language, 'My Complaints', 'Malalamiko Yangu')}</span>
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
              {activeCasesCount}
            </span>
          </button>

          <button
            type="button"
            className={`acc-top-nav-btn ${currentTab === 'advocates' ? 'active' : ''}`}
            onClick={() => handleNavSelect('advocates')}
          >
            <i className="fa-solid fa-user-shield"></i>
            <span>{tr(language, 'Verify Advocate (LSK)', 'Hakiki Wakili (LSK)')}</span>
          </button>
        </div>
      </nav>

      {/* NOTIFICATION MESSAGE VIEWER MODAL */}
      {selectedNotif &&
        ReactDOM.createPortal(
          <div
            className="modal-overlay"
            onClick={() => setSelectedNotif(null)}
            style={{ zIndex: 3000 }}
          >
            <div
              className="glass-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '480px',
                maxWidth: '94vw',
                background: 'var(--dropdown-bg)',
                border: '1px solid var(--acc-accent-border)',
                borderRadius: '18px',
                boxShadow: 'var(--dropdown-shadow)',
                padding: '20px 22px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                position: 'relative'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  borderBottom: '1px solid var(--header-border)',
                  paddingBottom: '12px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    className={`pill-tag ${
                      selectedNotif.type === 'warning'
                        ? 'danger'
                        : selectedNotif.type === 'success'
                        ? 'green'
                        : 'cyan'
                    }`}
                  >
                    {selectedNotif.type.toUpperCase()}
                  </span>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontFamily: 'JetBrains Mono',
                      color: 'var(--text-dim)'
                    }}
                  >
                    {formatDateTime(selectedNotif.time)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedNotif(null)}
                  title="Close Message"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)',
                    color: 'var(--text-main)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    fontSize: '0.95rem',
                    flexShrink: 0
                  }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div>
                <h3
                  style={{
                    fontSize: '1.1rem',
                    fontWeight: 800,
                    color: 'var(--acc-brand-heading)',
                    fontFamily: 'Plus Jakarta Sans',
                    margin: '0 0 10px 0',
                    lineHeight: 1.35
                  }}
                >
                  {selectedNotif.title}
                </h3>

                <div
                  style={{
                    fontSize: '0.88rem',
                    color: 'var(--text-main)',
                    lineHeight: 1.6,
                    background: 'var(--modal-msg-bg)',
                    border: '1px solid var(--modal-msg-border)',
                    padding: '14px 16px',
                    borderRadius: '12px'
                  }}
                >
                  {selectedNotif.message}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid var(--header-border)'
                }}
              >
                <button
                  type="button"
                  className="action-btn-secondary"
                  onClick={() =>
                    setConfirmDialog({
                      title: 'Delete Notification?',
                      message: `Permanently delete "${selectedNotif.title}"?`,
                      confirmLabel: 'Delete',
                      variant: 'danger',
                      onConfirm: () => {
                        onDeleteNotification(selectedNotif.id);
                        setSelectedNotif(null);
                      }
                    })
                  }
                  style={{
                    color: 'var(--acc-red-text)',
                    borderColor: 'var(--acc-red-border)',
                    padding: '8px 14px',
                    fontSize: '0.82rem'
                  }}
                >
                  <i className="fa-solid fa-trash-can"></i>
                  <span>Delete</span>
                </button>

                <div style={{ display: 'flex', gap: '8px' }}>
                  {selectedNotif.caseId && (
                    <button
                      type="button"
                      className="action-btn-secondary"
                      onClick={() => {
                        const found = complaints.find((c) => c.id === selectedNotif.caseId);
                        setSelectedNotif(null);
                        if (found) onOpenCaseDetail(found, false);
                      }}
                      style={{ padding: '8px 14px', fontSize: '0.82rem' }}
                    >
                      <i className="fa-solid fa-folder-open" style={{ color: 'var(--acc-accent)' }}></i>
                      <span>View Case</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="action-btn-primary"
                    onClick={() => setSelectedNotif(null)}
                    style={{ padding: '8px 18px', fontSize: '0.82rem' }}
                  >
                    <span>Close</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </header>
  );
};
