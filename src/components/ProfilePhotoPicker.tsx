import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Loader2, Trash2, Upload } from 'lucide-react';
import type { ChatUser } from '../types/chat';
import { Avatar } from './Avatar';

interface ProfilePhotoAvatarProps {
  user: ChatUser;
  onUploadAvatar: (file: File) => Promise<void>;
  onRemoveAvatar: () => Promise<void>;
  onError?: (message: string | null) => void;
  size?: 'lg' | 'xl';
  menuAlign?: 'left' | 'center';
}

export function ProfilePhotoAvatar({
  user,
  onUploadAvatar,
  onRemoveAvatar,
  onError,
  size = 'xl',
  menuAlign = 'left',
}: ProfilePhotoAvatarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const hasPhoto = Boolean(user.avatarUrl?.trim());

  const reportError = (msg: string | null) => {
    setLocalError(msg);
    onError?.(msg);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMenuOpen(false);
    reportError(null);
    setBusy(true);
    try {
      await onUploadAvatar(file);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Could not update profile photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async () => {
    setMenuOpen(false);
    reportError(null);
    setBusy(true);
    try {
      await onRemoveAvatar();
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Could not remove profile photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleTrigger = () => {
    if (busy) return;
    if (hasPhoto) {
      setMenuOpen((prev) => !prev);
    } else {
      inputRef.current?.click();
    }
  };

  return (
    <div ref={menuRef} className="relative shrink-0 inline-block">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Choose profile photo"
      />
      <button
        type="button"
        onClick={handleTrigger}
        disabled={busy}
        title={hasPhoto ? 'Change or remove profile photo' : 'Add profile photo'}
        aria-label={hasPhoto ? 'Change or remove profile photo' : 'Add profile photo'}
        aria-haspopup={hasPhoto ? 'menu' : undefined}
        aria-expanded={hasPhoto ? menuOpen : undefined}
        className="group relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-canvas)] disabled:cursor-wait"
      >
        <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size={size} />
        <span
          className={`absolute inset-0 rounded-full flex items-center justify-center transition-colors ${
            busy ? 'bg-black/45' : 'bg-black/0 group-hover:bg-black/35'
          }`}
        >
          {busy ? (
            <Loader2 className="h-5 w-5 text-white animate-spin" />
          ) : (
            <Camera className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
          )}
        </span>
        <span className="absolute -bottom-0.5 -right-0.5 h-7 w-7 rounded-full bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] border-2 border-[var(--bg-canvas)] flex items-center justify-center shadow-sm">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
        </span>
      </button>

      {menuOpen && hasPhoto && (
        <div
          role="menu"
          className={`absolute ${
            menuAlign === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0'
          } top-full mt-2 z-40 w-44 rounded-xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-white/[0.1] shadow-lg py-1 overflow-hidden`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              inputRef.current?.click();
            }}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] flex items-center gap-2.5 transition-colors"
          >
            <Upload className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Change photo</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleRemove}
            className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-2.5 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove photo</span>
          </button>
        </div>
      )}

      {!onError && localError && (
        <p className="mt-2 text-[11px] text-red-600 dark:text-red-400 max-w-[180px] text-center">
          {localError}
        </p>
      )}
    </div>
  );
}

interface ProfilePhotoRowProps {
  user: ChatUser;
  onUploadAvatar: (file: File) => Promise<void>;
  onRemoveAvatar: () => Promise<void>;
}

export function ProfilePhotoRow({ user, onUploadAvatar, onRemoveAvatar }: ProfilePhotoRowProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasPhoto = Boolean(user.avatarUrl?.trim());

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setBusy('upload');
    try {
      await onUploadAvatar(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update profile photo.');
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    setError(null);
    setBusy('remove');
    try {
      await onRemoveAvatar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove profile photo.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
      <label className="block text-xs font-medium text-[var(--text-secondary)]">
        Profile photo
      </label>
      <div className="flex items-center gap-4">
        <Avatar name={user.name} seed={user.id} src={user.avatarUrl} size="lg" />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => inputRef.current?.click()}
            className="h-9 px-3.5 rounded-full bg-[var(--bg-elevated)] hover:opacity-90 text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 transition-opacity disabled:opacity-50"
          >
            {busy === 'upload' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
            ) : (
              <Camera className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            )}
            <span>{busy === 'upload' ? 'Uploading...' : hasPhoto ? 'Change photo' : 'Upload photo'}</span>
          </button>
          {hasPhoto && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRemove}
              className="h-9 px-3.5 rounded-full text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {busy === 'remove' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>{busy === 'remove' ? 'Removing...' : 'Remove'}</span>
            </button>
          )}
        </div>
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
