import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  FileText,
  Heart,
  Image as ImageIcon,
  Link2,
  Pin,
  Plus,
  Rss,
  Search,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getConversationDisplay,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import { toIsoDateKey } from '../lib/productivity';
import type { WikiIndex, WikiPageRecord, WikiTreeNode } from '../lib/wikiLinks';
import type {
  CalendarEvent,
  ChatConversation,
  ChatMessage,
  ChatUser,
  ScheduledMessage,
} from '../types/chat';
import { Avatar } from './Avatar';
import { ThreadsCalendar } from './ThreadsCalendar';

interface ThreadsViewProps {
  currentUserId: string;
  conversations: ChatConversation[];
  messages: ChatMessage[];
  scheduledMessages?: ScheduledMessage[];
  calendarEvents?: CalendarEvent[];
  profilesMap: Map<string, ChatUser>;
  followedThreadIds: Set<string>;
  wikiIndex?: WikiIndex;
  activeWikiPageId?: string | null;
  subTabOverride?: 'threads' | 'calendar' | null;
  onSubTabOverrideHandled?: () => void;
  onToggleFollowThread: (threadId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onOpenChat: (conversationId: string) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onOpenNewEvent?: (dateKey: string) => void;
  onEditEvent?: (event: CalendarEvent) => void;
  onToggleTaskDone?: (messageId: string, rowId: string, done: boolean) => void;
  onOpenPageMessage?: (messageId: string) => void;
  onOpenWikiPage?: (page: WikiPageRecord) => void;
  onCreateWikiPage?: (title: string, parentId: string | null) => WikiPageRecord;
}

function collectMatchingWikiIds(
  nodes: WikiTreeNode[],
  query: string,
  filterMode: 'all' | 'linked'
): Set<string> {
  const matched = new Set<string>();

  const visit = (node: WikiTreeNode): boolean => {
    const p = node.page;
    const textMatch =
      !query ||
      p.title.toLowerCase().includes(query) ||
      p.content.toLowerCase().includes(query) ||
      (p.conversationTitle || '').toLowerCase().includes(query);
    const linkMatch = filterMode === 'all' || p.backlinks.length > 0;
    const selfOk = textMatch && linkMatch;

    let anyChildOk = false;
    for (const child of node.children) {
      if (visit(child)) anyChildOk = true;
    }

    if (selfOk || anyChildOk) {
      matched.add(p.id);
      return true;
    }
    return false;
  };

  for (const root of nodes) visit(root);
  return matched;
}

export function ThreadsView({
  currentUserId,
  conversations,
  messages,
  scheduledMessages = [],
  calendarEvents = [],
  profilesMap,
  followedThreadIds,
  wikiIndex,
  activeWikiPageId = null,
  subTabOverride = null,
  onSubTabOverrideHandled,
  onToggleFollowThread,
  onJumpToMessage,
  onOpenChat,
  onPreviewImage,
  onOpenNewEvent,
  onEditEvent,
  onToggleTaskDone,
  onOpenPageMessage,
  onOpenWikiPage,
  onCreateWikiPage,
}: ThreadsViewProps) {
  const calendarSectionRef = useRef<HTMLElement>(null);
  const [wikiSearch, setWikiSearch] = useState('');
  const [wikiFilter, setWikiFilter] = useState<'all' | 'linked'>('all');
  const [collapsedWikiIds, setCollapsedWikiIds] = useState<Set<string>>(() => new Set());
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newWikiTitle, setNewWikiTitle] = useState('');

