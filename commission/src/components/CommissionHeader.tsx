import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ComplaintCase } from '../types';
import { CommissionStaff, StaffNotification, formatDateTime, staffHasPermission } from '../api/client';
import { AccLogo } from './AccLogo';
import { ConfirmDialog, ConfirmDialogState } from './ConfirmDialog';

export type CommissionTab = 'overview' | 'cases' | 'adr' | 'reports' | 'certificates' | 'advocates' | 'audit' | 'team';

interface CommissionHeaderProps {
  currentTab: CommissionTab;
  activeQueueCount: number;
  adrCount: number;
  staff: CommissionStaff;
  complaints: ComplaintCase[];
  notifications: StaffNotification[];
  onOpenCase: (complaint: ComplaintCase) => void;
  onToggleNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onDeleteNotification: (id: string) => void;
  onClearNotifications: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigateTab: (tab: CommissionTab) => void;
  onOpenVoiceAgent: () => void;
  onLogout: () => void;
}

const formatRelativeTime = (iso: string): string => {
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return iso;
    const diffMins = Math.floor((Date.now() - dt.getTime()) / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays < 30) return `${diffDays}d ago`;
    return dt.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
  } catch {
    return iso;
  }
};

export const CommissionHeader: React.FC<CommissionHeaderProps> = ({
  currentTab,
  activeQueueCount,
  adrCount,
  staff,
  complaints,
  notifications,
  onOpenCase,
  onToggleNotificationRead,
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
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const [selectedNotif, setSelectedNotif] = useState<StaffNotification | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const filteredNotifications =
    notifFilter === 'unread' ? notifications.filter((n) => !n.read) : notifications;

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
                className="notification-dropdown glass-card"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 10px)',
                  right: 0,
                  width: '390px',
                  maxWidth: '92vw',
                  maxHeight: '480px',
                  background: 'var(--dropdown-bg)',
                  border: '1px solid var(--dropdown-border, var(--glass-border))',
                  borderRadius: '16px',
                  padding: '16px',
                  boxShadow: 'var(--dropdown-shadow, 0 14px 36px rgba(0,0,0,0.22))',
                  zIndex: 2400,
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
                    borderBottom: '1px solid var(--header-border, var(--subtle-border))',
                    paddingBottom: '10px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--acc-brand-heading)' }}>
                      Notifications
                    </h4>
                    {unreadCount > 0 && <span className="pill-tag bronze">{unreadCount} UNREAD</span>}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={onMarkAllNotificationsRead}
                        style={{
                          background: 'transparent',
                          color: 'var(--acc-accent)',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          fontWeight: 700
                        }}
                      >
                        Mark read
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDialog({
                            title: 'Clear All Notifications?',
                            message: `Are you sure you want to permanently clear all ${notifications.length} notification(s) from your inbox?`,
                            confirmLabel: 'Clear All',
                            variant: 'danger',
                            onConfirm: () => {
                              onClearNotifications();
                              setNotifOpen(false);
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
                        Clear all
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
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
                    All ({notifications.length})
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
                    Unread ({unreadCount})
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
                          setNotifOpen(false);
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          background: n.read ? 'var(--subtle-surface)' : 'var(--acc-accent-soft)',
                          border: n.read
                            ? '1px solid var(--subtle-border)'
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
                              n.type === 'warning' || n.type === 'error'
                                ? 'var(--acc-red-soft)'
                                : n.type === 'success'
                                ? 'var(--acc-green-soft)'
                                : 'var(--acc-accent-soft)',
                            color:
                              n.type === 'warning' || n.type === 'error'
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
                              n.type === 'warning' || n.type === 'error'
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
                              margin: '4px 0 0',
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

          {staffHasPermission(staff, 'overview') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'reports' ? 'active' : ''}`}
              onClick={() => handleSelect('reports')}
            >
              <i className="fa-solid fa-chart-line"></i>
              <span>Executive Reports</span>
            </button>
          )}

          {staffHasPermission(staff, 'advocates') && (
            <button
              type="button"
              className={`acc-top-nav-btn ${currentTab === 'certificates' ? 'active' : ''}`}
              onClick={() => handleSelect('certificates')}
            >
              <i className="fa-solid fa-certificate"></i>
              <span>Good Standing</span>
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
      {selectedNotif &&
        createPortal(
          <div className="modal-overlay" onClick={() => setSelectedNotif(null)}>
            <div
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: '540px',
                width: '94%',
                padding: '22px 24px',
                borderTop: '4px solid #94510d',
                gap: '16px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span
                    className={`pill-tag ${
                      selectedNotif.type === 'warning' || selectedNotif.type === 'error'
                        ? 'danger'
                        : selectedNotif.type === 'success'
                        ? 'green'
                        : 'bronze'
                    }`}
                  >
                    {selectedNotif.caseId || 'COMMISSION NOTICE'}
                  </span>
                  <span style={{ fontSize: '0.74rem', fontFamily: 'JetBrains Mono', color: 'var(--text-dim)' }}>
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
                    background: 'var(--subtle-surface)',
                    border: '1px solid var(--subtle-border)',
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
                  borderTop: '1px solid var(--subtle-border)'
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
                        if (found) onOpenCase(found);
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
