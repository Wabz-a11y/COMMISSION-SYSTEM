import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  AdvocateRecord,
  CitizenProfile,
  ComplaintCase,
  ComplaintDraft,
  DeliveryChannelSettings,
  NavTab,
  SystemNotification
} from './types';
import { INITIAL_CITIZEN_PROFILE } from './utils/accData';
import { LANGUAGE_STORAGE_KEY, PortalLanguage, tr } from './utils/i18n';
import {
  AuthCitizenUser,
  CITIZEN_TOKEN_STORAGE_KEY,
  CITIZEN_USER_STORAGE_KEY,
  citizenMeApi,
  citizenResendOtpApi,
  clearAllNotificationsApi,
  createComplaintApi,
  deleteNotificationApi,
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
import { ProfilePage } from './pages/ProfilePage';
import { HomePage, PublicAuthView } from './pages/HomePage';
import {
  AboutAccPage,
  ContactUsPage,
  FaqsPage,
  MandateLimitsPage,
  ServiceCharterPage
} from './pages/PublicInfoPages';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { VerifyAccountPage, VerifyAccountParams } from './pages/VerifyAccountPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import './styles/globals.css';

function resolveInitialPublicRoute(): {
  view: PublicAuthView;
  resetToken: string;
  resetEmail: string;
  emailVerifyToken: string;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const qView = (params.get('view') || '').toLowerCase();
    const path = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
    const token = params.get('token') || '';
    const emailToken = params.get('emailToken') || '';
    const email = params.get('email') || '';

    if (qView === 'verify-account' || path === '/verify-account' || emailToken) {
      return { view: 'verify-account', resetToken: '', resetEmail: email, emailVerifyToken: emailToken };
    }
    if (qView === 'reset-password' || path === '/reset-password') {
      return { view: 'reset-password', resetToken: token, resetEmail: email, emailVerifyToken: '' };
    }
    if (qView === 'forgot-password' || path === '/forgot-password') {
      return { view: 'forgot-password', resetToken: '', resetEmail: '', emailVerifyToken: '' };
    }
    if (qView === 'register' || path === '/register') {
      return { view: 'register', resetToken: '', resetEmail: '', emailVerifyToken: '' };
    }
    if (qView === 'login' || path === '/login') {
      return { view: 'login', resetToken: '', resetEmail: '', emailVerifyToken: '' };
    }
    const infoViews: PublicAuthView[] = ['about', 'service-charter', 'mandate', 'faqs', 'contact'];
    const infoMatch = infoViews.find((v) => qView === v || path === `/${v}`);
    if (infoMatch) {
      return { view: infoMatch, resetToken: '', resetEmail: '', emailVerifyToken: '' };
    }
  } catch {}
  return { view: 'home', resetToken: '', resetEmail: '', emailVerifyToken: '' };
}

