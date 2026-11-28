import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AdvocateRecord, ComplaintCase } from './types';
import {
  CommissionAnalytics,
  CommissionStaff,
  StaffNotification,
  clearCommissionNotificationsApi,
  commissionMeApi,
  deleteCommissionNotificationApi,
  fetchCommissionBundle,
  markAllCommissionNotificationsReadApi,
  markCommissionNotificationReadApi,
  staffHasPermission
} from './api/client';
import { AppBackground } from './components/AppBackground';
import { CommissionHeader, CommissionTab } from './components/CommissionHeader';
import { CommissionLogin } from './components/CommissionLogin';
import { CommissionCaseModal } from './components/CommissionCaseModal';
import { CommissionJuriAssistant, JuriMode } from './components/CommissionJuriAssistant';
import { OverviewPage } from './pages/OverviewPage';
import { CasesDocketPage } from './pages/CasesDocketPage';
import { AdrDeskPage } from './pages/AdrDeskPage';
import { ReportsAnalyticsPage } from './pages/ReportsAnalyticsPage';
import { GoodStandingPage } from './pages/GoodStandingPage';
import { AdvocateRegistryAdminPage } from './pages/AdvocateRegistryAdminPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { TeamRolesPage } from './pages/TeamRolesPage';
import './styles/globals.css';

const TOKEN_STORAGE_KEY = 'acc_commission_token_v1';
const STAFF_STORAGE_KEY = 'acc_commission_staff_v1';

