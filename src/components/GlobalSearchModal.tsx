import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bot,
  CornerDownLeft,
  FileText,
  Hash,
  Image as ImageIcon,
  Mic,
  Pin,
  Rss,
  Search,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getConversationDisplay,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

type GlobalSearchFilter = 'all' | 'messages' | 'media' | 'polls' | 'pinned';

interface GlobalSearchModalProps {
  open: boolean;
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilesMap: Map<string, ChatUser>;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
}

type SearchResultItem =
  | { kind: 'conversation'; id: string; conversation: ChatConversation; title: string; subtitle: string }
  | { kind: 'message'; id: string; message: ChatMessage; conversation: ChatConversation; convTitle: string; snippet: string };

const FILTERS: { id: GlobalSearchFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'messages', label: 'Messages' },
  { id: 'media', label: 'Media & Files' },
  { id: 'polls', label: 'Polls' },
  { id: 'pinned', label: 'Pinned' },
];

function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q || !text) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let key = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push(
      <mark
        key={key++}
        className="rounded-[3px] bg-[var(--accent-primary)]/20 dark:bg-[var(--accent-primary)]/25 text-[var(--text-primary)] dark:text-[var(--text-primary)] px-0.5"
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

function getMessageSearchText(m: ChatMessage): string {
  if (m.attachment?.poll?.isPoll) {
    const opts = m.attachment.poll.options.map((o) => o.text).join(' ');
    return `${m.attachment.poll.question} ${opts}`;
  }
  if (m.attachment?.rss?.isRss) {
    return `${m.attachment.rss.title} ${m.attachment.rss.summary} ${m.attachment.rss.sourceName}`;
  }
  return `${m.text} ${m.attachment?.name || ''}`;
}

function getMessageSnippet(m: ChatMessage): string {
  if (m.attachment?.poll?.isPoll) return `Poll: ${m.attachment.poll.question}`;
  if (m.attachment?.rss?.isRss) return m.attachment.rss.title;
  if (m.text) return m.text;
  if (m.type === 'image') return m.attachment?.name || 'Photo';
  if (m.type === 'audio') return 'Voice message';
  if (m.type === 'file') return m.attachment?.name || 'File attachment';
  return 'Message';
}

export function GlobalSearchModal({
  open,
  currentUserId,
  conversations,
  messages,
  profilesMap,
  onClose,
  onSelectConversation,
  onJumpToMessage,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<GlobalSearchFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const conversationMap = useMemo(() => {
    const map = new Map<string, ChatConversation>();
    for (const c of conversations) {
      if (c.participantIds.includes(currentUserId)) {
        map.set(c.id, c);
      }
    }
    return map;
  }, [conversations, currentUserId]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const items: SearchResultItem[] = [];

    if (filter === 'all') {
      const convCandidates = Array.from(conversationMap.values())
        .filter((conv) => {
          if (!q) return true;
          const display = getConversationDisplay(conv, currentUserId, profilesMap);
          return (
            display.title.toLowerCase().includes(q) ||
            (conv.description || '').toLowerCase().includes(q) ||
            (conv.lastMessageText || '').toLowerCase().includes(q)
          );
        })
        .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt))
        .slice(0, q ? 8 : 5);

      for (const conv of convCandidates) {
        const display = getConversationDisplay(conv, currentUserId, profilesMap);
        items.push({
          kind: 'conversation',
          id: `conv-${conv.id}`,
          conversation: conv,
          title: display.title,
          subtitle: isThreadConversation(conv)
            ? 'Thread'
            : isBotConversation(conv)
            ? 'AI Bot'
            : isRssConversation(conv)
            ? 'RSS Feed'
            : conv.type === 'group'
            ? `${conv.participantIds.length} members`
            : display.peer?.email || display.peer?.phone || 'Direct message',
        });
      }
    }

    const msgCandidates = messages
      .filter((m) => {
        if (m.deleted || m.attachment?.snap?.isSnap) return false;
        if (!conversationMap.has(m.conversationId)) return false;

        if (filter === 'media') {
          if (m.type !== 'image' && m.type !== 'file' && m.type !== 'audio') return false;
        } else if (filter === 'polls') {
          if (!m.attachment?.poll?.isPoll) return false;
        } else if (filter === 'pinned') {
          if (!m.pinned) return false;
        }

        if (!q) {
          return filter !== 'all' || Boolean(m.pinned);
        }
        const hay = `${getMessageSearchText(m)} ${m.senderName}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 40);

    for (const message of msgCandidates) {
      const conv = conversationMap.get(message.conversationId)!;
      const display = getConversationDisplay(conv, currentUserId, profilesMap);
      items.push({
        kind: 'message',
        id: `msg-${message.id}`,
        message,
        conversation: conv,
        convTitle: display.title,
        snippet: getMessageSnippet(message),
      });
    }

    return items;
  }, [conversationMap, messages, query, filter, currentUserId, profilesMap]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filter, open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-search-idx="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const activateItem = (item: SearchResultItem) => {
    onClose();
    if (item.kind === 'conversation') {
      onSelectConversation(item.conversation.id);
    } else {
      onJumpToMessage(item.conversation.id, item.message.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-sm px-4 pt-[7vh] sm:pt-[10vh] pb-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (results.length > 0) setActiveIndex((i) => (i + 1) % results.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (results.length > 0) setActiveIndex((i) => (i - 1 + results.length) % results.length);
          } else if (e.key === 'Enter' && results[activeIndex]) {
            e.preventDefault();
            activateItem(results[activeIndex]);
          }
        }}
        className="modal-enter w-full max-w-xl rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_24px_64px_rgba(0,0,0,0.38)] overflow-hidden flex flex-col max-h-[78vh]"
      >
        {/* Search input header */}
        <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-3 shrink-0">
          <Search className="h-4.5 w-4.5 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.9} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats, messages, files, polls..."
            className="flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
              aria-label="Clear query"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-2 rounded-md border border-black/[0.08] dark:border-white/[0.1] text-[10.5px] font-mono text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Filter tabs */}
        <div className="px-3.5 py-2 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center gap-1 overflow-x-auto relay-scroll shrink-0">
          {FILTERS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto relay-scroll p-2 space-y-0.5">
          {results.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                {query.trim() ? 'No matching results' : 'Start typing to search Gvone'}
              </p>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {query.trim()
                  ? 'Try a different keyword or switch filters.'
                  : 'Search across conversations, messages, attachments, polls, and pins.'}
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const selected = idx === activeIndex;
              if (item.kind === 'conversation') {
                const conv = item.conversation;
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                return (
                  <button
                    key={item.id}
                    data-search-idx={idx}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => activateItem(item)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
                      selected
                        ? 'bg-[var(--accent-soft)] dark:bg-[var(--bg-elevated)]'
                        : 'hover:bg-[var(--bg-elevated)] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {isThreadConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Hash className="h-4 w-4" />
                      </span>
                    ) : isBotConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                        <Bot className="h-4 w-4" />
                      </span>
                    ) : isRssConversation(conv) ? (
                      <span className="h-9 w-9 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <Rss className="h-4 w-4" />
                      </span>
                    ) : (
                      <Avatar
                        name={display.title}
                        seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                        src={display.avatarUrl}
                        size="sm"
                        isGroup={conv.type === 'group'}
                        isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUserId)}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                        {highlightMatch(item.title, query)}
                      </div>
                      <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                      {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                    </span>
                  </button>
                );
              }

              const m = item.message;
              return (
                <button
                  key={item.id}
                  data-search-idx={idx}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => activateItem(item)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-start gap-3 text-left transition-colors ${
                    selected
                      ? 'bg-[var(--accent-soft)] dark:bg-[var(--bg-elevated)]'
                      : 'hover:bg-[var(--bg-elevated)] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="mt-0.5 h-8 w-8 rounded-lg bg-black/[0.05] dark:bg-white/[0.07] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] flex items-center justify-center shrink-0">
                    {m.attachment?.poll?.isPoll ? (
                      <BarChart3 className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                    ) : m.pinned ? (
                      <Pin className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
                    ) : m.type === 'image' ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : m.type === 'audio' ? (
                      <Mic className="h-4 w-4" />
                    ) : m.type === 'file' ? (
                      <FileText className="h-4 w-4" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-primary)] truncate">
                        {item.convTitle}
                        <span className="font-normal text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                          {' '}· {m.senderId === currentUserId ? 'You' : m.senderName}
                        </span>
                      </span>
                      <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                        {formatSidebarTimestamp(m.createdAt)}
                      </span>
                    </div>
                    <div className="text-[13px] text-[var(--text-primary)] dark:text-[#E6EDF3] line-clamp-2 break-words mt-0.5">
                      {highlightMatch(item.snippet, query)}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10px]">↑↓</kbd>
              Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] font-mono text-[10px]">
                <CornerDownLeft className="h-2.5 w-2.5" />
              </kbd>
              Open
            </span>
          </div>
          <span className="tabular-nums font-mono text-[10.5px]">
            {results.length} {results.length === 1 ? 'result' : 'results'}
          </span>
        </div>
      </div>
    </div>
  );
}
