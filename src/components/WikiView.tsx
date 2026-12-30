import { useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  FileText,
  Link2,
  MessageSquare,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { formatSidebarTimestamp } from '../lib/appwriteConfig';
import type { WikiIndex, WikiPageRecord, WikiTreeNode } from '../lib/wikiLinks';

type WikiFilterMode = 'all' | 'linked' | 'wiki' | 'message';

interface WikiViewProps {
  wikiIndex: WikiIndex;
  activePageId: string | null;
  onOpenPage: (page: WikiPageRecord) => void;
  onCreatePage: (title: string, parentId: string | null) => WikiPageRecord;
}

function collectMatchingIds(
  nodes: WikiTreeNode[],
  query: string,
  filterMode: WikiFilterMode
): Set<string> {
  const matched = new Set<string>();

  const visit = (node: WikiTreeNode): boolean => {
    const p = node.page;
    const textMatch =
      !query ||
      p.title.toLowerCase().includes(query) ||
      p.content.toLowerCase().includes(query) ||
      (p.conversationTitle || '').toLowerCase().includes(query);

    const filterMatch =
      filterMode === 'all' ||
      (filterMode === 'linked' && p.backlinks.length > 0) ||
      (filterMode === 'wiki' && p.source === 'wiki') ||
      (filterMode === 'message' && p.source === 'message');

    const selfOk = textMatch && filterMatch;

    let anyChildOk = false;
    for (const child of node.children) {
      if (visit(child)) anyChildOk = true;
    }

    if (selfOk || anyChildOk) {
      matched.add(p.id);
      return true;
    }
    return false;
  };

  for (const root of nodes) visit(root);
  return matched;
}

export function WikiView({
  wikiIndex,
  activePageId,
  onOpenPage,
  onCreatePage,
}: WikiViewProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<WikiFilterMode>('all');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newTitle, setNewTitle] = useState('');

  const trimmedQuery = search.trim().toLowerCase();

  const visibleIds = useMemo(
    () => collectMatchingIds(wikiIndex.tree, trimmedQuery, filterMode),
    [wikiIndex.tree, trimmedQuery, filterMode]
  );

  const counts = useMemo(() => {
    let linked = 0;
    let custom = 0;
    let notes = 0;
    for (const page of wikiIndex.pages) {
      if (page.backlinks.length > 0) linked += 1;
      if (page.source === 'wiki') custom += 1;
      else notes += 1;
    }
    return {
      total: wikiIndex.pages.length,
      linked,
      custom,
      notes,
    };
  }, [wikiIndex.pages]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartCreate = (parentId: string | null) => {
    setCreatingParentId(parentId);
    setNewTitle('');
    if (parentId) {
      setCollapsedIds((prev) => {
        if (!prev.has(parentId)) return prev;
        const next = new Set(prev);
        next.delete(parentId);
        return next;
      });
    }
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    const parentId = creatingParentId === undefined ? null : creatingParentId;
    const created = onCreatePage(clean, parentId);
    setCreatingParentId(undefined);
    setNewTitle('');
    onOpenPage(created);
  };

  const parentLabel =
    creatingParentId && wikiIndex.pagesById.has(creatingParentId)
      ? wikiIndex.pagesById.get(creatingParentId)!.title
      : null;

  const renderNode = (node: WikiTreeNode) => {
    const { page, depth, children } = node;
    if (!visibleIds.has(page.id)) return null;

    const hasChildren = children.length > 0;
    const isExpanded = Boolean(trimmedQuery) || filterMode !== 'all' || !collapsedIds.has(page.id);
    const isActive = activePageId === page.id;
    const backlinkTotal = page.backlinks.length;

    return (
      <div key={page.id}>
        <div
          className={`group flex items-start sm:items-center gap-2 pr-3 py-2.5 transition-colors ${
            isActive
              ? 'bg-[var(--accent-soft)]/70'
              : 'hover:bg-[var(--bg-elevated)]/60'
          }`}
          style={{ paddingLeft: 12 + Math.min(depth, 5) * 20 }}
        >
          <button
            type="button"
            onClick={() => hasChildren && toggleCollapse(page.id)}
            aria-label={hasChildren ? (isExpanded ? 'Collapse sub-pages' : 'Expand sub-pages') : undefined}
            aria-expanded={hasChildren ? isExpanded : undefined}
            className={`mt-0.5 sm:mt-0 h-6 w-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
              hasChildren
                ? 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isExpanded ? 'rotate-90' : ''
              }`}
              strokeWidth={1.9}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenPage(page)}
            className="flex-1 min-w-0 flex items-start gap-3 text-left"
          >
            <div
              className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                isActive
                  ? 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                  : page.source === 'wiki'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {page.source === 'wiki' ? (
                <FileText className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-sm font-medium truncate ${
                    isActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                  }`}
                >
                  {page.title}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)] shrink-0">
                  {formatSidebarTimestamp(page.updatedAt || page.createdAt)}
                </span>
              </div>
              <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate mt-0.5">
                {page.source === 'message' && page.conversationTitle
                  ? `${page.conversationTitle} · `
                  : ''}
                {page.excerpt || (page.source === 'wiki' ? 'Empty page' : 'Chat note')}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0 mt-0.5 sm:mt-0">
            {backlinkTotal > 0 && (
              <span
                title={`${backlinkTotal} backlink${backlinkTotal === 1 ? '' : 's'}`}
                className="inline-flex items-center gap-1 px-1.5 h-6 rounded-md bg-[var(--bg-elevated)] text-[11px] font-mono tabular-nums text-[var(--text-secondary)]"
              >
                <Link2 className="h-3 w-3" strokeWidth={1.75} />
                {backlinkTotal}
              </span>
            )}
            {hasChildren && !isExpanded && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                {children.length}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStartCreate(page.id);
              }}
              title={`Add sub-page under "${page.title}"`}
              aria-label={`Add sub-page under ${page.title}`}
              className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="divide-y divide-[var(--border-subtle)]/50">
            {children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  const renderedRoots = wikiIndex.tree.map((node) => renderNode(node)).filter(Boolean);

  const filterOptions: { id: WikiFilterMode; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'linked', label: 'Referenced', count: counts.linked },
    { id: 'wiki', label: 'Pages', count: counts.custom },
    { id: 'message', label: 'Chat notes', count: counts.notes },
  ];

  return (
    <div className="h-full w-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)] pb-28">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-8 sm:pt-10 space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] flex items-center gap-2.5">
              <BookOpen className="h-6 w-6 text-[var(--accent-primary)] shrink-0" strokeWidth={1.85} />
              <span>Wiki</span>
            </h1>
            <p className="text-sm text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
              Connected pages, promoted chat notes, and backlinks in one place.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
              <span>{counts.total} pages</span>
              <span className="opacity-40">·</span>
              <span>{counts.linked} referenced</span>
            </div>
            <button
              type="button"
              onClick={() => handleStartCreate(null)}
              className="h-9 px-3.5 rounded-xl bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              <span>New page</span>
            </button>
          </div>
        </header>

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 flex items-center gap-2 px-3 h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)]/60 transition-colors">
            <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search wiki pages, notes, or chats..."
              className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
            {filterOptions.map((opt) => {
              const active = filterMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMode(opt.id)}
                  className={`h-9 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="font-mono tabular-nums opacity-75">{opt.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Create Page Form */}
        {creatingParentId !== undefined && (
          <form
            onSubmit={handleCreateSubmit}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
              <span className="truncate font-medium">
                {parentLabel ? `New sub-page inside "${parentLabel}"` : 'New top-level page'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setCreatingParentId(undefined);
                  setNewTitle('');
                }}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
              >
                Cancel
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Page title"
                className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] outline-none"
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Create
              </button>
            </div>
          </form>
        )}

        {/* Wiki Tree */}
        {counts.total === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-6 py-14 text-center space-y-3">
            <BookOpen className="h-8 w-8 mx-auto text-[var(--text-muted)]" strokeWidth={1.6} />
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-medium text-[var(--text-primary)]">No wiki pages yet</p>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Start a chat note with <code className="font-mono"># Title</code>, link notes with{' '}
                <code className="font-mono">[[Page]]</code>, or create a new page here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleStartCreate(null)}
              className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Create first page
            </button>
          </div>
        ) : renderedRoots.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-6 py-12 text-center space-y-1.5">
            <p className="text-sm font-medium text-[var(--text-primary)]">No matching pages</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Try a different search term or switch back to All pages.
            </p>
          </div>
        ) : (
          <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
            {renderedRoots}
          </section>
        )}

        <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
          Tip: Type <code className="font-mono text-[var(--text-primary)]">[[</code> in any chat or page to link directly to a wiki page.
        </p>
      </div>
    </div>
  );
}
