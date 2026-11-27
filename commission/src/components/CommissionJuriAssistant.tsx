import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import { ChatMessage, ChatSession } from '../types';
import { askJuriCommissionApi, fetchJuriVoiceSessionApi } from '../api/client';

export type JuriMode = 'chat' | 'voice';

interface CommissionJuriAssistantProps {
  staffId: string;
  isOpen: boolean;
  mode: JuriMode;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
  onModeChange: (mode: JuriMode) => void;
  onToggleOpen: (open: boolean) => void;
}

const NUM_VOICE_BARS = 15;

const createDefaultSession = (): ChatSession => ({
  id: `comm-juri-${Date.now()}`,
  title: 'Juri Counsel Intelligence',
  timestamp: new Date().toISOString(),
  messages: []
});

const renderFormattedText = (text: string) => {
  const lines = text.split('\n');
  return lines.map((line, index) => {
    const parts = line.split(/(\*\*.*?\*\*|`.*?`)/g);
    const renderedLine = parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} style={{ color: 'var(--acc-brand-heading)', fontWeight: 700 }}>
            {part.slice(2, -2)}
          </strong>
        );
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
      return part;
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
    if (!line.trim()) return <div key={index} style={{ height: '0.3rem' }} />;
    return (
      <p key={index} style={{ marginBottom: '0.3rem', lineHeight: 1.5, color: 'var(--text-main)' }}>
        {renderedLine}
      </p>
    );
  });
};

const EmbeddedVoicePane: React.FC<{
  visible: boolean;
  onSwitchToChatWithPrompt: (prompt: string) => void;
}> = ({ visible, onSwitchToChatWithPrompt }) => {
  const [micError, setMicError] = useState<string | null>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const smoothedHeightsRef = useRef<number[]>(Array(NUM_VOICE_BARS).fill(8));

  const conversation = useConversation({
    onConnect: () => setMicError(null),
    onError: () => setMicError('Could not connect. Please verify microphone permissions.')
  });
  const conversationRef = useRef(conversation);
  conversationRef.current = conversation;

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
        } catch {}
        try {
          inFreq = conv.getInputByteFrequencyData();
          inVol = conv.getInputVolume() || 0;
        } catch {}
      }

      const activeFreq = isSpeaking ? outFreq : inFreq;
      const maxBin = activeFreq ? activeFreq.reduce((acc, v) => (v > acc ? v : acc), 0) : 0;
      const activeVol = isSpeaking ? outVol : inVol * 0.75;
      const mid = (NUM_VOICE_BARS - 1) / 2;
      let avgEnergy = 0;

      for (let i = 0; i < NUM_VOICE_BARS; i++) {
        const distFromCenter = Math.abs(i - mid) / mid;
        const centerEnvelope = 1 - distFromCenter * 0.52;
        let targetHeight = 8;

        if (!isConnected) {
          targetHeight = 8;
        } else if (maxBin > 4 && activeFreq && activeFreq.length > 0) {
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
          const baseAmp = activeVol > 0.02 ? Math.min(1, activeVol * 2.6) : 0.72;
          const syllableEnvelope =
            0.55 + 0.45 * Math.sin(t * 6.8) * Math.cos(t * 3.1) + 0.2 * Math.sin(t * 13.5);
          const harmonic =
            Math.abs(Math.sin(t * 10.5 + i * 0.75)) * 0.65 +
            Math.abs(Math.cos(t * 16.2 - i * 1.1)) * 0.35;
          targetHeight = Math.max(
            8,
            Math.min(54, 8 + 44 * baseAmp * syllableEnvelope * harmonic * centerEnvelope)
          );
          avgEnergy += baseAmp * syllableEnvelope * 0.6;
        } else {
          targetHeight = 7 + Math.sin(t * 3.4 + i * 0.55) * 2.5 * centerEnvelope + 2;
        }

        const prev = smoothedHeightsRef.current[i] ?? 8;
        const smoothing = targetHeight > prev ? 0.42 : 0.24;
        const nextH = prev + (targetHeight - prev) * smoothing;
        smoothedHeightsRef.current[i] = nextH;

        const el = barRefs.current[i];
        if (el) {
          el.style.height = `${nextH.toFixed(1)}px`;
          el.style.opacity = isConnected ? String(Math.min(1, 0.55 + (nextH / 54) * 0.45)) : '0.45';
        }
      }

      if (orbRef.current) {
        const normEnergy = Math.min(1, avgEnergy / NUM_VOICE_BARS);
        const orbScale = isConnected && (isSpeaking || normEnergy > 0.05) ? 1 + normEnergy * 0.14 : 1;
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
        ? 'Juri Voice is speaking...'
        : 'Listening to Counsel...'
      : conversation.status === 'connecting'
      ? 'Connecting voice channel...'
      : 'Ready to Start Voice Session';

  const startSession = useCallback(async () => {
    setMicError(null);
    try {
      await navigator.mediaDevices.getUserMedia({ audio: true });
      conversation.startSession();
    } catch {
      setMicError('Could not start voice session. Please allow microphone permissions.');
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
          transition: 'transform 0.08s linear'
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
        <div style={{ fontSize: '0.8rem', color: 'var(--acc-red-text)', textAlign: 'center' }}>{micError}</div>
      )}

      {conversation.status !== 'connected' ? (
        <button type="button" onClick={startSession} className="action-btn-primary" style={{ padding: '12px 26px' }}>
          <i className="fa-solid fa-microphone"></i>
          <span>Start Voice Session</span>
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
            cursor: 'pointer'
          }}
        >
          <i className="fa-solid fa-microphone-slash" style={{ marginRight: '8px' }}></i>
          Disconnect Voice
        </button>
      )}

      <div className="quick-chips" style={{ justifyContent: 'center' }}>
        <button
          type="button"
          className="chip-btn"
          onClick={() => onSwitchToChatWithPrompt('Summarize Commission docket status')}
        >
          Summarize Live Docket
        </button>
      </div>
    </div>
  );
};

