import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Cloud,
  CloudOff,
  Download,
  HardDrive,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatSidebarTimestamp, getSpaceCategoryLabel } from '../lib/appwriteConfig';
import { SPACE_STARTER_TEMPLATES, type SpaceStarterTemplate } from '../lib/spaces/templates';
import type { SpaceCategory, SpaceRecord } from '../lib/spaces/types';

interface SpacesHomeProps {
  spaces: SpaceRecord[];
  mode: 'appwrite' | 'local';
  onOpenSpace: (spaceId: string) => void;
  onCreateSpace: () => void;
  onQuickCreateTemplate: (template: SpaceStarterTemplate) => Promise<void>;
  onRenameSpace: (spaceId: string, newName: string) => Promise<void>;
  onDeleteSpace: (spaceId: string) => Promise<void>;
  onExportSpace: (spaceId: string) => Promise<void>;
  onSyncAll?: () => Promise<void>;
}

const CATEGORY_FILTERS: { id: 'all' | SpaceCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'notes', label: 'Notes' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'finance', label: 'Finance' },
  { id: 'study', label: 'Study' },
  { id: 'custom', label: 'Custom' },
];

export function SpacesHome({
  spaces,
  mode,
  onOpenSpace,
  onCreateSpace,
  onQuickCreateTemplate,
  onRenameSpace,
  onDeleteSpace,
  onExportSpace,
  onSyncAll,
}: SpacesHomeProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | SpaceCategory>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spaces.filter((s) => {
      if (category !== 'all' && s.category !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
      );
    });
  }, [spaces, query, category]);

  const conflictCount = useMemo(
    () => spaces.filter((s) => s.syncState === 'conflict').length,
    [spaces]
  );

  const handleRenameCommit = async (spaceId: string) => {
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    await onRenameSpace(spaceId, trimmed);
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleSyncAll = async () => {
    if (!onSyncAll || syncingAll) return;
    setSyncingAll(true);
    try {
      await onSyncAll();
    } finally {
      setSyncingAll(false);
    }
  };

  const renderSyncText = (space: SpaceRecord) => {
    if (space.syncState === 'conflict') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-500 font-medium">
          <AlertTriangle className="h-3 w-3" />
          Conflict
        </span>
      );
    }
    if (space.syncState === 'synced') {
      return (
        <span className="inline-flex items-center gap-1 text-[var(--accent-secondary)]">
          <Cloud className="h-3 w-3" />
          Synced
        </span>
      );
    }
    if (space.syncState === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 text-amber-500">
          <CloudOff className="h-3 w-3" />
          Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
        <HardDrive className="h-3 w-3" />
        Local
      </span>
    );
  };

  return (
    <div className="flex-1 min-w-0 h-full overflow-y-auto relay-scroll bg-[var(--bg-canvas)]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 md:pb-10 space-y-7">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
              Spaces
            </h1>
            <p className="text-sm text-[var(--text-secondary)] max-w-xl">
              Generate interactive mini-apps inside GVONE, keep their data offline-first, and refine them anytime with AI.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {mode === 'appwrite' && onSyncAll && spaces.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncAll()}
                disabled={syncingAll}
                className="h-10 px-3.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCreateSpace}
              className="h-10 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:opacity-90 text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity active:scale-[0.98] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              <span>New Space</span>
            </button>
          </div>
        </div>

        {/* Conflict notice */}
        {conflictCount > 0 && (
          <div className="px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {conflictCount} {conflictCount === 1 ? 'Space has' : 'Spaces have'} a sync conflict. Open to choose local or cloud version.
              </span>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        {spaces.length > 0 && (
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
                placeholder="Search Spaces..."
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

        {/* Created Spaces Grid */}
        {filtered.length > 0 ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Your Spaces
              </h2>
              <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                {filtered.length} {filtered.length === 1 ? 'app' : 'apps'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filtered.map((space) => {
                const isRenaming = renamingId === space.id;
                const isDeleting = confirmDeleteId === space.id;
                return (
                  <div
                    key={space.id}
                    className="group rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/40 p-4 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      {isRenaming ? (
                        <form
                          className="flex-1 flex items-center gap-1.5"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameCommit(space.id);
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
                          onClick={() => onOpenSpace(space.id)}
                          className="flex-1 min-w-0 text-left flex items-start gap-3"
                        >
                          <span className="h-9 w-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                            <Layers className="h-4.5 w-4.5" strokeWidth={1.8} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-[var(--text-primary)] truncate">
                              {space.name}
                            </span>
                            <span className="block text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5 leading-relaxed">
                              {space.description || 'Interactive mini-app'}
                            </span>
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[11.5px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)] mt-auto">
                      <span>{getSpaceCategoryLabel(space.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">v{space.version}</span>
                      <span aria-hidden="true">·</span>
                      {renderSyncText(space)}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatSidebarTimestamp(space.updatedAt)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {isDeleting ? (
                        <div className="flex items-center gap-2 w-full">
                          <span className="text-xs text-red-500 flex-1">Delete this Space?</span>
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
                              void onDeleteSpace(space.id);
                            }}
                            className="h-8 px-2.5 rounded-md bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenSpace(space.id)}
                            className="h-8 px-3 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--accent-soft)] text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)] inline-flex items-center gap-1 transition-colors"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(space.id);
                                setRenameDraft(space.name);
                              }}
                              title="Rename Space"
                              aria-label={`Rename ${space.name}`}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onExportSpace(space.id)}
                              title="Export JSON bundle"
                              aria-label={`Export ${space.name}`}
                              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(space.id)}
                              title="Delete Space"
                              aria-label={`Delete ${space.name}`}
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
        ) : spaces.length > 0 ? (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">No matching Spaces</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Try clearing your search or switching category filters.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-10 text-center space-y-3">
            <span className="h-11 w-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] inline-flex items-center justify-center mx-auto">
              <Layers className="h-5 w-5" />
            </span>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Build your first GVONE Space
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
              Describe any tool you need—notes, study flashcards, habit tracker, or expense ledger—or launch an instant offline starter below.
            </p>
            <button
              type="button"
              onClick={onCreateSpace}
              className="h-9 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Create with AI
            </button>
          </div>
        )}

        {/* Instant Starter Templates */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Starter Templates
            </h2>
            <span className="text-xs text-[var(--text-muted)]">
              Works offline immediately · Editable with AI
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SPACE_STARTER_TEMPLATES.map((tpl) => {
              const busy = creatingTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={Boolean(creatingTemplateId)}
                  onClick={async () => {
                    setCreatingTemplateId(tpl.id);
                    try {
                      await onQuickCreateTemplate(tpl);
                    } finally {
                      setCreatingTemplateId(null);
                    }
                  }}
                  className="text-left rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/45 p-4 flex flex-col gap-2 transition-colors disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {tpl.name}
                    </span>
                    <Plus className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                    {tpl.description}
                  </p>
                  <span className="text-[11px] text-[var(--text-muted)] mt-auto pt-1">
                    {busy ? 'Creating...' : `${getSpaceCategoryLabel(tpl.category)} · Instant launch`}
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
