import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Database,
  FileText,
  Hash,
  Heart,
  ImagePlus,
  Loader2,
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
import type { ChatConversation, ChatMessage, ChatUser, ProfilePost } from '../types/chat';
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
}

export function HomeView({
  currentUser,
  theme,
  conversations,
  messages,
  profiles,
  profilesMap,
  posts = [],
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
}: HomeViewProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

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
      if (m.senderId !== currentUser.id && !m.deleted && !m.readBy.includes(currentUser.id)) {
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
    () => messages.filter((m) => m.starredBy.includes(currentUser.id)).length,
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

  const otherContacts = useMemo(() => {
    return [...profiles]
      .filter((p) => p.id !== currentUser.id)
      .sort((a, b) => {
        const aPost = authorsWithPosts.has(a.id) ? 1 : 0;
        const bPost = authorsWithPosts.has(b.id) ? 1 : 0;
        if (aPost !== bPost) return bPost - aPost;
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 12);
  }, [profiles, currentUser.id, authorsWithPosts]);

  // Build message card entries: newest non-deleted message per active conversation
  // plus any unread messages from others so important new messages show immediately as cards.
  const messageFeedItems = useMemo<FeedItem[]>(() => {
    const activeMessages = messages
      .filter((m) => !m.deleted)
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
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[#FAFAFB] dark:bg-[#0B141A] pb-28">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#111B21] dark:text-[#E9EDEF] truncate">
              Relay
            </h1>
            <p className="text-xs sm:text-sm text-[#667781] dark:text-[#8696A0] mt-0.5 truncate">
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
                className="h-9 px-3.5 rounded-full bg-[#111111] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                <span className="hidden sm:inline">Post</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewChat}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#182229] border border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#202C33] transition-colors"
              aria-label="New chat"
              title="New chat"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#182229] border border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#202C33] transition-colors"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSetup}
              className="h-9 w-9 rounded-full bg-white dark:bg-[#182229] border border-[#E9EDEF] dark:border-[#222E35] flex items-center justify-center text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#202C33] transition-colors"
              aria-label="Appwrite settings"
              title="Appwrite settings"
            >
              <Database className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* People / Stories Ring Strip */}
        <section aria-label="People">
          <div className="flex items-start gap-4 overflow-x-auto pb-2 pt-1 relay-scroll">
            <button
              type="button"
              onClick={() => (onCreatePost ? setComposerOpen(true) : onGoToProfile?.())}
              className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group"
            >
              <div className="relative p-[2px] rounded-full">
                <Avatar
                  name={currentUser.name}
                  seed={currentUser.id}
                  src={currentUser.avatarUrl}
                  size="lg"
                />
                <span className="absolute bottom-0 right-0 h-5 w-5 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] ring-2 ring-[#FAFAFB] dark:ring-[#0B141A] flex items-center justify-center">
                  <Plus className="h-3 w-3 stroke-[2.5]" />
                </span>
              </div>
              <span className="text-[11px] font-medium text-[#111B21] dark:text-[#E9EDEF] truncate w-full text-center">
                Your post
              </span>
            </button>

            {otherContacts.map((person) => {
              const hasPost = authorsWithPosts.has(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => handlePersonClick(person.id)}
                  className="flex flex-col items-center gap-1.5 w-[68px] shrink-0 group"
                  title={`Message ${person.name}`}
                >
                  <div
                    className={`p-[2.5px] rounded-full transition-transform group-hover:scale-[1.03] ${
                      hasPost
                        ? 'bg-gradient-to-tr from-[#008069] via-[#00A884] to-[#53BDEB]'
                        : 'bg-transparent'
                    }`}
                  >
                    <div className={hasPost ? 'rounded-full ring-2 ring-[#FAFAFB] dark:ring-[#0B141A]' : ''}>
                      <Avatar
                        name={person.name}
                        seed={person.id}
                        src={person.avatarUrl}
                        size="lg"
                        isOnline={person.isOnline}
                      />
                    </div>
                  </div>
                  <span className="text-[11px] text-[#4B5563] dark:text-[#AEBAC1] truncate w-full text-center group-hover:text-[#111B21] dark:group-hover:text-white">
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
                className="panel-enter rounded-2xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.id}
                      src={currentUser.avatarUrl}
                      size="sm"
                    />
                    <span className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                      Share to your profile
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseComposer}
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[#667781] dark:text-[#8696A0] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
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
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#F4F5F7] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#8696A0] outline-none focus:ring-1 focus:ring-[#111111]/25 dark:focus:ring-[#00A884] resize-none"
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
                      className="h-9 px-3.5 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] hover:bg-[#E4E7EB] dark:hover:bg-[#2A3942] text-[#111B21] dark:text-[#E9EDEF] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ImagePlus className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
                      <span>{selectedFile ? 'Change photo' : 'Add photo'}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={posting || (!caption.trim() && !selectedFile)}
                    className="h-9 px-5 rounded-full bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{posting ? 'Sharing...' : 'Share post'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Feed Filter Tabs */}
            <div className="flex items-center justify-between gap-3 border-b border-[#E9EDEF] dark:border-[#222E35]">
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
                          ? 'border-[#111B21] dark:border-[#00A884] text-[#111B21] dark:text-[#E9EDEF]'
                          : 'border-transparent text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {unifiedFeed.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] py-14 px-6 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] flex items-center justify-center text-[#54656F] dark:text-[#8696A0]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  {feedFilter === 'messages'
                    ? 'No messages yet'
                    : feedFilter === 'posts'
                    ? 'No profile posts yet'
                    : feedFilter === 'photos'
                    ? 'No photos yet'
                    : 'Your feed is quiet'}
                </p>
                <p className="text-xs text-[#667781] dark:text-[#8696A0] max-w-xs mx-auto leading-relaxed">
                  {feedFilter === 'messages'
                    ? 'Start a chat with someone above and new messages will appear here as cards.'
                    : 'Share a photo or message to see updates appear right here.'}
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {onCreatePost && !composerOpen && feedFilter !== 'messages' && (
                    <button
                      type="button"
                      onClick={() => setComposerOpen(true)}
                      className="h-9 px-4 rounded-full bg-[#111111] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Share post</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenNewChat}
                    className="h-9 px-4 rounded-full bg-[#ECEEF1] dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] text-xs font-semibold hover:bg-[#E2E5E9] dark:hover:bg-[#2A3942] transition-colors inline-flex items-center gap-1.5"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    <span>New chat</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                {unifiedFeed.map((item) => {
                  if (item.kind === 'post') {
                    const { post } = item;
                    const author = profilesMap.get(post.authorId);
                    const authorName = author?.name || post.authorName || 'Relay user';
                    const liked = post.likes.includes(currentUser.id);
                    const likeCount = post.likes.length;
                    const hasMedia = Boolean(post.media?.url);
                    const isMe = post.authorId === currentUser.id;

                    return (
                      <article
                        key={item.id}
                        className="rounded-2xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] overflow-hidden"
                      >
                        <div className="px-4 py-3 flex items-center gap-3">
                          <Avatar
                            name={authorName}
                            seed={post.authorId}
                            src={author?.avatarUrl || ''}
                            size="sm"
                            isOnline={Boolean(author?.isOnline && !isMe)}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                                {isMe ? `${authorName} (You)` : authorName}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                              Profile post · {formatSidebarTimestamp(post.createdAt)}
                            </div>
                          </div>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => handlePersonClick(post.authorId)}
                              className="h-8 px-3 rounded-full text-xs font-medium text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] inline-flex items-center gap-1.5 transition-colors shrink-0"
                              title={`Message ${authorName}`}
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Message</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onOpenPost?.(post)}
                          className="block w-full text-left focus:outline-none group"
                        >
                          {hasMedia ? (
                            <div className="w-full bg-[#F4F5F7] dark:bg-[#0B141A] max-h-[480px] overflow-hidden flex items-center justify-center">
                              <img
                                src={post.media!.url}
                                alt={post.caption || post.media!.name || 'Profile post'}
                                referrerPolicy="no-referrer"
                                className="w-full max-h-[480px] object-cover transition-transform duration-300 group-hover:scale-[1.01]"
                              />
                            </div>
                          ) : (
                            <div className="px-6 py-10 sm:py-12 bg-[#F6F7F9] dark:bg-[#162129] border-y border-[#F1F3F5] dark:border-[#1E2A31]">
                              <p className="font-display text-lg sm:text-xl font-medium text-[#111B21] dark:text-[#E9EDEF] leading-relaxed whitespace-pre-wrap break-words text-center max-w-lg mx-auto">
                                {post.caption}
                              </p>
                            </div>
                          )}
                        </button>

                        <div className="px-4 py-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleLikePost?.(post.id)}
                              className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                                liked
                                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                                  : 'text-[#3B4A54] dark:text-[#D1D7DB] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33]'
                              }`}
                              aria-pressed={liked}
                              aria-label={liked ? 'Unlike post' : 'Like post'}
                            >
                              <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
                              <span className="tabular-nums">
                                {likeCount === 0 ? 'Like' : likeCount === 1 ? '1 like' : `${likeCount} likes`}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenPost?.(post)}
                              className="text-[11px] font-medium text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF] transition-colors"
                            >
                              View post
                            </button>
                          </div>

                          {hasMedia && post.caption && (
                            <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] leading-snug px-1">
                              <span className="font-semibold mr-1.5">{authorName}</span>
                              <span className="text-[#3B4A54] dark:text-[#D1D7DB] whitespace-pre-wrap break-words">
                                {post.caption}
                              </span>
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  }

                  // Message Card (visually matched to Post Card)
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

                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl bg-white dark:bg-[#111B21] border overflow-hidden transition-colors ${
                        isUnread
                          ? 'border-[#008069]/40 dark:border-[#00A884]/45'
                          : 'border-[#E9EDEF] dark:border-[#222E35]'
                      }`}
                    >
                      {/* Message Card Header */}
                      <div className="px-4 py-3 flex items-center gap-3">
                        <Avatar
                          name={senderName}
                          seed={message.senderId}
                          src={sender?.avatarUrl || ''}
                          size="sm"
                          isOnline={Boolean(sender?.isOnline && !isMe)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                              {isMe ? 'You' : senderName}
                            </span>
                            {isUnread && (
                              <span className="h-2 w-2 rounded-full bg-[#008069] dark:bg-[#00A884] shrink-0" title="New message" />
                            )}
                          </div>
                          <div className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                            {contextLabel} · {formatSidebarTimestamp(message.createdAt)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                          className="h-8 px-3 rounded-full text-xs font-medium text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/10 dark:hover:bg-[#00A884]/15 inline-flex items-center gap-1.5 transition-colors shrink-0"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Open</span>
                        </button>
                      </div>

                      {/* Message Card Body */}
                      <button
                        type="button"
                        onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                        className="block w-full text-left focus:outline-none group"
                      >
                        {hasImage ? (
                          <div className="w-full bg-[#F4F5F7] dark:bg-[#0B141A] max-h-[480px] overflow-hidden flex items-center justify-center">
                            <img
                              src={message.attachment!.url}
                              alt={message.text || message.attachment!.name || 'Shared photo'}
                              referrerPolicy="no-referrer"
                              className="w-full max-h-[480px] object-cover transition-transform duration-300 group-hover:scale-[1.01]"
                            />
                          </div>
                        ) : hasFile ? (
                          <div className="px-5 py-7 bg-[#F6F7F9] dark:bg-[#162129] border-y border-[#F1F3F5] dark:border-[#1E2A31] flex items-center gap-3.5">
                            <div className="h-11 w-11 rounded-xl bg-white dark:bg-[#202C33] border border-[#E9EDEF] dark:border-[#2A3942] flex items-center justify-center text-[#008069] dark:text-[#00A884] shrink-0">
                              <FileText className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF] truncate">
                                {message.attachment!.name}
                              </div>
                              <div className="text-xs text-[#667781] dark:text-[#8696A0] tabular-nums mt-0.5">
                                {formatFileSize(message.attachment!.size)}
                              </div>
                            </div>
                          </div>
                        ) : hasAudio ? (
                          <div className="px-5 py-7 bg-[#F6F7F9] dark:bg-[#162129] border-y border-[#F1F3F5] dark:border-[#1E2A31] flex items-center gap-3.5">
                            <div className="h-11 w-11 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] flex items-center justify-center shrink-0">
                              <Mic className="h-5 w-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                                Voice message
                              </div>
                              <div className="text-xs text-[#667781] dark:text-[#8696A0] tabular-nums mt-0.5">
                                {formatDuration(message.attachment?.duration)}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="px-6 py-8 sm:py-10 bg-[#F6F7F9] dark:bg-[#162129] border-y border-[#F1F3F5] dark:border-[#1E2A31] space-y-3">
                            {message.replyPreview && (
                              <div className="max-w-lg mx-auto px-3 py-1.5 rounded-lg bg-white/80 dark:bg-[#202C33]/80 border-l-2 border-[#008069] dark:border-[#00A884] text-left">
                                <div className="text-[10px] font-semibold text-[#008069] dark:text-[#00A884]">
                                  {message.replySenderName || 'Reply'}
                                </div>
                                <div className="text-xs text-[#667781] dark:text-[#8696A0] truncate">
                                  {message.replyPreview}
                                </div>
                              </div>
                            )}
                            <p className="font-display text-lg sm:text-xl font-medium text-[#111B21] dark:text-[#E9EDEF] leading-relaxed whitespace-pre-wrap break-words text-center max-w-lg mx-auto">
                              {message.text}
                            </p>
                          </div>
                        )}
                      </button>

                      {/* Message Card Footer */}
                      <div className="px-4 py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenMessageCard(conversation.id, message.id)}
                              className="h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-[#3B4A54] dark:text-[#D1D7DB] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
                            >
                              <Reply className="h-3.5 w-3.5" />
                              <span>Reply</span>
                            </button>
                            {onStarMessage && (
                              <button
                                type="button"
                                onClick={() => {
                                  onStarMessage(message.id).catch(() => {});
                                }}
                                className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                                  isStarred
                                    ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                                    : 'text-[#3B4A54] dark:text-[#D1D7DB] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33]'
                                }`}
                                aria-pressed={isStarred}
                                aria-label={isStarred ? 'Unstar message' : 'Star message'}
                              >
                                <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
                                <span>{isStarred ? 'Saved' : 'Save'}</span>
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenChat(conversation.id)}
                            className="text-[11px] font-medium text-[#667781] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-[#E9EDEF] transition-colors"
                          >
                            {isUnread ? 'Unread · Open chat' : 'Open chat'}
                          </button>
                        </div>

                        {hasImage && message.text && (
                          <p className="text-sm text-[#111B21] dark:text-[#E9EDEF] leading-snug px-1">
                            <span className="font-semibold mr-1.5">{isMe ? 'You' : senderName}</span>
                            <span className="text-[#3B4A54] dark:text-[#D1D7DB] whitespace-pre-wrap break-words">
                              {message.text}
                            </span>
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </main>

          {/* Desktop Right Rail: Quick-jump inbox + stats */}
          <aside className="hidden lg:block space-y-4 lg:sticky lg:top-6">
            <section className="rounded-2xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#F1F3F5] dark:border-[#1E2A31] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-display text-sm font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                    Inbox
                  </h2>
                  {totalUnread > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[10px] font-semibold tabular-nums flex items-center justify-center">
                      {totalUnread}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onGoToChats}
                  className="text-xs font-medium text-[#008069] dark:text-[#00A884] hover:opacity-80 inline-flex items-center gap-1 transition-opacity shrink-0"
                >
                  <span>All chats</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>

              {orderedMessagesList.length === 0 ? (
                <div className="px-5 py-8 text-center space-y-2">
                  <p className="text-xs text-[#667781] dark:text-[#8696A0]">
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
                        className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors hover:bg-[#F7F8FA] dark:hover:bg-[#182229] ${
                          isUnread ? 'bg-[#008069]/[0.04] dark:bg-[#00A884]/[0.06]' : ''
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
                                  ? 'font-semibold text-[#111B21] dark:text-[#E9EDEF]'
                                  : 'font-medium text-[#111B21] dark:text-[#E9EDEF]'
                              }`}
                            >
                              {display.title}
                            </span>
                            <span
                              className={`text-[10px] font-mono tabular-nums shrink-0 ${
                                isUnread
                                  ? 'font-semibold text-[#008069] dark:text-[#00A884]'
                                  : 'text-[#8696A0]'
                              }`}
                            >
                              {formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                              {conv.lastMessageText || 'No messages yet'}
                            </span>
                            {isUnread && (
                              <span className="min-w-[16px] h-4 px-1 rounded-full bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A] text-[9px] font-semibold tabular-nums flex items-center justify-center shrink-0">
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
                  className="w-full px-4 py-2.5 border-t border-[#F1F3F5] dark:border-[#1E2A31] flex items-center justify-between text-xs font-medium text-[#4B5563] dark:text-[#AEBAC1] hover:bg-[#FAFAFB] dark:hover:bg-[#182229] transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-[#008069] dark:text-[#00A884]" />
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
              <div className="rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                  {mainConversations.length}
                </div>
                <div className="text-[11px] text-[#667781] dark:text-[#8696A0]">Chats</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                  {posts.length}
                </div>
                <div className="text-[11px] text-[#667781] dark:text-[#8696A0]">Posts</div>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#111B21] border border-[#E9EDEF] dark:border-[#222E35] py-3 text-center">
                <div className="font-display text-lg font-semibold tabular-nums text-[#111B21] dark:text-[#E9EDEF]">
                  {starredCount}
                </div>
                <div className="text-[11px] text-[#667781] dark:text-[#8696A0]">Saved</div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
