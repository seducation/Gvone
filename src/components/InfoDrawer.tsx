import { Archive, Bell, BellOff, Check, FileText, Pin, Trash2, X } from 'lucide-react';
import { formatFileSize, formatLastSeen, getConversationDisplay, isThreadConversation } from '../lib/appwriteConfig';
import type { ChatConversation, ChatMessage, ChatUser, ProfilePost } from '../types/chat';
import { Avatar } from './Avatar';

interface InfoDrawerProps {
  open: boolean;
  conversation: ChatConversation | null;
  currentUserId: string;
  profilesMap: Map<string, ChatUser>;
  messages: ChatMessage[];
  posts?: ProfilePost[];
  isFollowed?: boolean;
  onToggleFollow?: () => void;
  onOpenPost?: (post: ProfilePost) => void;
  onClose: () => void;
  onTogglePref: (field: 'pinnedBy' | 'mutedBy' | 'archivedBy', active: boolean) => void;
  onClearChat: () => void;
  onPreviewImage: (src: string, alt: string) => void;
}

export function InfoDrawer({
  open,
  conversation,
  currentUserId,
  profilesMap,
  messages,
  posts = [],
  isFollowed = false,
  onToggleFollow,
  onOpenPost,
  onClose,
  onTogglePref,
  onClearChat,
  onPreviewImage,
}: InfoDrawerProps) {
  if (!open || !conversation) return null;

  const display = getConversationDisplay(conversation, currentUserId, profilesMap);
  const isPinned = conversation.pinnedBy.includes(currentUserId);
  const isMuted = conversation.mutedBy.includes(currentUserId);
  const isArchived = conversation.archivedBy.includes(currentUserId);

  const mediaMessages = messages.filter((m) => !m.deleted && m.type === 'image' && m.attachment?.url);
  const fileMessages = messages.filter((m) => !m.deleted && m.type === 'file' && m.attachment?.url);

  const members = conversation.participantIds
    .map((id) => profilesMap.get(id))
    .filter((p): p is ChatUser => Boolean(p));

  return (
    <aside className="panel-enter w-full md:w-[320px] shrink-0 h-full bg-white dark:bg-[#111B21] border-l border-[#E9EDEF] dark:border-[#222E35] flex flex-col absolute md:relative inset-0 z-20 md:z-auto">
      <div className="h-[60px] px-4 flex items-center gap-3 border-b border-[#E9EDEF] dark:border-[#222E35] shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="h-9 w-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
          aria-label="Close info"
        >
          <X className="h-5 w-5" />
        </button>
        <h2 className="font-display font-semibold text-sm text-[#111B21] dark:text-[#E9EDEF]">
          {isThreadConversation(conversation) ? 'Thread info' : conversation.type === 'group' ? 'Group info' : 'Contact info'}
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto relay-scroll divide-y divide-[#F0F2F5] dark:divide-[#222E35]">
        <div className="p-6 flex flex-col items-center text-center">
          <Avatar
            name={display.title}
            seed={conversation.type === 'group' ? conversation.id : display.peer?.id || conversation.id}
            src={display.avatarUrl}
            size="xl"
            isGroup={conversation.type === 'group'}
            isOnline={Boolean(display.peer?.isOnline)}
          />
          <h3 className="mt-3 font-display font-semibold text-lg text-[#111B21] dark:text-[#E9EDEF]">
            {display.title}
          </h3>
          <p className="text-xs text-[#667781] dark:text-[#8696A0] mt-0.5">
            {conversation.type === 'group'
              ? `${members.length} members`
              : display.peer?.isOnline
              ? 'Online'
              : formatLastSeen(display.peer?.lastSeen)}
          </p>
          {(conversation.description || display.peer?.about) && (
            <p className="mt-3 text-xs text-[#54656F] dark:text-[#AEBAC1] leading-relaxed max-w-[240px]">
              {conversation.type === 'group' ? conversation.description : display.peer?.about}
            </p>
          )}
          {onToggleFollow && (
            <button
              type="button"
              onClick={onToggleFollow}
              className={`mt-4 h-9 px-5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                isFollowed
                  ? 'bg-[#008069]/12 dark:bg-[#00A884]/18 text-[#008069] dark:text-[#00A884] hover:bg-[#008069]/20'
                  : 'bg-[#008069] hover:bg-[#016D59] dark:bg-[#00A884] dark:hover:bg-[#06CF9C] text-white dark:text-[#0B141A]'
              }`}
            >
              {isFollowed ? <Check className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
              <span>{isFollowed ? 'Following' : 'Follow'}</span>
            </button>
          )}
        </div>

        {/* Actions */}
        <div className="p-3 space-y-0.5">
          <button
            type="button"
            onClick={() => onTogglePref('pinnedBy', !isPinned)}
            className="w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
          >
            <Pin className={`h-4 w-4 ${isPinned ? 'text-[#008069] dark:text-[#00A884]' : 'text-[#667781]'}`} />
            <span>{isPinned ? 'Unpin conversation' : 'Pin conversation'}</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePref('mutedBy', !isMuted)}
            className="w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
          >
            {isMuted ? (
              <BellOff className="h-4 w-4 text-[#008069] dark:text-[#00A884]" />
            ) : (
              <Bell className="h-4 w-4 text-[#667781]" />
            )}
            <span>{isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePref('archivedBy', !isArchived)}
            className="w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-sm text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
          >
            <Archive className="h-4 w-4 text-[#667781]" />
            <span>{isArchived ? 'Unarchive chat' : 'Archive chat'}</span>
          </button>
          <button
            type="button"
            onClick={onClearChat}
            className="w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear messages</span>
          </button>
        </div>

        {/* Profile Posts (direct chats) */}
        {display.peer && !isThreadConversation(conversation) && conversation.type === 'direct' && (
          <div className="p-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
                Profile posts
              </span>
              <span className="text-xs tabular-nums text-[#667781] dark:text-[#8696A0]">
                {posts.length}
              </span>
            </div>
            {posts.length === 0 ? (
              <p className="text-xs text-[#667781] dark:text-[#8696A0]">No profile posts yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {posts.slice(0, 9).map((post) => (
                  <button
                    key={post.id}
                    type="button"
                    onClick={() => onOpenPost?.(post)}
                    className="aspect-square rounded-lg overflow-hidden bg-[#F0F2F5] dark:bg-[#202C33] hover:opacity-90 transition-opacity"
                  >
                    {post.media?.url ? (
                      <img
                        src={post.media.url}
                        alt={post.caption || post.media.name || 'Profile post'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full p-2 flex items-center justify-center text-center">
                        <span className="text-[10px] font-medium text-[#111B21] dark:text-[#E9EDEF] line-clamp-4 leading-tight">
                          {post.caption}
                        </span>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Shared Photos */}
        <div className="p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1]">
              Shared media
            </span>
            <span className="text-xs tabular-nums text-[#667781] dark:text-[#8696A0]">
              {mediaMessages.length}
            </span>
          </div>
          {mediaMessages.length === 0 ? (
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">No photos shared yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {mediaMessages.slice(-9).reverse().map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onPreviewImage(m.attachment!.url, m.attachment!.name)}
                  className="aspect-square rounded-lg overflow-hidden bg-[#F0F2F5] dark:bg-[#202C33] hover:opacity-90 transition-opacity"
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
        </div>

        {/* Shared Documents */}
        {fileMessages.length > 0 && (
          <div className="p-4 space-y-2">
            <span className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] block">
              Documents ({fileMessages.length})
            </span>
            {fileMessages.slice(-6).reverse().map((m) => (
              <a
                key={m.id}
                href={m.attachment!.url}
                target="_blank"
                rel="noopener noreferrer"
                download={m.attachment!.name}
                className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#202C33] transition-colors"
              >
                <FileText className="h-4 w-4 text-[#008069] dark:text-[#00A884] shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {m.attachment!.name}
                  </div>
                  <div className="text-[11px] tabular-nums text-[#667781] dark:text-[#8696A0]">
                    {formatFileSize(m.attachment!.size)}
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}

        {/* Group Members */}
        {conversation.type === 'group' && (
          <div className="p-4 space-y-2">
            <span className="text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] block">
              Members ({members.length})
            </span>
            <div className="space-y-1">
              {members.map((member) => (
                <div key={member.id} className="flex items-center gap-2.5 py-1.5">
                  <Avatar
                    name={member.name}
                    seed={member.id}
                    src={member.avatarUrl}
                    size="sm"
                    isOnline={member.isOnline}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                      {member.id === currentUserId ? `${member.name} (You)` : member.name}
                    </div>
                    <div className="text-[11px] text-[#667781] dark:text-[#8696A0] truncate">
                      {member.about}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
