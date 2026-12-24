import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Hash,
  Info,
  Loader2,
  Menu,
  MessageSquare,
  Mic,
  Paperclip,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateDivider,
  formatDuration,
  formatLastSeen,
  formatTimeShort,
  getConversationDisplay,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser, TypingState } from '../types/chat';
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
  onOpenSnapMessage?: (message: ChatMessage, isReplay: boolean) => void;
  onOpenSnapCamera?: () => void;
  deleteAfterViewing?: boolean;
  onToggleDeleteAfterViewing?: () => void;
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
  onOpenSnapMessage,
  onOpenSnapCamera,
  deleteAfterViewing = true,
  onToggleDeleteAfterViewing,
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
      <main className="flex-1 hidden md:flex flex-col items-center justify-center bg-[#F0F2F5] dark:bg-[#222E35] border-b-[6px] border-[#008069] dark:border-[#00A884] px-8 text-center">
        <div className="max-w-md space-y-5">
          <div className="h-16 w-16 mx-auto rounded-2xl bg-[#008069]/12 dark:bg-[#00A884]/15 text-[#008069] dark:text-[#00A884] flex items-center justify-center">
            <MessageSquare className="h-8 w-8" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-semibold text-[#111B21] dark:text-[#E9EDEF]">
              Relay Web
            </h2>
            <p className="text-sm text-[#54656F] dark:text-[#AEBAC1] leading-relaxed">
              Select a conversation from the sidebar or start a new direct or group chat to message in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewChat}
            className="px-5 py-2.5 rounded-lg bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A] text-sm font-semibold transition-colors"
          >
            Start a new conversation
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
  const headerSnapStatus = (() => {
    let status: 'unopened' | 'replay' | null = null;
    for (const m of messages) {
      if (m.deleted || m.senderId === currentUser.id) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
      const views = snap.views[currentUser.id] || 0;
      const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
      if (views === 0) return 'unopened';
      if (views === 1 && !replayed) status = 'replay';
    }
    return status;
  })();

  let presenceLine = '';
  if (typingUsers.length > 0) {
    presenceLine =
      conversation.type === 'group'
        ? `${typingUsers.map((t) => t.userName).join(', ')} typing...`
        : 'typing...';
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
    <main className="flex-1 h-full flex flex-col min-w-0 bg-[#EFEAE2] dark:bg-[#0B141A]">
      {/* Thread Header */}
      <header className="h-[60px] px-3 sm:px-4 flex items-center justify-between gap-3 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-[#E9EDEF] dark:border-[#222E35] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {isThread && onBackToParent ? (
            <button
              type="button"
              onClick={onBackToParent}
              className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              title={`Back to ${parentDisplay?.title || 'chat'}`}
              aria-label="Back to parent conversation"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 shrink-0"
              aria-label="Back to chats"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          {isThread ? (
            <button
              type="button"
              onClick={onToggleInfo}
              className="h-9 w-9 rounded-full bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
              aria-label="Thread details"
            >
              <Hash className="h-4.5 w-4.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (onOpenSnapProfile ? onOpenSnapProfile() : onToggleInfo())}
              title={
                headerSnapStatus === 'unopened'
                  ? 'Tap to open Snap'
                  : headerSnapStatus === 'replay'
                  ? 'Tap to replay Snap (1 left)'
                  : 'Tap to send a Snap'
              }
              aria-label={
                headerSnapStatus === 'unopened'
                  ? 'Open new Snap'
                  : headerSnapStatus === 'replay'
                  ? 'Replay Snap'
                  : 'Open Snap camera'
              }
              className={`rounded-full p-[2px] shrink-0 transition-transform active:scale-95 ${
                headerSnapStatus === 'unopened'
                  ? 'bg-gradient-to-tr from-rose-500 via-fuchsia-500 to-amber-400'
                  : headerSnapStatus === 'replay'
                  ? 'ring-2 ring-dashed ring-rose-400/80'
                  : 'hover:ring-2 hover:ring-[#FFFC00]/80'
              }`}
            >
              <div className={headerSnapStatus === 'unopened' ? 'rounded-full ring-2 ring-[#F0F2F5] dark:ring-[#202C33]' : ''}>
                <Avatar
                  name={display.title}
                  seed={conversation.type === 'group' ? conversation.id : display.peer?.id || conversation.id}
                  src={display.avatarUrl}
                  size="sm"
                  isGroup={conversation.type === 'group'}
                  isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                />
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleInfo}
            className="min-w-0 text-left hover:opacity-90 transition-opacity"
          >
            <div className="font-display font-semibold text-sm sm:text-[15px] text-[#111B21] dark:text-[#E9EDEF] truncate leading-tight">
              {display.title}
            </div>
            <div
              className={`text-xs truncate leading-tight ${
                typingUsers.length > 0 || presenceLine === 'Online'
                  ? 'text-[#008069] dark:text-[#00A884] font-medium'
                  : 'text-[#667781] dark:text-[#8696A0]'
              }`}
            >
              {presenceLine}
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleFollowThread && (() => {
            const isFollowed = Boolean(followedThreadIds?.has(conversation.id));
            const targetLabel = isThread ? 'thread' : conversation.type === 'group' ? 'group' : 'chat';
            return (
              <button
                type="button"
                onClick={() => onToggleFollowThread(conversation.id)}
                className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors mr-1 ${
                  isFollowed
                    ? 'bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/20'
                    : 'bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A]'
                }`}
                title={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
                aria-label={isFollowed ? `Unfollow ${targetLabel}` : `Follow ${targetLabel}`}
              >
                {isFollowed ? <Check className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                <span>{isFollowed ? 'Following' : 'Follow'}</span>
              </button>
            );
          })()}
          {onToggleDeleteAfterViewing && (
            <button
              type="button"
              onClick={onToggleDeleteAfterViewing}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
                deleteAfterViewing
                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                  : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
              title={
                deleteAfterViewing
                  ? 'Delete after viewing: ON (click to keep messages)'
                  : 'Keeping messages (click to delete after viewing)'
              }
              aria-label={deleteAfterViewing ? 'Disable delete after viewing' : 'Enable delete after viewing'}
            >
              <Flame className="h-4.5 w-4.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => !v);
              setSearchQuery('');
            }}
            className={`h-9 w-9 rounded-full flex items-center justify-center transition-colors ${
              searchOpen
                ? 'bg-[#008069]/12 text-[#008069] dark:text-[#00A884]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Search in conversation"
            aria-label="Search in conversation"
          >
            <Search className="h-4.5 w-4.5" />
          </button>
          <button
            type="button"
            onClick={onToggleInfo}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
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
                ? 'bg-[#008069]/12 text-[#008069] dark:text-[#00A884]'
                : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            title="Threads"
            aria-label="Open threads"
          >
            <Menu className="h-5 w-5" />
            {threadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[9.5px] font-bold flex items-center justify-center tabular-nums">
                {threadCount > 99 ? '99+' : threadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Active Threads Status Strip inside main conversation */}
      {!isThread && latestActiveThread && (
        <div className="px-3 sm:px-4 py-2 bg-white dark:bg-[#182229] border-b border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleThreads}
            className="flex-1 min-w-0 flex items-center gap-2.5 text-left hover:opacity-85 transition-opacity"
          >
            <span className="h-6 w-6 rounded-md bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0">
              <Hash className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-xs font-semibold text-[#111B21] dark:text-[#E9EDEF] shrink-0">
                {childThreads.length} active {childThreads.length === 1 ? 'thread' : 'threads'}
              </span>
              <span className="text-xs text-[#667781] dark:text-[#8696A0] truncate hidden sm:inline">
                · Latest: {latestActiveThread.title || 'Untitled thread'}
              </span>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {totalThreadUnread > 0 && (
              <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                {totalThreadUnread > 99 ? '99+' : totalThreadUnread} new
              </span>
            )}
            {onToggleFollowThread && (() => {
              const latestFollowed = Boolean(followedThreadIds?.has(latestActiveThread.id));
              return (
                <button
                  type="button"
                  onClick={() => onToggleFollowThread(latestActiveThread.id)}
                  className={`h-6 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    latestFollowed
                      ? 'bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/20'
                      : 'bg-[#F0F2F5] dark:bg-[#222E35] text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#E2E6EA] dark:hover:bg-[#2A3942]'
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
              className="text-[11px] font-medium text-[#008069] dark:text-[#00A884] inline-flex items-center gap-0.5 hover:opacity-80"
            >
              View
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* In-Chat Search Bar */}
      {searchOpen && (
        <div className="panel-enter px-4 py-2 bg-white dark:bg-[#111B21] border-b border-[#E9EDEF] dark:border-[#222E35] flex items-center gap-2 shrink-0">
          <Search className="h-4 w-4 text-[#667781] shrink-0" />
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
            className="flex-1 text-sm bg-transparent text-[#111B21] dark:text-[#E9EDEF] placeholder-[#667781] outline-none"
          />
          {searchQuery && (
            <span className="text-xs font-mono tabular-nums text-[#667781] shrink-0">
              {searchMatches.length === 0 ? '0 results' : `${searchIndex + 1} / ${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex - 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] disabled:opacity-40"
            aria-label="Previous match"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => jumpToSearchHit(searchIndex + 1)}
            disabled={searchMatches.length === 0}
            className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] disabled:opacity-40"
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
            className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33]"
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
              <div className="inline-block px-4 py-2.5 rounded-xl bg-white/85 dark:bg-[#182229]/90 text-xs text-[#54656F] dark:text-[#AEBAC1] shadow-sm">
                No messages yet. Say hello to start the conversation.
              </div>
              {deleteAfterViewing && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#667781] dark:text-[#8696A0]">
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
                        <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11.5px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
                          {formatDateDivider(item.createdAt)}
                        </span>
                      </div>
                    )}
                    <div className="px-4 sm:px-6 my-2 flex justify-center">
                      <div className="w-full max-w-[440px] rounded-xl bg-white dark:bg-[#182229] border border-[#E2E8E6] dark:border-[#26343C] hover:border-[#008069]/50 dark:hover:border-[#00A884]/50 shadow-[0_1px_2px_rgba(11,20,26,0.06)] px-3.5 py-2.5 transition-colors">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#667781] dark:text-[#8696A0]">
                          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#008069] dark:bg-[#00A884] shrink-0" />
                            <span className="truncate">
                              <strong className="font-semibold text-[#111B21] dark:text-[#E9EDEF]">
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
                            <div className="h-8 w-8 rounded-lg bg-[#008069]/10 dark:bg-[#00A884]/15 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0">
                              <Hash className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[13.5px] font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate group-hover:text-[#008069] dark:group-hover:text-[#00A884] transition-colors">
                                {thread.title || 'Untitled thread'}
                              </div>
                              <div className="text-[11.5px] text-[#667781] dark:text-[#8696A0] truncate">
                                {tCount > 0
                                  ? `${tCount} ${tCount === 1 ? 'message' : 'messages'} · ${thread.lastMessageText}`
                                  : thread.description || 'Open thread to join the conversation'}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {tUnread > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[10px] font-semibold flex items-center justify-center tabular-nums">
                                {tUnread > 99 ? '99+' : tUnread}
                              </span>
                            )}
                            {onToggleFollowThread && (
                              <button
                                type="button"
                                onClick={() => onToggleFollowThread(thread.id)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 ${
                                  isFollowed
                                    ? 'bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/20'
                                    : 'bg-[#F0F2F5] dark:bg-[#222E35] text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#E2E6EA] dark:hover:bg-[#2A3942]'
                                }`}
                              >
                                {isFollowed ? <Check className="h-3 w-3" /> : <Bell className="h-3 w-3" />}
                                {isFollowed ? 'Following' : 'Follow'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => (onOpenThread ? onOpenThread(thread.id) : onToggleThreads())}
                              className="h-7 w-7 rounded-lg flex items-center justify-center text-[#8696A0] hover:bg-[#F0F2F5] dark:hover:bg-[#222E35] hover:text-[#008069] dark:hover:text-[#00A884] transition-colors"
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
                      <span className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#182229] text-[11.5px] font-medium text-[#54656F] dark:text-[#8696A0] shadow-[0_1px_0.5px_rgba(11,20,26,0.08)]">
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
          {deleteAfterViewing && timelineItems.length > 0 && (
            <div className="flex justify-center mt-3 mb-1 px-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/75 dark:bg-[#182229]/80 text-[10.5px] text-[#667781] dark:text-[#8696A0] shadow-[0_1px_0.5px_rgba(11,20,26,0.05)]">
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
            className="h-10 w-10 rounded-full bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2F3B43] shadow-lg flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F5F6F6] dark:hover:bg-[#2A3942] absolute bottom-4 right-5 transition-colors"
            aria-label="Scroll to latest messages"
          >
            <ArrowDown className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="panel-enter px-4 py-2 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#182229]">
            <div className="text-[11px] font-semibold text-[#008069] dark:text-[#00A884] truncate">
              {editingMsg ? 'Editing message' : `Replying to ${replyTo!.senderName}`}
            </div>
            <div className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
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
            className="h-8 w-8 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 shrink-0"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="relative px-3 sm:px-4 py-2.5 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-[#E9EDEF] dark:border-[#222E35] flex items-end gap-2 shrink-0">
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
          <div className="flex-1 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#2A3942]">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              className="h-8 w-8 rounded-full flex items-center justify-center text-red-500 hover:bg-red-500/10"
              title="Discard recording"
              aria-label="Discard recording"
            >
              <Trash2 className="h-4.5 w-4.5" />
            </button>
            <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              <span>Recording {formatDuration(recordSeconds)}</span>
            </div>
            <button
              type="button"
              onClick={() => stopRecording(false)}
              className="h-9 px-3.5 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold inline-flex items-center gap-1.5"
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
              className="h-10 w-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0"
              title="Emoji"
              aria-label="Open emoji picker"
            >
              <Smile className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="h-10 w-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-50"
              title="Attach image or file"
              aria-label="Attach file"
            >
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}
            </button>
            {onOpenSnapCamera && (
              <button
                type="button"
                onClick={onOpenSnapCamera}
                disabled={uploading}
                className="h-10 w-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-50"
                title="Send disappearing Snap (photo or video)"
                aria-label="Send Snap"
              >
                <Camera className="h-5 w-5" />
              </button>
            )}

            <div className="flex-1 bg-white dark:bg-[#2A3942] rounded-xl px-3.5 py-2 flex items-center">
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (e.target.value.trim()) triggerTyping();
                }}
                onKeyDown={handleKeyDown}
                placeholder={editingMsg ? 'Edit your message' : 'Type a message'}
                className="w-full max-h-[132px] resize-none bg-transparent text-[14.5px] leading-snug text-[#111B21] dark:text-[#E9EDEF] placeholder-[#667781] dark:placeholder-[#8696A0] outline-none relay-scroll"
              />
            </div>

            {draft.trim() ? (
              <button
                type="button"
                onClick={() => handleSubmit()}
                className="h-10 w-10 rounded-full bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A] flex items-center justify-center transition-colors shrink-0"
                title="Send message"
                aria-label="Send message"
              >
                <Send className="h-4.5 w-4.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startRecording}
                disabled={uploading}
                className="h-10 w-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 disabled:opacity-50"
                title="Record voice note"
                aria-label="Record voice note"
              >
                <Mic className="h-5 w-5" />
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
