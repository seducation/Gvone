import { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  CheckCheck,
  Database,
  Hash,
  MessageSquarePlus,
  Moon,
  Pin,
  Rss,
  Search,
  Star,
  Sun,
  VolumeX,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getConversationDisplay,
  getThreadParentId,
  isBotConversation,
  isRssConversation,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type {
  ChatConversation,
  ChatFilterTab,
  ChatMessage,
  ChatUser,
  TransportMode,
  TypingState,
} from '../types/chat';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import { Avatar } from './Avatar';
import { ProfileDrawer } from './ProfileDrawer';

interface SidebarProps {
  currentUser: ChatUser;
  mode: TransportMode;
  projectId: string;
  connected: boolean;
  theme: 'light' | 'dark';
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilesMap: Map<string, ChatUser>;
  typingByConversation: Map<string, TypingState[]>;
  activeConversationId: string | null;
  starredMessages: ChatMessage[];
  savedProfiles: SavedProfileEntry[];
  switchingProfileId?: string | null;
  onSelectConversation: (conversationId: string) => void;
  onOpenNewChat: () => void;
  onToggleTheme: () => void;
  onOpenSetup: () => void;
  onUpdateProfile: (name: string, about: string) => Promise<void>;
  onSwitchProfile: (profile: SavedProfileEntry) => Promise<void>;
  onAddAccount: () => Promise<void>;
  onRemoveSavedProfile: (profileId: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string) => void;
  onSnapProfile?: (conversation: ChatConversation) => void;
  onSignOut: () => Promise<void>;
}

const FILTER_TABS: { id: ChatFilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'groups', label: 'Groups' },
  { id: 'archived', label: 'Archived' },
];

