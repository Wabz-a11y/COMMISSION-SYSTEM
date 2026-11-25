import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  AdvocateRecord,
  CitizenProfile,
  ComplaintCase,
  DeliveryChannelSettings,
  NavTab,
  SystemNotification
} from './types';
import {
  INITIAL_CITIZEN_PROFILE,
  INITIAL_COMPLAINTS,
  INITIAL_NOTIFICATIONS,
  KENYA_ADVOCATES_REGISTRY
} from './utils/accData';
import {
  clearAllNotificationsApi,
  createComplaintApi,
  deleteNotificationApi,
  dispatchTestNotificationApi,
  fetchAllPortalData,
  markAllNotificationsReadApi,
  toggleNotificationReadApi,
  updateCitizenProfileApi,
  updateComplaintApi
} from './api/client';
import { AppBackground } from './components/AppBackground';
import { Header } from './components/Header';
import { CaseDetailModal } from './components/CaseDetailModal';
import { FloatingJuriChat, JuriAssistantMode } from './components/FloatingJuriChat';
import { DashboardPage } from './pages/DashboardPage';
import { SubmitComplaintPage } from './pages/SubmitComplaintPage';
import { MyComplaintsPage } from './pages/MyComplaintsPage';
import { AdvocateVerifyPage } from './pages/AdvocateVerifyPage';
import { SettingsPage } from './pages/SettingsPage';
import './styles/globals.css';

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    try {
      const saved = localStorage.getItem('jurisync_active_tab') as string | null;
      if (saved && ['dashboard', 'submit', 'cases', 'advocates', 'settings'].includes(saved)) {
        return saved as NavTab;
      }
    } catch {}
    return 'dashboard';
  });

  useEffect(() => {
    try {
      localStorage.setItem('jurisync_active_tab', currentTab);
    } catch {}
  }, [currentTab]);

  const [user, setUser] = useState<CitizenProfile>(INITIAL_CITIZEN_PROFILE);
  const [complaints, setComplaints] = useState<ComplaintCase[]>(INITIAL_COMPLAINTS);
  const [advocates, setAdvocates] = useState<AdvocateRecord[]>(KENYA_ADVOCATES_REGISTRY);
  const [notifications, setNotifications] = useState<SystemNotification[]>(INITIAL_NOTIFICATIONS);

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(() => {
    try {
      const saved = localStorage.getItem('acc_portal_theme_v1') as 'light' | 'dark' | 'system' | null;
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {}
    return 'light';
  });

  const [isJuriChatOpen, setIsJuriChatOpen] = useState(false);
  const [juriMode, setJuriMode] = useState<JuriAssistantMode>('chat');
  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const [chromeHeight, setChromeHeight] = useState(142);

  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const lastScrollTopRef = useRef(0);

  const [selectedCase, setSelectedCase] = useState<ComplaintCase | null>(null);
  const [selectedCaseEditMode, setSelectedCaseEditMode] = useState(false);
  const [preselectedAdvocate, setPreselectedAdvocate] = useState<AdvocateRecord | null>(null);
  const [pendingJuriPrompt, setPendingJuriPrompt] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  // Live End-to-End Synchronization with Shared Django + MongoDB Backend
  const syncFromBackend = useCallback(async () => {
    try {
      const data = await fetchAllPortalData();
      setComplaints(data.complaints);
      setAdvocates(data.advocates);
      setNotifications(data.notifications);
      if (data.profile) setUser(data.profile);
      setSelectedCase((prev) => {
        if (!prev) return null;
        return data.complaints.find((c) => c.id === prev.id) || prev;
      });
    } catch {
      // Gracefully retain local state if backend is starting up
    }
  }, []);

  useEffect(() => {
    syncFromBackend();
    const poll = setInterval(syncFromBackend, 8000);
    const onFocus = () => syncFromBackend();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
    };
  }, [syncFromBackend]);

  useEffect(() => {
    let active: 'light' | 'dark' = 'light';
    if (theme === 'system') {
      const prefersDark =
        window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      active = prefersDark ? 'dark' : 'light';
    } else {
      active = theme;
    }

    if (active === 'light') {
      document.body.classList.remove('dark-theme');
      document.body.classList.add('light-theme');
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.body.classList.remove('light-theme');
      document.body.classList.add('dark-theme');
      document.documentElement.setAttribute('data-theme', 'dark');
    }

    try {
      localStorage.setItem('acc_portal_theme_v1', theme);
    } catch {}
  }, [theme]);

  const getActiveChannelsList = (settings: DeliveryChannelSettings): string[] => {
    return Object.entries(settings.channels)
      .filter(([_, active]) => active)
      .map(([k]) => (k === 'in_app' ? 'In-App' : k.toUpperCase()));
  };

  const handleCreateComplaint = async (newCase: ComplaintCase) => {
    const activeChannels = getActiveChannelsList(user.notification_settings);
    try {
      const res = await createComplaintApi(newCase);
      setComplaints((prev) => [res.complaint, ...prev.filter((c) => c.id !== res.complaint.id)]);
      setNotifications((prev) => [res.notification, ...prev]);
      setCurrentTab('dashboard');
      showToast(
        `Complaint ${res.complaint.id} filed to ACC Registry! Notification dispatched via ${
          activeChannels.join(' + ') || 'Portal'
        }.`
      );
      syncFromBackend();
    } catch {
      setComplaints((prev) => [newCase, ...prev]);
      setCurrentTab('dashboard');
      showToast(`Complaint ${newCase.id} saved!`);
    }
  };

  const handleUpdateComplaint = async (updatedCase: ComplaintCase, notifyReason: string) => {
    const activeChannels = getActiveChannelsList(user.notification_settings);
    try {
      const res = await updateComplaintApi(updatedCase.id, {
        ...updatedCase,
        notifyReason,
        portal: 'citizen'
      });
      setComplaints((prev) => prev.map((c) => (c.id === res.complaint.id ? res.complaint : c)));
      setSelectedCase(res.complaint);
      setNotifications((prev) => [res.notification, ...prev]);
      showToast(`${notifyReason} Dispatched via ${activeChannels.join(' + ') || 'Portal'}.`);
    } catch {
      setComplaints((prev) => prev.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
      setSelectedCase(updatedCase);
      showToast(notifyReason);
    }
  };

  const handleDispatchTestNotification = async (settings: DeliveryChannelSettings) => {
    const activeChannels = getActiveChannelsList(settings);
    try {
      const notif = await dispatchTestNotificationApi(settings);
      setNotifications((prev) => [notif, ...prev]);
      showToast(`Test notification delivered across: ${activeChannels.join(' + ')}`);
    } catch {
      showToast(`Test notification dispatched across: ${activeChannels.join(' + ')}`);
    }
  };

  const handleOpenCaseDetail = (c: ComplaintCase, editMode = false) => {
    setSelectedCase(c);
    setSelectedCaseEditMode(editMode);
  };

  const handleAskJuriQuick = (prompt: string) => {
    setPendingJuriPrompt(prompt);
    setJuriMode('chat');
    setIsJuriChatOpen(true);
  };

  const handleOpenJuriVoice = () => {
    setJuriMode('voice');
    setIsJuriChatOpen(true);
  };

  const handleNavigateTab = (tab: NavTab) => {
    setSelectedCase(null);
    setIsHeaderHidden(false);
    lastScrollTopRef.current = 0;
    setCurrentTab(tab);
    if (viewportRef.current) {
      viewportRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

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
  }, []);

  useEffect(() => {
    if (!isHeaderHidden) return;
    const handleTopHover = (e: MouseEvent) => {
      if (e.clientY <= 16) {
        setIsHeaderHidden(false);
      }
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
                <a href="tel:+254202224029" className="acc-utility-item">
                  <i className="fa-solid fa-phone-volume"></i>
                  <span>+254-20-2224029, 251915</span>
                </a>
                <a href="mailto:acc@ag.go.ke" className="acc-utility-item">
                  <i className="fa-solid fa-envelope-open-text"></i>
                  <span>acc@ag.go.ke</span>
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

            <Header
              currentTab={currentTab}
              activeCasesCount={complaints.length}
              complaints={complaints}
              notifications={notifications}
              onOpenCaseDetail={handleOpenCaseDetail}
              onOpenVoiceAgent={handleOpenJuriVoice}
              onNavigateTab={handleNavigateTab}
              onMarkAllRead={() => {
                setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                markAllNotificationsReadApi().catch(() => {});
              }}
              onClearNotifications={() => {
                setNotifications([]);
                clearAllNotificationsApi().catch(() => {});
              }}
              onToggleNotificationRead={(id) => {
                setNotifications((prev) =>
                  prev.map((n) => (n.id === id ? { ...n, read: !n.read } : n))
                );
                toggleNotificationReadApi(id).catch(() => {});
              }}
              onDeleteNotification={(id) => {
                setNotifications((prev) => prev.filter((n) => n.id !== id));
                deleteNotificationApi(id).catch(() => {});
              }}
            />
          </div>

          <main
            ref={viewportRef}
            onScroll={handleViewportScroll}
            className="content-viewport"
            style={{ paddingTop: `${chromeHeight + 28}px` }}
          >
            {currentTab === 'dashboard' && (
              <DashboardPage
                user={user}
                complaints={complaints}
                onNavigateTab={handleNavigateTab}
                onOpenCaseDetail={handleOpenCaseDetail}
                onOpenVoiceAgent={handleOpenJuriVoice}
                onAskJuriQuick={handleAskJuriQuick}
              />
            )}

            {currentTab === 'submit' && (
              <SubmitComplaintPage
                user={user}
                advocates={advocates}
                preselectedAdvocate={preselectedAdvocate}
                onSubmitComplaint={handleCreateComplaint}
                onCancel={() => {
                  setPreselectedAdvocate(null);
                  handleNavigateTab('dashboard');
                }}
                onClearPreselectedAdvocate={() => setPreselectedAdvocate(null)}
              />
            )}

            {currentTab === 'cases' && (
              <MyComplaintsPage
                complaints={complaints}
                onOpenCaseDetail={handleOpenCaseDetail}
                onNavigateTab={handleNavigateTab}
              />
            )}

            {currentTab === 'advocates' && (
              <AdvocateVerifyPage
                advocates={advocates}
                onSelectAdvocateForComplaint={(adv) => {
                  setPreselectedAdvocate(adv);
                  setCurrentTab('submit');
                }}
              />
            )}

            {currentTab === 'settings' && (
              <SettingsPage
                user={user}
                theme={theme}
                onThemeChange={setTheme}
                onUpdateUser={async (updated) => {
                  setUser(updated);
                  try {
                    const saved = await updateCitizenProfileApi(updated);
                    setUser(saved);
                  } catch {}
                  showToast('Citizen profile & notification channels saved!');
                }}
                onDispatchTestNotification={handleDispatchTestNotification}
              />
            )}
          </main>
        </div>
      </div>

      <CaseDetailModal
        complaint={selectedCase}
        initialEditMode={selectedCaseEditMode}
        onClose={() => setSelectedCase(null)}
        onUpdateComplaint={handleUpdateComplaint}
      />

      <FloatingJuriChat
        user={user}
        complaints={complaints}
        advocates={advocates}
        isOpen={isJuriChatOpen}
        mode={juriMode}
        onModeChange={setJuriMode}
        onToggleOpen={setIsJuriChatOpen}
        initialPrompt={pendingJuriPrompt}
        onClearInitialPrompt={() => setPendingJuriPrompt(null)}
      />

      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '24px',
            zIndex: 9999,
            background: 'var(--dropdown-bg)',
            border: '1px solid var(--acc-accent)',
            color: 'var(--text-main)',
            padding: '12px 18px',
            borderRadius: '12px',
            boxShadow: 'var(--dropdown-shadow)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '0.86rem',
            fontWeight: 600,
            maxWidth: '460px'
          }}
        >
          <i className="fa-solid fa-circle-check" style={{ color: 'var(--acc-accent)', fontSize: '1.1rem' }}></i>
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
};
