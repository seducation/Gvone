import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Check,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  formatSidebarTimestamp,
  getSafeWebUrl,
  getWebCategoryLabel,
  getWebConfig,
  getWebHostLabel,
  WEB_STARTER_PRESETS,
} from '../lib/appwriteConfig';
import { readClipboardText } from '../lib/clipboard';
import { getFaviconForUrl } from '../lib/webClient';
import type { ChatConversation, WebCategory } from '../types/chat';

interface WebHomeProps {
  webConversations: ChatConversation[];
  onOpenWeb: (conversationId: string) => void;
  onCreateWebModal: () => void;
  onQuickOpenUrl: (url: string, name?: string, description?: string, category?: WebCategory) => Promise<void>;
  onRenameWeb: (conversationId: string, newTitle: string) => Promise<void>;
  onDeleteWeb: (conversationId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const CATEGORY_FILTERS: { id: 'all' | WebCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tools', label: 'Tools' },
  { id: 'docs', label: 'Docs' },
  { id: 'news', label: 'News' },
  { id: 'media', label: 'Media' },
  { id: 'social', label: 'Social' },
  { id: 'custom', label: 'Custom' },
];

function WebFavicon({ url, faviconUrl, size = 'md' }: { url: string; faviconUrl?: string; size?: 'sm' | 'md' }) {
  const [failed, setFailed] = useState(false);
  const src = faviconUrl || getFaviconForUrl(url);
  const boxCls = size === 'sm' ? 'h-8 w-8 rounded-lg' : 'h-9 w-9 rounded-lg';
  const iconCls = size === 'sm' ? 'h-4 w-4' : 'h-4.5 w-4.5';

  if (src && !failed) {
    return (
      <span className={`${boxCls} bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 overflow-hidden`}>
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-5 w-5 object-contain"
        />
      </span>
    );
  }

  return (
    <span className={`${boxCls} bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0`}>
      <Globe className={iconCls} strokeWidth={1.85} />
    </span>
  );
}

export function WebHome({
  webConversations,
  onOpenWeb,
  onCreateWebModal,
  onQuickOpenUrl,
  onRenameWeb,
  onDeleteWeb,
  onNotify,
}: WebHomeProps) {
  const [quickUrl, setQuickUrl] = useState('');
  const [openingQuick, setOpeningQuick] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | WebCategory>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [creatingPresetId, setCreatingPresetId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const quickInputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    return webConversations
      .map((conv) => {
        const cfg = getWebConfig(conv);
        return {
          conv,
          cfg: cfg || {
            kind: 'gvone-web' as const,
            url: '',
            title: conv.title || 'Website',
            description: '',
            category: 'custom' as WebCategory,
            updatedAt: conv.createdAt,
          },
        };
      })
      .sort((a, b) => (b.conv.lastMessageAt || b.conv.createdAt).localeCompare(a.conv.lastMessageAt || a.conv.createdAt));
  }, [webConversations]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(({ conv, cfg }) => {
      if (category !== 'all' && cfg.category !== category) return false;
      if (!q) return true;
      return (
        cfg.title.toLowerCase().includes(q) ||
        cfg.description.toLowerCase().includes(q) ||
        cfg.url.toLowerCase().includes(q) ||
        conv.title.toLowerCase().includes(q)
      );
    });
  }, [items, query, category]);

