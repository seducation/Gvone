import { useRef, useState } from 'react';
import {
  Ban,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Flame,
  Pause,
  Pencil,
  Play,
  Reply,
  RotateCcw,
  SmilePlus,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import {
  formatDuration,
  formatFileSize,
  formatTimeShort,
  getSenderNameColor,
} from '../lib/appwriteConfig';
import type { ChatMessage } from '../types/chat';
import { QUICK_REACTIONS } from './EmojiPicker';

interface MessageBubbleProps {
  message: ChatMessage;
  isOwn: boolean;
  isGroup: boolean;
  showSenderName: boolean;
  showTail: boolean;
  currentUserId: string;
  otherParticipantCount: number;
  isHighlighted: boolean;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onStar: (messageId: string) => void;
  onJumpTo: (messageId: string) => void;
  onPreviewImage: (src: string, alt: string) => void;
  onOpenSnap?: (message: ChatMessage, isReplay: boolean) => void;
}

function AudioBubblePlayer({ url, duration, isOwn }: { url: string; duration?: number; isOwn: boolean }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [total, setTotal] = useState(duration || 0);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  return (
    <div className="flex items-center gap-3 min-w-[210px] py-0.5">
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = (e.currentTarget as HTMLAudioElement).duration;
          if (Number.isFinite(d) && d > 0) setTotal(d);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget as HTMLAudioElement;
          setCurrentTime(el.currentTime);
          if (el.duration && Number.isFinite(el.duration)) {
            setProgress((el.currentTime / el.duration) * 100);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setProgress(0);
          setCurrentTime(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isOwn
            ? 'bg-[#008069] dark:bg-[#00A884] text-white dark:text-[#0B141A]'
            : 'bg-[#008069]/12 dark:bg-[#00A884]/20 text-[#008069] dark:text-[#00A884]'
        }`}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0 space-y-1">
        <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
          <div
            className="h-full bg-[#008069] dark:bg-[#00A884] transition-all duration-100"
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
        <div className="text-[11px] font-mono tabular-nums text-[#667781] dark:text-[#AEBAC1]">
          {formatDuration(playing ? currentTime : total)}
        </div>
      </div>
    </div>
  );
}

export function MessageBubble({
  message,
  isOwn,
  isGroup,
  showSenderName,
  showTail,
  currentUserId,
  otherParticipantCount,
  isHighlighted,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onStar,
  onJumpTo,
  onPreviewImage,
  onOpenSnap,
}: MessageBubbleProps) {
  const [reactOpen, setReactOpen] = useState(false);

  const isStarred = message.starredBy.includes(currentUserId);
  const readByOthersCount = message.readBy.filter((uid) => uid !== message.senderId).length;
  const isRead = otherParticipantCount > 0 ? readByOthersCount >= otherParticipantCount : message.readBy.length > 0;
  const isDelivered = readByOthersCount > 0 || !message.pending;
  const reactionsEntries = Object.entries(message.reactions).filter(([, ids]) => ids.length > 0);
  const snapMeta = message.attachment?.snap?.isSnap ? message.attachment.snap : null;
  const isExpiredText = Boolean(message.deleted && message.expiredBy && message.expiredBy.length > 0);
  const isEphemeralText = Boolean(
    !message.deleted &&
      !snapMeta &&
      message.type === 'text' &&
      message.deleteAfterViewing !== false
  );

  return (
    <div
      id={`msg-${message.id}`}
      className={`group flex w-full px-3 sm:px-6 md:px-10 ${showTail ? 'mt-2.5' : 'mt-0.5'} ${
        isOwn ? 'justify-end' : 'justify-start'
      } ${isHighlighted ? 'message-flash rounded-lg' : ''}`}
    >
      <div className={`relative max-w-[82%] sm:max-w-[68%] lg:max-w-[58%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {/* Hover Action Toolbar */}
        {!message.deleted && (
          <div
            className={`absolute top-1 z-20 flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-white dark:bg-[#233138] border border-[#E9EDEF] dark:border-[#2F3B43] shadow-sm transition-opacity ${
              reactOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            } ${isOwn ? 'right-full mr-1.5' : 'left-full ml-1.5'}`}
          >
            <button
              type="button"
              onClick={() => setReactOpen((v) => !v)}
              className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#2F3B43]"
              title="React"
              aria-label="React to message"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#2F3B43]"
              title="Reply"
              aria-label="Reply to message"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStar(message.id)}
              className={`h-7 w-7 rounded flex items-center justify-center hover:bg-[#F0F2F5] dark:hover:bg-[#2F3B43] ${
                isStarred ? 'text-[#D97706]' : 'text-[#54656F] dark:text-[#AEBAC1]'
              }`}
              title={isStarred ? 'Unstar' : 'Star'}
              aria-label="Star message"
            >
              <Star className={`h-3.5 w-3.5 ${isStarred ? 'fill-current' : ''}`} />
            </button>
            {isOwn && message.type === 'text' && (
              <button
                type="button"
                onClick={() => onEdit(message)}
                className="h-7 w-7 rounded flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#2F3B43]"
                title="Edit"
                aria-label="Edit message"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                onClick={() => onDelete(message)}
                className="h-7 w-7 rounded flex items-center justify-center text-red-500 hover:bg-red-500/10"
                title="Delete"
                aria-label="Delete message"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Quick Reactions Popover */}
        {reactOpen && !message.deleted && (
          <div
            className={`absolute -top-11 z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-white dark:bg-[#233138] border border-[#E9EDEF] dark:border-[#2F3B43] shadow-lg ${
              isOwn ? 'right-0' : 'left-0'
            }`}
          >
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onReact(message.id, emoji);
                  setReactOpen(false);
                }}
                className="h-7 w-7 rounded-full text-base flex items-center justify-center hover:bg-[#F0F2F5] dark:hover:bg-[#2F3B43] transition-transform hover:scale-110"
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Main Bubble */}
        <div
          className={`relative rounded-xl px-3 pt-2 pb-1.5 shadow-[0_1px_0.5px_rgba(11,20,26,0.09)] text-[14.5px] leading-[1.42] ${
            isOwn
              ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF]'
              : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF]'
          } ${showTail && isOwn ? 'rounded-tr-[4px]' : ''} ${showTail && !isOwn ? 'rounded-tl-[4px]' : ''}`}
        >
          {isGroup && showSenderName && !isOwn && !message.deleted && (
            <div className={`text-xs font-semibold mb-0.5 ${getSenderNameColor(message.senderId)}`}>
              {message.senderName}
            </div>
          )}

          {message.deleted ? (
            <div className="flex items-center gap-1.5 italic text-[#667781] dark:text-[#8696A0] text-[13.5px] pr-12">
              {isExpiredText ? (
                <>
                  <Flame className="h-3.5 w-3.5 shrink-0 text-rose-500/80" />
                  <span>Disappeared after viewing</span>
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span>This message was deleted</span>
                </>
              )}
            </div>
          ) : snapMeta ? (
            (() => {
              const isVideoSnap = snapMeta.mediaKind === 'video';
              const myViews = snapMeta.views[currentUserId] || 0;
              const myReplayed = Boolean(snapMeta.replayedBy?.includes(currentUserId));
              const hasUrl = Boolean(message.attachment?.url);
              const SnapIcon = isVideoSnap ? Video : Camera;

              if (isOwn) {
                const otherViews = Object.entries(snapMeta.views).filter(
                  ([uid, count]) => uid !== currentUserId && count > 0
                );
                const anyReplayed = (snapMeta.replayedBy || []).some((uid) => uid !== currentUserId);
                const statusLabel = anyReplayed
                  ? 'Replayed'
                  : otherViews.length > 0
                  ? 'Opened'
                  : 'Delivered';
                return (
                  <button
                    type="button"
                    disabled={!hasUrl || !onOpenSnap}
                    onClick={() => hasUrl && onOpenSnap?.(message, false)}
                    className={`flex items-center gap-3 min-w-[200px] py-1 pr-2 text-left transition-opacity ${
                      hasUrl && onOpenSnap ? 'hover:opacity-85 cursor-pointer' : 'cursor-default opacity-80'
                    }`}
                  >
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                        otherViews.length > 0
                          ? 'border border-rose-500/50 text-rose-500 bg-rose-500/5'
                          : isVideoSnap
                          ? 'bg-purple-500 text-white'
                          : 'bg-rose-500 text-white'
                      }`}
                    >
                      <SnapIcon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold leading-tight">
                        Sent Snap {isVideoSnap ? 'video' : 'photo'}
                      </div>
                      <div className="text-[11.5px] text-[#667781] dark:text-[#AEBAC1] truncate">
                        {statusLabel}
                        {hasUrl ? ' · Tap to preview' : ' · Expired'}
                      </div>
                    </div>
                  </button>
                );
              }

              // Receiver states: unopened, replay available (1 left), or disappeared
              if (myViews === 0 && hasUrl) {
                return (
                  <button
                    type="button"
                    onClick={() => onOpenSnap?.(message, false)}
                    className="flex items-center gap-3 min-w-[210px] py-1 pr-2 text-left group/snap"
                  >
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 text-white shadow-sm ${
                        isVideoSnap
                          ? 'bg-gradient-to-br from-purple-500 to-fuchsia-500'
                          : 'bg-gradient-to-br from-rose-500 to-pink-500'
                      }`}
                    >
                      <SnapIcon className="h-4.5 w-4.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[13.5px] font-bold leading-tight ${
                          isVideoSnap
                            ? 'text-purple-600 dark:text-purple-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        New Snap
                      </div>
                      <div className="text-[11.5px] text-[#667781] dark:text-[#AEBAC1]">
                        {isVideoSnap ? 'Video' : 'Photo'} · Tap to view
                      </div>
                    </div>
                  </button>
                );
              }

              if (myViews === 1 && !myReplayed && hasUrl) {
                return (
                  <div className="flex items-center justify-between gap-3 min-w-[220px] py-1 pr-1">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-8 w-8 rounded-lg border border-dashed border-rose-400/70 text-rose-500 flex items-center justify-center shrink-0">
                        <SnapIcon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#54656F] dark:text-[#AEBAC1] leading-tight">
                          Opened
                        </div>
                        <div className="text-[11px] text-[#667781] dark:text-[#8696A0]">
                          1 replay left
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenSnap?.(message, true)}
                      className="h-7 px-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Replay</span>
                    </button>
                  </div>
                );
              }

              return (
                <div className="flex items-center gap-2.5 min-w-[190px] py-0.5 pr-10 text-[#667781] dark:text-[#8696A0]">
                  <Flame className="h-4 w-4 shrink-0 opacity-65" />
                  <span className="text-[13px] italic">Snap disappeared</span>
                </div>
              );
            })()
          ) : (
            <>
              {/* Reply quote block (neutral surface tint, no thick left stripe) */}
              {message.replyToId && message.replyPreview && (
                <button
                  type="button"
                  onClick={() => onJumpTo(message.replyToId!)}
                  className="w-full text-left mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/[0.05] dark:bg-black/20 hover:bg-black/[0.08] dark:hover:bg-black/30 transition-colors"
                >
                  <div className="text-[11px] font-semibold text-[#008069] dark:text-[#00C29A] truncate">
                    {message.replySenderName || 'Reply'}
                  </div>
                  <div className="text-xs text-[#54656F] dark:text-[#AEBAC1] truncate">
                    {message.replyPreview}
                  </div>
                </button>
              )}

              {/* Image attachment */}
              {message.type === 'image' && message.attachment?.url && (
                <button
                  type="button"
                  onClick={() => onPreviewImage(message.attachment!.url, message.attachment!.name)}
                  className="block rounded-lg overflow-hidden mb-1.5 max-w-[300px] bg-black/5"
                >
                  <img
                    src={message.attachment.url}
                    alt={message.attachment.name}
                    referrerPolicy="no-referrer"
                    className="max-h-72 w-full object-cover"
                  />
                </button>
              )}

              {/* Audio voice note */}
              {message.type === 'audio' && message.attachment?.url && (
                <AudioBubblePlayer
                  url={message.attachment.url}
                  duration={message.attachment.duration}
                  isOwn={isOwn}
                />
              )}

              {/* Generic file attachment */}
              {message.type === 'file' && message.attachment?.url && (
                <a
                  href={message.attachment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={message.attachment.name}
                  className="flex items-center gap-3 p-2.5 mb-1 rounded-lg bg-black/[0.045] dark:bg-black/20 hover:bg-black/[0.08] transition-colors min-w-[210px]"
                >
                  <div className="h-9 w-9 rounded-lg bg-[#008069]/15 dark:bg-[#00A884]/20 text-[#008069] dark:text-[#00A884] flex items-center justify-center shrink-0">
                    <FileText className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{message.attachment.name}</div>
                    <div className="text-[11px] tabular-nums text-[#667781] dark:text-[#AEBAC1]">
                      {formatFileSize(message.attachment.size)}
                    </div>
                  </div>
                  <Download className="h-4 w-4 text-[#667781] dark:text-[#AEBAC1] shrink-0" />
                </a>
              )}

              {/* Message text */}
              {message.text && (
                <div className="whitespace-pre-wrap break-words pr-14">
                  {message.text}
                </div>
              )}
            </>
          )}

          {/* Timestamp + Receipts */}
          <div className="flex items-center justify-end gap-1 mt-0.5 -mb-0.5 text-[11px] font-mono tabular-nums text-[#667781] dark:text-[#AEBAC1] select-none float-right">
            {isEphemeralText && (
              <span title="Disappears after viewing" className="inline-flex items-center opacity-55">
                <Flame className="h-2.5 w-2.5 text-rose-500 dark:text-rose-400" />
              </span>
            )}
            {isStarred && <Star className="h-2.5 w-2.5 fill-current text-[#D97706]" />}
            {message.edited && !message.deleted && (
              <span className="font-sans text-[10.5px] opacity-80">Edited</span>
            )}
            <span>{formatTimeShort(message.createdAt)}</span>
            {isOwn && !message.deleted && (
              message.pending ? (
                <Clock className="h-3 w-3 opacity-70" />
              ) : isRead ? (
                <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB]" aria-label="Read" />
              ) : isDelivered ? (
                <CheckCheck className="h-3.5 w-3.5 opacity-75" aria-label="Delivered" />
              ) : (
                <Check className="h-3.5 w-3.5 opacity-75" aria-label="Sent" />
              )
            )}
          </div>
          <div className="clear-both" />
        </div>

        {/* Reactions Row */}
        {reactionsEntries.length > 0 && !message.deleted && (
          <div className={`flex flex-wrap gap-1 -mt-1.5 z-10 px-1 ${isOwn ? 'justify-end' : 'justify-start'}`}>
            {reactionsEntries.map(([emoji, userIds]) => {
              const mine = userIds.includes(currentUserId);
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onReact(message.id, emoji)}
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs shadow-sm border transition-colors ${
                    mine
                      ? 'bg-[#D9FDD3] dark:bg-[#005C4B] border-[#008069]/30 dark:border-[#00A884]/40 text-[#111B21] dark:text-white'
                      : 'bg-white dark:bg-[#233138] border-[#E9EDEF] dark:border-[#2F3B43] text-[#111B21] dark:text-[#E9EDEF]'
                  }`}
                >
                  <span>{emoji}</span>
                  <span className="text-[10.5px] tabular-nums font-medium">{userIds.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
