import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  Bot,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Hash,
  Info,
  KeyRound,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  Paperclip,
  RefreshCw,
  Rss,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  formatDateDivider,
  formatDuration,
  formatLastSeen,
  formatTimeShort,
  getBotConfig,
  getBotHostLabel,
  getBotProviderLabel,
  getConversationDisplay,
  getRssFeedUrl,
  getRssHostLabel,
  isBotConversation,
  isRssConversation,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser, McpToolSummary, TypingState } from '../types/chat';
import { Avatar } from './Avatar';
import { EmojiPicker } from './EmojiPicker';
import { MessageBubble } from './MessageBubble';

interface ChatThreadProps {
  conversation: ChatConversation | null;
  parentConversation?: ChatConversation | null;
  childThreads?: ChatConversation[];
  threadCount?: number;
  threadsOpen?: boolean;
  threadMessageCounts?: Map<string, number>;
  threadUnreadCounts?: Map<string, number>;
  followedThreadIds?: Set<string>;
  currentUser: ChatUser;
  profilesMap: Map<string, ChatUser>;
  messages: ChatMessage[];
  typingUsers: TypingState[];
  highlightedMessageId: string | null;
  onBackMobile: () => void;
  onBackToParent?: () => void;
  onOpenNewChat: () => void;
  onToggleInfo: () => void;
  onToggleThreads: () => void;
  onOpenThread?: (threadId: string) => void;
  onToggleFollowThread?: (threadId: string) => void;
  onSendText: (text: string, replyTo?: ChatMessage) => Promise<void>;
  onEditMessage: (messageId: string, text: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onReact: (messageId: string, emoji: string) => Promise<void>;
  onStar: (messageId: string) => Promise<void>;
  onUploadAndSend: (file: File, kind: 'image' | 'file' | 'audio', duration?: number, replyTo?: ChatMessage) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onNotify: (msg: string) => void;
  onOpenSnapProfile?: () => void;
  headerSnapStatus?: 'unopened' | 'replay' | 'sent' | null;
  onOpenSnapMessage?: (message: ChatMessage, isReplay: boolean) => void;
  onOpenSnapCamera?: () => void;
  deleteAfterViewing?: boolean;
  onToggleDeleteAfterViewing?: () => void;
  isRssSyncing?: boolean;
  onSyncRssFeed?: () => void;
  botThinking?: boolean;
  botHasKey?: boolean;
  mcpTools?: McpToolSummary[];
  onRefreshMcpTools?: () => void;
  onOpenBotSettings?: () => void;
}

export function ChatThread({
  conversation,
  parentConversation,
  childThreads = [],
  threadCount = 0,
  threadsOpen = false,
  threadMessageCounts,
  threadUnreadCounts,
  followedThreadIds,
  currentUser,
  profilesMap,
  messages,
  typingUsers,
  highlightedMessageId,
  onBackMobile,
  onBackToParent,
  onOpenNewChat,
  onToggleInfo,
  onToggleThreads,
  onOpenThread,
  onToggleFollowThread,
  onSendText,
  onEditMessage,
  onDeleteMessage,
  onReact,
  onStar,
  onUploadAndSend,
  onTypingChange,
  onPreviewImage,
  onJumpToMessage,
  onNotify,
  onOpenSnapProfile,
  headerSnapStatus: headerSnapStatusProp,
  onOpenSnapMessage,
  onOpenSnapCamera,
  deleteAfterViewing = true,
  onToggleDeleteAfterViewing,
  isRssSyncing = false,
  onSyncRssFeed,
  botThinking = false,
  botHasKey = true,
  mcpTools = [],
  onRefreshMcpTools,
  onOpenBotSettings,
}: ChatThreadProps) {
  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCanceledRef = useRef(false);
  const recordStartRef = useRef(0);
  const lastConvIdRef = useRef<string | null>(null);

  // Clear local draft/reply/edit when switching conversations
  useEffect(() => {
    if (conversation?.id !== lastConvIdRef.current) {
      lastConvIdRef.current = conversation?.id || null;
      setReplyTo(null);
      setEditingMsg(null);
      setSearchOpen(false);
      setSearchQuery('');
      setEmojiOpen(false);
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    }
  }, [conversation?.id]);

  // Auto-scroll when new messages arrive and user is near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 180) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  // Auto-grow textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(132, ta.scrollHeight)}px`;
  }, [draft]);

  // Clean up media recorder on unmount
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !m.deleted && m.text.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  const timelineItems = useMemo(() => {
    type Item =
      | { kind: 'message'; id: string; createdAt: string; msg: ChatMessage }
      | { kind: 'thread'; id: string; createdAt: string; thread: ChatConversation };
    const items: Item[] = messages.map((msg) => ({
      kind: 'message',
      id: `m-${msg.id}`,
      createdAt: msg.createdAt,
      msg,
    }));
    if (!parentConversation && childThreads.length > 0) {
      for (const thread of childThreads) {
        items.push({
          kind: 'thread',
          id: `t-${thread.id}`,
          createdAt: thread.createdAt,
          thread,
        });
      }
    }
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [messages, parentConversation, childThreads]);

  const latestActiveThread = useMemo(() => {
    if (parentConversation || childThreads.length === 0) return null;
    return [...childThreads].sort((a, b) =>
      (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt)
    )[0];
  }, [parentConversation, childThreads]);

  const totalThreadUnread = useMemo(() => {
    if (parentConversation || !threadUnreadCounts) return 0;
    let sum = 0;
    for (const t of childThreads) {
      sum += threadUnreadCounts.get(t.id) || 0;
    }
    return sum;
  }, [parentConversation, childThreads, threadUnreadCounts]);

  const jumpToSearchHit = (idx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = (idx + searchMatches.length) % searchMatches.length;
    setSearchIndex(wrapped);
    onJumpToMessage(searchMatches[wrapped].id);
  };

  if (!conversation) {
    return (
      <main className="flex-1 hidden md:flex flex-col items-center justify-center bg-[#F6F8FA] dark:bg-[#0D1117] px-8 text-center">
        <div className="max-w-sm space-y-5">
          <div className="h-14 w-14 mx-auto rounded-2xl bg-[#0284C7]/10 dark:bg-[#00F2FE]/10 border border-[#0284C7]/15 dark:border-[#00F2FE]/20 text-[#0284C7] dark:text-[#00F2FE] flex items-center justify-center">
            <MessageSquare className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-semibold tracking-tight text-[#0D1117] dark:text-[#F0F6FC]">
              Select a conversation
            </h2>
            <p className="text-[13.5px] text-[#57606A] dark:text-[#8B949E] leading-relaxed">
              Choose a thread from the sidebar or start a new direct message, group chat, or RSS feed bot.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] dark:bg-[#00F2FE] dark:hover:opacity-90 text-white dark:text-[#0D1117] text-xs font-semibold transition-all active:scale-[0.98]"
          >
            New conversation
          </button>
        </div>
      </main>
    );
  }

  const display = getConversationDisplay(conversation, currentUser.id, profilesMap);
  const isThread = Boolean(parentConversation);
  const parentDisplay = parentConversation
    ? getConversationDisplay(parentConversation, currentUser.id, profilesMap)
    : null;
  const otherParticipantCount = conversation.participantIds.filter((id) => id !== currentUser.id).length;
  const headerSnapStatus =
    headerSnapStatusProp !== undefined
      ? headerSnapStatusProp
      : (() => {
          let status: 'unopened' | 'replay' | 'sent' | null = null;
          for (const m of messages) {
            if (m.deleted) continue;
            const snap = m.attachment?.snap;
            if (!snap?.isSnap || !m.attachment?.url) continue;
            if (m.senderId === currentUser.id) {
              if (!status) status = 'sent';
              continue;
            }
            const views = snap.views[currentUser.id] || 0;
            const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
            if (views === 0) return 'unopened';
            if (views === 1 && !replayed) status = 'replay';
          }
          return status;
        })();

  const isRss = isRssConversation(conversation);
  const rssFeedUrl = isRss ? getRssFeedUrl(conversation) : '';
  const isBot = isBotConversation(conversation);
  const botConfig = isBot ? getBotConfig(conversation) : null;
  let presenceLine = '';
  if (botThinking) {
    presenceLine = `${botConfig?.botName || 'Bot'} is thinking...`;
  } else if (typingUsers.length > 0) {
    presenceLine =
      conversation.type === 'group'
        ? `${typingUsers.map((t) => t.userName).join(', ')} typing...`
        : 'typing...';
  } else if (isBot && botConfig) {
    const detail =
      botConfig.provider === 'mcp'
        ? getBotHostLabel(botConfig.endpoint)
        : botConfig.model || 'default';
    presenceLine = `${getBotProviderLabel(botConfig.provider)} · ${detail}`;
  } else if (isRss) {
    presenceLine = `RSS Bot · ${getRssHostLabel(rssFeedUrl)}`;
  } else if (isThread && parentDisplay) {
    presenceLine = `Thread in ${parentDisplay.title}`;
  } else if (conversation.type === 'group') {
    presenceLine = `${conversation.participantIds.length} members`;
  } else if (display.peer?.id === currentUser.id) {
    presenceLine = 'Message yourself';
  } else if (display.peer?.isOnline) {
    presenceLine = 'Online';
  } else {
    presenceLine = formatLastSeen(display.peer?.lastSeen);
  }

  const triggerTyping = () => {
    onTypingChange(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTypingChange(false), 2400);
  };

  const handleSubmit = async () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    onTypingChange(false);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);

    if (editingMsg) {
      const targetId = editingMsg.id;
      setEditingMsg(null);
      await onEditMessage(targetId, trimmed);
      return;
    }

    const r = replyTo;
    setReplyTo(null);
    await onSendText(trimmed, r || undefined);
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit().catch(() => {});
    } else if (e.key === 'Escape') {
      setReplyTo(null);
      setEditingMsg(null);
      setDraft('');
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onNotify('Files must be smaller than 10 MB.');
      return;
    }
    const kind = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('audio/')
      ? 'audio'
      : 'file';
    setUploading(true);
    try {
      const r = replyTo;
      setReplyTo(null);
      await onUploadAndSend(file, kind, undefined, r || undefined);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onNotify('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recordCanceledRef.current = false;
      recordStartRef.current = Date.now();
      setRecordSeconds(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        const canceled = recordCanceledRef.current;
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        setRecording(false);
        setRecordSeconds(0);
        if (canceled || recordChunksRef.current.length === 0) return;
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const ext = (recorder.mimeType || '').includes('mp4') ? 'm4a' : 'webm';
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: blob.type || 'audio/webm',
        });
        setUploading(true);
        try {
          await onUploadAndSend(file, 'audio', duration);
        } catch (err) {
          onNotify(err instanceof Error ? err.message : 'Failed to send voice note.');
        } finally {
          setUploading(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      onNotify('Microphone permission denied.');
    }
  };

  const stopRecording = (cancel: boolean) => {
    recordCanceledRef.current = cancel;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <main className="flex-1 h-full flex flex-col min-w-0 bg-[#F6F8FA] dark:bg-[#0D1117]">
      {/* Thread Header */}
      <header className="h-[56px] px-3 sm:px-4 flex items-center justify-between gap-3 bg-white/90 dark:bg-[#161B22]/90 backdrop-blur-md border-b border-black/[0.07] dark:border-white/[0.07] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {isThread && onBackToParent ? (
            <button
              type="button"
              onClick={onBackToParent}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] shrink-0 transition-colors"
              title={`Back to ${parentDisplay?.title || 'chat'}`}
              aria-label="Back to parent conversation"
            >
              <ArrowLeft className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] shrink-0"
              aria-label="Back to chats"
            >
              <ArrowLeft className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>
          )}
          {isThread ? (
            <button
              type="button"
              onClick={onToggleInfo}
              className="h-9 w-9 rounded-xl bg-[#0284C7]/10 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
              aria-label="Thread details"
            >
              <Hash className="h-4 w-4" strokeWidth={1.9} />
            </button>
          ) : isBot ? (
            <button
              type="button"
              onClick={onToggleInfo}
              className="h-9 w-9 rounded-xl bg-[#0284C7]/12 dark:bg-[#00F2FE]/12 border border-[#0284C7]/20 dark:border-[#00F2FE]/20 text-[#0284C7] dark:text-[#00F2FE] flex items-center justify-center shrink-0 hover:bg-[#0284C7]/20 transition-colors"
              aria-label="AI Bot details"
            >
              <Bot className="h-4.5 w-4.5" strokeWidth={1.85} />
            </button>
          ) : isRss ? (
            <button
              type="button"
              onClick={onToggleInfo}
              className="h-9 w-9 rounded-xl bg-amber-500/12 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 hover:bg-amber-500/20 transition-colors"
              aria-label="RSS feed details"
            >
              <Rss className="h-4 w-4" strokeWidth={1.85} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenSnapProfile ? onOpenSnapProfile() : onToggleInfo())}
              title={
                headerSnapStatus === 'unopened'
                  ? 'New Snap — tap to view'
                  : headerSnapStatus === 'replay'
                  ? 'Tap to replay Snap (1 left)'
                  : headerSnapStatus === 'sent'
                  ? 'Snap sent — tap to view'
                  : 'Tap to send a Snap'
              }
              aria-label={
                headerSnapStatus === 'unopened'
                  ? 'Open new Snap'
                  : headerSnapStatus === 'replay'
                  ? 'Replay Snap'
                  : headerSnapStatus === 'sent'
                  ? 'View sent Snap'
                  : 'Open Snap camera'
              }
              className={`relative rounded-full p-[2px] shrink-0 transition-transform active:scale-95 ${
                headerSnapStatus === 'unopened'
                  ? 'bg-gradient-to-tr from-[#00F2FE] via-rose-500 to-amber-400'
                  : headerSnapStatus === 'replay'
                  ? 'ring-2 ring-dashed ring-rose-400/90'
                  : headerSnapStatus === 'sent'
                  ? 'bg-gradient-to-tr from-[#0284C7] via-[#00F2FE] to-[#10B981]'
                  : 'hover:ring-2 hover:ring-[#00F2FE]/60'
              }`}
            >
              <div
                className={
                  headerSnapStatus === 'unopened' || headerSnapStatus === 'sent'
                    ? 'rounded-full ring-2 ring-white dark:ring-[#161B22]'
                    : ''
                }
              >
                <Avatar
                  name={display.title}
                  seed={conversation.type === 'group' ? conversation.id : display.peer?.id || conversation.id}
                  src={display.avatarUrl}
                  size="sm"
                  isGroup={conversation.type === 'group'}
                  isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                />
              </div>
              {headerSnapStatus && (
                <span
                  className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-[#161B22] ${
                    headerSnapStatus === 'unopened'
                      ? 'bg-rose-500'
                      : headerSnapStatus === 'replay'
                      ? 'bg-rose-400'
                      : 'bg-[#00F2FE]'
                  }`}
                />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleInfo}
            className="min-w-0 text-left hover:opacity-90 transition-opacity"
          >
            <div className="font-display font-semibold text-sm text-[#0D1117] dark:text-[#F0F6FC] truncate leading-tight">
              {display.title}
            </div>
            <div
              className={`text-[11.5px] truncate leading-tight mt-0.5 ${
                typingUsers.length > 0 || presenceLine === 'Online'
                  ? 'text-[#059669] dark:text-[#10B981] font-medium'
                  : 'text-[#6E7781] dark:text-[#8B949E]'
              }`}
            >
              {presenceLine}
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleFollowThread && (() => {
            const isFollowed = Boolean(followedThreadIds?.has(conversation.id));
            const targetLabel = isRss
              ? 'RSS feed'
              : isThread
              ? 'thread'
              : conversation.type === 'group'
              ? 'group'
              : 'chat';
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFollowThread(conversation.id);
                }}
                className={`h-7.5 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-all active:scale-95 mr-0.5 ${
                  isFollowed
                    ? 'bg-[#059669]/12 dark:bg-[#10B981]/15 text-[#059669] dark:text-[#10B981] border border-[#059669]/20 dark:border-[#10B981]/25 hover:bg-[#059669]/20'
                    : 'bg-[#0284C7] hover:bg-[#0369A1] dark:bg-[#00F2FE] dark:hover:opacity-90 text-white dark:text-[#0D1117] font-semibold'
                }`}
                title={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
                aria-label={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
              >
                {isFollowed ? <Check className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                <span>{isFollowed ? 'Following' : 'Follow'}</span>
              </button>
            );
          })()}
          {isRss && onSyncRssFeed && (
            <button
              type="button"
              onClick={onSyncRssFeed}
              disabled={isRssSyncing}
              className="h-7.5 px-2.5 rounded-lg bg-amber-500/12 border border-amber-500/20 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 mr-0.5"
              title="Fetch latest RSS articles"
              aria-label="Refresh RSS feed"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRssSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isRssSyncing ? 'Syncing...' : 'Fetch'}</span>
            </button>
          )}
          {isBot && onOpenBotSettings && (
            <button
              type="button"
              onClick={onOpenBotSettings}
              className={`h-7.5 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1.5 transition-colors mr-0.5 ${
                !botHasKey && botConfig?.provider !== 'mcp'
                  ? 'bg-amber-500/15 border border-amber-500/25 text-amber-700 dark:text-amber-400'
                  : 'bg-[#0284C7]/10 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE] hover:bg-[#0284C7]/20'
              }`}
              title="Configure Bot API key & model"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {!botHasKey && botConfig?.provider !== 'mcp' ? 'Add Key' : 'API'}
              </span>
            </button>
          )}
          {!isRss && !isBot && onToggleDeleteAfterViewing && (
            <button
              type="button"
              onClick={onToggleDeleteAfterViewing}
              className={`h-8 w-8 rounded-lg flex items-center justify-center transition-all active:scale-95 ${
                deleteAfterViewing
                  ? 'bg-rose-500/12 text-rose-500 dark:text-rose-400 hover:bg-rose-500/20'
                  : 'text-[#57606A] dark:text-[#8B949E] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
              title={
                deleteAfterViewing
                  ? 'Delete after viewing: ON (click to keep messages)'
                  : 'Keeping messages (click to delete after viewing)'
              }
              aria-label={deleteAfterViewing ? 'Disable delete after viewing' : 'Enable delete after viewing'}
            >
              <Flame className="h-[17px] w-[17px]" strokeWidth={1.75} />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setSearchQuery('');
            }}
            className={`h-8 w-8 rounded-lg flex items-center justify-center transition-all active:scale-95 ${
              searchOpen
                ? 'bg-[#0284C7]/12 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE]'
                : 'text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
            }`}
            title="Search in conversation"
            aria-label="Search in conversation"
          >
            <Search className="h-[17px] w-[17px]" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onToggleInfo}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-all active:scale-95"
            title={isThread ? 'Thread details' : 'Chat details'}
            aria-label={isThread ? 'Thread details' : 'Chat details'}
          >
            <Info className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={onToggleThreads}
            className={`relative h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
              threadsOpen
                ? 'bg-[#0284C7]/10 text-[#0284C7] dark:text-[#00F2FE]'
                : 'text-[#57606A] dark:text-[#8B949E] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Threads"
            aria-label="Open threads"
          >
            <Menu className="h-5 w-5" />
            {threadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                {threadCount > 99 ? '99+' : threadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Active Threads Status Strip inside main conversation */}
      {!isThread && latestActiveThread && (
        <div className="px-3 sm:px-4 py-2 bg-white dark:bg-[#161B22] border-b border-[#E1E6EB] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleThreads}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity"
          >
            <span className="h-6 w-6 rounded-md bg-[#0284C7]/10 dark:bg-[#10B981]/15 text-[#0284C7] dark:text-[#00F2FE] flex items-center justify-center shrink-0">
              <Hash className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0D1117] dark:text-[#F0F6FC] shrink-0">
                {childThreads.length} active {childThreads.length === 1 ? 'thread' : 'threads'}
              </span>
              <span className="text-xs text-[#6E7781] dark:text-[#8B949E] truncate hidden sm:inline">
                · Latest: {latestActiveThread.title || 'Untitled thread'}
              </span>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {totalThreadUnread > 0 && (
              <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {totalThreadUnread > 99 ? '99+' : totalThreadUnread} new
              </span>
            )}
            {onToggleFollowThread && (() => {
              const latestFollowed = Boolean(followedThreadIds?.has(latestActiveThread.id));
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFollowThread(latestActiveThread.id);
                  }}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    latestFollowed
                      ? 'bg-[#0284C7]/10 dark:bg-[#10B981]/15 text-[#0284C7] dark:text-[#00F2FE] hover:bg-[#0284C7]/20'
                      : 'bg-[#F0F3F6] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] hover:bg-[#E1E6EB] dark:hover:bg-[#253041]'
                  }`}
                  title={latestFollowed ? 'Unfollow latest thread' : 'Follow latest thread'}
                >
                  {latestFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                  {latestFollowed ? 'Following' : 'Follow'}
                </button>
              );
            })()}
            <button
              type="button"
              onClick={onToggleThreads}
              className="text-[11px] font-medium text-[#0284C7] dark:text-[#00F2FE] inline-flex items-center gap-0.5 hover:opacity-80"
            >
              View
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* In-Chat Search Bar */}
      {searchOpen && (
        <div className="panel-enter px-4 py-2 bg-white dark:bg-[#161B22] border-b border-[#E1E6EB] dark:border-white/[0.08] flex items-center gap-2 shrink-0">
          <Search className="h-4 w-4 text-[#6E7781] shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') jumpToSearchHit(searchIndex + 1);
              if (e.key === 'Escape') {
                setSearchOpen(false);
                setSearchQuery('');
              }
            }}
            placeholder="Search messages in this chat"
            className="flex-1 text-sm bg-transparent text-[#0D1117] dark:text-[#F0F6FC] placeholder-[#6E7781] outline-none"
          />
          {searchQuery && (
            <span className="text-xs font-mono tabular-nums text-[#6E7781] shrink-0">
              {searchMatches.length === 0 ? '0 results' : `${searchIndex + 1} / ${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex - 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[#57606A] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937] disabled:opacity-40"
            aria-label="Previous match"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex + 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[#57606A] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937] disabled:opacity-40"
            aria-label="Next match"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setSearchQuery('');
            }}
            className="h-7 w-7 rounded flex items-center justify-center text-[#57606A] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937]"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Messages Canvas */}
      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 260);
          }}
          className="h-full overflow-y-auto relay-scroll chat-wallpaper py-4 flex flex-col"
        >
          {timelineItems.length === 0 ? (
            <div className="m-auto px-6 py-10 text-center space-y-2">
              <div className="inline-block px-4 py-2.5 rounded-xl bg-white/85 dark:bg-[#161B22]/90 text-xs text-[#57606A] dark:text-[#8B949E] shadow-sm">
                No messages yet. Say hello to start the conversation.
              </div>
              {deleteAfterViewing && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#6E7781] dark:text-[#8B949E]">
                  <Flame className="h-3 w-3 text-rose-500/80" />
                  <span>Text messages disappear after viewing and leaving this chat</span>
                </div>
              )}
            </div>
          ) : (
            timelineItems.map((item, idx) => {
              const prev = idx > 0 ? timelineItems[idx - 1] : null;
              const itemDateKey = new Date(item.createdAt).toDateString();
              const prevDateKey = prev ? new Date(prev.createdAt).toDateString() : '';
              const showDate = itemDateKey !== prevDateKey;

              if (item.kind === 'thread') {
                const thread = item.thread;
                const creator = profilesMap.get(thread.createdBy);
                const creatorLabel =
                  thread.createdBy === currentUser.id ? 'You' : creator?.name || 'Someone';
                const tCount = threadMessageCounts?.get(thread.id) || 0;
                const tUnread = threadUnreadCounts?.get(thread.id) || 0;
                const isFollowed = Boolean(followedThreadIds?.has(thread.id));

                return (
                  <div key={item.id}>
                    {showDate && (
                      <div className="flex justify-center my-3">
                        <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#161B22] text-[11.5px] font-medium text-[#57606A] dark:text-[#8B949E] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
                          {formatDateDivider(item.createdAt)}
                        </span>
                      </div>
                    )}
                    <div className="px-4 sm:px-6 my-2 flex justify-center">
                      <div className="w-full max-w-[440px] rounded-xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] hover:border-[#0284C7]/50 dark:hover:border-[#00F2FE]/50 shadow-[0_1px_2px_rgba(11,20,26,0.06)] px-3.5 py-2.5 transition-colors">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#6E7781] dark:text-[#8B949E]">
                          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] shrink-0" />
                            <span className="truncate">
                              <strong className="font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                                {creatorLabel}
                              </strong>{' '}
                              started a thread
                            </span>
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            {formatTimeShort(thread.createdAt)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => (onOpenThread ? onOpenThread(thread.id) : onToggleThreads())}
                            className="flex-1 min-w-0 flex items-center gap-2.5 text-left group"
                          >
                            <div className="h-8 w-8 rounded-lg bg-[#0284C7]/10 dark:bg-[#00F2FE]/12 text-[#0284C7] dark:text-[#00F2FE] flex items-center justify-center shrink-0">
                              <Hash className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[13.5px] font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate group-hover:text-[#0284C7] dark:group-hover:text-[#00F2FE] transition-colors">
                                {thread.title || 'Untitled thread'}
                              </div>
                              <div className="text-[11.5px] text-[#6E7781] dark:text-[#8B949E] truncate">
                                {tCount > 0
                                  ? `${tCount} ${tCount === 1 ? 'message' : 'messages'} · ${thread.lastMessageText}`
                                  : thread.description || 'Open thread to join the conversation'}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {tUnread > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                                {tUnread > 99 ? '99+' : tUnread}
                              </span>
                            )}
                            {onToggleFollowThread && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleFollowThread(thread.id);
                                }}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 ${
                                  isFollowed
                                    ? 'bg-[#0284C7]/10 dark:bg-[#10B981]/15 text-[#0284C7] dark:text-[#00F2FE] hover:bg-[#0284C7]/20'
                                    : 'bg-[#F0F3F6] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] hover:bg-[#E1E6EB] dark:hover:bg-[#253041]'
                                }`}
                              >
                                {isFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                                {isFollowed ? 'Following' : 'Follow'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => (onOpenThread ? onOpenThread(thread.id) : onToggleThreads())}
                              className="h-7 w-7 rounded-lg flex items-center justify-center text-[#8B949E] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937] hover:text-[#0284C7] dark:hover:text-[#00F2FE] transition-colors"
                              aria-label="Open thread"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              const msg = item.msg;
              const prevMsg = prev && prev.kind === 'message' ? prev.msg : null;
              const isOwn = msg.senderId === currentUser.id;
              const sameSenderAsPrev =
                !showDate &&
                prevMsg !== null &&
                prevMsg.senderId === msg.senderId &&
                new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() < 5 * 60 * 1000;

              return (
                <div key={item.id}>
                  {showDate && (
                    <div className="flex justify-center my-3">
                      <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#161B22] text-[11.5px] font-medium text-[#57606A] dark:text-[#8B949E] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
                        {formatDateDivider(msg.createdAt)}
                      </span>
                    </div>
                  )}
                  <MessageBubble
                    message={msg}
                    isOwn={isOwn}
                    isGroup={conversation.type === 'group'}
                    showSenderName={!sameSenderAsPrev}
                    showTail={!sameSenderAsPrev}
                    currentUserId={currentUser.id}
                    otherParticipantCount={otherParticipantCount}
                    isHighlighted={highlightedMessageId === msg.id}
                    onReply={(m) => {
                      setEditingMsg(null);
                      setReplyTo(m);
                      textareaRef.current?.focus();
                    }}
                    onEdit={(m) => {
                      setReplyTo(null);
                      setEditingMsg(m);
                      setDraft(m.text);
                      textareaRef.current?.focus();
                    }}
                    onDelete={(m) => onDeleteMessage(m.id)}
                    onReact={onReact}
                    onStar={onStar}
                    onJumpTo={onJumpToMessage}
                    onPreviewImage={onPreviewImage}
                    onOpenSnap={onOpenSnapMessage}
                  />
                </div>
              );
            })
          )}
          {botThinking && (
            <div className="flex w-full px-3 sm:px-6 md:px-10 mt-2.5 justify-start">
              <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl rounded-tl-[5px] bg-white dark:bg-[#161B22] border border-black/[0.07] dark:border-white/[0.07] text-xs text-[#6E7781] dark:text-[#8B949E]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0284C7] dark:text-[#00F2FE]" />
                <span>{botConfig?.botName || 'AI Bot'} is thinking...</span>
              </div>
            </div>
          )}
          {!isRss && !isBot && deleteAfterViewing && timelineItems.length > 0 && (
            <div className="flex justify-center mt-3 mb-1 px-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/75 dark:bg-[#161B22]/80 text-[10.5px] text-[#6E7781] dark:text-[#8B949E] shadow-[0_1px_0.5px_rgba(11,20,26,0.05)]">
                <Flame className="h-3 w-3 text-rose-500/80 shrink-0" />
                <span>Delete after viewing is on · viewed text disappears when you leave</span>
              </span>
            </div>
          )}
          <div className="h-3 shrink-0" />
        </div>

        {showScrollBtn && (
          <button
            type="button"
            onClick={() => {
              if (scrollRef.current) {
                scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
              }
            }}
            className="h-10 w-10 rounded-full bg-white dark:bg-[#1F2937] border border-[#E1E6EB] dark:border-white/[0.1] shadow-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:bg-[#F0F3F6] dark:hover:bg-[#253041] absolute bottom-4 right-5 transition-colors"
            aria-label="Scroll to latest messages"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="panel-enter px-4 py-2 bg-white dark:bg-[#161B22] border-t border-black/[0.07] dark:border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 px-3 py-1.5 rounded-lg bg-[#F0F3F6] dark:bg-[#0D1117] border border-black/[0.05] dark:border-white/[0.06]">
            <div className="text-[11px] font-semibold text-[#0284C7] dark:text-[#00F2FE] truncate">
              {editingMsg ? 'Editing message' : `Replying to ${replyTo!.senderName}`}
            </div>
            <div className="text-xs text-[#57606A] dark:text-[#8B949E] truncate">
              {editingMsg
                ? editingMsg.text
                : replyTo!.text || replyTo!.attachment?.name || (replyTo!.type === 'audio' ? 'Voice message' : 'Photo')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              if (editingMsg) {
                setEditingMsg(null);
                setDraft('');
              }
            }}
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Missing API Key Banner for Gemini / OpenAI Bots */}
      {isBot && botConfig && botConfig.provider !== 'mcp' && !botHasKey && (
        <div className="px-4 py-2 bg-amber-500/10 border-t border-amber-500/20 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-xs text-amber-800 dark:text-amber-300">
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              Add your {getBotProviderLabel(botConfig.provider)} API key on this device to talk to this bot.
            </span>
          </div>
          {onOpenBotSettings && (
            <button
              type="button"
              onClick={onOpenBotSettings}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
            >
              Add key
            </button>
          )}
        </div>
      )}

      {/* MCP Tools Quick-Bar */}
      {isBot && botConfig?.provider === 'mcp' && (
        <div className="px-3 sm:px-4 py-1.5 bg-[#F6F8FA] dark:bg-[#0D1117]/80 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center gap-1.5 overflow-x-auto relay-scroll shrink-0">
          <button
            type="button"
            onClick={() => onRefreshMcpTools?.()}
            title="Refresh MCP tools"
            className="h-6 px-2 rounded-md bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] text-[10.5px] font-medium text-[#57606A] dark:text-[#8B949E] hover:text-[#0284C7] dark:hover:text-[#00F2FE] inline-flex items-center gap-1 shrink-0"
          >
            <Wrench className="h-3 w-3" />
            <span>Tools{mcpTools.length > 0 ? ` (${mcpTools.length})` : ''}</span>
          </button>
          {mcpTools.slice(0, 12).map((tool) => (
            <button
              key={tool.name}
              type="button"
              onClick={() => {
                const props = (tool.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties || {};
                const template: Record<string, string> = {};
                for (const key of Object.keys(props).slice(0, 3)) {
                  template[key] = '';
                }
                setDraft(`/call ${tool.name} ${JSON.stringify(template)}`);
                textareaRef.current?.focus();
              }}
              title={tool.description || tool.name}
              className="h-6 px-2 rounded-md bg-[#0284C7]/10 dark:bg-[#00F2FE]/10 text-[#0284C7] dark:text-[#00F2FE] hover:bg-[#0284C7]/20 text-[10.5px] font-mono shrink-0 transition-colors"
            >
              /{tool.name}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="relative px-3 sm:px-4 py-2.5 bg-white dark:bg-[#161B22] border-t border-black/[0.07] dark:border-white/[0.07] flex items-end gap-1.5 shrink-0">
        {emojiOpen && (
          <div className="absolute bottom-full left-3 mb-2 z-30">
            <EmojiPicker
              onSelect={(emoji) => {
                setDraft((prev) => prev + emoji);
                textareaRef.current?.focus();
              }}
              onClose={() => setEmojiOpen(false)}
            />
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFileChange}
        />

        {recording ? (
          <div className="flex-1 flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-[#F0F3F6] dark:bg-[#0D1117] border border-black/[0.06] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
              title="Discard recording"
              aria-label="Discard recording"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span>Recording {formatDuration(recordSeconds)}</span>
            </div>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              className="h-8 px-3.5 rounded-lg bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Square className="h-3 w-3 fill-current" />
              Send
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors shrink-0 active:scale-95"
              title="Emoji"
              aria-label="Open emoji picker"
            >
              <Smile className="h-[18px] w-[18px]" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors shrink-0 disabled:opacity-50 active:scale-95"
              title="Attach image or file"
              aria-label="Attach file"
            >
              {uploading ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" />
              ) : (
                <Paperclip className="h-[18px] w-[18px]" strokeWidth={1.75} />
              )}
            </button>
            {onOpenSnapCamera && (
              <button
                type="button"
                onClick={onOpenSnapCamera}
                disabled={uploading}
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#00F2FE] hover:bg-black/[0.05] dark:hover:bg-[#00F2FE]/10 transition-colors shrink-0 disabled:opacity-50 active:scale-95"
                title="Send disappearing Snap (photo or video)"
                aria-label="Send Snap"
              >
                <Camera className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </button>
            )}

            <div className="flex-1 bg-[#F0F3F6] dark:bg-[#0D1117] border border-transparent dark:border-white/[0.08] focus-within:border-[#0284C7]/50 dark:focus-within:border-[#00F2FE]/45 focus-within:ring-2 focus-within:ring-[#0284C7]/12 dark:focus-within:ring-[#00F2FE]/12 rounded-xl px-3.5 py-2 flex items-center transition-all">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (e.target.value.trim()) triggerTyping();
                }}
                onKeyDown={handleKeyDown}
                placeholder={editingMsg ? 'Edit your message...' : 'Write a message...'}
                className="w-full max-h-[132px] resize-none bg-transparent text-[14px] leading-snug text-[#0D1117] dark:text-[#F0F6FC] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none relay-scroll"
              />
            </div>

            {draft.trim() ? (
              <button
                type="button"
                onClick={() => handleSubmit()}
                className="h-9 w-9 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] dark:bg-[#00F2FE] dark:hover:opacity-90 text-white dark:text-[#0D1117] flex items-center justify-center transition-all active:scale-95 shrink-0"
                title="Send message"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" strokeWidth={2} />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={uploading}
                className="h-9 w-9 rounded-lg flex items-center justify-center text-[#57606A] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors shrink-0 disabled:opacity-50 active:scale-95"
                title="Record voice note"
                aria-label="Record voice note"
              >
                <Mic className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