  useEffect(() => {
    if (!subTabOverride) return;
    if (subTabOverride === 'calendar') {
      calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    onSubTabOverrideHandled?.();
  }, [subTabOverride, onSubTabOverrideHandled]);

  const todayKey = toIsoDateKey(new Date());
  const todayItemCount =
    calendarEvents.filter((e) => e.date === todayKey).length +
    scheduledMessages.filter((s) => {
      const d = new Date(s.sendAt);
      return !Number.isNaN(d.getTime()) && toIsoDateKey(d) === todayKey;
    }).length +
    messages.reduce((acc, m) => {
      if (m.deleted || !m.attachment?.database?.isDatabase) return acc;
      return acc + m.attachment.database.rows.filter((r) => r.date === todayKey && !r.done).length;
    }, 0);

  const wikiTree = wikiIndex?.tree || [];
  const wikiPages = wikiIndex?.pages || [];
  const trimmedWikiQuery = wikiSearch.trim().toLowerCase();
  const visibleWikiIds = useMemo(
    () => collectMatchingWikiIds(wikiTree, trimmedWikiQuery, wikiFilter),
    [wikiTree, trimmedWikiQuery, wikiFilter]
  );
  const linkedWikiCount = useMemo(
    () => wikiPages.filter((p) => p.backlinks.length > 0).length,
    [wikiPages]
  );

  const toggleWikiCollapse = (id: string) => {
    setCollapsedWikiIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartCreateWiki = (parentId: string | null) => {
    setCreatingParentId(parentId);
    setNewWikiTitle('');
    if (parentId) {
      setCollapsedWikiIds((prev) => {
        if (!prev.has(parentId)) return prev;
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
  };

  const handleCreateWikiSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newWikiTitle.trim();
    if (!clean || !onCreateWikiPage) return;
    const parentId = creatingParentId === undefined ? null : creatingParentId;
    const created = onCreateWikiPage(clean, parentId);
    setCreatingParentId(undefined);
    setNewWikiTitle('');
    onOpenWikiPage?.(created);
  };

  const wikiParentLabel =
    creatingParentId && wikiIndex?.pagesById.has(creatingParentId)
      ? wikiIndex.pagesById.get(creatingParentId)!.title
      : null;

  const renderWikiNode = (node: WikiTreeNode) => {
    const { page, depth, children } = node;
    if (!visibleWikiIds.has(page.id)) return null;

    const hasChildren = children.length > 0;
    const isExpanded = Boolean(trimmedWikiQuery) || !collapsedWikiIds.has(page.id);
    const isActive = activeWikiPageId === page.id;
    const backlinkTotal = page.backlinks.length;

    return (
      <div key={page.id}>
        <div
          className={`group w-full pr-3 py-2.5 flex items-center gap-2 transition-colors ${
            isActive
              ? 'bg-[var(--accent-soft)]/70'
              : 'hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)]'
          }`}
          style={{ paddingLeft: 12 + Math.min(depth, 5) * 18 }}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleWikiCollapse(page.id)}
            aria-label={hasChildren ? (isExpanded ? 'Collapse sub-pages' : 'Expand sub-pages') : undefined}
            aria-expanded={hasChildren ? isExpanded : undefined}
            className={`h-6 w-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
              hasChildren
                ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isExpanded ? 'rotate-90' : ''
              }`}
              strokeWidth={1.9}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenWikiPage?.(page)}
            className="flex-1 min-w-0 flex items-center gap-3 text-left"
          >
            <div className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                  {page.title}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                  {formatSidebarTimestamp(page.updatedAt || page.createdAt)}
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                {page.conversationTitle ? `${page.conversationTitle} · ` : ''}
                {page.excerpt || (page.source === 'wiki' ? 'Wiki page' : 'Chat note')}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {backlinkTotal > 0 && (
              <span
                title={`${backlinkTotal} backlink${backlinkTotal === 1 ? '' : 's'}`}
                className="inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]"
              >
                <Link2 className="h-3 w-3" strokeWidth={1.75} />
                {backlinkTotal}
              </span>
            )}
            {onCreateWikiPage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartCreateWiki(page.id);
                }}
                title={`Add sub-page under "${page.title}"`}
                aria-label={`Add sub-page under ${page.title}`}
                className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="divide-y divide-[var(--border-subtle)]/50 dark:divide-white/[0.04]">
            {children.map((child) => renderWikiNode(child))}
          </div>
        )}
      </div>
    );
  };

  const renderedWikiRoots = wikiTree.map((node) => renderWikiNode(node)).filter(Boolean);

  const followedConversations = conversations
    .filter((c) => !isThreadConversation(c) && followedThreadIds.has(c.id))
    .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
  const pinnedConversations = conversations.filter(
    (c) => !isThreadConversation(c) && c.pinnedBy.includes(currentUserId)
  );
  const starredMessages = messages
    .filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUserId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const sharedPhotos = messages
    .filter((m) => !m.deleted && !m.attachment?.snap?.isSnap && m.type === 'image' && m.attachment?.url)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 12);

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)] pb-28">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-8 sm:pt-10 space-y-8">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Threads &amp; Calendar
            </h1>
            <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Schedule, events, wiki pages, pinned chats, starred messages, and shared photos in one place.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] font-mono tabular-nums shrink-0">
            <span>{wikiPages.length} pages</span>
            <span className="opacity-40">·</span>
            <span>{todayItemCount} today</span>
          </div>
        </header>

        {/* Calendar Section */}
        <section ref={calendarSectionRef} id="threads-calendar-section" className="space-y-3 scroll-mt-6">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.7} />
            Calendar &amp; upcoming
          </h2>
          <ThreadsCalendar
            currentUserId={currentUserId}
            conversations={conversations}
            messages={messages}
            scheduledMessages={scheduledMessages}
            calendarEvents={calendarEvents}
            profilesMap={profilesMap}
            onOpenNewEvent={(dateKey) => onOpenNewEvent?.(dateKey)}
            onEditEvent={(ev) => onEditEvent?.(ev)}
            onToggleTaskDone={(msgId, rowId, done) => onToggleTaskDone?.(msgId, rowId, done)}
            onOpenPageMessage={(msgId) => onOpenPageMessage?.(msgId)}
            onOpenChat={onOpenChat}
          />
        </section>

        <div className="h-px bg-[var(--border-subtle)] dark:bg-white/[0.08]" />

        {/* Threads & Saved Sections */}
        <div className="space-y-8">
        {/* Wiki Section (in place of Active threads) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.7} />
              Wiki
              <span className="text-xs font-mono tabular-nums font-normal text-[var(--text-secondary)]">
                {wikiPages.length}
              </span>
            </h2>
            {onCreateWikiPage && (
              <button
                type="button"
                onClick={() => handleStartCreateWiki(null)}
                className="h-7 px-2.5 rounded-lg bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-[11.5px] font-semibold inline-flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>New page</span>
              </button>
            )}
          </div>

          {creatingParentId !== undefined && onCreateWikiPage && (
            <form
              onSubmit={handleCreateWikiSubmit}
              className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span className="truncate">
                  {wikiParentLabel ? `Sub-page inside ${wikiParentLabel}` : 'New top-level page'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingParentId(undefined);
                    setNewWikiTitle('');
                  }}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                >
                  Cancel
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  autoFocus
                  value={newWikiTitle}
                  onChange={(e) => setNewWikiTitle(e.target.value)}
                  placeholder="Page title"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] outline-none"
                />
                <button
                  type="submit"
                  disabled={!newWikiTitle.trim()}
                  className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Create
                </button>
              </div>
            </form>
          )}

          {wikiPages.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex-1 min-w-[180px] flex items-center gap-2 px-2.5 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)]/60">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  value={wikiSearch}
                  onChange={(e) => setWikiSearch(e.target.value)}
                  placeholder="Filter wiki pages..."
                  className="flex-1 min-w-0 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                {wikiSearch && (
                  <button
                    type="button"
                    onClick={() => setWikiSearch('')}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    aria-label="Clear filter"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setWikiFilter('all')}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                    wikiFilter === 'all'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  All <span className="font-mono tabular-nums opacity-75">{wikiPages.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWikiFilter('linked')}
                  className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                    wikiFilter === 'linked'
                      ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Referenced <span className="font-mono tabular-nums opacity-75">{linkedWikiCount}</span>
                </button>
              </div>
            </div>
          )}

          {wikiPages.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-8 text-center space-y-2">
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                No wiki pages yet. Start a chat note with <code className="font-mono"># Title</code>, link notes with <code className="font-mono">[[Page]]</code>, or create a page here.
              </p>
            </div>
          ) : renderedWikiRoots.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-6 text-center">
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                No wiki pages match this filter.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {renderedWikiRoots}
            </div>
          )}
        </section>

        {/* Followed Chats, Groups & RSS Feeds */}
        {followedConversations.length > 0 && (
          <section className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
              <Bell className="h-4 w-4 text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" strokeWidth={1.6} />
              Following
            </h2>
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {followedConversations.map((conv) => {
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                const isRss = isRssConversation(conv);
                return (
                  <div
                    key={conv.id}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenChat(conv.id)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left"
                    >
                      {isRss ? (
                        <div className="h-10 w-10 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                          <Rss className="h-4.5 w-4.5" />
                        </div>
                      ) : (
                        <Avatar
                          name={display.title}
                          seed={display.peer?.id || conv.id}
                          src={display.avatarUrl}
                          size="sm"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                            {display.title}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                            {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                          {isRss ? 'RSS Feed · ' : conv.type === 'group' ? 'Group · ' : ''}
                          {conv.lastMessageText || 'No messages yet'}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFollowThread(conv.id);
                      }}
                      className="h-7 px-2.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 bg-[var(--accent-soft)] dark:bg-[#10B981]/15 text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90"
                    >
                      <Check className="h-3 w-3" />
                      Following
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Pinned Chats */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <Pin className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Pinned chats
          </h2>
          {pinnedConversations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Pin any conversation from its info drawer to keep it here.
            </p>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {pinnedConversations.map((conv) => {
                const display = getConversationDisplay(conv, currentUserId, profilesMap);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onOpenChat(conv.id)}
                    className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <Avatar
                      name={display.title}
                      seed={conv.id}
                      src={display.avatarUrl}
                      size="sm"
                      isGroup={conv.type === 'group'}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                        {display.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                        {conv.lastMessageText || 'No messages yet'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Starred Messages */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <Heart className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Starred messages
          </h2>
          {starredMessages.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] p-8 text-center">
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                Star messages inside any conversation to bookmark them here.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] overflow-hidden">
              {starredMessages.map((msg) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => onJumpToMessage(msg.conversationId, msg.id)}
                  className="w-full px-4 py-3.5 text-left hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-elevated)] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {msg.senderName}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatSidebarTimestamp(msg.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] dark:text-[var(--text-secondary)] line-clamp-2">
                    {msg.deleted
                      ? 'This message was deleted'
                      : msg.text || msg.attachment?.name || (msg.type === 'audio' ? 'Voice message' : 'Photo')}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Shared Photos */}
        <section className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] dark:text-[var(--text-primary)] flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
            Shared photos
          </h2>
          {sharedPhotos.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Images shared inside chats will collect here.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {sharedPhotos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPreviewImage(m.attachment!.url, m.attachment!.name)}
                  className="aspect-square rounded-xl overflow-hidden bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] hover:opacity-90 transition-opacity"
                >
                  <img
                    src={m.attachment!.url}
                    alt={m.attachment!.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
        </div>
      </div>
    </div>
  );
}