export function Sidebar({
  currentUser,
  mode,
  projectId,
  connected,
  theme,
  conversations,
  messages,
  profilesMap,
  typingByConversation,
  activeConversationId,
  starredMessages,
  savedProfiles,
  switchingProfileId,
  onSelectConversation,
  onOpenNewChat,
  onToggleTheme,
  onOpenSetup,
  onUpdateProfile,
  onSwitchProfile,
  onAddAccount,
  onRemoveSavedProfile,
  onJumpToMessage,
  onSnapProfile,
  onSignOut,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ChatFilterTab>('all');
  const [drawer, setDrawer] = useState<'none' | 'profile' | 'starred'>('none');

  const unreadByConv = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of messages) {
      if (
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id)
      ) {
        map.set(m.conversationId, (map.get(m.conversationId) || 0) + 1);
      }
    }
    return map;
  }, [messages, currentUser.id]);

  const threadMetaByParent = useMemo(() => {
    const map = new Map<string, { count: number; unread: number }>();
    for (const c of conversations) {
      const parentId = getThreadParentId(c);
      if (!parentId) continue;
      const cur = map.get(parentId) || { count: 0, unread: 0 };
      cur.count += 1;
      cur.unread += unreadByConv.get(c.id) || 0;
      map.set(parentId, cur);
    }
    return map;
  }, [conversations, unreadByConv]);

  const snapStatusByConv = useMemo(() => {
    const map = new Map<string, 'unopened' | 'replay' | 'sent'>();
    for (const m of messages) {
      if (m.deleted) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
      if (m.senderId === currentUser.id) {
        if (!map.has(m.conversationId)) {
          map.set(m.conversationId, 'sent');
        }
        continue;
      }
      const views = snap.views[currentUser.id] || 0;
      const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
      if (views === 0) {
        map.set(m.conversationId, 'unopened');
      } else if (views === 1 && !replayed && map.get(m.conversationId) !== 'unopened') {
        map.set(m.conversationId, 'replay');
      }
    }
    return map;
  }, [messages, currentUser.id]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations
      .filter((conv) => {
        if (isThreadConversation(conv)) return false;
        const isArchived = conv.archivedBy.includes(currentUser.id);
        if (filter === 'archived') {
          if (!isArchived) return false;
        } else if (isArchived) {
          return false;
        }
        if (filter === 'unread' && !(unreadByConv.get(conv.id) || 0)) return false;
        if (filter === 'groups' && conv.type !== 'group') return false;
        if (!q) return true;
        const display = getConversationDisplay(conv, currentUser.id, profilesMap);
        return (
          display.title.toLowerCase().includes(q) ||
          conv.lastMessageText.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aPinned = a.pinnedBy.includes(currentUser.id) ? 1 : 0;
        const bPinned = b.pinnedBy.includes(currentUser.id) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
      });
  }, [conversations, currentUser.id, filter, profilesMap, search, unreadByConv]);

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const count of unreadByConv.values()) sum += count;
    return sum;
  }, [unreadByConv]);

  return (
    <aside className="relative w-full h-full bg-white dark:bg-[#161B22] border-r border-black/[0.07] dark:border-white/[0.07] flex flex-col">
      {/* Header */}
      <div className="h-[56px] px-3.5 flex items-center justify-between gap-2 bg-white dark:bg-[#161B22] border-b border-black/[0.07] dark:border-white/[0.07] shrink-0">
        <button
          type="button"
          onClick={() => setDrawer('profile')}
          className="flex items-center gap-2.5 min-w-0 rounded-lg px-1.5 py-1 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] active:scale-[0.99] transition-all"
          title="Profile & account"
        >
          <Avatar
            name={currentUser.name}
            seed={currentUser.id}
            src={currentUser.avatarUrl}
            size="sm"
            isOnline={connected}
          />
          <span className="font-display font-semibold text-sm text-[#0D1117] dark:text-[#F0F6FC] truncate">
            {currentUser.name}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNewChat}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title="New chat, group, or RSS feed"
            aria-label="New chat"
          >
            <MessageSquarePlus className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => setDrawer('starred')}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title="Starred messages"
            aria-label="Starred messages"
          >
            <Star className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? (
              <Sun className="h-[17px] w-[17px]" strokeWidth={1.75} />
            ) : (
              <Moon className="h-[17px] w-[17px]" strokeWidth={1.75} />
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSetup}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-95 transition-all"
            title={mode === 'appwrite' ? 'Appwrite settings' : 'Connect Appwrite'}
            aria-label="Appwrite settings"
          >
            <Database className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Search + Segmented Filter Bar */}
      <div className="px-3 pt-3 pb-2.5 space-y-2.5 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
        <div className="relative">
          <Search
            className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6E7781] dark:text-[#6E7681]"
            strokeWidth={1.75}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full pl-8.5 pr-8 py-1.5 text-[13px] rounded-lg bg-[#F0F3F6] dark:bg-[#0D1117] border border-transparent dark:border-white/[0.07] text-[#0D1117] dark:text-[#F0F6FC] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none focus:border-[#0284C7]/60 dark:focus:border-[#00F2FE]/50 focus:ring-2 focus:ring-[#0284C7]/15 dark:focus:ring-[#00F2FE]/15 transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="h-6 w-6 rounded-md flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-[#6E7781] dark:text-[#8B949E] hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F0F3F6] dark:bg-[#0D1117] border border-black/[0.04] dark:border-white/[0.05]">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`flex-1 py-1 px-2 rounded-md text-[11.5px] font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] shadow-xs'
                    : 'text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC]'
                }`}
              >
                {tab.label}
                {tab.id === 'unread' && totalUnread > 0 ? ` (${totalUnread})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto relay-scroll py-1.5 px-2 space-y-0.5">
        {filteredConversations.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <p className="text-sm font-medium text-[#0D1117] dark:text-[#F0F6FC]">
              {filter === 'all' && !search
                ? 'No conversations yet'
                : 'No chats match this view'}
            </p>
            <p className="text-xs text-[#6E7781] dark:text-[#8B949E] leading-relaxed">
              {filter === 'all' && !search
                ? 'Start a direct message, group chat, or RSS feed bot to begin.'
                : 'Try switching filters or clearing your search query.'}
            </p>
            {filter === 'all' && !search && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] dark:bg-[#00F2FE] dark:hover:opacity-90 text-white dark:text-[#0D1117] text-xs font-semibold transition-all active:scale-[0.98]"
              >
                New conversation
              </button>
            )}
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const display = getConversationDisplay(conv, currentUser.id, profilesMap);
            const active = conv.id === activeConversationId;
            const unread = unreadByConv.get(conv.id) || 0;
            const isPinned = conv.pinnedBy.includes(currentUser.id);
            const isMuted = conv.mutedBy.includes(currentUser.id);
            const typing = typingByConversation.get(conv.id) || [];
            const lastByMe = conv.lastMessageSenderId === currentUser.id && Boolean(conv.lastMessageText);
            const snapStatus = snapStatusByConv.get(conv.id) || null;

            return (
              <div
                key={conv.id}
                className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-3 transition-colors duration-150 ${
                  active
                    ? 'bg-[#E6F4FE] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC]'
                    : 'hover:bg-[#F3F5F8] dark:hover:bg-white/[0.04]'
                }`}
              >
                {isBotConversation(conv) ? (
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    aria-label={`Open AI bot ${display.title}`}
                    className="h-11 w-11 rounded-xl bg-[#0284C7]/12 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE] border border-[#0284C7]/20 dark:border-[#00F2FE]/20 flex items-center justify-center shrink-0 hover:bg-[#0284C7]/20 dark:hover:bg-[#00F2FE]/20 transition-colors active:scale-95"
                  >
                    <Bot className="h-[19px] w-[19px]" strokeWidth={1.8} />
                  </button>
                ) : isRssConversation(conv) ? (
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    aria-label={`Open RSS feed ${display.title}`}
                    className="h-11 w-11 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 border border-amber-500/20 flex items-center justify-center shrink-0 hover:bg-amber-500/20 transition-colors active:scale-95"
                  >
                    <Rss className="h-[18px] w-[18px]" strokeWidth={1.8} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onSnapProfile) onSnapProfile(conv);
                      else onSelectConversation(conv.id);
                    }}
                    title={
                      snapStatus === 'unopened'
                        ? 'New Snap — tap to view'
                        : snapStatus === 'replay'
                        ? 'Tap to replay Snap (1 left)'
                        : snapStatus === 'sent'
                        ? 'Snap sent — tap to view'
                        : 'Tap to send a Snap'
                    }
                    aria-label={
                      snapStatus === 'unopened'
                        ? `Open Snap from ${display.title}`
                        : snapStatus === 'replay'
                        ? `Replay Snap from ${display.title}`
                        : snapStatus === 'sent'
                        ? `View your sent Snap to ${display.title}`
                        : `Send Snap to ${display.title}`
                    }
                    className={`relative rounded-full p-[2px] shrink-0 transition-transform active:scale-95 ${
                      snapStatus === 'unopened'
                        ? 'bg-gradient-to-tr from-[#00F2FE] via-rose-500 to-amber-400'
                        : snapStatus === 'replay'
                        ? 'ring-2 ring-dashed ring-rose-400/90'
                        : snapStatus === 'sent'
                        ? 'bg-gradient-to-tr from-[#0284C7] via-[#00F2FE] to-[#10B981]'
                        : 'hover:ring-2 hover:ring-[#00F2FE]/60'
                    }`}
                  >
                    <div
                      className={
                        snapStatus === 'unopened' || snapStatus === 'sent'
                          ? 'rounded-full ring-2 ring-white dark:ring-[#161B22]'
                          : ''
                      }
                    >
                      <Avatar
                        name={display.title}
                        seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                        src={display.avatarUrl}
                        size="md"
                        isGroup={conv.type === 'group'}
                        isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                      />
                    </div>
                    {snapStatus && (
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-[#161B22] flex items-center justify-center ${
                          snapStatus === 'unopened'
                            ? 'bg-rose-500'
                            : snapStatus === 'replay'
                            ? 'bg-rose-400'
                            : 'bg-[#00F2FE]'
                        }`}
                      />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[14px] font-medium text-[#0D1117] dark:text-[#F0F6FC] truncate">
                        {display.title}
                        {display.peer?.id === currentUser.id && conv.type === 'direct' ? ' (You)' : ''}
                      </span>
                      {snapStatus && (
                        <span
                          className={`text-[10px] font-medium shrink-0 ${
                            snapStatus === 'unopened'
                              ? 'text-rose-500 dark:text-rose-400'
                              : snapStatus === 'replay'
                              ? 'text-rose-400'
                              : 'text-[#0284C7] dark:text-[#00F2FE]'
                          }`}
                        >
                          {snapStatus === 'unopened'
                            ? '· New Snap'
                            : snapStatus === 'replay'
                            ? '· Replay'
                            : '· Snap'}
                        </span>
                      )}
                    </span>
                    <span
                      className={`text-[10.5px] font-mono tabular-nums shrink-0 ${
                        unread > 0
                          ? 'text-[#0284C7] dark:text-[#00F2FE] font-medium'
                          : 'text-[#6E7781] dark:text-[#6E7681]'
                      }`}
                    >
                      {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      {typing.length > 0 ? (
                        <span className="text-[12.5px] font-medium text-[#059669] dark:text-[#10B981] truncate">
                          {conv.type === 'group'
                            ? `${typing[0].userName} is typing...`
                            : 'typing...'}
                        </span>
                      ) : (
                        <>
                          {lastByMe && (
                            conv.lastMessageStatus === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#0284C7] dark:text-[#00F2FE] shrink-0" />
                            ) : conv.lastMessageStatus === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#6E7781] dark:text-[#6E7681] shrink-0" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-[#6E7781] dark:text-[#6E7681] shrink-0" />
                            )
                          )}
                          <span className="text-[12.5px] text-[#57606A] dark:text-[#8B949E] truncate">
                            {conv.lastMessageText || 'No messages yet'}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {(() => {
                        const meta = threadMetaByParent.get(conv.id);
                        if (!meta || meta.count === 0) return null;
                        return (
                          <span
                            title={`${meta.count} active ${meta.count === 1 ? 'thread' : 'threads'}`}
                            className={`inline-flex items-center gap-0.5 text-[10.5px] font-mono tabular-nums ${
                              meta.unread > 0
                                ? 'text-[#059669] dark:text-[#10B981] font-medium'
                                : 'text-[#6E7781] dark:text-[#6E7681]'
                            }`}
                          >
                            <Hash className="h-2.5 w-2.5" />
                            {meta.count}
                          </span>
                        );
                      })()}
                      {isMuted && <VolumeX className="h-3.5 w-3.5 text-[#6E7681]" />}
                      {isPinned && <Pin className="h-3.5 w-3.5 text-[#6E7681]" />}
                      {unread > 0 && (
                        <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[10.5px] font-semibold tabular-nums flex items-center justify-center">
                          {unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Quiet Workspace Footer */}
      <button
        type="button"
        onClick={onOpenSetup}
        className="h-9 px-3.5 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between text-[11px] text-[#6E7781] dark:text-[#8B949E] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition-colors shrink-0"
      >
        <span className="truncate font-mono text-[10.5px]">
          {mode === 'appwrite'
            ? `Appwrite · ${projectId || 'Configure'}`
            : 'Local room · Configure Appwrite'}
        </span>
        <span
          className={`tabular-nums shrink-0 font-medium ${
            connected ? 'text-[#059669] dark:text-[#10B981]' : 'text-amber-500'
          }`}
        >
          {connected ? 'Synced' : 'Reconnecting'}
        </span>
      </button>

      {/* Slide-over Profile / Starred Drawer */}
      <ProfileDrawer
        open={drawer !== 'none'}
        view={drawer === 'starred' ? 'starred' : 'profile'}
        user={currentUser}
        mode={mode}
        projectId={projectId}
        starredMessages={starredMessages}
        savedProfiles={savedProfiles}
        switchingProfileId={switchingProfileId}
        onClose={() => setDrawer('none')}
        onUpdateProfile={onUpdateProfile}
        onSwitchProfile={onSwitchProfile}
        onAddAccount={onAddAccount}
        onRemoveSavedProfile={onRemoveSavedProfile}
        onJumpToMessage={onJumpToMessage}
        onOpenSetup={() => {
          setDrawer('none');
          onOpenSetup();
        }}
        onSignOut={onSignOut}
      />
    </aside>
  );
}
