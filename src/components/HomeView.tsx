import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Database,
  FileText,
  Hash,
  Heart,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquarePlus,
  Mic,
  Moon,
  Plus,
  Reply,
  Star,
  Sun,
  X,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  formatSidebarTimestamp,
  getConversationDisplay,
  isThreadConversation,
} from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser, ProfilePost, UserStatus } from '../types/chat';
import { Avatar } from './Avatar';

const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;

type FeedFilter = 'all' | 'messages' | 'posts' | 'photos';

type FeedItem =
  | { kind: 'post'; id: string; createdAt: string; post: ProfilePost }
  | { kind: 'message'; id: string; createdAt: string; message: ChatMessage; conversation: ChatConversation };

interface HomeViewProps {
  currentUser: ChatUser;
  theme: 'light' | 'dark';
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profiles: ChatUser[];
  profilesMap: Map<string, ChatUser>;
  posts?: ProfilePost[];
  statuses?: UserStatus[];
  onOpenChat: (conversationId: string) => void;
  onJumpToMessage?: (conversationId: string, messageId: string) => void;
  onStarMessage?: (messageId: string) => Promise<void>;
  onStartDirect?: (userId: string) => Promise<void>;
  onGoToChats: () => void;
  onGoToThreads?: () => void;
  onGoToProfile?: () => void;
  onOpenNewChat: () => void;
  onOpenSetup: () => void;
  onToggleTheme: () => void;
  onOpenPost?: (post: ProfilePost) => void;
  onToggleLikePost?: (postId: string) => void;
  onCreatePost?: (caption: string, file?: File) => Promise<void>;
  onOpenStatusComposer?: () => void;
  onOpenStatusViewer?: (authorId: string) => void;
}

