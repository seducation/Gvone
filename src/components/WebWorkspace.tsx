import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  getSafeWebUrl,
  getWebCategoryLabel,
  getWebConfig,
  getWebHostLabel,
} from '../lib/appwriteConfig';
import { readClipboardText } from '../lib/clipboard';
import { fetchWebPreview, getFaviconForUrl, type WebPagePreview } from '../lib/webClient';
import type { ChatConversation, WebBookmark, WebCategory, WebConversationConfig } from '../types/chat';

type WebWorkspaceView = 'live' | 'reader' | 'details';

interface WebWorkspaceProps {
  conversation: ChatConversation;
  onBackMobile?: () => void;
  onBackToChat?: () => void;
  backLabel?: string;
  onUpdateWeb: (
    conversationId: string,
    patch: { title: string; config: WebConversationConfig }
  ) => Promise<void>;
  onDeleteWeb: (conversationId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const CATEGORY_OPTIONS: { id: WebCategory; label: string }[] = [
  { id: 'tools', label: 'Tools' },
  { id: 'docs', label: 'Docs' },
  { id: 'news', label: 'News' },
  { id: 'media', label: 'Media' },
  { id: 'social', label: 'Social' },
  { id: 'custom', label: 'Custom' },
];

export function WebWorkspace({
  conversation,
  onBackMobile,
  onBackToChat,
  backLabel,
  onUpdateWeb,
  onDeleteWeb,
  onNotify,
}: WebWorkspaceProps) {
  const initialConfig = useMemo<WebConversationConfig>(() => {
    const parsed = getWebConfig(conversation);
    return (
      parsed || {
        kind: 'gvone-web',
        url: '',
        title: conversation.title || 'Website',
        description: '',
        category: 'custom',
        updatedAt: conversation.createdAt,
      }
    );
  }, [conversation]);

  const [view, setView] = useState<WebWorkspaceView>('live');
  const [historyState, setHistoryState] = useState<{ items: string[]; index: number }>(() => ({
    items: initialConfig.url ? [initialConfig.url] : [],
    index: initialConfig.url ? 0 : -1,
  }));
  const [addressDraft, setAddressDraft] = useState<string>(initialConfig.url);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [faviconFailed, setFaviconFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const [preview, setPreview] = useState<WebPagePreview | null>(null);
  const [checkingPreview, setCheckingPreview] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [forceIframeAnyway, setForceIframeAnyway] = useState(false);

  // Details & bookmarks editor state
  const [editTitle, setEditTitle] = useState(initialConfig.title);
  const [editUrl, setEditUrl] = useState(initialConfig.url);
  const [editDesc, setEditDesc] = useState(initialConfig.description);
  const [editCategory, setEditCategory] = useState<WebCategory>(initialConfig.category);
  const [bookmarks, setBookmarks] = useState<WebBookmark[]>(initialConfig.bookmarks || []);
  const [newBmLabel, setNewBmLabel] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const addressInputRef = useRef<HTMLInputElement>(null);
  const activeUrl = historyState.index >= 0 ? historyState.items[historyState.index] || '' : '';

  // Sync state when switching to a different web conversation
  useEffect(() => {
    setHistoryState({
      items: initialConfig.url ? [initialConfig.url] : [],
      index: initialConfig.url ? 0 : -1,
    });
    setAddressDraft(initialConfig.url);
    setEditTitle(initialConfig.title);
    setEditUrl(initialConfig.url);
    setEditDesc(initialConfig.description);
    setEditCategory(initialConfig.category);
    setBookmarks(initialConfig.bookmarks || []);
    setView('live');
    setForceIframeAnyway(false);
    setConfirmDelete(false);
    setFaviconFailed(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id]);

  // Keep bookmark/title edits aligned if conversation metadata updates externally
  useEffect(() => {
    setEditTitle(initialConfig.title);
    setEditUrl(initialConfig.url);
    setEditDesc(initialConfig.description);
    setEditCategory(initialConfig.category);
    setBookmarks(initialConfig.bookmarks || []);
  }, [initialConfig.title, initialConfig.url, initialConfig.description, initialConfig.category, initialConfig.bookmarks]);

  const previewRequestIdRef = useRef(0);

  const loadPreview = useCallback(async (url: string) => {
    const reqId = ++previewRequestIdRef.current;
    if (!url) {
      setPreview(null);
      setCheckingPreview(false);
      return;
    }
    setCheckingPreview(true);
    try {
      const data = await fetchWebPreview(url);
      if (previewRequestIdRef.current === reqId) {
        setPreview(data);
      }
    } finally {
      if (previewRequestIdRef.current === reqId) {
        setCheckingPreview(false);
      }
    }
  }, []);

  useEffect(() => {
    setIframeLoaded(false);
    setForceIframeAnyway(false);
    setFaviconFailed(false);
    void loadPreview(activeUrl);
  }, [activeUrl, reloadNonce, loadPreview]);

  const navigateTo = useCallback(
    (rawUrl: string) => {
      const safe = getSafeWebUrl(rawUrl);
      if (!safe) {
        onNotify('Enter a valid http:// or https:// website URL.');
        return;
      }
      setHistoryState((prev) => {
        const sliced = prev.items.slice(0, prev.index + 1);
        if (sliced[sliced.length - 1] === safe) return prev;
        const nextItems = [...sliced, safe];
        return { items: nextItems, index: nextItems.length - 1 };
      });
      setAddressDraft(safe);
      setForceIframeAnyway(false);
    },
    [onNotify]
  );

  const handleAddressSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = (addressInputRef.current?.value || addressDraft).trim();
    if (!raw) return;
    navigateTo(raw);
    if (view === 'details') setView('live');
  };

  const handlePasteAddress = async () => {
    const text = await readClipboardText();
    if (text && text.trim()) {
      const safe = getSafeWebUrl(text.trim());
      if (safe) {
        navigateTo(safe);
        if (view === 'details') setView('live');
      } else {
        setAddressDraft(text.trim());
        addressInputRef.current?.focus();
      }
      return;
    }
    addressInputRef.current?.focus();
    onNotify(text === '' ? 'Clipboard is empty.' : 'Long-press the address bar and tap Paste.');
  };

  const handleCopyActiveUrl = () => {
    if (!activeUrl) return;
    navigator.clipboard?.writeText(activeUrl).catch(() => {});
    setCopied(true);
    onNotify('Website link copied.');
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSaveCurrentAsDefault = async () => {
    if (!activeUrl) return;
    setSavingDetails(true);
    try {
      const nextConfig: WebConversationConfig = {
        ...initialConfig,
        url: activeUrl,
        title: editTitle.trim() || preview?.title || getWebHostLabel(activeUrl),
        faviconUrl: preview?.faviconUrl || getFaviconForUrl(activeUrl) || initialConfig.faviconUrl,
        bookmarks,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateWeb(conversation.id, { title: nextConfig.title, config: nextConfig });
      onNotify('Saved as default website link.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleSaveDetails = async (e: FormEvent) => {
    e.preventDefault();
    const safeUrl = getSafeWebUrl(editUrl);
    if (!safeUrl) {
      onNotify('Enter a valid default website URL.');
      return;
    }
    setSavingDetails(true);
    try {
      const nextTitle = editTitle.trim() || getWebHostLabel(safeUrl);
      const nextConfig: WebConversationConfig = {
        kind: 'gvone-web',
        url: safeUrl,
        title: nextTitle,
        description: editDesc.trim(),
        category: editCategory,
        faviconUrl:
          safeUrl === activeUrl && preview?.faviconUrl
            ? preview.faviconUrl
            : getFaviconForUrl(safeUrl) || initialConfig.faviconUrl,
        bookmarks,
        updatedAt: new Date().toISOString(),
      };
      await onUpdateWeb(conversation.id, { title: nextTitle, config: nextConfig });
      if (safeUrl !== activeUrl) {
        navigateTo(safeUrl);
      }
      onNotify('Website details saved.');
    } finally {
      setSavingDetails(false);
    }
  };

  const handleAddBookmark = async () => {
    const safeUrl = getSafeWebUrl(newBmUrl || activeUrl);
    const label = newBmLabel.trim() || (safeUrl ? getWebHostLabel(safeUrl) : '');
    if (!safeUrl || !label) {
      onNotify('Enter a label and valid URL for the bookmark.');
      return;
    }
    const nextBookmarks: WebBookmark[] = [
      ...bookmarks,
      { id: `bm_${Date.now().toString(36)}`, label: label.slice(0, 48), url: safeUrl },
    ].slice(0, 12);
    setBookmarks(nextBookmarks);
    setNewBmLabel('');
    setNewBmUrl('');
    const nextConfig: WebConversationConfig = {
      ...initialConfig,
      bookmarks: nextBookmarks,
      updatedAt: new Date().toISOString(),
    };
    await onUpdateWeb(conversation.id, { title: initialConfig.title, config: nextConfig });
    onNotify(`Bookmarked "${label}".`);
  };

  const handleRemoveBookmark = async (bookmarkId: string) => {
    const nextBookmarks = bookmarks.filter((b) => b.id !== bookmarkId);
    setBookmarks(nextBookmarks);
    const nextConfig: WebConversationConfig = {
      ...initialConfig,
      bookmarks: nextBookmarks,
      updatedAt: new Date().toISOString(),
    };
    await onUpdateWeb(conversation.id, { title: initialConfig.title, config: nextConfig });
  };

  const hostLabel = getWebHostLabel(activeUrl || initialConfig.url);
  const faviconSrc =
    (activeUrl === initialConfig.url ? initialConfig.faviconUrl : preview?.faviconUrl) ||
    getFaviconForUrl(activeUrl || initialConfig.url);
  const canGoBack = historyState.index > 0;
  const canGoForward = historyState.index >= 0 && historyState.index < historyState.items.length - 1;
  const isBlocked = Boolean(preview && !preview.embeddable && !forceIframeAnyway);
  const showSaveDefault = Boolean(activeUrl && activeUrl !== initialConfig.url);
  const memberCount = conversation.participantIds.length;

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[var(--bg-canvas)]">
      {/* Compact Top Header */}
      <header className="h-[56px] px-3 sm:px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {(onBackToChat || onBackMobile) && (
            <button
              type="button"
              onClick={onBackToChat || onBackMobile}
              className={`${
                onBackToChat ? 'flex' : 'flex md:hidden'
              } h-9 ${
                onBackToChat && backLabel ? 'px-2.5 gap-1.5 w-auto max-w-[160px]' : 'w-9'
              } rounded-lg items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0`}
              title={onBackToChat ? (backLabel ? `Back to ${backLabel}` : 'Back to chat') : 'Back to list'}
              aria-label={onBackToChat ? (backLabel ? `Back to ${backLabel}` : 'Back to chat') : 'Back to list'}
            >
              <ArrowLeft className="h-4.5 w-4.5 shrink-0" />
              {onBackToChat && backLabel && (
                <span className="hidden sm:inline text-xs font-medium truncate">{backLabel}</span>
              )}
            </button>
          )}
          {faviconSrc && !faviconFailed ? (
            <span className="h-8 w-8 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={faviconSrc}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setFaviconFailed(true)}
                className="h-4.5 w-4.5 object-contain"
              />
            </span>
          ) : (
            <span className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Globe className="h-4 w-4" strokeWidth={1.9} />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-[var(--text-primary)] truncate leading-tight">
              {initialConfig.title || conversation.title}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] leading-tight truncate">
              <span className="truncate">{hostLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{getWebCategoryLabel(initialConfig.category)}</span>
              {memberCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <Users className="h-2.5 w-2.5" />
                    {memberCount}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] mr-1">
            {(
              [
                { id: 'live', label: 'Live', Icon: Globe },
                { id: 'reader', label: 'Reader', Icon: BookOpen },
                { id: 'details', label: 'Details', Icon: Settings2 },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  view === id
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Reload website"
            aria-label="Reload website"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RefreshCw className={`h-4 w-4 ${checkingPreview ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleCopyActiveUrl}
            title="Copy link"
            aria-label="Copy link"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            {copied ? (
              <Check className="h-4 w-4 text-[var(--accent-secondary)]" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>

          {activeUrl && (
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Open in new tab"
              aria-label="Open in new tab"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      </header>

      {/* Browser Address Bar */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={!canGoBack}
          onClick={() => {
            setHistoryState((prev) => {
              if (prev.index <= 0) return prev;
              const nextIdx = prev.index - 1;
              setAddressDraft(prev.items[nextIdx] || '');
              return { items: prev.items, index: nextIdx };
            });
          }}
          aria-label="Back"
          title="Back"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!canGoForward}
          onClick={() => {
            setHistoryState((prev) => {
              if (prev.index < 0 || prev.index >= prev.items.length - 1) return prev;
              const nextIdx = prev.index + 1;
              setAddressDraft(prev.items[nextIdx] || '');
              return { items: prev.items, index: nextIdx };
            });
          }}
          aria-label="Forward"
          title="Forward"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 shrink-0"
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>

        <form onSubmit={handleAddressSubmit} className="flex-1 min-w-0 flex items-center gap-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-2.5 h-8 focus-within:border-[var(--accent-primary)]/70">
          <input
            ref={addressInputRef}
            type="text"
            inputMode="url"
            enterKeyHint="go"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={addressDraft}
            onChange={(e) => setAddressDraft(e.target.value)}
            placeholder="Paste or type a website URL..."
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {addressDraft && (
            <button
              type="button"
              onClick={() => setAddressDraft('')}
              aria-label="Clear URL"
              className="h-5 w-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void handlePasteAddress()}
            title="Paste URL"
            className="h-6 px-2 rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[10.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0"
          >
            <ClipboardPaste className="h-3 w-3" />
            <span className="hidden sm:inline">Paste</span>
          </button>
          <button
            type="submit"
            className="h-6 px-2.5 rounded bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-[10.5px] font-semibold hover:opacity-90 shrink-0"
          >
            Go
          </button>
        </form>

        {showSaveDefault && (
          <button
            type="button"
            disabled={savingDetails}
            onClick={() => void handleSaveCurrentAsDefault()}
            className="hidden md:inline-flex h-8 px-2.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] text-xs font-medium items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90"
          >
            <Save className="h-3 w-3" />
            <span>Save URL</span>
          </button>
        )}
      </div>

      {/* Saved Bookmarks Strip (when present) */}
      {bookmarks.length > 0 && view !== 'details' && (
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <Bookmark className="h-3 w-3 text-[var(--text-muted)] shrink-0 mr-0.5" />
          {bookmarks.map((bm) => {
            const active = bm.url === activeUrl;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => {
                  navigateTo(bm.url);
                  if (view !== 'live' && view !== 'reader') setView('live');
                }}
                className={`h-6 px-2.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {bm.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Mobile View Switcher */}
      <div className="sm:hidden px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-1 shrink-0">
        {(
          [
            { id: 'live', label: 'Live' },
            { id: 'reader', label: 'Reader' },
            { id: 'details', label: 'Details' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              view === tab.id
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
        {showSaveDefault && (
          <button
            type="button"
            disabled={savingDetails}
            onClick={() => void handleSaveCurrentAsDefault()}
            className="ml-auto px-2.5 py-1.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-semibold whitespace-nowrap shrink-0"
          >
            Save URL
          </button>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        {!activeUrl ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <span className="h-11 w-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] inline-flex items-center justify-center">
              <Globe className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-[var(--text-primary)]">No website link set</p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm">
              Paste a URL into the address bar above and press Go to open it inside this workspace.
            </p>
          </div>
        ) : view === 'live' ? (
          isBlocked ? (
            <div className="flex-1 overflow-y-auto relay-scroll flex items-center justify-center p-6">
              <div className="max-w-md w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-4">
                <span className="h-11 w-11 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center mx-auto">
                  <Info className="h-5 w-5" />
                </span>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {preview?.title || hostLabel} blocks embedded view
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {preview?.blockReason ||
                      'This website prevents being opened inside an embedded frame for security reasons.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Website</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setView('reader')}
                    className="h-9 px-4 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 hover:opacity-90"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Reader View</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setForceIframeAnyway(true)}
                  className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] underline"
                >
                  Try loading frame anyway
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 relative bg-white">
              {!iframeLoaded && (
                <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--accent-soft)] overflow-hidden z-10">
                  <div className="h-full w-1/3 bg-[var(--accent-primary)] animate-pulse" />
                </div>
              )}
              <iframe
                key={`${activeUrl}_${reloadNonce}`}
                title={`GVONE Web: ${initialConfig.title || hostLabel}`}
                src={activeUrl}
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="no-referrer"
                onLoad={() => setIframeLoaded(true)}
                className="w-full h-full border-0 bg-white"
              />
            </div>
          )
        ) : view === 'reader' ? (
          <div className="flex-1 overflow-y-auto relay-scroll p-4 sm:p-8 bg-[var(--bg-canvas)]">
            <article className="max-w-2xl mx-auto space-y-6 pb-10">
              <div className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                  <span>{hostLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>Reader preview</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[var(--text-primary)] leading-snug">
                  {preview?.title || initialConfig.title || hostLabel}
                </h2>
                {preview?.description && (
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {preview.description}
                  </p>
                )}
                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Original</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void loadPreview(activeUrl)}
                    disabled={checkingPreview}
                    className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 hover:bg-[var(--bg-elevated)] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checkingPreview ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
              </div>

              {checkingPreview && !preview?.readerText ? (
                <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)] py-8">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                  <span>Fetching page preview...</span>
                </div>
              ) : preview?.readerText ? (
                <div className="space-y-4 text-[15px] text-[var(--text-primary)] leading-relaxed">
                  {preview.readerText.split('\n\n').map((para, idx) => (
                    <p key={idx} className="whitespace-pre-wrap break-words">
                      {para}
                    </p>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-sm text-[var(--text-secondary)] space-y-2">
                  <p>No readable article text could be extracted from this page.</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Interactive web apps require JavaScript to render—switch back to Live view or open the link in a new tab.
                  </p>
                </div>
              )}

              {preview?.links && preview.links.length > 0 && (
                <section className="space-y-2.5 pt-4 border-t border-[var(--border-subtle)]">
                  <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
                    Links found on this page
                  </h3>
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                    {preview.links.map((link) => (
                      <div
                        key={link.url}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            navigateTo(link.url);
                            setView('live');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block text-xs font-medium text-[var(--text-primary)] truncate hover:text-[var(--accent-primary)]">
                            {link.label}
                          </span>
                          <span className="block text-[11px] font-mono text-[var(--text-muted)] truncate">
                            {getWebHostLabel(link.url)}
                          </span>
                        </button>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${link.label} in new tab`}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </article>
          </div>
        ) : (
          /* Details & Bookmarks View */
          <div className="flex-1 overflow-y-auto relay-scroll p-4 sm:p-6">
            <div className="max-w-2xl mx-auto space-y-6 pb-10">
              <form
                onSubmit={(e) => void handleSaveDetails(e)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Website settings
                  </h2>
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60"
                  >
                    {savingDetails ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    <span>Save</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">Name</span>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]/60"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">Category</span>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as WebCategory)}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">Default URL</span>
                  <input
                    type="text"
                    value={editUrl}
                    onChange={(e) => setEditUrl(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]/60"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">Description / notes</span>
                  <textarea
                    rows={2}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Optional notes for this website or group..."
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]/60 resize-none"
                  />
                </label>
              </form>

              {/* Quick Bookmarks / Sub-pages */}
              <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Quick bookmarks
                  </h2>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {bookmarks.length}/12
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2">
                  <input
                    type="text"
                    value={newBmLabel}
                    onChange={(e) => setNewBmLabel(e.target.value)}
                    placeholder="Label (e.g. Docs)"
                    className="h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]/60"
                  />
                  <input
                    type="text"
                    value={newBmUrl}
                    onChange={(e) => setNewBmUrl(e.target.value)}
                    placeholder={activeUrl || 'https://...'}
                    className="h-9 px-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]/60"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddBookmark()}
                    disabled={bookmarks.length >= 12}
                    className="h-9 px-3.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {bookmarks.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Add sub-pages or related links to jump between them inside this workspace.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {bookmarks.map((bm) => (
                      <div key={bm.id} className="py-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigateTo(bm.url);
                            setView('live');
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block text-xs font-medium text-[var(--text-primary)] truncate hover:text-[var(--accent-primary)]">
                            {bm.label}
                          </span>
                          <span className="block text-[11px] font-mono text-[var(--text-muted)] truncate">
                            {bm.url}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemoveBookmark(bm.id)}
                          aria-label={`Remove bookmark ${bm.label}`}
                          className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Delete section */}
              <section className="rounded-xl border border-red-500/25 bg-[var(--bg-surface)] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Remove website</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Archives this website workspace from your list.
                  </p>
                </div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-8 px-2.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteWeb(conversation.id)}
                      className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                    >
                      Confirm
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="h-8 px-3 rounded-lg border border-red-500/35 text-red-500 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
