import { useMemo, useState, type FormEvent } from 'react';
import { Bell, Check, Hash, Loader2, MessageSquare, MessageSquarePlus, Search, X } from 'lucide-react';
import { formatSidebarTimestamp, getConversationDisplay } from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser } from '../types/chat';

interface ThreadsDrawerProps {
  open: boolean;
  parentConversation: ChatConversation | null;
  activeConversationId: string | null;
  threads: ChatConversation[];
  messages: ChatMessage[];
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  followedThreadIds: Set<string>;
  onClose: () => void;
  onSelectConversation: (conversationId: string) => void;
  onCreateThread: (parentConversationId: string, title: string, starterMessage?: string) => Promise<void>;
  onToggleFollowThread: (threadId: string) => void;
}

export function ThreadsDrawer({
  open,
  parentConversation,
  activeConversationId,
  threads,
  messages,
  currentUserId,
  profilesMap,
  followedThreadIds,
  onClose,
  onSelectConversation,
  onCreateThread,
  onToggleFollowThread,
}: ThreadsDrawerProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'following'>('all');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [starterMessage, setStarterMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const messageStats = useMemo(() => {
    const counts = new Map<string, number>();
    const unread = new Map<string, number>();
    for (const m of messages) {
      if (m.deleted) continue;
      counts.set(m.conversationId, (counts.get(m.conversationId) || 0) + 1);
      if (m.senderId !== currentUserId && !m.readBy.includes(currentUserId)) {
        unread.set(m.conversationId, (unread.get(m.conversationId) || 0) + 1);
      }
    }
    return { counts, unread };
  }, [messages, currentUserId]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...threads]
      .filter((t) => {
        if (filterMode === 'following' && !followedThreadIds.has(t.id)) return false;
        if (!q) return true;
        return (
          t.title.toLowerCase().includes(q) ||
          t.lastMessageText.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
  }, [threads, search, filterMode, followedThreadIds]);

  if (!open || !parentConversation) return null;

  const parentDisplay = getConversationDisplay(parentConversation, currentUserId, profilesMap);
  const showCreator = creating || threads.length === 0;
  const parentMessageCount = messageStats.counts.get(parentConversation.id) || 0;
  const parentUnread = messageStats.unread.get(parentConversation.id) || 0;
  const isMainActive = activeConversationId === parentConversation.id;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a name for the thread.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onCreateThread(parentConversation.id, cleanTitle, starterMessage.trim() || undefined);
      setTitle('');
      setStarterMessage('');
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create thread.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside className="panel-enter w-full md:w-[340px] shrink-0 h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] dark:border-white/[0.08] flex flex-col absolute md:relative inset-0 z-20 md:z-auto">
      {/* Header */}
      <div className="h-[60px] px-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
            aria-label="Close threads"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-sm text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate leading-tight">
              Threads
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate leading-tight">
              {parentDisplay.title}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreating((v) => !v);
            setError(null);
          }}
          className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span>{creating ? 'Cancel' : 'New'}</span>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto relay-scroll p-3 space-y-3">
        {/* Main conversation shortcut */}
        <button
          type="button"
          onClick={() => {
            onSelectConversation(parentConversation.id);
            if (window.innerWidth < 768) onClose();
          }}
          className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors ${
            isMainActive
              ? 'bg-[var(--accent-soft)] text-[#005C4B] dark:text-[#7CE8CC]'
              : 'bg-[#F6F7F8] dark:bg-[var(--bg-surface)] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
          }`}
        >
          <div
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
              isMainActive
                ? 'bg-[var(--accent-primary)] text-white dark:bg-[var(--accent-primary)] dark:text-[var(--accent-primary-ink)]'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold truncate">Main conversation</div>
            <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {parentMessageCount} {parentMessageCount === 1 ? 'message' : 'messages'}
            </div>
          </div>
          {parentUnread > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
              {parentUnread > 99 ? '99+' : parentUnread}
            </span>
          )}
        </button>

        {/* Inline Thread Creator */}
        {showCreator && (
          <form
            onSubmit={handleSubmit}
            className="panel-enter rounded-xl border border-[var(--border-subtle)] dark:border-[#2A3942] bg-[var(--bg-surface)] p-3 space-y-2.5"
          >
            <div className="text-xs font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              Start a new thread
            </div>
            <div>
              <label className="sr-only" htmlFor="relay-thread-title">
                Thread name
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] focus-within:border-[var(--accent-primary)] dark:focus-within:border-[#00F2FE]">
                <Hash className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                <input
                  id="relay-thread-title"
                  type="text"
                  autoFocus={creating}
                  maxLength={80}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Thread name (e.g. Weekend plans)"
                  className="w-full text-xs bg-transparent text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none"
                />
              </div>
            </div>
            <div>
              <label className="sr-only" htmlFor="relay-thread-starter">
                First message (optional)
              </label>
              <textarea
                id="relay-thread-starter"
                rows={2}
                maxLength={1000}
                value={starterMessage}
                onChange={(e) => setStarterMessage(e.target.value)}
                placeholder="First message to kick off this thread (optional)"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] dark:border-white/[0.1] focus:border-[var(--accent-primary)] dark:focus:border-[var(--accent-primary)] text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none resize-none"
              />
            </div>

            {error && (
              <p className="text-[11px] text-red-600 dark:text-red-400 leading-snug">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="w-full h-9 rounded-lg bg-[var(--accent-primary)] hover:opacity-90 dark:bg-[var(--accent-primary)] dark:hover:opacity-90 disabled:opacity-50 text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Hash className="h-3.5 w-3.5" />}
              <span>{submitting ? 'Creating thread...' : 'Create thread'}</span>
            </button>
          </form>
        )}

        {/* Search & Filter Threads */}
        {threads.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search threads"
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-xs text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filterMode === 'all'
                    ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                All ({threads.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('following')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  filterMode === 'following'
                    ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                    : 'text-[var(--text-muted)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                }`}
              >
                Following ({threads.filter((t) => followedThreadIds.has(t.id)).length})
              </button>
            </div>
          </div>
        )}

        {/* Thread List */}
        {threads.length > 0 && (
          <div className="space-y-1.5">
            <div className="px-1 flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              <span>{filterMode === 'following' ? 'Followed threads' : 'Active threads'}</span>
              <span className="tabular-nums">{filteredThreads.length}</span>
            </div>

            {filteredThreads.length === 0 ? (
              <p className="px-1 py-4 text-xs text-center text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {filterMode === 'following' && !search
                  ? 'Not following any threads yet.'
                  : `No threads match "${search}".`}
              </p>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = thread.id === activeConversationId;
                const isFollowed = followedThreadIds.has(thread.id);
                const count = messageStats.counts.get(thread.id) || 0;
                const unread = messageStats.unread.get(thread.id) || 0;
                return (
                  <div
                    key={thread.id}
                    className={`w-full p-2.5 rounded-xl border transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-primary)]/8 dark:bg-[var(--accent-soft)] border-[var(--accent-primary)]/30 dark:border-[var(--accent-primary)]/35'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] dark:border-white/[0.08] hover:bg-[#F6F7F8] dark:hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(thread.id);
                        if (window.innerWidth < 768) onClose();
                      }}
                      className="w-full flex items-start gap-2.5 text-left"
                    >
                      <div
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          isSelected
                            ? 'bg-[var(--accent-primary)] text-white dark:bg-[var(--accent-primary)] dark:text-[var(--accent-primary-ink)]'
                            : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]'
                        }`}
                      >
                        <Hash className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {thread.title || 'Untitled thread'}
                          </span>
                          <span className="text-[10.5px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                            {formatSidebarTimestamp(thread.lastMessageAt || thread.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {thread.lastMessageText || 'No messages yet'}
                        </p>
                      </div>
                    </button>

                    <div className="mt-2 pl-[42px] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10.5px] text-[var(--text-muted)] tabular-nums">
                          {count} {count === 1 ? 'message' : 'messages'}
                        </span>
                        {unread > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFollowThread(thread.id);
                        }}
                        className={`h-6 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                          isFollowed
                            ? 'bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90'
                            : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)]'
                        }`}
                      >
                        {isFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                        {isFollowed ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
