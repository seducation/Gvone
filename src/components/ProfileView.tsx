import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  Database,
  Grid3X3,
  Heart,
  ImagePlus,
  Loader2,
  LogOut,
  Moon,
  Plus,
  Settings,
  Sun,
  UserPen,
  UserPlus,
  X,
} from 'lucide-react';
import type { SavedProfileEntry } from '../lib/savedProfiles';
import type { ChatUser, ProfilePost, TransportMode } from '../types/chat';
import { Avatar } from './Avatar';

type ProfileTab = 'posts' | 'edit' | 'settings';

const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024;

interface ProfileViewProps {
  user: ChatUser;
  mode: TransportMode;
  projectId: string;
  theme: 'light' | 'dark';
  posts: ProfilePost[];
  followingCount: number;
  contactsCount: number;
  savedProfiles: SavedProfileEntry[];
  switchingProfileId?: string | null;
  onToggleTheme: () => void;
  onUpdateProfile: (name: string, about: string) => Promise<void>;
  onCreatePost: (caption: string, file?: File) => Promise<void>;
  onOpenPost: (post: ProfilePost) => void;
  onToggleLikePost: (postId: string) => void;
  onSwitchProfile: (profile: SavedProfileEntry) => Promise<void>;
  onAddAccount: () => Promise<void>;
  onRemoveSavedProfile: (profileId: string) => void;
  onOpenSetup: () => void;
  onSignOut: () => Promise<void>;
}

