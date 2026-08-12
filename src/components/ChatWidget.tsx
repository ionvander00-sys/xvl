import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquare, X, Send, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { useAccounts } from '../contexts/AccountContext';
import { Spinner } from './ui';

interface ChatMsg {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTED = [
  "What's my win rate this month?",
  'Which strategy performs best for me?',
  'How often do I break my own rules?',
  'Am I trading worse after a loss?',
];

/** Markdown-lite renderer: **bold** + "- " bullet lists + line breaks. */
function Lite({ text }: { text: string }) {
  const bold = (s: string, keyBase: string) =>
    s.split(/\*\*(.+?)\*\*/g).map((part, i) =>
      i % 2 === 1 ? <strong key={`${keyBase}-${i}`} className="font-bold text-ink">{part}</strong> : part
    );
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let bullets: React.ReactNode[] = [];
  const flush = (k: string) => {
    if (bullets.length) {
      out.push(<ul key={k} className="my-1 space-y-1 pl-1">{bullets}</ul>);
      bullets = [];
    }
  };
  lines.forEach((line, i) => {
    if (line.startsWith('- ')) {
      bullets.push(
        <li key={`b${i}`} className="flex gap-2">
          <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-profit" />
          <span>{bold(line.slice(2), `bl${i}`)}</span>
        </li>
      );
    } else {
      flush(`f${i}`);
      if (line.trim()) out.push(<p key={`p${i}`} className="my-1">{bold(line, `pl${i}`)}</p>);
    }
  });
  flush('fend');
  return <>{out}</>;
}

export default function ChatWidget() {
  const { currentAccount } = useAccounts();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nextTempId = useRef(-1);

  const load = useCallback(async () => {
    try {
      const data = await api<{ messages: ChatMsg[] }>('/chat');
      setMessages(data.messages ?? []);
    } catch (err) {
      console.error('Failed to load chat history:', err);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (open && !loaded) load();
  }, [open, loaded, load]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages, sending, open]);

  const send = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || sending) return;
    setInput('');
    setError(null);
    setMessages((prev) => [...prev, { id: nextTempId.current--, role: 'user', content: q }]);
    setSending(true);
    try {
      const data = await api<{ answer: string }>('/chat', {
        method: 'POST',
        body: JSON.stringify({ message: q, account_id: currentAccount?.id }),
      });
      setMessages((prev) => [...prev, { id: nextTempId.current--, role: 'assistant', content: data.answer }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get a response.');
    } finally {
      setSending(false);
    }
  };

  const clear = async () => {
    setMessages([]);
    setError(null);
    try {
      await api('/chat', { method: 'DELETE' });
    } catch (err) {
      console.error('Failed to clear chat:', err);
    }
  };

  return (
    <>
      {/* Floating launcher */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close assistant' : 'Open XVL assistant'}
        className="fixed bottom-20 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-profit text-[var(--btn-ink)] shadow-2xl transition hover:brightness-110 lg:bottom-6 lg:right-6"
      >
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-[8.5rem] right-4 z-40 flex h-[min(560px,70vh)] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-lg border border-edge/50 bg-panel shadow-2xl lg:bottom-[5.5rem] lg:right-6"
            role="dialog"
            aria-label="XVL assistant chat"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-edge/40 px-4 py-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <Sparkles className="h-4 w-4 text-profit" /> XVL Assistant
                {currentAccount && <span className="font-normal text-faint">· {currentAccount.name}</span>}
              </p>
              <button onClick={clear} title="Start a new conversation" className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-faint hover:bg-white/[0.05] hover:text-ink">
                <RotateCcw className="h-3 w-3" /> New chat
              </button>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {!loaded ? (
                <div className="flex h-full items-center justify-center"><Spinner /></div>
              ) : messages.length === 0 ? (
                <div className="pt-2">
                  <p className="text-sm leading-relaxed text-dim">
                    Ask me anything about your own trading data — win rate, strategies, rule compliance, emotional patterns.
                  </p>
                  <div className="mt-3 space-y-2">
                    {SUGGESTED.map((s) => (
                      <button
                        key={s}
                        onClick={() => send(s)}
                        className="block w-full rounded border border-edge/50 bg-canvas/50 px-3 py-2 text-left text-xs text-dim transition-colors hover:border-profit/40 hover:text-ink"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-lg px-3 py-2 text-[13px] leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-profit/15 text-ink'
                          : 'border border-edge/40 bg-canvas/50 text-dim'
                      }`}
                    >
                      {m.role === 'assistant' ? <Lite text={m.content} /> : m.content}
                    </div>
                  </div>
                ))
              )}
              {sending && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1.5 rounded-lg border border-edge/40 bg-canvas/50 px-3 py-2.5">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 animate-bounce rounded-full bg-profit"
                        style={{ animationDelay: `${i * 0.15}s` }}
                      />
                    ))}
                  </div>
                </div>
              )}
              {error && <p className="rounded border border-loss/30 bg-loss/10 px-3 py-2 text-xs text-loss">{error}</p>}
            </div>

            {/* Input */}
            <div className="border-t border-edge/40 p-3">
              <form
                onSubmit={(e) => { e.preventDefault(); send(); }}
                className="flex gap-2"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about your trading…"
                  maxLength={1000}
                  className="w-full rounded border border-edge/50 bg-canvas/70 px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-profit/50 focus:outline-none focus:ring-1 focus:ring-profit/30"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  aria-label="Send message"
                  className="flex shrink-0 items-center justify-center rounded bg-profit px-3 text-[var(--btn-ink)] transition hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
              <p className="mt-2 text-center text-[10px] leading-snug text-faint">
                Analysis of your logged journal data only — not financial advice.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