export const App: React.FC = () => {
  const initialRoute = resolveInitialPublicRoute();

  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      if (initialRoute.view === 'verify-account' && initialRoute.emailVerifyToken) {
        return null;
      }
      return localStorage.getItem(CITIZEN_TOKEN_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [publicView, setPublicView] = useState<PublicAuthView>(initialRoute.view);
  const [resetParams, setResetParams] = useState<{ token: string; email: string }>({
    token: initialRoute.resetToken,
    email: initialRoute.resetEmail
  });
  const [verifyParams, setVerifyParams] = useState<VerifyAccountParams>({
    email: initialRoute.resetEmail,
    emailToken: initialRoute.emailVerifyToken
  });

  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    try {
      const saved = localStorage.getItem('jurisync_active_tab') as string | null;
      if (saved && ['dashboard', 'submit', 'cases', 'advocates', 'profile'].includes(saved)) {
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

  const [user, setUser] = useState<CitizenProfile>(() => {
    try {
      const savedLang = localStorage.getItem(LANGUAGE_STORAGE_KEY) as PortalLanguage | null;
      if (savedLang === 'English' || savedLang === 'Kiswahili' || savedLang === 'Bilingual (EN + SW)') {
        return {
          ...INITIAL_CITIZEN_PROFILE,
          notification_settings: {
            ...INITIAL_CITIZEN_PROFILE.notification_settings,
            language: savedLang
          }
        };
      }
    } catch {}
    return INITIAL_CITIZEN_PROFILE;
  });
  const [complaints, setComplaints] = useState<ComplaintCase[]>([]);
  const [advocates, setAdvocates] = useState<AdvocateRecord[]>([]);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('acc_portal_theme_v1');
      if (saved === 'light' || saved === 'dark') return saved;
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
  const [drafts, setDrafts] = useState<ComplaintDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [submitFormKey, setSubmitFormKey] = useState<number>(1);
  const [pendingJuriPrompt, setPendingJuriPrompt] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Load drafts strictly scoped to the currently authenticated user_id
  useEffect(() => {
    if (!authToken || !user.user_id || user.user_id === 'dejury_portal_guest') {
      setDrafts([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`acc_complaint_drafts_v1_${user.user_id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setDrafts(Array.isArray(parsed) ? parsed : []);
      } else {
        setDrafts([]);
      }
    } catch {
      setDrafts([]);
    }
  }, [authToken, user.user_id]);

  useEffect(() => {
    if (!authToken || !user.user_id || user.user_id === 'dejury_portal_guest') return;
    try {
      localStorage.setItem(`acc_complaint_drafts_v1_${user.user_id}`, JSON.stringify(drafts));
    } catch {}
  }, [authToken, user.user_id, drafts]);

  const handleSaveDraft = useCallback((draft: ComplaintDraft) => {
    setDrafts((prev) => {
      const others = prev.filter((d) => d.id !== draft.id);
      return [draft, ...others];
    });
    setActiveDraftId(draft.id);
  }, []);

  const handleDeleteDraft = useCallback((draftId: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== draftId));
    setActiveDraftId((curr) => (curr === draftId ? null : curr));
  }, []);

  const handleResumeDraft = (draft: ComplaintDraft) => {
    setActiveDraftId(draft.id);
    setSubmitFormKey((k) => k + 1);
    handleNavigateTab('submit');
  };

  const handleStartNewComplaint = () => {
    setActiveDraftId(null);
    setPreselectedAdvocate(null);
    setSubmitFormKey((k) => k + 1);
    handleNavigateTab('submit');
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4500);
  };

  const handleNavigatePublic = useCallback(
    (view: PublicAuthView, params?: { token?: string; email?: string }) => {
      setPublicView(view);
      if (view === 'reset-password') {
        setResetParams({ token: params?.token || '', email: params?.email || '' });
      }
      try {
        const nextUrl = view === 'home' ? '/' : `/?view=${view}`;
        window.history.replaceState(null, '', nextUrl);
      } catch {}
    },
    []
  );

  const handleRequireVerification = useCallback((params: VerifyAccountParams) => {
    setVerifyParams(params);
    setPublicView('verify-account');
    try {
      window.history.replaceState(null, '', '/?view=verify-account');
    } catch {}
  }, []);

  const handleCitizenAuthenticated = useCallback(
    (token: string, authedUser: AuthCitizenUser, profile: CitizenProfile) => {
      // Clear any previous session data immediately before hydrating the new user
      setComplaints([]);
      setNotifications([]);
      setSelectedCase(null);
      setActiveDraftId(null);
      setPreselectedAdvocate(null);
      setSubmitFormKey((k) => k + 1);

      try {
        localStorage.setItem(CITIZEN_TOKEN_STORAGE_KEY, token);
        localStorage.setItem(CITIZEN_USER_STORAGE_KEY, JSON.stringify(authedUser));
        window.history.replaceState(null, '', '/');
      } catch {}

      setAuthToken(token);
      setUser({
        ...INITIAL_CITIZEN_PROFILE,
        ...profile,
        user_id: authedUser.user_id,
        name: authedUser.name || profile.name,
        email: authedUser.email || profile.email,
        phone: authedUser.phone || profile.phone,
        county: authedUser.county || profile.county,
        notification_settings: profile.notification_settings || INITIAL_CITIZEN_PROFILE.notification_settings
      });
      setCurrentTab('dashboard');
      showToast(`Welcome, ${authedUser.name}!`);
    },
    []
  );

  const handleLogout = useCallback(() => {
    setAuthToken(null);
    setComplaints([]);
    setNotifications([]);
    setDrafts([]);
    setSelectedCase(null);
    setActiveDraftId(null);
    setPreselectedAdvocate(null);
    setIsJuriChatOpen(false);
    setUser(INITIAL_CITIZEN_PROFILE);
    setPublicView('home');
    try {
      localStorage.removeItem(CITIZEN_TOKEN_STORAGE_KEY);
      localStorage.removeItem(CITIZEN_USER_STORAGE_KEY);
      window.history.replaceState(null, '', '/');
    } catch {}
    showToast('You have signed out of the ACC Citizen Portal.');
  }, []);

  useEffect(() => {
    if (!authToken) return;
    citizenMeApi(authToken)
      .then((res) => {
        const isEmailOk = Boolean(res.user.emailVerified);
        const isPhoneOk = Boolean(res.user.phoneVerified);

        // Enforce Email link OR Phone OTP verification even for already logged-in sessions
        if (!isEmailOk && !isPhoneOk) {
          setAuthToken(null);
          setComplaints([]);
          setNotifications([]);
          try {
            localStorage.removeItem(CITIZEN_TOKEN_STORAGE_KEY);
          } catch {}
          citizenResendOtpApi(res.user.email, 'both')
            .then((otpRes) => {
              handleRequireVerification({
                email: res.user.email,
                phone: res.user.phone,
                emailVerified: isEmailOk,
                phoneVerified: isPhoneOk,
                devEmailToken: otpRes.devEmailToken,
                devPhoneOtp: otpRes.devPhoneOtp
              });
            })
            .catch(() => {
              handleRequireVerification({
                email: res.user.email,
                phone: res.user.phone,
                emailVerified: isEmailOk,
                phoneVerified: isPhoneOk
              });
            });
          return;
        }

        setUser((prev) => ({
          ...prev,
          ...res.profile,
          user_id: res.user.user_id,
          name: res.user.name || res.profile.name,
          email: res.user.email || res.profile.email,
          phone: res.user.phone || res.profile.phone,
          national_id: res.user.national_id || res.profile.national_id,
          county: res.user.county || res.profile.county,
          notification_settings: res.profile.notification_settings || prev.notification_settings
        }));
      })
      .catch((err) => {
        if (String(err?.message || '').includes('401') || String(err?.message || '').toLowerCase().includes('unauthorized')) {
          handleLogout();
        }
      });
  }, [authToken, handleLogout, handleRequireVerification]);

  // Live End-to-End Synchronization with Shared Django + MongoDB Backend
  const syncFromBackend = useCallback(async () => {
    if (!authToken) return;
    try {
      const data = await fetchAllPortalData();
      setComplaints(data.complaints);
      setAdvocates(data.advocates);
      setNotifications(data.notifications);
      if (data.profile) {
        let savedLang: PortalLanguage | null = null;
        try {
          const rawLang = localStorage.getItem(LANGUAGE_STORAGE_KEY);
          if (rawLang === 'English' || rawLang === 'Kiswahili' || rawLang === 'Bilingual (EN + SW)') {
            savedLang = rawLang;
          }
        } catch {}
        setUser(
          savedLang
            ? {
                ...data.profile,
                notification_settings: {
                  ...data.profile.notification_settings,
                  language: savedLang
                }
              }
            : data.profile
        );
      }
      setSelectedCase((prev) => {
        if (!prev) return null;
        return data.complaints.find((c) => c.id === prev.id) || prev;
      });
    } catch {
      // Gracefully retain local state if backend is starting up
    }
  }, [authToken]);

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
      localStorage.setItem('acc_portal_theme_v1', theme);
    } catch {}
  }, [theme]);

  const handleLanguageChange = async (language: DeliveryChannelSettings['language']) => {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
      document.documentElement.lang = language === 'Kiswahili' ? 'sw' : 'en';
    } catch {}
    const updatedUser: CitizenProfile = {
      ...user,
      notification_settings: {
        ...user.notification_settings,
        language
      }
    };
    setUser(updatedUser);
    try {
      await updateCitizenProfileApi(updatedUser);
    } catch {}
    showToast(
      tr(
        language,
        `Portal language set to ${language}.`,
        `Lugha ya mfumo imewekwa kuwa ${language}.`
      )
    );
  };

  const handleCreateComplaint = async (newCase: ComplaintCase): Promise<ComplaintCase> => {
    const updatedProfile: CitizenProfile = {
      ...user,
      name: newCase.complainantName || user.name,
      national_id: newCase.complainantIdNumber || user.national_id,
      email: newCase.complainantEmail || user.email,
      phone: newCase.complainantPhone || user.phone,
      county: newCase.complainantCounty || user.county,
      notification_settings: {
        ...user.notification_settings,
        enabled: true,
        phone_number: newCase.complainantPhone || user.notification_settings.phone_number,
        custom_email: newCase.complainantEmail || user.notification_settings.custom_email,
        channels: {
          ...user.notification_settings.channels,
          in_app: true,
          sms: Boolean((newCase.complainantPhone || user.phone).trim()),
          email: Boolean((newCase.complainantEmail || user.email).trim())
        }
      }
    };
    setUser(updatedProfile);
    updateCitizenProfileApi(updatedProfile).catch(() => {});

    try {
      const res = await createComplaintApi(newCase);
      setComplaints((prev) => [res.complaint, ...prev.filter((c) => c.id !== res.complaint.id)]);
      setNotifications((prev) => [res.notification, ...prev]);
      showToast(
        `Complaint ${res.complaint.id} submitted! You will be notified of the progress.`
      );
      syncFromBackend();
      return res.complaint;
    } catch {
      setComplaints((prev) => [newCase, ...prev]);
      showToast(`Complaint ${newCase.id} submitted! You will be notified of the progress.`);
      return newCase;
    }
  };

  const handleUpdateComplaint = async (updatedCase: ComplaintCase, notifyReason: string) => {
    try {
      const res = await updateComplaintApi(updatedCase.id, {
        ...updatedCase,
        notifyReason,
        portal: 'citizen'
      });
      setComplaints((prev) => prev.map((c) => (c.id === res.complaint.id ? res.complaint : c)));
      setSelectedCase(res.complaint);
      setNotifications((prev) => [res.notification, ...prev]);
      showToast(`${notifyReason} You will be notified of the progress.`);
    } catch {
      setComplaints((prev) => prev.map((c) => (c.id === updatedCase.id ? updatedCase : c)));
      setSelectedCase(updatedCase);
      showToast(notifyReason);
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
  }, [authToken]);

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

  if (!authToken) {
    return (
      <>
        <AppBackground />
        <div className="nebula-glow nebula-top-right"></div>
        <div className="nebula-glow nebula-bottom-left"></div>

        {publicView === 'home' && (
          <HomePage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'about' && (
          <AboutAccPage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'service-charter' && (
          <ServiceCharterPage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'mandate' && (
          <MandateLimitsPage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'faqs' && (
          <FaqsPage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'contact' && (
          <ContactUsPage
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'login' && (
          <LoginPage
            onAuthenticated={handleCitizenAuthenticated}
            onRequireVerification={handleRequireVerification}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'register' && (
          <RegisterPage
            onAuthenticated={handleCitizenAuthenticated}
            onRequireVerification={handleRequireVerification}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'verify-account' && (
          <VerifyAccountPage
            params={verifyParams}
            onAuthenticated={handleCitizenAuthenticated}
            onNavigate={handleNavigatePublic}
          />
        )}

        {publicView === 'forgot-password' && (
          <ForgotPasswordPage onNavigate={handleNavigatePublic} />
        )}

        {publicView === 'reset-password' && (
          <ResetPasswordPage
            token={resetParams.token}
            email={resetParams.email}
            onNavigate={handleNavigatePublic}
          />
        )}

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
            <Header
              currentTab={currentTab}
              activeCasesCount={complaints.length + drafts.length}
              complaints={complaints}
              notifications={notifications}
              theme={theme}
              language={user.notification_settings.language}
              userName={user.name}
              onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              onLanguageChange={handleLanguageChange}
              onOpenCaseDetail={handleOpenCaseDetail}
              onOpenVoiceAgent={handleOpenJuriVoice}
              onNavigateTab={handleNavigateTab}
              onLogout={handleLogout}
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
                draftsCount={drafts.length}
                onNavigateTab={handleNavigateTab}
                onOpenCaseDetail={handleOpenCaseDetail}
                onOpenVoiceAgent={handleOpenJuriVoice}
                onAskJuriQuick={handleAskJuriQuick}
              />
            )}

            {currentTab === 'submit' && (
              <SubmitComplaintPage
                key={submitFormKey}
                user={user}
                advocates={advocates}
                preselectedAdvocate={preselectedAdvocate}
                activeDraft={drafts.find((d) => d.id === activeDraftId) || null}
                onSaveDraft={handleSaveDraft}
                onDraftSubmitted={handleDeleteDraft}
                onSubmitComplaint={handleCreateComplaint}
                onGoToCases={() => {
                  setPreselectedAdvocate(null);
                  handleNavigateTab('cases');
                }}
                onOpenAdvocateVerify={() => handleNavigateTab('advocates')}
                onCancel={() => {
                  setPreselectedAdvocate(null);
                  handleNavigateTab('dashboard');
                }}
                onClearPreselectedAdvocate={() => setPreselectedAdvocate(null)}
              />
            )}

            {currentTab === 'cases' && (
              <MyComplaintsPage
                language={user.notification_settings.language}
                complaints={complaints}
                drafts={drafts}
                onOpenCaseDetail={handleOpenCaseDetail}
                onStartNewComplaint={handleStartNewComplaint}
                onResumeDraft={handleResumeDraft}
                onDeleteDraft={handleDeleteDraft}
              />
            )}

            {currentTab === 'advocates' && (
              <AdvocateVerifyPage
                language={user.notification_settings.language}
                advocates={advocates}
                onRefreshRegistry={syncFromBackend}
                onSelectAdvocateForComplaint={(adv) => {
                  setActiveDraftId(null);
                  setPreselectedAdvocate(adv);
                  setSubmitFormKey((k) => k + 1);
                  handleNavigateTab('submit');
                }}
              />
            )}

            {currentTab === 'profile' && (
              <ProfilePage
                user={user}
                onSaveProfile={async (updated) => {
                  const saved = await updateCitizenProfileApi(updated);
                  setUser(saved);
                  showToast('Your ACC Citizen Profile has been updated.');
                }}
              />
            )}
          </main>
        </div>
      </div>

      <CaseDetailModal
        language={user.notification_settings.language}
        complaint={selectedCase}
        initialEditMode={selectedCaseEditMode}
        onClose={() => setSelectedCase(null)}
        onUpdateComplaint={handleUpdateComplaint}
        onCaseAbandoned={(abandoned) => {
          setComplaints((prev) => prev.map((c) => (c.id === abandoned.id ? abandoned : c)));
          setSelectedCase(abandoned);
          showToast(`Complaint ${abandoned.id} has been abandoned and the Commission has been notified.`);
          syncFromBackend();
        }}
      />

      <FloatingJuriChat
        user={user}
        complaints={complaints}
        advocates={advocates}
        isOpen={isJuriChatOpen}
        mode={juriMode}
        onModeChange={setJuriMode}
        onToggleOpen={setIsJuriChatOpen}
        onNavigateTab={handleNavigateTab}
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
