import { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Database,
  Hash,
  MessageSquarePlus,
  Moon,
  Pin,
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
      if (m.senderId !== currentUser.id && !m.deleted && !m.readBy.includes(currentUser.id)) {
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
    const map = new Map<string, 'unopened' | 'replay'>();
    for (const m of messages) {
      if (m.deleted || m.senderId === currentUser.id) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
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
    <aside className="relative w-full md:w-[360px] lg:w-[390px] shrink-0 h-full bg-white dark:bg-[#111B21] border-r border-[#E9EDEF] dark:border-[#222E35] flex flex-col">
      {/* Header */}
      <div className="h-[60px] px-4 flex items-center justify-between gap-2 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-[#E9EDEF] dark:border-[#222E35] shrink-0">
        <button
          type="button"
          onClick={() => setDrawer('profile')}
          className="flex items-center gap-2.5 min-w-0 rounded-full pr-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          title="Profile & account"
        >
          <Avatar
            name={currentUser.name}
            seed={currentUser.id}
            src={currentUser.avatarUrl}
            size="sm"
            isOnline={connected}
          />
          <span className="font-display font-semibold text-sm text-[#111B21] dark:text-[#E9EDEF] truncate">
            {currentUser.name}
          </span>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNewChat}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="New chat"
            aria-label="New chat"
          >
            <MessageSquarePlus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setDrawer('starred')}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="Starred messages"
            aria-label="Starred messages"
          >
            <Star className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title="Toggle theme"
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </button>
          <button
            type="button"
            onClick={onOpenSetup}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            title={mode === 'appwrite' ? 'Appwrite settings' : 'Connect Appwrite'}
            aria-label="Appwrite settings"
          >
            <Database className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>

      {/* Search + Filter Tabs */}
      <div className="px-3 pt-2.5 pb-2 space-y-2 border-b border-[#E9EDEF] dark:border-[#222E35] shrink-0">
        <div className="relative">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#667781] dark:text-[#8696A0]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search or start new chat"
            className="w-full pl-9 pr-8 py-2 text-sm rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] placeholder-[#667781] dark:placeholder-[#8696A0] outline-none focus:ring-1 focus:ring-[#008069] dark:focus:ring-[#00A884]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="h-6 w-6 rounded-full flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2 text-[#667781] hover:bg-black/5"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#E7FCE3] dark:bg-[#0A332C] text-[#008069] dark:text-[#00C29A]'
                    : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0] hover:bg-[#E5E8EC] dark:hover:bg-[#2A3942]'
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
      <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[#F5F6F6] dark:divide-[#1B252C]">
        {filteredConversations.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
              {filter === 'all' && !search
                ? 'No conversations yet'
                : 'No chats match this view'}
            </p>
            <p className="text-xs text-[#667781] dark:text-[#8696A0] leading-relaxed">
              {filter === 'all' && !search
                ? 'Start a direct message or create a group chat to begin messaging in real time.'
                : 'Try switching filters or clearing your search query.'}
            </p>
            {filter === 'all' && !search && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="px-4 py-2 rounded-lg bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A] text-xs font-semibold transition-colors"
              >
                Start a chat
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
                className={`w-full px-3.5 py-3 flex items-center gap-3 transition-colors ${
                  active
                    ? 'bg-[#F0F2F5] dark:bg-[#2A3942]'
                    : 'hover:bg-[#F5F6F6] dark:hover:bg-[#202C33]'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSnapProfile) onSnapProfile(conv);
                    else onSelectConversation(conv.id);
                  }}
                  title={
                    snapStatus === 'unopened'
                      ? 'Tap to open Snap'
                      : snapStatus === 'replay'
                      ? 'Tap to replay Snap (1 left)'
                      : 'Tap to send a Snap'
                  }
                  aria-label={
                    snapStatus === 'unopened'
                      ? `Open Snap from ${display.title}`
                      : snapStatus === 'replay'
                      ? `Replay Snap from ${display.title}`
                      : `Send Snap to ${display.title}`
                  }
                  className={`rounded-full p-[2px] shrink-0 transition-transform active:scale-95 ${
                    snapStatus === 'unopened'
                      ? 'bg-gradient-to-tr from-rose-500 via-fuchsia-500 to-amber-400'
                      : snapStatus === 'replay'
                      ? 'ring-2 ring-dashed ring-rose-400/80'
                      : 'hover:ring-2 hover:ring-[#FFFC00]/80'
                  }`}
                >
                  <div className={snapStatus === 'unopened' ? 'rounded-full ring-2 ring-white dark:ring-[#111B21]' : ''}>
                    <Avatar
                      name={display.title}
                      seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                      src={display.avatarUrl}
                      size="lg"
                      isGroup={conv.type === 'group'}
                      isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                    />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectConversation(conv.id)}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {display.title}
                      {display.peer?.id === currentUser.id && conv.type === 'direct' ? ' (You)' : ''}
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        unread > 0
                          ? 'text-[#008069] dark:text-[#00A884] font-medium'
                          : 'text-[#667781] dark:text-[#8696A0]'
                      }`}
                    >
                      {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <div className="flex items-center gap-1 min-w-0 flex-1">
                      {typing.length > 0 ? (
                        <span className="text-[13px] font-medium text-[#008069] dark:text-[#00A884] truncate">
                          {conv.type === 'group'
                            ? `${typing[0].userName} is typing...`
                            : 'typing...'}
                        </span>
                      ) : snapStatus === 'unopened' ? (
                        <span className="text-[13px] font-semibold text-rose-600 dark:text-rose-400 truncate">
                          New Snap · Tap avatar
                        </span>
                      ) : snapStatus === 'replay' ? (
                        <span className="text-[13px] font-medium text-rose-500/85 dark:text-rose-400/85 truncate">
                          Opened · Tap avatar to replay
                        </span>
                      ) : (
                        <>
                          {lastByMe && (
                            conv.lastMessageStatus === 'read' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB] shrink-0" />
                            ) : conv.lastMessageStatus === 'delivered' ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-[#667781] dark:text-[#8696A0] shrink-0" />
                            )
                          )}
                          <span className="text-[13px] text-[#667781] dark:text-[#8696A0] truncate">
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
                            className={`inline-flex items-center gap-0.5 text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded-md ${
                              meta.unread > 0
                                ? 'bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884]'
                                : 'bg-[#ECEEF1] dark:bg-[#222E35] text-[#667781] dark:text-[#8696A0]'
                            }`}
                          >
                            <Hash className="h-2.5 w-2.5" />
                            {meta.count}
                          </span>
                        );
                      })()}
                      {isMuted && <VolumeX className="h-3.5 w-3.5 text-[#8696A0]" />}
                      {isPinned && <Pin className="h-3.5 w-3.5 text-[#8696A0]" />}
                      {unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[11px] font-semibold tabular-nums flex items-center justify-center">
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

      {/* Quiet Backend Context Footer */}
      <button
        type="button"
        onClick={onOpenSetup}
        className="h-10 px-4 border-t border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0] hover:bg-[#F5F6F6] dark:hover:bg-[#202C33] transition-colors shrink-0"
      >
        <span className="truncate">
          {mode === 'appwrite'
            ? `Appwrite · ${projectId || 'Configure'}`
            : 'Local WebSocket room · Configure Appwrite'}
        </span>
        <span className="tabular-nums shrink-0">{connected ? 'Synced' : 'Reconnecting'}</span>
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
