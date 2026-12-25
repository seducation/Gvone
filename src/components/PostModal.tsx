import { useEffect, useState } from 'react';
import { Heart, Loader2, Trash2, X } from 'lucide-react';
import { formatSidebarTimestamp } from '../lib/appwriteConfig';
import type { ChatUser, ProfilePost } from '../types/chat';
import { Avatar } from './Avatar';

interface PostModalProps {
  post: ProfilePost | null;
  author?: ChatUser;
  currentUserId: string;
  onClose: () => void;
  onToggleLike: (postId: string) => void;
  onDelete: (postId: string) => Promise<void>;
}

export function PostModal({
  post,
  author,
  currentUserId,
  onClose,
  onToggleLike,
  onDelete,
}: PostModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setDeleting(false);
  }, [post?.id]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post) return null;

  const isOwner = post.authorId === currentUserId;
  const liked = post.likes.includes(currentUserId);
  const likeCount = post.likes.length;
  const displayName = author?.name || post.authorName || 'Relay user';
  const hasMedia = Boolean(post.media?.url);

  const handleDeleteClick = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setDeleting(true);
    try {
      await onDelete(post.id);
      onClose();
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Profile post"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="fixed top-4 right-4 z-10 h-10 w-10 rounded-full bg-black/65 backdrop-blur-sm hover:bg-black/70 text-white flex items-center justify-center transition-colors"
        aria-label="Close post"
      >
        <X className="h-5 w-5" />
      </button>

      <div
        className={`panel-enter w-full rounded-2xl overflow-hidden bg-white dark:bg-[#161B22] border border-white/10 dark:border-white/[0.08] shadow-2xl flex flex-col ${
          hasMedia ? 'max-w-4xl md:flex-row max-h-[88dvh]' : 'max-w-lg max-h-[82dvh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {hasMedia && (
          <div className="bg-black flex items-center justify-center md:flex-1 min-h-[260px] max-h-[55dvh] md:max-h-[88dvh] overflow-hidden">
            <img
              src={post.media!.url}
              alt={post.caption || post.media!.name || 'Profile post'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain max-h-[55dvh] md:max-h-[88dvh]"
            />
          </div>
        )}

        <div
          className={`flex flex-col min-h-0 ${
            hasMedia ? 'w-full md:w-[340px] shrink-0 border-t md:border-t-0 md:border-l border-[#E1E6EB] dark:border-white/[0.08]' : 'w-full'
          }`}
        >
          {/* Author header */}
          <div className="px-4 py-3.5 flex items-center gap-3 border-b border-[#F1F3F5] dark:border-white/[0.06] shrink-0">
            <Avatar
              name={displayName}
              seed={post.authorId}
              src={author?.avatarUrl || ''}
              size="sm"
              isOnline={Boolean(author?.isOnline)}
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate">
                {displayName}
              </div>
              <div className="text-[11px] text-[#6E7781] dark:text-[#8B949E]">
                {formatSidebarTimestamp(post.createdAt)}
              </div>
            </div>
          </div>

          {/* Caption / content */}
          <div className={`flex-1 overflow-y-auto relay-scroll ${hasMedia ? 'px-4 py-4' : 'px-6 py-8 sm:py-10'}`}>
            {post.caption ? (
              <p
                className={`whitespace-pre-wrap break-words text-[#0D1117] dark:text-[#F0F6FC] ${
                  hasMedia
                    ? 'text-sm leading-relaxed'
                    : 'font-display text-lg sm:text-xl leading-relaxed text-center'
                }`}
              >
                {post.caption}
              </p>
            ) : (
              <p className="text-xs italic text-[#8B949E]">No caption</p>
            )}
          </div>

          {/* Actions footer */}
          <div className="px-4 py-3 border-t border-[#F1F3F5] dark:border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLike(post.id)}
              className={`h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                liked
                  ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                  : 'bg-[#F0F3F6] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] hover:bg-[#E4E7EB] dark:hover:bg-[#253041]'
              }`}
              aria-pressed={liked}
              aria-label={liked ? 'Unlike post' : 'Like post'}
            >
              <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
              <span className="tabular-nums">
                {likeCount === 0 ? 'Like' : likeCount === 1 ? '1 like' : `${likeCount} likes`}
              </span>
            </button>

            {isOwner && (
              <div className="flex items-center gap-1.5">
                {confirmDelete && !deleting && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 px-2.5 rounded-full text-[11px] font-medium text-[#6E7781] dark:text-[#8B949E] hover:bg-[#F0F3F6] dark:hover:bg-[#1F2937] transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  disabled={deleting}
                  className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                    confirmDelete
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'text-red-600 dark:text-red-400 hover:bg-red-500/10'
                  }`}
                >
                  {deleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>{confirmDelete ? 'Confirm' : 'Delete'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