export const App: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const [staff, setStaff] = useState<CommissionStaff | null>(() => {
    try {
      const raw = localStorage.getItem(STAFF_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CommissionStaff) : null;
    } catch {
      return null;
    }
  });

  const [currentTab, setCurrentTab] = useState<CommissionTab>('overview');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('acc_commission_theme_v1');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {}
    return 'light';
  });

  const [complaints, setComplaints] = useState<ComplaintCase[]>([]);
  const [advocates, setAdvocates] = useState<AdvocateRecord[]>([]);
  const [analytics, setAnalytics] = useState<CommissionAnalytics | null>(null);
  const [notifications, setNotifications] = useState<StaffNotification[]>([]);
  const [selectedCase, setSelectedCase] = useState<ComplaintCase | null>(null);

  const [isJuriOpen, setIsJuriOpen] = useState(false);
  const [juriMode, setJuriMode] = useState<JuriMode>('chat');
  const [pendingJuriPrompt, setPendingJuriPrompt] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const [chromeHeight, setChromeHeight] = useState(142);
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const lastScrollTopRef = useRef(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.remove('dark-theme');
      document.body.classList.add('light-theme');
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.body.classList.remove('light-theme');
      document.body.classList.add('dark-theme');
      document.documentElement.setAttribute('data-theme', 'dark');
    }
    try {
      localStorage.setItem('acc_commission_theme_v1', theme);
    } catch {}
  }, [theme]);

  const handleLogout = useCallback(() => {
    setToken(null);
    setStaff(null);
    setSelectedCase(null);
    setNotifications([]);
    setIsJuriOpen(false);
    setCurrentTab('overview');
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(STAFF_STORAGE_KEY);
    } catch {}
  }, []);

  // Verify token & poll live shared MongoDB docket every 8 seconds
  const syncCommissionData = useCallback(async () => {
    if (!token) return;
    try {
      const bundle = await fetchCommissionBundle(token);
      setComplaints(bundle.complaints);
      setAdvocates(bundle.advocates);
      setAnalytics(bundle.analytics);
      setNotifications(bundle.notifications);
      setSelectedCase((prev) => {
        if (!prev) return null;
        return bundle.complaints.find((c) => c.id === prev.id) || prev;
      });
    } catch (err: any) {
      if (String(err?.message || '').includes('401')) {
        handleLogout();
      }
    }
  }, [token, handleLogout]);

  useEffect(() => {
    if (!token) return;
    commissionMeApi(token)
      .then((verifiedStaff) => {
        setStaff(verifiedStaff);
        try {
          localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(verifiedStaff));
        } catch {}
      })
      .catch(() => {});

    syncCommissionData();
    const poll = setInterval(syncCommissionData, 8000);
    const onFocus = () => syncCommissionData();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
    };
  }, [token, syncCommissionData]);

  useEffect(() => {
    const el = topChromeRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateHeight = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setChromeHeight(Math.round(h));
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [staff]);

  useEffect(() => {
    if (!isHeaderHidden) return;
    const handleTopHover = (e: MouseEvent) => {
      if (e.clientY <= 16) setIsHeaderHidden(false);
    };
    window.addEventListener('mousemove', handleTopHover);
    return () => window.removeEventListener('mousemove', handleTopHover);
  }, [isHeaderHidden]);

  const handleViewportScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    const scrollTop = e.currentTarget.scrollTop;
    const delta = scrollTop - lastScrollTopRef.current;
    if (scrollTop <= 32) {
      setIsHeaderHidden(false);
    } else if (delta > 6 && scrollTop > 56) {
      setIsHeaderHidden(true);
    } else if (delta < -8) {
      setIsHeaderHidden(false);
    }
    lastScrollTopRef.current = scrollTop;
  }, []);

  const handleAuthenticated = (newToken: string, newStaff: CommissionStaff) => {
    setNotifications([]);
    setIsJuriOpen(false);
    setCurrentTab('overview');
    setToken(newToken);
    setStaff(newStaff);
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
      localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(newStaff));
    } catch {}
    showToast(`Signed in as ${newStaff.name} (${newStaff.role})`);
  };

  const handleToggleNotificationRead = async (notifId: string) => {
    if (!token) return;
    const target = notifications.find((n) => n.id === notifId);
    const nextRead = target ? !target.read : true;
    setNotifications((prev) => prev.map((n) => (n.id === notifId ? { ...n, read: nextRead } : n)));
    try {
      await markCommissionNotificationReadApi(token, notifId, nextRead);
    } catch {}
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!token) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await markAllCommissionNotificationsReadApi(token);
    } catch {}
  };

  const handleDeleteNotification = async (notifId: string) => {
    if (!token) return;
    setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    try {
      await deleteCommissionNotificationApi(token, notifId);
    } catch {}
  };

  const handleClearNotifications = async () => {
    if (!token) return;
    setNotifications([]);
    try {
      await clearCommissionNotificationsApi(token);
    } catch {}
  };

  const handleCaseUpdated = (updated: ComplaintCase, summaryToast: string) => {
    setComplaints((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setSelectedCase(updated);
    showToast(summaryToast);
    syncCommissionData();
  };

  const handleAdvocateSaved = (savedAdv: AdvocateRecord, isNew: boolean) => {
    setAdvocates((prev) =>
      isNew ? [savedAdv, ...prev] : prev.map((a) => (a.id === savedAdv.id ? savedAdv : a))
    );
    showToast(
      isNew
        ? `Advocate ${savedAdv.name} added to LSK/ACC Registry.`
        : `Updated standing for ${savedAdv.name} (${savedAdv.practisingStatus}).`
    );
    syncCommissionData();
  };

  const activeQueueCount = complaints.length;
  const adrCount = complaints.filter(
    (c) => c.adrEligible || c.adrStatus === 'In ADR Mediation' || c.adrStatus === 'ADR Settlement Reached'
  ).length;

  if (!token || !staff) {
    return (
      <>
        <AppBackground />
        <div className="nebula-glow nebula-top-right"></div>
        <div className="nebula-glow nebula-bottom-left"></div>
        <CommissionLogin onAuthenticated={handleAuthenticated} />
      </>
    );
  }

  return (
    <>
      <AppBackground />
      <div className="nebula-glow nebula-top-right"></div>
      <div className="nebula-glow nebula-bottom-left"></div>

      <div className="app-layout">
        <div className="main-wrapper">
          <div
            ref={topChromeRef}
            className={`acc-top-chrome ${isHeaderHidden ? 'collapsed' : ''}`}
          >
            <div className="acc-utility-bar">
              <div className="acc-utility-group">
                <span className="acc-utility-item">
                  <i className="fa-solid fa-building-columns"></i>
                  <span>ACC State Counsel & Commissioners Console</span>
                </span>
                <a href="mailto:acc@ag.go.ke" className="acc-utility-item">
                  <i className="fa-solid fa-envelope-open-text"></i>
                  <span>{staff.email}</span>
                </a>
              </div>

              <div className="acc-utility-group acc-utility-hide-mobile">
                <span className="acc-utility-item">
                  <i className="fa-regular fa-clock"></i>
                  <span>Mon to Fri 8:00-5:00</span>
                </span>
                <span className="acc-utility-item">
                  <i className="fa-solid fa-location-dot"></i>
                  <span>Coop Bank Hse, 20th Floor</span>
                </span>
              </div>
            </div>

            <CommissionHeader
              currentTab={currentTab}
              activeQueueCount={activeQueueCount}
              adrCount={adrCount}
              staff={staff}
              complaints={complaints}
              notifications={notifications}
              onOpenCase={(c) => setSelectedCase(c)}
              onToggleNotificationRead={handleToggleNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onDeleteNotification={handleDeleteNotification}
              onClearNotifications={handleClearNotifications}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              onNavigateTab={(tab) => {
                setCurrentTab(tab);
                setIsHeaderHidden(false);
                if (viewportRef.current) viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenVoiceAgent={() => {
                setJuriMode('voice');
                setIsJuriOpen(true);
              }}
              onLogout={handleLogout}
            />
          </div>

          <main
            ref={viewportRef}
            onScroll={handleViewportScroll}
            className="content-viewport"
            style={{ paddingTop: `${chromeHeight + 28}px` }}
          >
            {currentTab === 'overview' && (
              <OverviewPage
                staff={staff}
                complaints={complaints}
                analytics={analytics}
                onSelectCase={(c) => setSelectedCase(c)}
                onNavigateTab={setCurrentTab}
              />
            )}

            {currentTab === 'cases' && (
              <CasesDocketPage
                complaints={complaints}
                token={token}
                onSelectCase={(c) => setSelectedCase(c)}
                onIntakeRegistered={(newCase) => {
                  setComplaints((prev) => [newCase, ...prev]);
                  showToast(`Registered ${newCase.intakeChannel || 'Walk-In'} complaint ${newCase.id}.`);
                  syncCommissionData();
                }}
              />
            )}

            {currentTab === 'adr' && (
              <AdrDeskPage
                complaints={complaints}
                token={token}
                staff={staff}
                onSelectCase={(c) => setSelectedCase(c)}
                onCaseUpdated={handleCaseUpdated}
              />
            )}

            {currentTab === 'reports' && (
              <ReportsAnalyticsPage
                complaints={complaints}
                theme={theme}
                onSelectCase={(c) => setSelectedCase(c)}
              />
            )}

            {currentTab === 'certificates' && staffHasPermission(staff, 'advocates') && (
              <GoodStandingPage
                token={token}
                staff={staff}
                onNotify={showToast}
              />
            )}

            {currentTab === 'advocates' && (
              <AdvocateRegistryAdminPage
                advocates={advocates}
                token={token}
                staff={staff}
                onAdvocateSaved={handleAdvocateSaved}
              />
            )}

            {currentTab === 'audit' && staffHasPermission(staff, 'audit') && (
              <AuditLogsPage logs={analytics?.auditLogs || []} />
            )}

            {currentTab === 'team' && staffHasPermission(staff, 'team') && (
              <TeamRolesPage
                token={token}
                currentStaff={staff}
                onNotify={showToast}
              />
            )}
          </main>
        </div>
      </div>

      <CommissionCaseModal
        complaint={selectedCase}
        token={token}
        staff={staff}
        onClose={() => setSelectedCase(null)}
        onCaseUpdated={handleCaseUpdated}
        onAskJuriForCase={(prompt) => {
          setPendingJuriPrompt(prompt);
          setJuriMode('chat');
          setIsJuriOpen(true);
        }}
      />

      {staffHasPermission(staff, 'juri_counsel') && (
        <CommissionJuriAssistant
          key={staff.id}
          staffId={staff.id}
          isOpen={isJuriOpen}
          mode={juriMode}
          pendingPrompt={pendingJuriPrompt}
          onConsumePendingPrompt={() => setPendingJuriPrompt(null)}
          onModeChange={setJuriMode}
          onToggleOpen={setIsJuriOpen}
        />
      )}

      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '24px',
            zIndex: 2500,
            padding: '12px 18px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #5c3a28 0%, #94510d 100%)',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.84rem',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.35)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            maxWidth: '420px'
          }}
        >
          <i className="fa-solid fa-circle-check"></i>
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
};
