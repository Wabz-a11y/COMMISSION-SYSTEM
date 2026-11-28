import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import {
  AdvocateRecord,
  ChatMessage,
  ChatSession,
  CitizenProfile,
  ComplaintCase,
  NavTab
} from '../types';
import { formatRelativeTime } from '../utils/triageEngine';
import { getLocalizedGreeting, PortalLanguage, tr } from '../utils/i18n';
import { askJuriAgentApi, fetchJuriVoiceSessionApi } from '../api/client';

export type JuriAssistantMode = 'chat' | 'voice';

interface FloatingJuriChatProps {
  user: CitizenProfile;
  complaints: ComplaintCase[];
  advocates: AdvocateRecord[];
  isOpen: boolean;
  mode: JuriAssistantMode;
  onModeChange: (mode: JuriAssistantMode) => void;
  onToggleOpen: (open: boolean) => void;
  onNavigateTab?: (tab: NavTab) => void;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

const createDefaultSession = (): ChatSession => ({
  id: `juri-session-${Date.now()}`,
  title: 'New Juri Information Session',
  timestamp: new Date().toISOString(),
  messages: []
});

const PORTAL_LINK_REGEX =
  /(Submit Complaint|Official ACC Help Form|My Complaints|Verify Advocate|Advocate Verification)/gi;

const resolvePortalTab = (label: string): NavTab | null => {
  const low = label.toLowerCase();
  if (low.includes('submit complaint') || low.includes('help form')) return 'submit';
  if (low.includes('my complaints')) return 'cases';
  if (low.includes('verify advocate') || low.includes('advocate verification')) return 'advocates';
  return null;
};

const renderInlinePortalLinks = (
  segment: string,
  keyPrefix: string,
  onAction?: (tab: NavTab) => void,
  isBold = false
) => {
  if (!onAction) {
    return isBold ? (
      <strong key={keyPrefix} style={{ color: 'var(--acc-brand-heading)', fontWeight: 700 }}>
        {segment}
      </strong>
    ) : (
      segment
    );
  }
  const pieces = segment.split(PORTAL_LINK_REGEX);
  if (pieces.length === 1) {
    return isBold ? (
      <strong key={keyPrefix} style={{ color: 'var(--acc-brand-heading)', fontWeight: 700 }}>
        {segment}
      </strong>
    ) : (
      segment
    );
  }
  return pieces.map((piece, idx) => {
    const targetTab = resolvePortalTab(piece);
    if (targetTab) {
      return (
        <button
          key={`${keyPrefix}-link-${idx}`}
          type="button"
          onClick={() => onAction(targetTab)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            background: 'var(--acc-accent-soft)',
            color: 'var(--acc-accent)',
            border: '1px solid var(--acc-accent-border)',
            borderRadius: '6px',
            padding: '1px 7px',
            margin: '0 2px',
            fontWeight: 700,
            fontSize: '0.82em',
            cursor: 'pointer',
            textDecoration: 'underline',
            textUnderlineOffset: '2px',
            verticalAlign: 'baseline'
          }}
          title={`Go to ${piece}`}
        >
          <span>{piece}</span>
          <i className="fa-solid fa-arrow-up-right-from-square" style={{ fontSize: '0.72em' }}></i>
        </button>
      );
    }
    if (!piece) return null;
    return isBold ? (
      <strong key={`${keyPrefix}-b-${idx}`} style={{ color: 'var(--acc-brand-heading)', fontWeight: 700 }}>
        {piece}
      </strong>
    ) : (
      <React.Fragment key={`${keyPrefix}-t-${idx}`}>{piece}</React.Fragment>
    );
  });
};

const renderFormattedText = (text: string, onPortalNavigate?: (tab: NavTab) => void) => {
  const lines = text.split('\n');
  return lines.map((line, index) => {
    const parts = line.split(/(\*\*.*?\*\*|`.*?`)/g);
    const renderedLine = parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return renderInlinePortalLinks(part.slice(2, -2), `${index}-${i}`, onPortalNavigate, true);
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={i}
            style={{
              fontFamily: 'JetBrains Mono',
              fontSize: '0.76rem',
              background: 'var(--acc-accent-soft)',
              color: 'var(--acc-accent)',
              padding: '1px 5px',
              borderRadius: '4px'
            }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return renderInlinePortalLinks(part, `${index}-${i}`, onPortalNavigate, false);
    });

    if (line.startsWith('### ')) {
      return (
        <h4
          key={index}
          style={{
            fontSize: '0.92rem',
            fontWeight: 800,
            color: 'var(--acc-accent)',
            marginTop: index > 0 ? '0.65rem' : 0,
            marginBottom: '0.35rem',
            fontFamily: 'Plus Jakarta Sans'
          }}
        >
          {line.replace('### ', '')}
        </h4>
      );
    }
    if (line.startsWith('- ') || line.startsWith('• ')) {
      return (
        <div
          key={index}
          style={{
            display: 'flex',
            gap: '7px',
            marginLeft: '0.3rem',
            marginBottom: '0.25rem',
            color: 'var(--text-main)'
          }}
        >
          <span style={{ color: 'var(--acc-accent)' }}>•</span>
          <div>{renderedLine.slice(1)}</div>
        </div>
      );
    }
    if (!line.trim()) {
      return <div key={index} style={{ height: '0.3rem' }} />;
    }
    return (
      <p key={index} style={{ marginBottom: '0.3rem', lineHeight: 1.5, color: 'var(--text-main)' }}>
        {renderedLine}
      </p>
    );
  });
};