  const handleQuickSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    const raw = (quickInputRef.current?.value || quickUrl).trim();
    const safe = getSafeWebUrl(raw);
    if (!safe) {
      setQuickError('Paste a valid website URL (for example wikipedia.org or https://example.com).');
      quickInputRef.current?.focus();
      return;
    }
    setOpeningQuick(true);
    try {
      await onQuickOpenUrl(safe);
      setQuickUrl('');
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Could not open website.');
    } finally {
      setOpeningQuick(false);
    }
  };

  const handlePasteQuick = async () => {
    setQuickError(null);
    const text = await readClipboardText();
    if (text && text.trim()) {
      setQuickUrl(text.trim());
      if (quickInputRef.current) {
        quickInputRef.current.value = text.trim();
        quickInputRef.current.focus();
      }
      return;
    }
    quickInputRef.current?.focus();
    setQuickError(text === '' ? 'Clipboard is empty.' : 'Long-press the link box and tap Paste.');
  };

  const handleRenameCommit = async (conversationId: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    await onRenameWeb(conversationId, trimmed);
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleCopyUrl = (id: string, url: string) => {
    if (!url) return;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(id);
    onNotify('Website link copied.');
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 md:pb-10 space-y-7">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
              Web
            </h1>
            <p className="text-sm text-[var(--text-secondary)] max-w-xl">
              Paste any website link to open it inside GVONE, save quick bookmarks, and share sites with groups.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateWebModal}
            className="h-10 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity active:scale-[0.98] whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            <span>New Website</span>
          </button>
        </div>

        {/* Instant Paste-to-Open Bar */}
        <section className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-3.5 sm:p-4 space-y-2.5">
          <form onSubmit={handleQuickSubmit} noValidate className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 h-10 focus-within:border-[var(--accent-primary)]/70">
              <Globe className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
              <input
                ref={quickInputRef}
                type="text"
                inputMode="url"
                enterKeyHint="go"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={quickUrl}
                onChange={(e) => {
                  setQuickUrl(e.target.value);
                  setQuickError(null);
                }}
                placeholder="Paste any website link (e.g. wikipedia.org or https://...)"
                className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {quickUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickUrl('');
                    setQuickError(null);
                  }}
                  aria-label="Clear URL"
                  className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handlePasteQuick()}
                className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>Paste</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={openingQuick}
              className="h-10 px-4 rounded-lg bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-opacity disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {openingQuick ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Opening...</span>
                </>
              ) : (
                <>
                  <ArrowUpRight className="h-4 w-4" />
                  <span>Open &amp; Save</span>
                </>
              )}
            </button>
          </form>
          {quickError && (
            <p role="alert" className="text-xs text-red-500 px-0.5">
              {quickError}
            </p>
          )}
        </section>

        {/* Filter & Search Bar */}
        {items.length > 0 && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar">
              {CATEGORY_FILTERS.map((item) => {
                const active = category === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCategory(item.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="relative w-full md:w-64 shrink-0">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Websites..."
                className="w-full h-9 pl-8.5 pr-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]/60"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="h-6 w-6 rounded flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Saved Websites Grid */}
        {filtered.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Your Websites
              </h2>
              <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'site' : 'sites'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filtered.map(({ conv, cfg }) => {
                const isRenaming = renamingId === conv.id;
                const isDeleting = confirmDeleteId === conv.id;
                const host = getWebHostLabel(cfg.url);
                const memberCount = conv.participantIds.length;
                return (
                  <div
                    key={conv.id}
                    className="group rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/40 p-4 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <form
                          className="flex-1 flex items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameCommit(conv.id);
                          }}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--accent-primary)]/60 text-sm text-[var(--text-primary)] outline-none"
                          />
                          <button
                            type="submit"
                            className="h-8 px-2.5 rounded-md bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenWeb(conv.id)}
                          className="flex-1 min-w-0 text-left flex items-start gap-3"
                        >
                          <WebFavicon url={cfg.url} faviconUrl={cfg.faviconUrl} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-[var(--text-primary)] truncate">
                              {cfg.title || conv.title}
                            </span>
                            <span className="block text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5 leading-relaxed">
                              {cfg.description || cfg.url || 'Pinned website'}
                            </span>
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[11.5px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)] mt-auto">
                      <span>{getWebCategoryLabel(cfg.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[140px]">{host}</span>
                      {memberCount > 1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Users className="h-3 w-3" />
                            {memberCount}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatSidebarTimestamp(conv.lastMessageAt || conv.createdAt)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {isDeleting ? (
                        <div className="flex items-center gap-2 w-full">
                          <span className="text-xs text-red-500 flex-1">Remove this site?</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2.5 rounded-md text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              void onDeleteWeb(conv.id);
                            }}
                            className="h-8 px-2.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenWeb(conv.id)}
                            className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--accent-soft)] text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex items-center gap-0.5">
                            {cfg.url && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopyUrl(conv.id, cfg.url)}
                                  title="Copy link"
                                  aria-label={`Copy link for ${cfg.title}`}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  {copiedId === conv.id ? (
                                    <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <a
                                  href={cfg.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open in new tab"
                                  aria-label={`Open ${cfg.title} in new tab`}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(conv.id);
                                setRenameDraft(cfg.title || conv.title);
                              }}
                              title="Rename website"
                              aria-label={`Rename ${cfg.title}`}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(conv.id)}
                              title="Remove website"
                              aria-label={`Remove ${cfg.title}`}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : items.length > 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">No matching websites</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Try clearing your search or switching category filters.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center space-y-3">
            <span className="h-11 w-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] inline-flex items-center justify-center mx-auto">
              <Globe className="h-5 w-5" />
            </span>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Open your first website in GVONE
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
              Paste any URL above to browse right inside your workspace, invite group members, or launch a starter site below.
            </p>
          </div>
        )}

        {/* Quick Starter Websites */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Starter Websites
            </h2>
            <span className="text-xs text-[var(--text-muted)]">
              One-tap launch · Shareable with groups
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {WEB_STARTER_PRESETS.map((preset) => {
              const busy = creatingPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={Boolean(creatingPresetId)}
                  onClick={async () => {
                    setCreatingPresetId(preset.id);
                    try {
                      await onQuickOpenUrl(preset.url, preset.name, preset.description, preset.category);
                    } finally {
                      setCreatingPresetId(null);
                    }
                  }}
                  className="text-left rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/45 p-4 flex flex-col gap-2 transition-colors disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <WebFavicon url={preset.url} size="sm" />
                      <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {preset.name}
                      </span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                    {preset.description}
                  </p>
                  <span className="text-[11px] text-[var(--text-muted)] mt-auto pt-1">
                    {busy ? 'Opening...' : `${getWebCategoryLabel(preset.category)} · ${getWebHostLabel(preset.url)}`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