const getCounselThinkingStages = (prompt: string): string[] => {
  const q = (prompt || '').toLowerCase();
  const isSw = /\b(habari|jambo|mambo|malalamiko|wakili|kesi|notisi|muhtasari|sajili)\b/.test(q);
  const needsTools =
    /acc-\d{4}-\d{3,6}/i.test(q) ||
    /\b(docket|cases|complaints|lsk|advocate|registry|show cause|notice|brief|summary|backlog|kesi|notisi|sajili)\b/.test(q);

  if (isSw) {
    return needsTools
      ? ['Juri anakusanya taarifa za kesi...', 'Juri anakagua sajili ya Tume...']
      : ['Juri anafikiria...', 'Juri anatafakari...'];
  }
  return needsTools
    ? ['Juri is collecting the information...', 'Juri is reviewing the live Commission docket...', 'Juri is preparing the Counsel brief...']
    : ['Juri is thinking...', 'Juri is contemplating...', 'Juri is composing a response...'];
};

export const CommissionJuriAssistant: React.FC<CommissionJuriAssistantProps> = ({
  staffId,
  isOpen,
  mode,
  pendingPrompt,
  onConsumePendingPrompt,
  onModeChange,
  onToggleOpen
}) => {
  const storageKey = `acc_commission_chats_${staffId}`;
  const loadSessionsForKey = (key: string): ChatSession[] => {
    const fresh = createDefaultSession();
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const nonEmpty = parsed.filter((s: ChatSession) => Array.isArray(s.messages) && s.messages.length > 0);
          return nonEmpty.length > 0 ? [fresh, ...nonEmpty] : [fresh];
        }
      }
    } catch {}
    return [fresh];
  };

  const [sessions, setSessions] = useState<ChatSession[]>(() => loadSessionsForKey(storageKey));
  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0]?.id || createDefaultSession().id);
  const loadedKeyRef = useRef<string>(storageKey);
  const [inputVal, setInputVal] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [thinkingStages, setThinkingStages] = useState<string[]>(['Juri is thinking...']);
  const [thinkingIdx, setThinkingIdx] = useState(0);
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [isExpanded, setIsExpanded] = useState(false);

  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [voiceReady, setVoiceReady] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Strictly reload isolated chat history when switching staff accounts
  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) {
      loadedKeyRef.current = storageKey;
      const nextSessions = loadSessionsForKey(storageKey);
      setSessions(nextSessions);
      setActiveSessionId(nextSessions[0].id);
      setInputVal('');
    }
  }, [storageKey]);

  useEffect(() => {
    if (loadedKeyRef.current !== storageKey) return;
    try {
      const toPersist = sessions.filter((s) => Array.isArray(s.messages) && s.messages.length > 0);
      localStorage.setItem(storageKey, JSON.stringify(toPersist));
    } catch {}
  }, [sessions, storageKey]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setVoiceReady(false);
    fetchJuriVoiceSessionApi()
      .then((res) => {
        if (!cancelled) {
          setSignedUrl(res.signedUrl || null);
          setAgentId(res.agentId || null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setVoiceReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0] || createDefaultSession();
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
      prev.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              title: !s.messages.some((m) => m.sender === 'user')
                ? cleanText.length > 32
                  ? cleanText.slice(0, 32) + '...'
                  : cleanText
                : s.title,
              timestamp: nowIso,
              messages: [...s.messages, userMsg]
            }
          : s
      )
    );

    setThinkingStages(getCounselThinkingStages(cleanText));
    setThinkingIdx(0);
    setIsProcessing(true);
    askJuriCommissionApi(cleanText, recentHistory)
      .then((res) => {
        const aiMsg: ChatMessage = {
          id: `juri-${Date.now()}`,
          sender: 'ai',
          text: res.answer,
          timestamp: new Date().toISOString(),
          suggestions: res.suggestions,
          toolsUsed: res.toolsUsed
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...s.messages, aiMsg] } : s))
        );
      })
      .catch(() => {
        const errMsg: ChatMessage = {
          id: `juri-err-${Date.now()}`,
          sender: 'ai',
          text: 'Could not reach the ACC Django backend `/api/agent/chat`. Ensure the backend server is running on port 8000.',
          timestamp: new Date().toISOString()
        };
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, messages: [...s.messages, errMsg] } : s))
        );
      })
      .finally(() => setIsProcessing(false));
  };

  const handleNewChat = () => {
    const s = createDefaultSession();
    setSessions((prev) => [s, ...prev]);
    setActiveSessionId(s.id);
    onModeChange('chat');
  };

  // Auto-submit contextual case prompts (e.g. "Draft Show Cause notice for ACC-2026-xxxx")
  useEffect(() => {
    if (isOpen && pendingPrompt && !isProcessing) {
      const promptToRun = pendingPrompt;
      onConsumePendingPrompt?.();
      handlePromptSubmit(promptToRun);
    }
  }, [isOpen, pendingPrompt, isProcessing]);

  const providerProps: any = signedUrl ? { signedUrl } : { agentId: agentId || '' };

  return (
    <>
      {isOpen && (
        <div
          className="glass-card juri-floating-modal"
          style={{
            position: 'fixed',
            bottom: '86px',
            right: '24px',
            width: isExpanded
              ? 'min(880px, calc(100vw - 32px))'
              : leftDrawerOpen
              ? 'min(690px, calc(100vw - 32px))'
              : 'min(460px, calc(100vw - 32px))',
            height: isExpanded ? 'min(700px, calc(100vh - 116px))' : 'min(580px, calc(100vh - 124px))',
            zIndex: 2300,
            background: 'var(--dropdown-bg)',
            border: '1px solid var(--acc-accent-border)',
            borderRadius: '18px',
            boxShadow: 'var(--dropdown-shadow)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}
        >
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setLeftDrawerOpen(!leftDrawerOpen)}
                style={headerBtnStyle}
                title="Toggle History Drawer"
              >
                <i className={`fa-solid ${leftDrawerOpen ? 'fa-angles-left' : 'fa-table-columns'}`}></i>
              </button>
              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 800 }}>Juri Counsel Copilot</div>
                <div style={{ fontSize: '0.65rem', opacity: 0.85 }}>ACC State Counsel AI & Voice</div>
              </div>
            </div>

            <div
              style={{
                display: 'inline-flex',
                background: 'rgba(0, 0, 0, 0.24)',
                padding: '3px',
                borderRadius: '999px'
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
                  background: mode === 'chat' ? '#ffffff' : 'transparent',
                  color: mode === 'chat' ? '#5c3a28' : '#ffffff'
                }}
              >
                Chat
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
                  background: mode === 'voice' ? '#ffffff' : 'transparent',
                  color: mode === 'voice' ? '#5c3a28' : '#ffffff'
                }}
              >
                Juri Voice
              </button>
            </div>

            <div style={{ display: 'flex', gap: '6px' }}>
              <button type="button" onClick={() => setIsExpanded(!isExpanded)} style={headerBtnStyle}>
                <i className={`fa-solid ${isExpanded ? 'fa-compress' : 'fa-expand'}`}></i>
              </button>
              <button type="button" onClick={() => onToggleOpen(false)} style={headerBtnStyle}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
          </div>

          <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
            {leftDrawerOpen && (
              <aside
                className="juri-history-drawer"
                style={{
                  width: '220px',
                  flexShrink: 0,
                  background: 'var(--subtle-surface)',
                  borderRight: '1px solid var(--header-border)',
                  padding: '14px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px'
                }}
              >
                <button
                  type="button"
                  className="action-btn-primary"
                  onClick={handleNewChat}
                  style={{ width: '100%', justifyContent: 'center', padding: '8px', fontSize: '0.78rem' }}
                >
                  <i className="fa-solid fa-plus"></i>
                  <span>New Counsel Chat</span>
                </button>
                <div style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--acc-mahogany-text)' }}>
                  HISTORY ({historySessions.length})
                </div>
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {historySessions.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => {
                        setActiveSessionId(s.id);
                        onModeChange('chat');
                      }}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '8px',
                        background: s.id === activeSessionId ? 'var(--acc-accent-soft)' : 'var(--bg-surface-lowest)',
                        border: '1px solid var(--subtle-border)',
                        cursor: 'pointer',
                        fontSize: '0.76rem',
                        fontWeight: s.id === activeSessionId ? 700 : 500
                      }}
                    >
                      {s.title}
                    </div>
                  ))}
                </div>
              </aside>
            )}

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
              {voiceReady && (
                <ConversationProvider {...providerProps}>
                  <EmbeddedVoicePane
                    visible={mode === 'voice'}
                    onSwitchToChatWithPrompt={handlePromptSubmit}
                  />
                </ConversationProvider>
              )}

              {mode === 'chat' && (
                <>
                  <div className="chat-messages" style={{ padding: '14px' }}>
                    {activeMessages.length === 0 && (
                      <div className="chat-msg ai-msg">
                        <div className="msg-avatar" style={{ background: 'var(--acc-accent-soft)', color: 'var(--acc-accent)' }}>
                          <i className="fa-solid fa-gavel"></i>
                        </div>
                        <div className="msg-bubble">
                          <p style={{ marginBottom: '0.5rem' }}>
                            Welcome, Counsel. Ask me to rank the docket by priority, analyze misconduct frequency &amp; repeat-offender patterns (same vs. different complainants), review recent intake summaries, verify advocates through LSK, or draft 21-day Show Cause notices.
                          </p>
                          <div className="quick-chips">
                            {[
                              'Rank docket by priority & frequency',
                              'Show repeat-offender advocate report',
                              'Show recent intake summaries',
                              'Draft a 21-day Show Cause notice for the latest case'
                            ].map((q) => (
                              <button key={q} type="button" className="chip-btn" onClick={() => handlePromptSubmit(q)}>
                                {q}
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
                            color: msg.sender === 'user' ? '#ffffff' : 'var(--acc-accent)'
                          }}
                        >
                          <i className={`fa-solid ${msg.sender === 'user' ? 'fa-user-tie' : 'fa-gavel'}`}></i>
                        </div>
                        <div className="msg-bubble">
                          {renderFormattedText(msg.text)}
                          {msgIdx === activeMessages.length - 1 &&
                            msg.suggestions &&
                            msg.suggestions.length > 0 && (
                              <div className="quick-chips" style={{ marginTop: '8px' }}>
                                {msg.suggestions.map((s, i) => (
                                  <button key={i} type="button" className="chip-btn" onClick={() => handlePromptSubmit(s)}>
                                    {s}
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
                          <i className="fa-solid fa-gavel"></i>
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
                      placeholder="Ask Juri to draft notices, summarize cases, or check advocates..."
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
                      style={{ width: '42px', height: '42px', borderRadius: '50%', padding: 0, justifyContent: 'center' }}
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
          fontSize: '0.9rem'
        }}
      >
        <i className={`fa-solid ${isOpen ? 'fa-chevron-down' : 'fa-gavel'}`}></i>
        <span>Juri Counsel AI</span>
      </button>
    </>
  );
};

const headerBtnStyle: React.CSSProperties = {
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