export function ProfileView({
  user,
  mode,
  projectId,
  theme,
  posts,
  followingCount,
  contactsCount,
  savedProfiles,
  switchingProfileId = null,
  onToggleTheme,
  onUpdateProfile,
  onCreatePost,
  onOpenPost,
  onToggleLikePost,
  onSwitchProfile,
  onAddAccount,
  onRemoveSavedProfile,
  onOpenSetup,
  onSignOut,
}: ProfileViewProps) {
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [name, setName] = useState(user.name);
  const [about, setAbout] = useState(user.about);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const myPosts = useMemo(
    () =>
      posts
        .filter((p) => p.authorId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [posts, user.id]
  );

  useEffect(() => {
    setName(user.name);
    setAbout(user.about);
  }, [user.name, user.about]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleSubmitProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateProfile(name.trim() || user.name, about.trim() || 'Available on Relay');
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } finally {
      setSaving(false);
    }
  };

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

  const handleOpenComposer = () => {
    setActiveTab('posts');
    setComposerOpen(true);
    setPostError(null);
  };

  const handleCloseComposer = () => {
    setComposerOpen(false);
    setCaption('');
    setSelectedFile(null);
    setPostError(null);
  };

  const handleSubmitPost = async (e: FormEvent) => {
    e.preventDefault();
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

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[#F6F8FA] dark:bg-[#0D1117] pb-28">
      <div className="max-w-2xl mx-auto px-4 sm:px-8 pt-8 sm:pt-12 space-y-6">
        {/* Instagram-style Profile Header */}
        <header className="space-y-5">
          <div className="flex items-start sm:items-center gap-5 sm:gap-8">
            <div className="shrink-0">
              <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="xl" />
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="min-w-0">
                <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#0D1117] dark:text-[#F0F6FC] truncate">
                  {user.name}
                </h1>
                <p className="text-xs font-mono text-[#6E7781] dark:text-[#8B949E] truncate mt-0.5">
                  {[user.phone, user.email].filter(Boolean).join(' · ')}
                </p>
              </div>

              {/* Inline Stats */}
              <div className="flex items-center gap-5 sm:gap-7">
                <div>
                  <span className="font-display text-base font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                    {myPosts.length}
                  </span>{' '}
                  <span className="text-xs text-[#6E7781] dark:text-[#8B949E]">
                    {myPosts.length === 1 ? 'post' : 'posts'}
                  </span>
                </div>
                <div>
                  <span className="font-display text-base font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                    {followingCount}
                  </span>{' '}
                  <span className="text-xs text-[#6E7781] dark:text-[#8B949E]">following</span>
                </div>
                <div>
                  <span className="font-display text-base font-semibold tabular-nums text-[#0D1117] dark:text-[#F0F6FC]">
                    {contactsCount}
                  </span>{' '}
                  <span className="text-xs text-[#6E7781] dark:text-[#8B949E]">contacts</span>
                </div>
              </div>
            </div>
          </div>

          {user.about && (
            <p className="text-sm text-[#374151] dark:text-[#C9D1D9] leading-relaxed">
              {user.about}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenComposer}
              className="h-9 px-4 rounded-full bg-[#111111] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Post</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('edit')}
              className="h-9 px-4 rounded-full bg-[#ECEEF1] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] text-xs font-semibold hover:bg-[#E2E5E9] dark:hover:bg-[#253041] transition-colors inline-flex items-center gap-1.5"
            >
              <UserPen className="h-3.5 w-3.5" />
              <span>Edit profile</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="h-9 px-4 rounded-full bg-[#ECEEF1] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] text-xs font-semibold hover:bg-[#E2E5E9] dark:hover:bg-[#253041] transition-colors inline-flex items-center gap-1.5"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Switch profile</span>
            </button>
          </div>
        </header>

        {/* Tab Bar */}
        <nav
          className="flex border-b border-[#E1E6EB] dark:border-white/[0.08]"
          role="tablist"
          aria-label="Profile sections"
        >
          {(
            [
              { id: 'posts', label: 'Posts', icon: Grid3X3 },
              { id: 'edit', label: 'Edit profile', icon: UserPen },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex-1 py-3 flex items-center justify-center gap-1.5 text-xs font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-[#0D1117] dark:border-[#00F2FE] text-[#0D1117] dark:text-[#F0F6FC]'
                    : 'border-transparent text-[#6E7781] dark:text-[#8B949E] hover:text-[#0D1117] dark:hover:text-[#E9EDEF]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Posts Tab */}
        {activeTab === 'posts' && (
          <section className="space-y-5">
            {composerOpen && (
              <form
                onSubmit={handleSubmitPost}
                className="panel-enter rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                    New profile post
                  </h2>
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
                  <div className="relative rounded-xl overflow-hidden bg-black/5 dark:bg-black/30 max-h-80 flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-full max-h-80 object-contain"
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
                  placeholder="Write a caption or share a thought..."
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

            {myPosts.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] py-14 px-6 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-full bg-[#F0F3F6] dark:bg-[#1F2937] flex items-center justify-center text-[#57606A] dark:text-[#8B949E]">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                  Share your first post
                </p>
                <p className="text-xs text-[#6E7781] dark:text-[#8B949E] max-w-xs mx-auto leading-relaxed">
                  Post photos or short updates straight to your profile for your contacts to see and like.
                </p>
                {!composerOpen && (
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="mt-1 h-9 px-4 rounded-full bg-[#111111] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-1.5"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create post</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                {myPosts.map((post) => {
                  const hasMedia = Boolean(post.media?.url);
                  const liked = post.likes.includes(user.id);
                  return (
                    <div
                      key={post.id}
                      onClick={() => onOpenPost(post)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenPost(post);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      className="group relative aspect-square rounded-lg sm:rounded-xl overflow-hidden bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#00F2FE]/50"
                    >
                      {hasMedia ? (
                        <img
                          src={post.media!.url}
                          alt={post.caption || post.media!.name || 'Post'}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="h-full w-full p-3 sm:p-4 flex items-center justify-center bg-[#F4F5F7] dark:bg-[#161B22] text-center">
                          <p className="text-[11px] sm:text-xs font-medium text-[#0D1117] dark:text-[#F0F6FC] line-clamp-5 leading-snug">
                            {post.caption}
                          </p>
                        </div>
                      )}

                      {/* Hover overlay with likes & caption preview */}
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex flex-col items-center justify-center gap-1.5 p-2 opacity-0 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleLikePost(post.id);
                          }}
                          className="inline-flex items-center gap-1 text-white text-xs font-semibold"
                          aria-label={liked ? 'Unlike post' : 'Like post'}
                        >
                          <Heart className={`h-4 w-4 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
                          <span className="tabular-nums">{post.likes.length}</span>
                        </button>
                        {hasMedia && post.caption && (
                          <p className="text-[10px] text-white/90 text-center line-clamp-2 max-w-full">
                            {post.caption}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Edit Profile Tab */}
        {activeTab === 'edit' && (
          <form
            onSubmit={handleSubmitProfile}
            className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] p-6 space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-[#4B5563] dark:text-[#8B949E] mb-1.5">
                Display name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#F4F5F7] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] outline-none focus:ring-1 focus:ring-[#111111]/25 dark:focus:ring-[#00F2FE]/50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4B5563] dark:text-[#8B949E] mb-1.5">
                About / Bio
              </label>
              <input
                type="text"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#F4F5F7] dark:bg-[#1F2937] text-[#0D1117] dark:text-[#F0F6FC] outline-none focus:ring-1 focus:ring-[#111111]/25 dark:focus:ring-[#00F2FE]/50"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-full bg-[#111111] dark:bg-[#00F2FE] text-white dark:text-[#0D1117] text-sm font-semibold hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Saved</span>
                </>
              ) : (
                <span>Save profile</span>
              )}
            </button>
          </form>
        )}

        {/* Settings Tab (includes Switch Profile) */}
        {activeTab === 'settings' && (
          <div className="space-y-5">
            <section className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#F1F3F5] dark:border-white/[0.06] flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#0D1117] dark:text-[#F0F6FC]">
                  <ArrowLeftRight className="h-4 w-4 text-[#0284C7] dark:text-[#00F2FE]" />
                  <span>Switch profile</span>
                </div>
                <span className="text-[11px] text-[#6E7781] dark:text-[#8B949E]">
                  {mode === 'local' ? 'Instant switch' : 'Password / OTP required'}
                </span>
              </div>

              <div className="divide-y divide-[#EAEFF4] dark:divide-white/[0.06]">
                {savedProfiles.map((profile) => {
                  const isActive = profile.id === user.id;
                  const isSwitching = switchingProfileId === profile.id;
                  return (
                    <div
                      key={`${profile.mode}-${profile.id}`}
                      className="px-4 py-3 flex items-center gap-3 hover:bg-[#F6F8FA] dark:hover:bg-[#1C222B] transition-colors"
                    >
                      <button
                        type="button"
                        disabled={isActive || Boolean(switchingProfileId)}
                        onClick={() => onSwitchProfile(profile)}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:cursor-default"
                      >
                        <Avatar name={profile.name} seed={profile.id} src={profile.avatarUrl} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[#0D1117] dark:text-[#F0F6FC] truncate">
                            {profile.name}
                          </div>
                          <div className="text-[11px] font-mono text-[#6E7781] dark:text-[#8B949E] truncate">
                            {profile.phone || profile.email}
                          </div>
                        </div>
                      </button>

                      {isActive ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0284C7]/10 dark:bg-[#10B981]/15 text-[#0284C7] dark:text-[#00F2FE] text-[11px] font-semibold shrink-0">
                          <Check className="h-3 w-3" />
                          Active
                        </span>
                      ) : isSwitching ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#0284C7] dark:text-[#00F2FE] shrink-0" />
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onSwitchProfile(profile)}
                            className="h-7 px-2.5 rounded-md bg-[#F0F3F6] dark:bg-[#1F2937] hover:bg-[#E1E6EB] dark:hover:bg-[#253041] text-[#0D1117] dark:text-[#F0F6FC] text-[11px] font-medium transition-colors"
                          >
                            Switch
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveSavedProfile(profile.id)}
                            className="h-7 w-7 rounded-md flex items-center justify-center text-[#8B949E] hover:text-red-500 hover:bg-red-500/10 transition-colors"
                            title="Remove saved profile"
                            aria-label={`Remove ${profile.name}`}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={onAddAccount}
                  className="w-full px-5 py-3.5 flex items-center gap-3 text-sm font-medium text-[#0284C7] dark:text-[#00F2FE] hover:bg-[#0284C7]/5 dark:hover:bg-[#00F2FE]/10 transition-colors"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Add or sign in to another profile</span>
                </button>
              </div>
            </section>

            <div className="rounded-2xl bg-white dark:bg-[#161B22] border border-[#E1E6EB] dark:border-white/[0.08] divide-y divide-[#EAEFF4] dark:divide-white/[0.06] overflow-hidden">
              <button
                type="button"
                onClick={onToggleTheme}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[#0D1117] dark:text-[#F0F6FC] hover:bg-[#F6F8FA] dark:hover:bg-[#1C222B] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  Appearance
                </span>
                <span className="text-xs text-[#6E7781] dark:text-[#8B949E]">
                  {theme === 'dark' ? 'Dark' : 'Light'}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenSetup}
                className="w-full px-5 py-3.5 flex items-center justify-between text-sm text-[#0D1117] dark:text-[#F0F6FC] hover:bg-[#F6F8FA] dark:hover:bg-[#1C222B] transition-colors"
              >
                <span className="inline-flex items-center gap-3">
                  <Database className="h-4 w-4" />
                  Appwrite settings
                </span>
                <span className="text-xs font-mono text-[#6E7781] dark:text-[#8B949E] truncate max-w-[140px]">
                  {mode === 'appwrite' ? projectId : 'Local WS'}
                </span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full px-5 py-3.5 flex items-center gap-3 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/5 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