export function HomeView({
  currentUser,
  theme,
  conversations,
  messages,
  profiles,
  profilesMap,
  posts = [],
  statuses = [],
  onOpenChat,
  onJumpToMessage,
  onStarMessage,
  onStartDirect,
  onGoToChats,
  onGoToThreads,
  onGoToProfile,
  onOpenNewChat,
  onOpenSetup,
  onToggleTheme,
  onOpenPost,
  onToggleLikePost,
  onCreatePost,
  onOpenStatusComposer,
  onOpenStatusViewer,
}: HomeViewProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [burstId, setBurstId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCopyText = (id: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
  };

  const triggerLikeBurst = (postId: string, alreadyLiked: boolean) => {
    if (!alreadyLiked) onToggleLikePost?.(postId);
    setBurstId(postId);
    setTimeout(() => setBurstId((cur) => (cur === postId ? null : cur)), 650);
  };

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const conversationsMap = useMemo(() => {
    const map = new Map<string, ChatConversation>();
    for (const c of conversations) map.set(c.id, c);
    return map;
  }, [conversations]);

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

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const n of unreadByConv.values()) sum += n;
    return sum;
  }, [unreadByConv]);

  const starredCount = useMemo(
    () => messages.filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUser.id)).length,
    [messages, currentUser.id]
  );

  const mainConversations = useMemo(
    () => conversations.filter((c) => !isThreadConversation(c) && !c.archivedBy.includes(currentUser.id)),
    [conversations, currentUser.id]
  );

  const threadCount = useMemo(
    () => conversations.filter((c) => isThreadConversation(c)).length,
    [conversations]
  );

  // Unread conversations first, then most recently active (for desktop quick-jump rail)
  const orderedMessagesList = useMemo(() => {
    return [...mainConversations]
      .sort((a, b) => {
        const ua = unreadByConv.get(a.id) || 0;
        const ub = unreadByConv.get(b.id) || 0;
        if (ua > 0 && ub === 0) return -1;
        if (ub > 0 && ua === 0) return 1;
        return (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt);
      })
      .slice(0, 6);
  }, [mainConversations, unreadByConv]);

  const authorsWithPosts = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) set.add(p.authorId);
    return set;
  }, [posts]);

  const activeStatusesByAuthor = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, UserStatus[]>();
    for (const s of statuses) {
      if (new Date(s.expiresAt).getTime() <= now) continue;
      const list = map.get(s.authorId) || [];
      list.push(s);
      map.set(s.authorId, list);
    }
    return map;
  }, [statuses]);

  const myHasActiveStatus = activeStatusesByAuthor.has(currentUser.id);

  const unseenStatusAuthors = useMemo(() => {
    const set = new Set<string>();
    for (const [authorId, list] of activeStatusesByAuthor.entries()) {
      if (authorId === currentUser.id) continue;
      if (list.some((s) => !s.viewedBy.includes(currentUser.id))) {
        set.add(authorId);
      }
    }
    return set;
  }, [activeStatusesByAuthor, currentUser.id]);

  const otherContacts = useMemo(() => {
    return [...profiles]
      .filter((p) => p.id !== currentUser.id)
      .sort((a, b) => {
        const aUnseen = unseenStatusAuthors.has(a.id) ? 1 : 0;
        const bUnseen = unseenStatusAuthors.has(b.id) ? 1 : 0;
        if (aUnseen !== bUnseen) return bUnseen - aUnseen;
        const aStatus = activeStatusesByAuthor.has(a.id) ? 1 : 0;
        const bStatus = activeStatusesByAuthor.has(b.id) ? 1 : 0;
        if (aStatus !== bStatus) return bStatus - aStatus;
        const aPost = authorsWithPosts.has(a.id) ? 1 : 0;
        const bPost = authorsWithPosts.has(b.id) ? 1 : 0;
        if (aPost !== bPost) return bPost - aPost;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 14);
  }, [profiles, currentUser.id, authorsWithPosts, activeStatusesByAuthor, unseenStatusAuthors]);

  // Build message card entries: newest non-deleted message per active conversation
  // plus any unread messages from others so important new messages show immediately as cards.
  const messageFeedItems = useMemo<FeedItem[]>(() => {
    const activeMessages = messages
      .filter((m) => !m.deleted && !m.attachment?.snap?.isSnap)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const seenConvLatest = new Set<string>();
    const picked: FeedItem[] = [];

    for (const msg of activeMessages) {
      const conv = conversationsMap.get(msg.conversationId);
      if (!conv || conv.archivedBy.includes(currentUser.id)) continue;

      const isUnreadFromOther = msg.senderId !== currentUser.id && !msg.readBy.includes(currentUser.id);
      const isLatestForConv = !seenConvLatest.has(msg.conversationId);

      if (isLatestForConv || isUnreadFromOther) {
        seenConvLatest.add(msg.conversationId);
        picked.push({
          kind: 'message',
          id: `msg-${msg.id}`,
          createdAt: msg.createdAt,
          message: msg,
          conversation: conv,
        });
      }
      if (picked.length >= 20) break;
    }
    return picked;
  }, [messages, conversationsMap, currentUser.id]);

  // Unified chronological stream combining Profile Posts + Message Cards
  const unifiedFeed = useMemo<FeedItem[]>(() => {
    const postItems: FeedItem[] = posts.map((post) => ({
      kind: 'post',
      id: `post-${post.id}`,
      createdAt: post.createdAt,
      post,
    }));

    let combined: FeedItem[];
    if (feedFilter === 'messages') {
      combined = messageFeedItems;
    } else if (feedFilter === 'posts') {
      combined = postItems;
    } else if (feedFilter === 'photos') {
      combined = [
        ...postItems.filter((item) => item.kind === 'post' && Boolean(item.post.media?.url)),
        ...messageFeedItems.filter(
          (item) => item.kind === 'message' && item.message.type === 'image' && Boolean(item.message.attachment?.url)
        ),
      ];
    } else {
      combined = [...postItems, ...messageFeedItems];
    }

    return combined.sort((a, b) => {
      // Slightly bubble unread incoming messages when viewing All/Messages
      if (feedFilter === 'all' || feedFilter === 'messages') {
        const aUnread =
          a.kind === 'message' &&
          a.message.senderId !== currentUser.id &&
          !a.message.readBy.includes(currentUser.id);
        const bUnread =
          b.kind === 'message' &&
          b.message.senderId !== currentUser.id &&
          !b.message.readBy.includes(currentUser.id);
        if (aUnread !== bUnread) return aUnread ? -1 : 1;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [posts, messageFeedItems, feedFilter, currentUser.id]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPostError('Please select an image file.');
      return;
    }
    if (file.size > MAX_POST_IMAGE_BYTES) {
      setPostError('Image must be 10 MB or smaller.');
      return;
    }
    setPostError(null);
    setSelectedFile(file);
  };

  const handleCloseComposer = () => {
    setComposerOpen(false);
    setCaption('');
    setSelectedFile(null);
    setPostError(null);
  };

  const handleSubmitPost = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreatePost) return;
    const trimmed = caption.trim();
    if (!trimmed && !selectedFile) {
      setPostError('Add a photo or write something to share.');
      return;
    }
    setPosting(true);
    setPostError(null);
    try {
      await onCreatePost(trimmed, selectedFile || undefined);
      setCaption('');
      setSelectedFile(null);
      setComposerOpen(false);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Could not share post.');
    } finally {
      setPosting(false);
    }
  };

  const handlePersonClick = (personId: string) => {
    if (onStartDirect) {
      onStartDirect(personId).catch(() => onOpenNewChat());
    } else {
      onOpenNewChat();
    }
  };

  const handleOpenMessageCard = (conversationId: string, messageId: string) => {
    if (onJumpToMessage) {
      onJumpToMessage(conversationId, messageId);
    } else {
      onOpenChat(conversationId);
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[#F6F8FA] dark:bg-[#0D1117] pb-28">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#0D1117] dark:text-[#F0F6FC] truncate">
              Relay
            </h1>
            <p className="text-xs sm:text-sm text-[#6E7781] dark:text-[#8B949E] mt-0.5 truncate">
              {totalUnread > 0
                ? `${totalUnread} new ${totalUnread === 1 ? 'message' : 'messages'} waiting`
                : `Welcome back, ${currentUser.name.split(' ')[0]}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onCreatePost && (
              <button
                type="button"
                onClick={() => setComposerOpen((v) => !v)}
                className="h-9 px-3.5 rounded-full bg-[#111111] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Post</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewChat}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
              aria-label="New chat"
              title="New chat"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
              aria-label="Appwrite settings"
              title="Appwrite settings"
            >
              <Database className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Instagram-style Status / Stories Ring Strip */}
        <section aria-label="Statuses">
          <div className="flex items-start gap-4 overflow-x-auto pb-2 pt-1 relay-scroll">
            <div className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (myHasActiveStatus && onOpenStatusViewer) {
                      onOpenStatusViewer(currentUser.id);
                    } else if (onOpenStatusComposer) {
                      onOpenStatusComposer();
                    } else if (onCreatePost) {
                      setComposerOpen(true);
                    } else {
                      onGoToProfile?.();
                    }
                  }}
                  aria-label={myHasActiveStatus ? 'View your status' : 'Add status'}
                  className={`block p-[2.5px] rounded-full transition-transform group-hover:scale-[1.03] ${
                    myHasActiveStatus
                      ? 'bg-gradient-to-tr from-[#0284C7] via-[#00F2FE] to-[#10B981]'
                      : 'bg-transparent'
                  }`}
                >
                  <div className={myHasActiveStatus ? 'rounded-full ring-2 ring-[#F6F8FA] dark:ring-[#0D1117]' : ''}>
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.id}
                      src={currentUser.avatarUrl}
                      size="lg"
                    />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onOpenStatusComposer) onOpenStatusComposer();
                    else if (onCreatePost) setComposerOpen(true);
                  }}
                  aria-label="Add new status"
                  title="Add status"
                  className="absolute bottom-0 right-0 h-5 w-5 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] ring-2 ring-[#F6F8FA] dark:ring-[#0D1117] flex items-center justify-center hover:scale-110 transition-transform"
                >
                  <Plus className="h-3 w-3 stroke-[2.5]" />
                </button>
              </div>
              <span className="text-[11px] font-medium text-[#0D1117] dark:text-[#F0F6FC] truncate w-full text-center">
                Your status
              </span>
            </div>

            {otherContacts.map((person) => {
              const hasStatus = activeStatusesByAuthor.has(person.id);
              const hasUnseenStatus = unseenStatusAuthors.has(person.id);
              const hasPost = !hasStatus && authorsWithPosts.has(person.id);
              const ringClass = hasUnseenStatus
                ? 'bg-gradient-to-tr from-amber-400 via-rose-500 to-[#00F2FE]'
                : hasStatus
                  ? 'bg-[#D0D7DE] dark:bg-white/20'
                  : hasPost
                    ? 'bg-gradient-to-tr from-[#0284C7] via-[#00F2FE] to-[#10B981]'
                    : 'bg-transparent';
              const showRing = hasStatus || hasPost;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => {
                    if (hasStatus && onOpenStatusViewer) {
                      onOpenStatusViewer(person.id);
                    } else {
                      handlePersonClick(person.id);
                    }
                  }}
                  className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group"
                  title={hasStatus ? `View ${person.name}'s status` : `Message ${person.name}`}
                >
                  <div className={`p-[2.5px] rounded-full transition-transform group-hover:scale-[1.03] ${ringClass}`}>
                    <div className={showRing ? 'rounded-full ring-2 ring-[#F6F8FA] dark:ring-[#0D1117]' : ''}>
                      <Avatar
                        name={person.name}
                        seed={person.id}
                        src={person.avatarUrl}
                        size="lg"
                        isOnline={person.isOnline}
                      />
                    </div>
                  </div>
                  <span
                    className={`text-[11px] truncate w-full text-center transition-colors ${
                      hasUnseenStatus
                        ? 'font-medium text-[#0D1117] dark:text-[#F0F6FC]'
                        : 'text-[#4B5563] dark:text-[#8B949E] group-hover:text-[#0D1117] dark:group-hover:text-white'
                    }`}
                  >
                    {person.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Main Responsive Two-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 lg:gap-8 items-start">
          {/* Main Column: Unified Feed (Messages + Profile Posts as matching cards) */}
          <main className="space-y-5 min-w-0">
            {/* Inline Quick Composer */}
            {composerOpen && onCreatePost && (
              <form
                onSubmit={handleSubmitPost}
                className="panel-enter rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.id}
                      src={currentUser.avatarUrl}
                      size="sm"
                    />
                    <span className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                      Share to your profile
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseComposer}
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[#6E7781] dark:text-[#8B949E] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937] transition-colors"
                    aria-label="Close composer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {previewUrl && (
                  <div className="relative rounded-xl overflow-hidden bg-black/5 dark:bg-black/30 max-h-72 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-full max-h-72 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-black/65 hover:bg-black/80 text-white flex items-center justify-center transition-colors"
                      aria-label="Remove image"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <textarea
                  rows={3}
                  maxLength={1000}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Share a photo or thought with your contacts..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#F4F5F7] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] placeholder:text-[#8B949E] outline-none focus:ring-1 focus:ring-[#111111]/25 dark:focus:ring-[#00F2FE]/50 resize-none"
                />

                {postError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{postError}</p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-full bg-[#F0F3F6] dark:bg-[#1F2937] hover:bg-[#E4E7EB] dark:hover:bg-[#253041] text-[#0D1117] dark:text-[#F0F6FC] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4 text-[#0284C7] dark:text-[#00F2FE]" />
                      <span>{selectedFile ? 'Change photo' : 'Add photo'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || (!caption.trim() && !selectedFile)}
                    className="h-9 px-5 rounded-full bg-[#0284C7] hover:bg-[#0369A1] dark:bg-[#00F2FE] dark:hover:opacity-90 text-white dark:text-[#0D1117] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{posting ? 'Sharing...' : 'Share post'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Feed Filter Tabs */}
            <div className="flex items-center justify-between gap-3 border-b border-[#E1E6EB] dark:border-white/[0.08]">
              <nav className="flex items-center gap-4 sm:gap-6 overflow-x-auto" aria-label="Feed filter">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'messages', label: totalUnread > 0 ? `Messages (${totalUnread})` : 'Messages' },
                    { id: 'posts', label: 'Posts' },
                    { id: 'photos', label: 'Photos' },
                  ] as const
                ).map(({ id, label }) => {
                  const active = feedFilter === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFeedFilter(id)}
                      className={`pb-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                        active
                          ? 'border-[#0D1117] dark:border-[#00F2FE] text-[#0D1117] dark:text-[#F0F6FC]'
                          : 'border-transparent text-[#6E7781] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#E9EDEF]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {unifiedFeed.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] py-14 px-6 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-full bg-[#F0F3F6] dark:bg-[#1F2937] flex items-center justify-center text-[#57606A] dark:text-[#8B949E]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                  {feedFilter === 'messages'
                    ? 'No messages yet'
                    : feedFilter === 'posts'
                    ? 'No profile posts yet'
                    : feedFilter === 'photos'
                    ? 'No photos yet'
                    : 'Your feed is quiet'}
                </p>
                <p className="text-xs text-[#6E7781] dark:text-[#8B949E] max-w-xs mx-auto leading-relaxed">
                  {feedFilter === 'messages'
                    ? 'Start a chat with someone above and new messages will appear here as cards.'
                    : 'Share a photo or message to see updates appear right here.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {onCreatePost && !composerOpen && feedFilter !== 'messages' && (
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="h-9 px-4 rounded-full bg-[#111111] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Share post</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewChat}
                    className="h-9 px-4 rounded-full bg-[#ECEEF1] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] text-xs font-semibold hover:bg-[#E2E5E9] dark:hover:bg-[#253041] transition-colors inline-flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    <span>New chat</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                {unifiedFeed.map((item) => {
                  if (item.kind === 'post') {
                    const { post } = item;
                    const author = profilesMap.get(post.authorId);
                    const authorName = author?.name || post.authorName || 'Relay user';
                    const liked = post.likes.includes(currentUser.id);
                    const likeCount = post.likes.length;
                    const hasMedia = Boolean(post.media?.url);
                    const isMe = post.authorId === currentUser.id;
                    const isShortText = !hasMedia && post.caption.trim().length <= 160;
                    const isCopied = copiedId === post.id;
                    const showBurst = burstId === post.id;
                    const otherLikes = liked ? likeCount - 1 : likeCount;
                    const likeLabel =
                      likeCount === 0
                        ? ''
                        : liked
                        ? otherLikes === 0
                          ? 'Liked by you'
                          : `You and ${otherLikes} ${otherLikes === 1 ? 'other' : 'others'}`
                        : `${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`;

                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] hover:border-[#CBD5E1] dark:hover:border-white/[0.14] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none transition-colors overflow-hidden"
                      >
                        {/* Author Header */}
                        <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => (isMe ? onGoToProfile?.() : handlePersonClick(post.authorId))}
                            className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] dark:focus-visible:ring-[#00F2FE]"
                            title={isMe ? 'View your profile' : `Message ${authorName}`}
                          >
                            <Avatar
                              name={authorName}
                              seed={post.authorId}
                              src={author?.avatarUrl || ''}
                              size="md"
                              isOnline={Boolean(author?.isOnline && !isMe)}
                            />
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[14px] font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate">
                                {authorName}
                              </span>
                              {isMe && (
                                <span className="text-[11px] text-[#6E7781] dark:text-[#8B949E] shrink-0">
                                  · You
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11.5px] text-[#6E7781] dark:text-[#8B949E] mt-0.5 tabular-nums">
                              <span>Post</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatSidebarTimestamp(post.createdAt)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!isMe && (
                              <button
                                type="button"
                                onClick={() => handlePersonClick(post.authorId)}
                                className="h-8 px-3 rounded-lg text-xs font-medium text-[#374151] dark:text-[#C9D1D9] bg-[#F3F5F8] dark:bg-[#1F2937] hover:bg-[#E7EBEF] dark:hover:bg-[#273446] inline-flex items-center gap-1.5 transition-colors"
                                title={`Message ${authorName}`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Message</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenPost?.(post)}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[#6E7781] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] transition-colors"
                              aria-label="Open post"
                              title="Open post"
                            >
                              <Maximize2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Caption (above media for smooth reading flow) */}
                        {post.caption && (
                          <button
                            type="button"
                            onClick={() => onOpenPost?.(post)}
                            className={`block w-full text-left px-4 sm:px-5 focus-visible:outline-none ${
                              hasMedia ? 'pb-3' : 'pb-4 pt-1'
                            }`}
                          >
                            <p
                              className={`whitespace-pre-wrap break-words text-[#0D1117] dark:text-[#F0F6FC] ${
                                hasMedia
                                  ? 'text-[14.5px] leading-relaxed text-[#1F2328] dark:text-[#E6EDF3]'
                                  : isShortText
                                  ? 'font-display text-[19px] sm:text-[22px] font-medium leading-[1.42] tracking-[-0.015em]'
                                  : 'text-[15px] leading-[1.65] text-[#1F2328] dark:text-[#E6EDF3]'
                              }`}
                            >
                              {post.caption}
                            </p>
                          </button>
                        )}

                        {/* Media Container (with double-click to like & fallback) */}
                        {hasMedia && (
                          <div className="px-0 sm:px-4 pb-1">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => onOpenPost?.(post)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                triggerLikeBurst(post.id, liked);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onOpenPost?.(post);
                                }
                              }}
                              className="relative group sm:rounded-xl overflow-hidden bg-[#F0F3F6] dark:bg-[#0D1117] border-y sm:border border-[#E1E6EB]/70 dark:border-white/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] dark:focus-visible:ring-[#00F2FE]"
                            >
                              <FeedMediaImage
                                src={post.media!.url}
                                alt={post.caption || post.media!.name || 'Profile post'}
                              />
                              {showBurst && (
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
                                  <Heart className="h-20 w-20 text-white fill-rose-500 drop-shadow-lg animate-ping" />
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Action Bar */}
                        <div className="px-3 sm:px-4 py-2.5 mt-1 border-t border-[#F0F2F5] dark:border-white/[0.05] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-0.5 sm:gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleLikePost?.(post.id)}
                              className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-all active:scale-95 ${
                                liked
                                  ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10'
                                  : 'text-[#57606A] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC]'
                              }`}
                              aria-pressed={liked}
                              aria-label={liked ? 'Unlike post' : 'Like post'}
                            >
                              <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} strokeWidth={1.9} />
                              <span className="tabular-nums">{likeCount > 0 ? likeCount : 'Like'}</span>
                            </button>

                            {!isMe && (
                              <button
                                type="button"
                                onClick={() => handlePersonClick(post.authorId)}
                                className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#57606A] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] transition-colors"
                              >
                                <Reply className="h-4 w-4" strokeWidth={1.9} />
                                <span>Reply</span>
                              </button>
                            )}

                            {post.caption && (
                              <button
                                type="button"
                                onClick={() => handleCopyText(post.id, post.caption)}
                                className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                                  isCopied
                                    ? 'text-[#059669] dark:text-[#10B981] bg-[#10B981]/10'
                                    : 'text-[#57606A] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC]'
                                }`}
                                aria-label="Copy post text"
                              >
                                {isCopied ? (
                                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                                )}
                                <span className="hidden sm:inline">{isCopied ? 'Copied' : 'Copy'}</span>
                              </button>
                            )}
                          </div>

                          {likeLabel ? (
                            <span className="text-[11px] text-[#6E7781] dark:text-[#8B949E] truncate tabular-nums pr-1">
                              {likeLabel}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenPost?.(post)}
                              className="text-[11px] font-medium text-[#6E7781] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] px-1 transition-colors shrink-0"
                            >
                              View details
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  }

                  // Message Card (visually matched to upgraded Post Card)
                  const { message, conversation } = item;
                  const sender = profilesMap.get(message.senderId);
                  const senderName = sender?.name || message.senderName || 'Relay user';
                  const isMe = message.senderId === currentUser.id;
                  const isUnread = !isMe && !message.readBy.includes(currentUser.id);
                  const isStarred = message.starredBy.includes(currentUser.id);
                  const isThread = isThreadConversation(conversation);
                  const convDisplay = getConversationDisplay(conversation, currentUser.id, profilesMap);
                  const contextLabel = isThread
                    ? `# ${conversation.title}`
                    : conversation.type === 'group'
                    ? convDisplay.title
                    : isMe
                    ? `To ${convDisplay.title}`
                    : 'Direct message';
                  const hasImage = message.type === 'image' && Boolean(message.attachment?.url);
                  const hasFile = message.type === 'file' && Boolean(message.attachment);
                  const hasAudio = message.type === 'audio' && Boolean(message.attachment);
                  const isShortMsg =
                    !hasImage && !hasFile && !hasAudio && (message.text || '').trim().length <= 160;

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl bg-white dark:bg-[#161B22] border overflow-hidden transition-colors shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none ${
                        isUnread
                          ? 'border-[#0284C7]/45 dark:border-[#00F2FE]/45'
                          : 'border-[#E1E6EB] dark:border-white/[0.08] hover:border-[#CBD5E1] dark:hover:border-white/[0.14]'
                      }`}
                    >
                      {/* Message Card Header */}
                      <div className="px-4 sm:px-5 pt-4 pb-3 flex items-center gap-3">
                        <Avatar
                          name={senderName}
                          seed={message.senderId}
                          src={sender?.avatarUrl || ''}
                          size="md"
                          isOnline={Boolean(sender?.isOnline && !isMe)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[14px] font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate">
                              {isMe ? 'You' : senderName}
                            </span>
                            {isUnread && (
                              <span className="text-[11px] font-medium text-[#0284C7] dark:text-[#00F2FE] shrink-0">
                                · New
                              </span>
                            )}
                          </div>
                          <div className="text-[11.5px] text-[#6E7781] dark:text-[#8B949E] truncate mt-0.5 tabular-nums">
                            {contextLabel} · {formatSidebarTimestamp(message.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                          className="h-8 px-3 rounded-lg text-xs font-medium text-[#0284C7] dark:text-[#00F2FE] bg-[#0284C7]/10 dark:bg-[#00F2FE]/12 hover:bg-[#0284C7]/15 dark:hover:bg-[#00F2FE]/20 inline-flex items-center gap-1.5 transition-colors shrink-0"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Open</span>
                        </button>
                      </div>

                      {/* Message Card Body */}
                      <button
                        type="button"
                        onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                        className="block w-full text-left focus-visible:outline-none group"
                      >
                        {hasImage ? (
                          <div className="space-y-3">
                            {message.text && (
                              <p className="px-4 sm:px-5 text-[14.5px] leading-relaxed text-[#1F2328] dark:text-[#E6EDF3] whitespace-pre-wrap break-words">
                                {message.text}
                              </p>
                            )}
                            <div className="px-0 sm:px-4 pb-1">
                              <div className="sm:rounded-xl overflow-hidden bg-[#F0F3F6] dark:bg-[#0D1117] border-y sm:border border-[#E1E6EB]/70 dark:border-white/[0.06]">
                                <FeedMediaImage
                                  src={message.attachment!.url}
                                  alt={message.text || message.attachment!.name || 'Shared photo'}
                                />
                              </div>
                            </div>
                          </div>
                        ) : hasFile ? (
                          <div className="mx-4 sm:mx-5 mb-2 p-4 rounded-xl bg-[#F6F8FA] dark:bg-[#0D1117] border border-[#E1E6EB] dark:border-white/[0.07] flex items-center gap-3.5">
                            <div className="h-11 w-11 rounded-xl bg-white dark:bg-[#1F2937] border border-[#E1E6EB] dark:border-white/[0.08] flex items-center justify-center text-[#0284C7] dark:text-[#00F2FE] shrink-0">
                              <FileText className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate">
                                {message.attachment!.name}
                              </div>
                              <div className="text-xs text-[#6E7781] dark:text-[#8B949E] tabular-nums mt-0.5">
                                {formatFileSize(message.attachment!.size)}
                              </div>
                            </div>
                          </div>
                        ) : hasAudio ? (
                          <div className="mx-4 sm:mx-5 mb-2 p-4 rounded-xl bg-[#F6F8FA] dark:bg-[#0D1117] border border-[#E1E6EB] dark:border-white/[0.07] flex items-center gap-3.5">
                            <div className="h-11 w-11 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] flex items-center justify-center shrink-0">
                              <Mic className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                                Voice message
                              </div>
                              <div className="text-xs text-[#6E7781] dark:text-[#8B949E] tabular-nums mt-0.5">
                                {formatDuration(message.attachment?.duration)}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="px-4 sm:px-5 pb-4 pt-1 space-y-2.5">
                            {message.replyPreview && (
                              <div className="px-3 py-2 rounded-xl bg-[#F6F8FA] dark:bg-[#0D1117] border border-[#E1E6EB] dark:border-white/[0.07]">
                                <div className="text-[11px] font-medium text-[#0284C7] dark:text-[#00F2FE]">
                                  Replying to {message.replySenderName || 'message'}
                                </div>
                                <div className="text-xs text-[#6E7781] dark:text-[#8B949E] truncate mt-0.5">
                                  {message.replyPreview}
                                </div>
                              </div>
                            )}
                            <p
                              className={`whitespace-pre-wrap break-words text-[#0D1117] dark:text-[#F0F6FC] ${
                                isShortMsg
                                  ? 'font-display text-[19px] sm:text-[21px] font-medium leading-[1.42] tracking-[-0.015em]'
                                  : 'text-[15px] leading-[1.65] text-[#1F2328] dark:text-[#E6EDF3]'
                              }`}
                            >
                              {message.text}
                            </p>
                          </div>
                        )}
                      </button>

                      {/* Message Card Footer */}
                      <div className="px-3 sm:px-4 py-2.5 mt-1 border-t border-[#F0F2F5] dark:border-white/[0.05] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-0.5 sm:gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                            className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium text-[#57606A] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] transition-colors"
                          >
                            <Reply className="h-4 w-4" strokeWidth={1.9} />
                            <span>Reply</span>
                          </button>
                          {onStarMessage && (
                            <button
                              type="button"
                              onClick={() => {
                                onStarMessage(message.id).catch(() => {});
                              }}
                              className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                                isStarred
                                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                  : 'text-[#57606A] dark:text-[#8B949E] hover:bg-[#F3F5F8] dark:hover:bg-[#1F2937] hover:text-[#0D1117] dark:hover:text-[#F0F6FC]'
                              }`}
                              aria-pressed={isStarred}
                              aria-label={isStarred ? 'Unstar message' : 'Star message'}
                            >
                              <Star className={`h-4 w-4 ${isStarred ? 'fill-current' : ''}`} strokeWidth={1.9} />
                              <span>{isStarred ? 'Saved' : 'Save'}</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenChat(conversation.id)}
                          className="text-[11px] font-medium text-[#6E7781] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#F0F6FC] px-1 transition-colors shrink-0"
                        >
                          {isUnread ? 'View unread chat' : 'Open chat'}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </main>

          {/* Desktop Right Rail: Quick-jump inbox + stats */}
          <aside className="hidden lg:block space-y-4 lg:sticky lg:top-6">
            <section className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#F1F3F5] dark:border-white/[0.06] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-display text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                    Inbox
                  </h2>
                  {totalUnread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[10px] font-semibold tabular-nums flex items-center justify-center">
                      {totalUnread}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onGoToChats}
                  className="text-xs font-medium text-[#0284C7] dark:text-[#00F2FE] hover:opacity-80 inline-flex items-center gap-1 transition-opacity shrink-0"
                >
                  <span>All chats</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              {orderedMessagesList.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <p className="text-xs text-[#6E7781] dark:text-[#8B949E]">
                    No conversations yet.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#F4F5F7] dark:divide-[#1C272E]">
                  {orderedMessagesList.map((conv) => {
                    const display = getConversationDisplay(conv, currentUser.id, profilesMap);
                    const unread = unreadByConv.get(conv.id) || 0;
                    const isUnread = unread > 0;
                    return (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => onOpenChat(conv.id)}
                        className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#1C222B] ${
                          isUnread ? 'bg-[#0284C7]/[0.04] dark:bg-[#00F2FE]/[0.06]' : ''
                        }`}
                      >
                        <Avatar
                          name={display.title}
                          seed={conv.type === 'group' ? conv.id : display.peer?.id || conv.id}
                          src={display.avatarUrl}
                          size="sm"
                          isGroup={conv.type === 'group'}
                          isOnline={Boolean(display.peer?.isOnline && display.peer.id !== currentUser.id)}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs truncate ${
                                isUnread
                                  ? 'font-semibold text-[#0D1117] dark:text-[#F0F6FC]'
                                  : 'font-medium text-[#0D1117] dark:text-[#F0F6FC]'
                              }`}
                            >
                              {display.title}
                            </span>
                            <span
                              className={`text-[10px] font-mono tabular-nums shrink-0 ${
                                isUnread
                                  ? 'font-semibold text-[#0284C7] dark:text-[#00F2FE]'
                                  : 'text-[#8B949E]'
                              }`}
                            >
                              {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-[11px] text-[#6E7781] dark:text-[#8B949E] truncate">
                              {conv.lastMessageText || 'No messages yet'}
                            </span>
                            {isUnread && (
                              <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#0284C7] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-[9px] font-semibold tabular-nums flex items-center justify-center shrink-0">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {threadCount > 0 && onGoToThreads && (
                <button
                  type="button"
                  onClick={onGoToThreads}
                  className="w-full px-4 py-2.5 border-t border-[#F1F3F5] dark:border-white/[0.06] flex items-center justify-between text-xs font-medium text-[#4B5563] dark:text-[#8B949E] hover:bg-[#F6F8FA] dark:hover:bg-[#1C222B] transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-[#0284C7] dark:text-[#00F2FE]" />
                    <span>
                      {threadCount} active {threadCount === 1 ? 'thread' : 'threads'}
                    </span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </section>

            {/* Compact Overview Stats */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                  {mainConversations.length}
                </div>
                <div className="text-[11px] text-[#6E7781] dark:text-[#8B949E]">Chats</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                  {posts.length}
                </div>
                <div className="text-[11px] text-[#6E7781] dark:text-[#8B949E]">Posts</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                  {starredCount}
                </div>
                <div className="text-[11px] text-[#6E7781] dark:text-[#8B949E]">Saved</div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function FeedMediaImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full py-16 px-6 flex flex-col items-center justify-center gap-2 bg-[#EEF2F6] dark:bg-[#161B22] text-[#6E7781] dark:text-[#8B949E] text-center">
        <ImagePlus className="h-6 w-6 opacity-50" />
        <span className="text-xs max-w-xs line-clamp-2">{alt || 'Image unavailable'}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full max-h-[520px] object-cover transition-transform duration-300 group-hover:scale-[1.015]"
    />
  );
}