const NUM_VOICE_BARS = 15;

/**
 * Embedded ElevenLabs Voice Pane rendered seamlessly inside the unified Juri Modal
 */
const EmbeddedVoicePane: React.FC<{
  visible: boolean;
  language: PortalLanguage;
  onSwitchToChatWithPrompt: (prompt: string) => void;
}> = ({ visible, language, onSwitchToChatWithPrompt }) => {
  const [micError, setMicError] = useState<string | null>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const smoothedHeightsRef = useRef<number[]>(Array(NUM_VOICE_BARS).fill(8));

  const conversation = useConversation({
    onConnect: () => setMicError(null),
    onError: () =>
      setMicError('Could not connect. Please verify microphone permissions and try again.')
  });
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;

  // Real-time 60fps audio-reactive sound-wave loop driven by ElevenLabs output & input frequency data
  useEffect(() => {
    if (!visible) return;
    let rafId: number;

    const animateBars = (now: number) => {
      const conv = conversationRef.current;
      const t = now * 0.001;
      const isConnected = conv.status === 'connected';
      const isSpeaking = conv.isSpeaking;

      let outFreq: Uint8Array | null = null;
      let inFreq: Uint8Array | null = null;
      let outVol = 0;
      let inVol = 0;

      if (isConnected) {
        try {
          outFreq = conv.getOutputByteFrequencyData();
          outVol = conv.getOutputVolume() || 0;
        } catch { }
        try {
          inFreq = conv.getInputByteFrequencyData();
          inVol = conv.getInputVolume() || 0;
        } catch { }
      }

      const activeFreq = isSpeaking ? outFreq : inFreq;
      const maxBin = activeFreq
        ? activeFreq.reduce((acc, v) => (v > acc ? v : acc), 0)
        : 0;
      const activeVol = isSpeaking ? outVol : inVol * 0.75;

      const mid = (NUM_VOICE_BARS - 1) / 2;
      let avgEnergy = 0;

      for (let i = 0; i < NUM_VOICE_BARS; i++) {
        const distFromCenter = Math.abs(i - mid) / mid; // 0 at center, 1 at outer edges
        const centerEnvelope = 1 - distFromCenter * 0.52;

        let targetHeight = 8;

        if (!isConnected) {
          targetHeight = 8;
        } else if (maxBin > 4 && activeFreq && activeFreq.length > 0) {
          // Sample real voice frequency bin mirrored from center outward (human speech formants)
          const binIdx = Math.min(
            activeFreq.length - 1,
            Math.floor(distFromCenter * Math.min(activeFreq.length * 0.65, 32))
          );
          const nextBinIdx = Math.min(activeFreq.length - 1, binIdx + 2);
          const rawVal = (activeFreq[binIdx] * 0.65 + activeFreq[nextBinIdx] * 0.35) / 255;
          const jitter = Math.sin(t * 14 + i * 1.3) * 0.08 + 1;
          const scale = isSpeaking ? 50 : 32;
          targetHeight = Math.max(7, Math.min(54, 7 + rawVal * scale * centerEnvelope * jitter));
          avgEnergy += rawVal;
        } else if (isSpeaking || activeVol > 0.02) {
          // Fallback speech-cadence reactive wave (e.g. when remote WebRTC audio bypasses AnalyserNode)
          const baseAmp = activeVol > 0.02 ? Math.min(1, activeVol * 2.6) : 0.72;
          const syllableEnvelope =
            0.55 +
            0.45 * Math.sin(t * 6.8) * Math.cos(t * 3.1) +
            0.2 * Math.sin(t * 13.5);
          const harmonic =
            Math.abs(Math.sin(t * 10.5 + i * 0.75)) * 0.65 +
            Math.abs(Math.cos(t * 16.2 - i * 1.1)) * 0.35;
          targetHeight = Math.max(
            8,
            Math.min(54, 8 + 44 * baseAmp * syllableEnvelope * harmonic * centerEnvelope)
          );
          avgEnergy += baseAmp * syllableEnvelope * 0.6;
        } else {
          // Connected & listening idle gentle breathing wave
          targetHeight = 7 + Math.sin(t * 3.4 + i * 0.55) * 2.5 * centerEnvelope + 2;
        }

        const prev = smoothedHeightsRef.current[i] ?? 8;
        const smoothing = targetHeight > prev ? 0.42 : 0.24; // fast attack, smooth release
        const nextH = prev + (targetHeight - prev) * smoothing;
        smoothedHeightsRef.current[i] = nextH;

        const el = barRefs.current[i];
        if (el) {
          el.style.height = `${nextH.toFixed(1)}px`;
          el.style.opacity = isConnected
            ? String(Math.min(1, 0.55 + (nextH / 54) * 0.45))
            : '0.45';
        }
      }

      if (orbRef.current) {
        const normEnergy = Math.min(1, avgEnergy / NUM_VOICE_BARS);
        const orbScale = isConnected && (isSpeaking || normEnergy > 0.05)
          ? 1 + normEnergy * 0.14
          : 1;
        orbRef.current.style.transform = `scale(${orbScale.toFixed(3)})`;
      }

      rafId = requestAnimationFrame(animateBars);
    };

    rafId = requestAnimationFrame(animateBars);
    return () => cancelAnimationFrame(rafId);
  }, [visible]);

  const statusLabel =
    conversation.status === 'connected'
      ? conversation.isSpeaking
        ? tr(language, 'Juri Voice is speaking...', 'Sauti ya Juri inazungumza...')
        : tr(language, 'Listening to you...', 'Inakusikiliza...')
      : conversation.status === 'connecting'
        ? tr(language, 'Connecting voice channel...', 'Inaunganisha sauti...')
        : tr(language, 'Ready to Start Voice Session', 'Tayari Kuanza Mazungumzo ya Sauti');

  const startSession = useCallback(async () => {
    setMicError(null);
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      conversation.startSession();
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setMicError(
          'Microphone access denied. Please allow microphone permissions in your browser settings.'
        );
      } else {
        setMicError('Could not start voice session. Please check your microphone and try again.');
      }
    }
  }, [conversation]);

  if (!visible) return null;

  return (
    <div
      style={{
        flex: 1,
        padding: '28px 24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '20px',
        background: 'var(--bg-surface-lowest)',
        overflowY: 'auto'
      }}
    >
      {/* Voice Avatar Orb */}
      <div
        ref={orbRef}
        style={{
          width: '74px',
          height: '74px',
          borderRadius: '22px',
          background:
            conversation.status === 'connected'
              ? 'linear-gradient(135deg, #94510d 0%, #5c3a28 100%)'
              : 'var(--acc-accent-soft)',
          border: '2px solid var(--acc-accent-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          transition: 'transform 0.08s linear, box-shadow 0.2s ease',
          boxShadow:
            conversation.status === 'connected'
              ? '0 0 26px rgba(148, 81, 13, 0.4)'
              : '0 4px 14px rgba(92, 58, 40, 0.1)'
        }}
      >
        <i
          className="fa-solid fa-microphone-lines"
          style={{
            fontSize: '1.8rem',
            color: conversation.status === 'connected' ? '#ffffff' : 'var(--acc-accent)'
          }}
        ></i>
      </div>

      {/* Status Pill */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '6px 16px',
          borderRadius: '999px',
          background: 'var(--subtle-surface)',
          border: '1px solid var(--subtle-border)'
        }}
      >
        <span style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-main)' }}>
          {statusLabel}
        </span>
      </div>

      {/* Live Audio-Reactive Sound Wave Visualizer */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', height: '56px' }}>
        {Array.from({ length: NUM_VOICE_BARS }, (_, idx) => (
          <div
            key={idx}
            ref={(el) => {
              barRefs.current[idx] = el;
            }}
            style={{
              width: '5px',
              height: '8px',
              borderRadius: '999px',
              background:
                conversation.status === 'connected'
                  ? 'linear-gradient(180deg, #f3b562 0%, #94510d 55%, #5c3a28 100%)'
                  : 'var(--glass-border)',
              willChange: 'height, opacity'
            }}
          />
        ))}
      </div>

      {micError && (
        <div
          style={{
            fontSize: '0.8rem',
            color: 'var(--acc-red-text)',
            background: 'var(--acc-red-soft)',
            border: '1px solid var(--acc-red-border)',
            borderRadius: '8px',
            padding: '8px 12px',
            textAlign: 'center',
            maxWidth: '360px'
          }}
        >
          <i className="fa-solid fa-triangle-exclamation" style={{ marginRight: '6px' }}></i>
          {micError}
        </div>
      )}

      {/* Primary Voice Control */}
      {conversation.status !== 'connected' ? (
        <button
          type="button"
          onClick={startSession}
          disabled={conversation.status === 'connecting'}
          className="action-btn-primary"
          style={{
            padding: '12px 26px',
            fontSize: '0.9rem',
            opacity: conversation.status === 'connecting' ? 0.7 : 1
          }}
        >
          <i
            className={`fa-solid ${conversation.status === 'connecting' ? 'fa-circle-notch fa-spin' : 'fa-microphone'
              }`}
          ></i>
          <span>
            {conversation.status === 'connecting'
              ? tr(language, 'Connecting...', 'Inaunganisha...')
              : tr(language, 'Start Voice Session', 'Anza Mazungumzo ya Sauti')}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => conversation.endSession()}
          style={{
            background: 'var(--acc-red-soft)',
            color: 'var(--acc-red-text)',
            border: '1px solid var(--acc-red-border)',
            borderRadius: '10px',
            padding: '11px 24px',
            fontWeight: 700,
            fontSize: '0.88rem',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <i className="fa-solid fa-microphone-slash"></i>
          <span>{tr(language, 'Disconnect Voice', 'Katisha Sauti')}</span>
        </button>
      )}

      <div style={{ textAlign: 'center', maxWidth: '340px' }}>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '10px' }}>
          {tr(
            language,
            'Speak naturally with Juri Voice, or switch to Chat anytime at the top without closing this window.',
            'Zungumza kawaida na Sauti ya Juri, au badili kwenda Mazungumzo wakati wowote hapo juu bila kufunga dirisha hili.'
          )}
        </p>
        <div className="quick-chips" style={{ justifyContent: 'center' }}>
          {[
            tr(language, 'How do I file a complaint?', 'Ninawezaje kuwasilisha malalamiko?'),
            tr(language, 'List all my submitted complaints', 'Orodhesha malalamiko yangu yote yaliyowasilishwa')
          ].map((q) => (
            <button
              key={q}
              type="button"
              className="chip-btn"
              onClick={() => onSwitchToChatWithPrompt(q)}
            >
              {tr(language, 'Ask in Chat:', 'Uliza kwenye Mazungumzo:')} {q}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const getThinkingStages = (prompt: string, language?: PortalLanguage): string[] => {
  const q = (prompt || '').toLowerCase();
  const isSw =
    language === 'Kiswahili' ||
    /\b(habari|jambo|mambo|sasa|malalamiko|wakili|mawakili|kesi|hali|maendeleo|ninawezaje|kuwasilisha|tafadhali|asante)\b/.test(q);
  const needsTools =
    /acc-\d{4}-\d{3,6}/i.test(q) ||
    /\b(progress|status|stage|lsk|advocate|verify|list|docket|submitted|complaints|registry|brief|summary|hali|maendeleo|wakili|orodha|sajili|hakiki)\b/.test(q);
  const isLegal = /\b(law|act|section|adr|file|submit|evidence|affidavit|remedy|fees|sheria|ushahidi|fomu|kuwasilisha)\b/.test(q);

  if (isSw) {
    if (needsTools) {
      return ['Juri anakusanya taarifa...', 'Juri anakagua sajili ya ACC...', 'Juri anaandaa muhtasari...'];
    }
    if (isLegal) {
      return ['Juri anatafakari...', 'Juri anaandaa mwongozo wako...'];
    }
    return ['Juri anafikiria...', 'Juri anaandaa jibu...'];
  }

  if (needsTools) {
    return ['Juri is collecting the information...', 'Juri is reviewing the live registry...', 'Juri is organizing your details...'];
  }
  if (isLegal) {
    return ['Juri is contemplating...', 'Juri is reviewing ACC procedures...', 'Juri is composing a response...'];
  }
  return ['Juri is thinking...', 'Juri is contemplating...', 'Juri is composing a reply...'];
};

export const FloatingJuriChat: React.FC<FloatingJuriChatProps> = ({
  user,
  complaints,
  advocates,
  isOpen,
  mode,
  onModeChange,
  onToggleOpen,
  onNavigateTab,
  initialPrompt,
  onClearInitialPrompt
}) => {
  const storageKey = `jurisync_chats_${user.user_id}`;
  const [initialSession] = useState<ChatSession>(createDefaultSession);
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return [initialSession, ...parsed];
        }
      }
    } catch { }
    return [initialSession];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(initialSession.id);
  const [inputVal, setInputVal] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [thinkingStages, setThinkingStages] = useState<string[]>(['Juri is thinking...']);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  // Backend-brokered ElevenLabs voice session state (no keys in frontend)
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [voiceReady, setVoiceReady] = useState<boolean>(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(sessions));
    } catch { }
  }, [sessions, storageKey]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setVoiceReady(false);

    fetchJuriVoiceSessionApi()
      .then((data) => {
        if (!cancelled) {
          setSignedUrl(data.signedUrl || null);
          setAgentId(data.agentId || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSignedUrl(null);
          setAgentId(null);
        }
      })
      .finally(() => {
        if (!cancelled) setVoiceReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || initialSession;
  const activeMessages = activeSession.messages || [];
  const historySessions = sessions.filter((s) => s.messages && s.messages.some((m) => m.sender === 'user'));

  useEffect(() => {
    if (isOpen && mode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMessages, isProcessing, isOpen, mode]);

  useEffect(() => {
    if (!isProcessing || thinkingStages.length <= 1) return;
    const timer = setInterval(() => {
      setThinkingIdx((prev) => (prev + 1) % thinkingStages.length);
    }, 1350);
    return () => clearInterval(timer);
  }, [isProcessing, thinkingStages]);

  const handlePromptSubmit = (textToSubmit: string) => {
    if (!textToSubmit.trim() || isProcessing) return;
    const cleanText = textToSubmit.trim();
    const recentHistory = activeMessages.slice(-8).map((m) => ({
      sender: m.sender,
      text: m.text
    }));
    setInputVal('');
    onModeChange('chat');

    const nowIso = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: cleanText,
      timestamp: nowIso
    };

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === activeSessionId) {
          const isFirstUserMessage = !s.messages.some((m) => m.sender === 'user');
          return {
            ...s,
            title: isFirstUserMessage
              ? cleanText.length > 32
                ? cleanText.slice(0, 32) + '...'
                : cleanText
              : s.title,
            timestamp: nowIso,
            messages: [...s.messages, userMsg]
          };
        }
        return s;
      })
    );

    setThinkingStages(getThinkingStages(cleanText, user.notification_settings.language));
    setThinkingIdx(0);
    setIsProcessing(true);

    askJuriAgentApi(cleanText, 'citizen', recentHistory, user.notification_settings.language)
      .then((result) => {
        const aiMsg: ChatMessage = {
          id: `juri-${Date.now()}`,
          sender: 'ai',
          text: result.answer,
          timestamp: new Date().toISOString(),
          suggestions: result.suggestions,
          toolsUsed: result.toolsUsed
        };

        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...s.messages, aiMsg] } : s))
        );
      })
      .catch(() => {
        const errMsg: ChatMessage = {
          id: `juri-err-${Date.now()}`,
          sender: 'ai',
          text: 'Unable to reach the ACC Django backend (`/api/agent/chat`). Please ensure the backend server is running so Juri can query live database records.',
          timestamp: new Date().toISOString()
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...s.messages, errMsg] } : s))
        );
      })
      .finally(() => {
        setIsProcessing(false);
      });
  };

  useEffect(() => {
    if (initialPrompt) {
      onToggleOpen(true);
      onModeChange('chat');
      handlePromptSubmit(initialPrompt);
      if (onClearInitialPrompt) onClearInitialPrompt();
    }
  }, [initialPrompt]);

  const handleCreateNewChat = () => {
    const newSession = createDefaultSession();
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setInputVal('');
    onModeChange('chat');
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== sessionId);
      const remaining = filtered.length > 0 ? filtered : [createDefaultSession()];
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const providerProps: any = signedUrl ? { signedUrl } : { agentId: agentId || '' };

  const computedWidth = isExpanded
    ? 'min(880px, calc(100vw - 32px))'
    : leftDrawerOpen
      ? 'min(690px, calc(100vw - 32px))'
      : 'min(460px, calc(100vw - 32px))';

  const computedHeight = isExpanded
    ? 'min(700px, calc(100vh - 116px))'
    : 'min(580px, calc(100vh - 124px))';

  return (
    <>
      {isOpen && (
        <div
          className="glass-card juri-floating-modal"
          style={{
            position: 'fixed',
            bottom: '86px',
            right: '24px',
            width: computedWidth,
            height: computedHeight,
            zIndex: 2300,
            background: 'var(--dropdown-bg)',
            border: '1px solid var(--acc-accent-border)',
            borderRadius: '18px',
            boxShadow: 'var(--dropdown-shadow)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            transition: 'width 0.24s cubic-bezier(0.22, 1, 0.36, 1), height 0.24s ease'
          }}
        >
          {/* Unified Modal Top Header */}
          <div
            style={{
              padding: '11px 16px',
              background: 'linear-gradient(135deg, #94510d 0%, #5c3a28 100%)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              flexShrink: 0
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setLeftDrawerOpen(!leftDrawerOpen)}
                title={leftDrawerOpen ? 'Hide Left History Drawer' : 'Open Left History Drawer'}
                style={headerIconBtnStyle}
              >
                <i className={`fa-solid ${leftDrawerOpen ? 'fa-angles-left' : 'fa-table-columns'}`}></i>
              </button>

              <div style={{ overflow: 'hidden' }}>
                <div
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 800,
                    fontFamily: 'Plus Jakarta Sans',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {tr(user.notification_settings.language, 'Juri Chat • ACC Assistant', 'Mazungumzo na Juri • Msaidizi wa ACC')}
                </div>
              </div>
            </div>

            {/* Seamless Chat <-> Voice Mode Segmented Switcher */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                background: 'rgba(0, 0, 0, 0.24)',
                padding: '3px',
                borderRadius: '999px',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                flexShrink: 0
              }}
            >
              <button
                type="button"
                onClick={() => onModeChange('chat')}
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: mode === 'chat' ? '#ffffff' : 'transparent',
                  color: mode === 'chat' ? '#5c3a28' : 'rgba(255, 255, 255, 0.88)',
                  transition: 'all 0.18s ease'
                }}
              >
                <i className="fa-solid fa-comments" style={{ fontSize: '0.72rem' }}></i>
                <span>{tr(user.notification_settings.language, 'Chat', 'Mazungumzo')}</span>
              </button>

              <button
                type="button"
                onClick={() => onModeChange('voice')}
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: mode === 'voice' ? '#ffffff' : 'transparent',
                  color: mode === 'voice' ? '#5c3a28' : 'rgba(255, 255, 255, 0.88)',
                  transition: 'all 0.18s ease'
                }}
              >
                <i className="fa-solid fa-microphone-lines" style={{ fontSize: '0.72rem' }}></i>
                <span>{tr(user.notification_settings.language, 'Juri Voice', 'Sauti ya Juri')}</span>
              </button>
            </div>

            {/* Right Window Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setIsExpanded(!isExpanded)}
                title={isExpanded ? 'Restore Size' : 'Expand Window'}
                style={headerIconBtnStyle}
              >
                <i className={`fa-solid ${isExpanded ? 'fa-compress' : 'fa-expand'}`}></i>
              </button>
              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                title="Close Assistant"
                style={headerIconBtnStyle}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
          </div>

          {/* Main Split Workspace: Left History Drawer + Right Chat/Voice Area */}
          <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
            {/* LEFT CONSULTATION HISTORY DRAWER */}
            {leftDrawerOpen && (
              <aside
                className="juri-history-drawer"
                style={{
                  width: '230px',
                  flexShrink: 0,
                  background: 'var(--subtle-surface)',
                  borderRight: '1px solid var(--header-border)',
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  overflow: 'hidden'
                }}
              >
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={handleCreateNewChat}
                  style={{ width: '100%', justifyContent: 'center', padding: '8px 12px', fontSize: '0.78rem' }}
                >
                  <i className="fa-solid fa-plus"></i>
                  <span>{tr(user.notification_settings.language, 'New Consultation', 'Mazungumzo Mapya')}</span>
                </button>

                <div
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    color: 'var(--acc-mahogany-text)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <i className="fa-solid fa-clock-rotate-left" style={{ color: 'var(--acc-accent)' }}></i>
                  <span>{tr(user.notification_settings.language, 'Chat History', 'Historia ya Mazungumzo')} ({historySessions.length})</span>
                </div>

                <div
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px'
                  }}
                >
                  {historySessions.length === 0 ? (
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic', lineHeight: 1.45 }}>
                      {tr(
                        user.notification_settings.language,
                        'Send a message to save your consultation history here.',
                        'Tuma ujumbe ili kuhifadhi historia ya mazungumzo yako hapa.'
                      )}
                    </div>
                  ) : (
                    historySessions.map((s) => {
                      const isActive = s.id === activeSessionId;
                      return (
                        <div
                          key={s.id}
                          onClick={() => {
                            setActiveSessionId(s.id);
                            onModeChange('chat');
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '6px',
                            padding: '8px 10px',
                            borderRadius: '9px',
                            background: isActive ? 'var(--acc-accent-soft)' : 'var(--bg-surface-lowest)',
                            border: isActive
                              ? '1px solid var(--acc-accent-border)'
                              : '1px solid var(--subtle-border)',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ overflow: 'hidden', flex: 1 }}>
                            <div
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: isActive ? 700 : 500,
                                color: isActive ? 'var(--acc-accent)' : 'var(--text-main)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis'
                              }}
                            >
                              {s.title}
                            </div>
                            <div style={{ fontSize: '0.64rem', color: 'var(--text-dim)', marginTop: '2px' }}>
                              {formatRelativeTime(s.timestamp)}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => handleDeleteSession(e, s.id)}
                            title="Delete Consultation"
                            style={{
                              background: 'transparent',
                              color: 'var(--text-dim)',
                              cursor: 'pointer',
                              padding: '3px',
                              fontSize: '0.72rem',
                              flexShrink: 0
                            }}
                          >
                            <i className="fa-solid fa-trash-can"></i>
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            )}

            {/* RIGHT PANE: SEAMLESS CHAT OR VOICE VIEW */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
              {/* Voice Provider stays alive while modal is open so switching modes is instantaneous */}
              {voiceReady && (
                <ConversationProvider {...providerProps}>
                  <EmbeddedVoicePane
                    visible={mode === 'voice'}
                    language={user.notification_settings.language}
                    onSwitchToChatWithPrompt={(prompt) => handlePromptSubmit(prompt)}
                  />
                </ConversationProvider>
              )}

              {mode === 'chat' && (
                <>
                  <div className="chat-messages" style={{ padding: '14px' }}>
                    {activeMessages.length === 0 && (
                      <div className="chat-msg ai-msg">
                        <div
                          className="msg-avatar"
                          style={{
                            background: 'var(--acc-accent-soft)',
                            color: 'var(--acc-accent)',
                            border: '1px solid var(--acc-accent-border)'
                          }}
                        >
                          <i className="fa-solid fa-scale-balanced"></i>
                        </div>
                        <div className="msg-bubble">
                          <p style={{ marginBottom: '0.5rem', color: 'var(--text-main)' }}>
                            {getLocalizedGreeting(user.notification_settings.language)}!{' '}
                            {tr(
                              user.notification_settings.language,
                              'I am Juri, your intelligent registry assistant for the Advocates Complaints Commission (ACC). How can I help you today?',
                              'Mimi ni Juri, msaidizi wako wa Tume ya Kupokea Malalamiko dhidi ya Mawakili (ACC). Naweza kukusaidiaje leo?'
                            )}
                          </p>
                          <div className="quick-chips">
                            {(complaints.length > 0
                              ? [
                                  tr(
                                    user.notification_settings.language,
                                    `Check progress of ${complaints[0].id}`,
                                    `Angalia maendeleo ya ${complaints[0].id}`
                                  ),
                                  ...(advocates.length > 0
                                    ? [
                                        tr(
                                          user.notification_settings.language,
                                          `Verify ${advocates[0].name} LSK status`,
                                          `Hakiki hali ya LSK ya ${advocates[0].name}`
                                        )
                                      ]
                                    : []),
                                  tr(
                                    user.notification_settings.language,
                                    'List all my submitted complaints',
                                    'Orodhesha malalamiko yangu yote yaliyowasilishwa'
                                  )
                                ]
                              : [
                                  tr(
                                    user.notification_settings.language,
                                    'How do I file a complaint against an advocate?',
                                    'Ninawezaje kuwasilisha malalamiko dhidi ya wakili?'
                                  ),
                                  tr(
                                    user.notification_settings.language,
                                    'What evidence documents should I attach?',
                                    'Ni nyaraka gani za ushahidi ninazopaswa kuambatanisha?'
                                  ),
                                  tr(
                                    user.notification_settings.language,
                                    'Check LSK advocate registry',
                                    'Angalia sajili ya mawakili ya LSK'
                                  )
                                ]
                            ).map((sug) => (
                              <button
                                key={sug}
                                type="button"
                                className="chip-btn"
                                onClick={() => handlePromptSubmit(sug)}
                              >
                                {sug}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {activeMessages.map((msg, msgIdx) => (
                      <div key={msg.id} className={`chat-msg ${msg.sender === 'user' ? 'user-msg' : 'ai-msg'}`}>
                        <div
                          className="msg-avatar"
                          style={{
                            background: msg.sender === 'user' ? '#684034' : 'var(--acc-accent-soft)',
                            color: msg.sender === 'user' ? '#ffffff' : 'var(--acc-accent)',
                            border: msg.sender === 'user' ? 'none' : '1px solid var(--acc-accent-border)'
                          }}
                        >
                          <i className={`fa-solid ${msg.sender === 'user' ? 'fa-user' : 'fa-scale-balanced'}`}></i>
                        </div>

                        <div className="msg-bubble">
                          {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: '10px' }}>
                              {msg.toolsUsed.map((tool, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '8px',
                                    background: 'var(--acc-accent-soft)',
                                    border: '1px solid var(--acc-accent-border)',
                                    fontSize: '0.7rem'
                                  }}
                                >
                                  <div style={{ fontFamily: 'JetBrains Mono', fontWeight: 700, color: 'var(--acc-accent)' }}>
                                    <i className="fa-solid fa-gear" style={{ marginRight: '5px' }}></i>
                                    {tool.toolName}
                                  </div>
                                  <div style={{ color: 'var(--acc-green-text)', fontWeight: 600, marginTop: '2px' }}>
                                    {tool.resultSummary}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {renderFormattedText(
                            msg.text,
                            onNavigateTab
                              ? (tab) => {
                                  onNavigateTab(tab);
                                  onToggleOpen(false);
                                }
                              : undefined
                          )}

                          {msgIdx === activeMessages.length - 1 && msg.suggestions && msg.suggestions.length > 0 && (
                            <div className="quick-chips" style={{ marginTop: '10px' }}>
                              {msg.suggestions.map((sug, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  className="chip-btn"
                                  onClick={() => handlePromptSubmit(sug)}
                                >
                                  {sug}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}

                    {isProcessing && (
                      <div className="chat-msg ai-msg">
                        <div className="msg-avatar" style={{ background: 'var(--acc-accent-soft)', color: 'var(--acc-accent)' }}>
                          <i className="fa-solid fa-scale-balanced"></i>
                        </div>
                        <div className="msg-bubble">
                          <span style={{ color: 'var(--acc-accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <i className="fa-solid fa-circle-notch fa-spin"></i>
                            <span>{thinkingStages[thinkingIdx] || 'Juri is thinking...'}</span>
                          </span>
                        </div>
                      </div>
                    )}

                    <div ref={chatEndRef} />
                  </div>

                  {/* Chat Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handlePromptSubmit(inputVal);
                    }}
                    className="chat-input-area"
                    style={{ padding: '10px 14px 12px' }}
                  >
                    <textarea
                      rows={2}
                      placeholder={tr(
                        user.notification_settings.language,
                        'Ask Juri about your complaints, LSK status, or ACC filing...',
                        'Muulize Juri kuhusu malalamiko yako, hali ya LSK, au jinsi ya kuwasilisha...'
                      )}
                      value={inputVal}
                      disabled={isProcessing}
                      onChange={(e) => setInputVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handlePromptSubmit(inputVal);
                        }
                      }}
                    />
                    <button
                      type="submit"
                      className="action-btn-primary"
                      disabled={isProcessing || !inputVal.trim()}
                      style={{
                        width: '42px',
                        height: '42px',
                        borderRadius: '50%',
                        padding: 0,
                        justifyContent: 'center',
                        flexShrink: 0,
                        alignSelf: 'flex-end'
                      }}
                      title="Send Message"
                    >
                      <i className="fa-solid fa-arrow-up"></i>
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Juri Chat Trigger Button */}
      <button
        type="button"
        onClick={() => {
          if (!isOpen) {
            onModeChange('chat');
            onToggleOpen(true);
          } else {
            onToggleOpen(false);
          }
        }}
        aria-label="Toggle Juri Chat Assistant"
        style={{
          position: 'fixed',
          bottom: '22px',
          right: '24px',
          zIndex: 2350,
          height: '54px',
          padding: '0 20px',
          borderRadius: '999px',
          background: 'linear-gradient(135deg, #94510d 0%, #5c3a28 100%)',
          color: '#ffffff',
          border: '2px solid rgba(255, 255, 255, 0.28)',
          boxShadow: '0 10px 28px rgba(92, 58, 40, 0.42)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          cursor: 'pointer',
          fontFamily: 'Plus Jakarta Sans',
          fontWeight: 800,
          fontSize: '0.92rem',
          transition: 'transform 0.2s ease, box-shadow 0.2s ease'
        }}
      >
        <i
          className={`fa-solid ${isOpen ? 'fa-chevron-down' : mode === 'voice' ? 'fa-microphone-lines' : 'fa-comments'
            }`}
          style={{ fontSize: '1.08rem' }}
        ></i>
        <span>{tr(user.notification_settings.language, 'Juri Chat', 'Mazungumzo na Juri')}</span>
      </button>
    </>
  );
};

const headerIconBtnStyle: React.CSSProperties = {
  width: '30px',
  height: '30px',
  borderRadius: '8px',
  background: 'rgba(255, 255, 255, 0.16)',
  color: '#ffffff',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  fontSize: '0.8rem'
};
