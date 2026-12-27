import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Heart,
  ImagePlus,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  ThumbsUp,
  User,
} from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import type { ChatUser, ProfilePost } from '../types/chat';
import { Avatar } from './Avatar';
import {
  CreatorHeartBadge,
  computeTruncatedText,
  formatRelativeAge,
  renderTextWithTimestamps,
  toHandle,
} from './commentText';

interface PostCardProps {
  post: ProfilePost;
  author?: ChatUser;
  currentUserId: string;
  isCopied?: boolean;
  showBurst?: boolean;
  onCopy?: (id: string, text: string) => void;
  onOpenPost?: (post: ProfilePost) => void;
  onToggleLike?: (postId: string) => void;
  onLikeBurst?: (postId: string, alreadyLiked: boolean) => void;
  onGoToProfile?: () => void;
  onMessageAuthor?: (authorId: string) => void;
}

export function FeedMediaImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-full py-16 px-6 flex flex-col items-center justify-center gap-2 bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] text-center">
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
      className="block w-full max-h-[520px] object-cover transition-transform duration-300 group-hover:scale-[1.015]"
    />
  );
}

export function PostCard({
  post,
  author,
  currentUserId,
  isCopied = false,
  showBurst = false,
  onCopy,
  onOpenPost,
  onToggleLike,
  onLikeBurst,
  onGoToProfile,
  onMessageAuthor,
}: PostCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [localCopied, setLocalCopied] = useState(false);
  const [localBurst, setLocalBurst] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const authorName = author?.name || post.authorName || 'Gvone user';
  const authorHandle = toHandle(authorName);
  const relativeAge = formatRelativeAge(post.createdAt);
  const liked = post.likes.includes(currentUserId);
  const likeCount = post.likes.length;
  const hasMedia = Boolean(post.media?.url);
  const isMe = post.authorId === currentUserId;
  const copied = isCopied || localCopied;
  const bursting = showBurst || localBurst;

  const captionParts = useMemo(() => {
    if (!post.caption) return { heading: null as string | null, body: '' };
    const lines = post.caption.split('\n');
    if (lines.length === 0 || !lines[0].startsWith('# ')) {
      return { heading: null as string | null, body: post.caption };
    }
    const heading = lines[0].slice(2).trim();
    if (!heading) return { heading: null as string | null, body: post.caption };
    let startIdx = 1;
    while (startIdx < lines.length && lines[startIdx].trim() === '') {
      startIdx++;
    }
    return {
      heading,
      body: lines.slice(startIdx).join('\n'),
    };
  }, [post.caption]);

  const trunc = useMemo(
    () => (captionParts.body ? computeTruncatedText(captionParts.body) : { truncated: '', isTruncated: false }),
    [captionParts.body]
  );

  const handleCopy = () => {
    if (!post.caption) return;
    if (onCopy) {
      onCopy(post.id, post.caption);
    } else {
      navigator.clipboard?.writeText(post.caption).catch(() => {});
      setLocalCopied(true);
      window.setTimeout(() => setLocalCopied(false), 1400);
    }
  };

  const handleBurst = () => {
    if (onLikeBurst) {
      onLikeBurst(post.id, liked);
    } else {
      if (!liked) onToggleLike?.(post.id);
      setLocalBurst(true);
      window.setTimeout(() => setLocalBurst(false), 650);
    }
  };

  return (
    <article className="py-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 items-center font-['Roboto',system-ui,-apple-system,sans-serif] transition-colors hover:bg-black/[0.015] dark:hover:bg-white/[0.015] -mx-2 px-2 rounded-lg">
      {/* Left Column: 36px circular avatar */}
      <button
        type="button"
        onClick={() => (isMe ? onGoToProfile?.() : onMessageAuthor?.(post.authorId))}
        className={`shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] dark:focus-visible:ring-[var(--accent-primary)] ${
          captionParts.heading ? 'self-start pt-0.5' : ''
        }`}
        title={isMe ? 'View your profile' : `Message ${authorName}`}
      >
        <Avatar
          name={authorName}
          seed={post.authorId}
          src={author?.avatarUrl || ''}
          size="sm"
          isOnline={Boolean(author?.isOnline && !isMe)}
        />
      </button>

      {/* Author Header (+ optional Subject heading directly under @name) */}
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span
              className="inline-flex items-center px-2 py-[1px] rounded-full bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] text-[12.5px] leading-[1.4] font-medium max-w-full truncate"
              title={authorName}
            >
              {authorHandle}
            </span>
            <span
              className="text-[12px] leading-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] tabular-nums shrink-0"
              title={formatTimeShort(post.createdAt)}
            >
              • {relativeAge}
            </span>
            {isMe && (
              <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0">
                • You
              </span>
            )}
          </div>

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More post actions"
              aria-expanded={menuOpen}
              className="h-7 w-7 -mr-1.5 rounded-full flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-primary)]/80 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors"
            >
              <MoreHorizontal className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="panel-enter absolute right-0 top-full mt-1 z-30 min-w-[168px] py-1.5 rounded-xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] shadow-xl text-[13px] text-[var(--text-primary)] dark:text-[var(--text-primary)]"
              >
                {onOpenPost && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onOpenPost(post);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    <Maximize2 className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Open post</span>
                  </button>
                )}
                {isMe && onGoToProfile && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onGoToProfile();
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    <User className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>View profile</span>
                  </button>
                )}
                {!isMe && onMessageAuthor && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onMessageAuthor(post.authorId);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    <MessageSquare className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                    <span>Message</span>
                  </button>
                )}
                {post.caption && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleCopy();
                      setMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-left transition-colors"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-[#10B981]" strokeWidth={2} />
                    ) : (
                      <Copy className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)]" strokeWidth={1.75} />
                    )}
                    <span>{copied ? 'Copied' : 'Copy text'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {captionParts.heading && (
          <h1 className="font-display text-[17px] font-semibold tracking-tight leading-[1.3] text-[var(--text-primary)] mt-1 break-words">
            {captionParts.heading}
          </h1>
        )}
      </div>

      {/* Main Body Area: directly below profile photo flush to the left corner */}
      <div className="col-span-2 min-w-0 w-full pt-0.5">
        {/* Post Caption Body with inline timestamp pills & Read more truncation */}
        {captionParts.body && (
          <div
            className={`text-[var(--text-primary)] dark:text-[var(--text-primary)] whitespace-pre-wrap break-words ${
              hasMedia ? 'text-[14px] leading-[1.48]' : 'text-[14.5px] leading-[1.52]'
            }`}
          >
            {trunc.isTruncated && !expanded ? (
              <>
                {renderTextWithTimestamps(trunc.truncated, `fp-${post.id}-t`)}
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="ml-1 text-[13.5px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                >
                  ... Read more
                </button>
              </>
            ) : (
              <>
                {renderTextWithTimestamps(captionParts.body, `fp-${post.id}-f`)}
                {trunc.isTruncated && (
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    className="block mt-1 text-[13px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--text-primary)] dark:hover:text-[var(--text-primary)] transition-colors"
                  >
                    Show less
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* Media Container (with double-click to like & fallback) */}
        {hasMedia && (
          <div className="mt-2.5">
            <div
              role="button"
              tabIndex={0}
              onClick={() => onOpenPost?.(post)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                handleBurst();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenPost?.(post);
                }
              }}
              className="relative group rounded-xl overflow-hidden bg-[var(--bg-elevated)] dark:bg-[var(--bg-surface)] border border-black/[0.06] dark:border-white/[0.08] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] dark:focus-visible:ring-[var(--accent-primary)]"
            >
              <FeedMediaImage
                src={post.media!.url}
                alt={post.caption || post.media!.name || 'Profile post'}
              />
              {onOpenPost && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2.5 right-2.5 h-8 w-8 rounded-full bg-black/55 backdrop-blur-sm text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                </span>
              )}
              {bursting && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
                  <Heart className="h-20 w-20 text-white fill-[#FF0033] drop-shadow-lg animate-ping" />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Action Row: Like, Message, Heart on left; icon-only Open & Copy strictly on the same line */}
        <div className="mt-2 flex items-center gap-2 sm:gap-3.5 flex-nowrap">
          <button
            type="button"
            onClick={() => onToggleLike?.(post.id)}
            aria-pressed={liked}
            aria-label={liked ? 'Unlike post' : 'Like post'}
            className={`inline-flex items-center gap-1.5 py-1 pr-1 rounded-full text-[12.5px] tabular-nums transition-colors ${
              liked
                ? 'text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white'
            }`}
          >
            <ThumbsUp
              className={`h-[16px] w-[16px] ${liked ? 'fill-current' : ''}`}
              strokeWidth={1.65}
            />
            {likeCount > 0 && <span>{likeCount}</span>}
          </button>

          <button
            type="button"
            onClick={() => (isMe || !onMessageAuthor ? onOpenPost?.(post) : onMessageAuthor(post.authorId))}
            aria-label={isMe || !onMessageAuthor ? 'View post' : `Message ${authorName}`}
            title={isMe || !onMessageAuthor ? 'View post' : `Message ${authorName}`}
            className="inline-flex items-center gap-1.5 py-1 px-0.5 rounded-full text-[var(--text-primary)]/80 dark:text-[var(--text-primary)]/90 hover:text-[var(--text-primary)] dark:hover:text-white transition-colors"
          >
            <MessageSquare className="h-[15.5px] w-[15.5px]" strokeWidth={1.65} />
          </button>

          <button
            type="button"
            onClick={() => onToggleLike?.(post.id)}
            aria-label={liked ? 'Remove heart' : 'Heart post'}
            aria-pressed={liked}
            title={likeCount > 0 ? `${likeCount} like${likeCount === 1 ? '' : 's'}` : 'Heart'}
            className={`inline-flex items-center gap-1.5 py-0.5 px-0.5 rounded-full transition-opacity ${
              liked || likeCount > 0 ? 'opacity-100' : 'opacity-55 hover:opacity-100'
            }`}
          >
            <CreatorHeartBadge
              src={author?.avatarUrl}
              name={authorName}
              seed={post.authorId}
              active={liked || likeCount > 0}
            />
            {likeCount > 1 && (
              <span className="text-[12px] tabular-nums text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                {likeCount}
              </span>
            )}
          </button>

          {(onOpenPost || post.caption) && (
            <div className="ml-auto flex items-center gap-2 shrink-0">
              {onOpenPost && (
                <button
                  type="button"
                  onClick={() => onOpenPost(post)}
                  aria-label="Open post"
                  title="Open post"
                  className="inline-flex items-center justify-center p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
                >
                  <Maximize2 className="h-[15px] w-[15px] shrink-0" strokeWidth={1.7} />
                </button>
              )}
              {post.caption && (
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label={copied ? 'Copied' : 'Copy post text'}
                  title={copied ? 'Copied' : 'Copy text'}
                  className="inline-flex items-center justify-center p-1 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors shrink-0"
                >
                  {copied ? (
                    <Check className="h-[15px] w-[15px] text-emerald-400 shrink-0" strokeWidth={2} />
                  ) : (
                    <Copy className="h-[15px] w-[15px] shrink-0" strokeWidth={1.7} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
