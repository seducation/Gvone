import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  File,
  FileText,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatWikiLink,
  type WikiIndex,
  type WikiPageRecord,
  type WikiTreeNode,
} from '../lib/wikiLinks';

interface NotionWikiTreeProps {
  wikiIndex?: WikiIndex;
  activePageId?: string | null;
  onOpenPage?: (page: WikiPageRecord) => void;
  onCreatePage?: (title: string, parentId: string | null) => WikiPageRecord;
  onDeletePage?: (pageId: string) => void;
  showControls?: boolean;
  className?: string;
}

function collectMatchingWikiIds(
  nodes: WikiTreeNode[],
  query: string,
  filterMode: 'all' | 'linked'
): Set<string> {
  const matched = new Set<string>();

  const visit = (node: WikiTreeNode): boolean => {
    const p = node.page;
    const textMatch =
      !query ||
      p.title.toLowerCase().includes(query) ||
      p.content.toLowerCase().includes(query) ||
      (p.conversationTitle || '').toLowerCase().includes(query);
    const linkMatch = filterMode === 'all' || p.backlinks.length > 0;
    const selfOk = textMatch && linkMatch;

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

function isPageEmptyContent(page: WikiPageRecord): boolean {
  const body = page.content
    .replace(/^#+\s+.*$/gm, '')
    .trim();
  return body.length === 0;
}

export function NotionWikiTree({
  wikiIndex,
  activePageId = null,
  onOpenPage,
  onCreatePage,
  onDeletePage,
  showControls = true,
  className = '',
}: NotionWikiTreeProps) {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'linked'>('all');
  // Track explicit expanded/collapsed overrides so parents with children open by default
  // and leaf pages can be expanded on click to show "No pages inside".
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [creatingParentId, setCreatingParentId] = useState<string | null | undefined>(undefined);
  const [newTitle, setNewTitle] = useState('');
  const [openMenuPageId, setOpenMenuPageId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  const wikiTree = wikiIndex?.tree || [];
  const wikiPages = wikiIndex?.pages || [];
  const trimmedQuery = search.trim().toLowerCase();

  const visibleIds = useMemo(
    () => collectMatchingWikiIds(wikiTree, trimmedQuery, filterMode),
    [wikiTree, trimmedQuery, filterMode]
  );

  const linkedCount = useMemo(
    () => wikiPages.filter((p) => p.backlinks.length > 0).length,
    [wikiPages]
  );

  useEffect(() => {
    if (!openMenuPageId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuPageId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuPageId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuPageId]);

  const isNodeExpanded = (pageId: string, hasChildren: boolean): boolean => {
    if (trimmedQuery && hasChildren) return true;
    if (Object.prototype.hasOwnProperty.call(expandedOverrides, pageId)) {
      return expandedOverrides[pageId];
    }
    return hasChildren;
  };

  const toggleExpand = (pageId: string, currentlyExpanded: boolean) => {
    setExpandedOverrides((prev) => ({
      ...prev,
      [pageId]: !currentlyExpanded,
    }));
  };

  const handleStartCreate = (parentId: string | null) => {
    setOpenMenuPageId(null);
    setCreatingParentId(parentId);
    setNewTitle('');
    if (parentId) {
      setExpandedOverrides((prev) => ({
        ...prev,
        [parentId]: true,
      }));
    }
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean || !onCreatePage) return;
    const parentId = creatingParentId === undefined ? null : creatingParentId;
    const created = onCreatePage(clean, parentId);
    setCreatingParentId(undefined);
    setNewTitle('');
    onOpenPage?.(created);
  };

  const handleCopyWikiLink = async (page: WikiPageRecord) => {
    const token = formatWikiLink(page.title);
    try {
      await navigator.clipboard.writeText(token);
      setCopiedId(page.id);
      setTimeout(() => {
        setCopiedId((cur) => (cur === page.id ? null : cur));
      }, 1400);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
    setOpenMenuPageId(null);
  };

  const renderInlineCreateForm = (parentId: string | null, depth: number) => {
    if (!onCreatePage || creatingParentId !== parentId) return null;
    const indentPx = parentId === null ? 10 : 10 + Math.min(depth + 1, 7) * 20;

    return (
      <form
        onSubmit={handleCreateSubmit}
        className="flex items-center gap-2 pr-2 py-1.5"
        style={{ paddingLeft: indentPx }}
      >
        <File className="h-4 w-4 text-[#8E8E8E] shrink-0" strokeWidth={1.6} />
        <input
          type="text"
          autoFocus
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setCreatingParentId(undefined);
              setNewTitle('');
            }
          }}
          placeholder={parentId ? 'Sub-page title...' : 'New page title...'}
          className="flex-1 min-w-0 h-8 px-2.5 rounded-[6px] bg-[#242424] border border-white/[0.12] text-[13.5px] text-[#E3E3E3] placeholder:text-[#8E8E8E] focus:border-white/[0.28] outline-none"
        />
        <button
          type="submit"
          disabled={!newTitle.trim()}
          className="h-8 px-3 rounded-[6px] bg-[#E3E3E3] text-[#191919] text-xs font-semibold disabled:opacity-35 hover:bg-white transition-colors whitespace-nowrap shrink-0"
        >
          Add
        </button>
        <button
          type="button"
          onClick={() => {
            setCreatingParentId(undefined);
            setNewTitle('');
          }}
          className="h-8 w-8 rounded-[6px] flex items-center justify-center text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.06] shrink-0 transition-colors"
          aria-label="Cancel creating page"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </form>
    );
  };

  const renderNode = (node: WikiTreeNode) => {
    const { page, depth, children } = node;
    if (!visibleIds.has(page.id)) return null;

    const hasChildren = children.length > 0;
    const isExpanded = isNodeExpanded(page.id, hasChildren);
    const isActive = activePageId === page.id;
    const isMenuOpen = openMenuPageId === page.id;
    const isEmptyPage = isPageEmptyContent(page);
    const visibleChildren = children.filter((child) => visibleIds.has(child.page.id));
    const indentPx = 10 + Math.min(depth, 6) * 20;
    const childEmptyIndentPx = 10 + Math.min(depth + 1, 7) * 20 + 22;

    return (
      <div key={page.id}>
        <div
          className={`group relative flex items-center gap-1.5 pr-2.5 min-h-[40px] rounded-[6px] transition-colors duration-150 ${
            isActive
              ? 'bg-white/[0.1] text-[#E3E3E3]'
              : 'text-[#E3E3E3] hover:bg-white/[0.06]'
          }`}
          style={{ paddingLeft: indentPx }}
        >
          {/* Toggle Chevron */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleExpand(page.id, isExpanded);
            }}
            aria-label={isExpanded ? `Collapse ${page.title}` : `Expand ${page.title}`}
            aria-expanded={isExpanded}
            className="h-6 w-6 rounded-[4px] flex items-center justify-center shrink-0 text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30"
          >
            <ChevronRight
              className={`h-4 w-4 transition-transform duration-150 ${
                isExpanded ? 'rotate-90' : ''
              }`}
              strokeWidth={2.25}
            />
          </button>

          {/* Document Icon + Bold Page Title */}
          <button
            type="button"
            onClick={() => onOpenPage?.(page)}
            className="flex-1 min-w-0 flex items-center gap-2.5 py-2 text-left rounded-[4px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30"
          >
            {isEmptyPage ? (
              <File
                className="h-[18px] w-[18px] text-[#8E8E8E] shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <FileText
                className="h-[18px] w-[18px] text-[#8E8E8E] shrink-0"
                strokeWidth={2}
                aria-hidden="true"
              />
            )}
            <span className="truncate font-display text-[15px] font-bold tracking-[0.005em] text-[#E3E3E3] leading-snug">
              {page.title}
            </span>
          </button>

          {/* Right-aligned Action Icons (... menu and + add subpage) */}
          <div className="flex items-center gap-0.5 shrink-0">
            <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuPageId((cur) => (cur === page.id ? null : page.id));
                }}
                aria-label={`More options for ${page.title}`}
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
                className={`h-7 w-7 rounded-[4px] flex items-center justify-center text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30 ${
                  isMenuOpen ? 'bg-white/[0.08] text-[#E3E3E3] opacity-100' : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
                }`}
              >
                {copiedId === page.id ? (
                  <Check className="h-3.5 w-3.5 text-[#E3E3E3]" strokeWidth={2} />
                ) : (
                  <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
                )}
              </button>

              {isMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-44 rounded-[8px] bg-[#252525] border border-white/[0.09] shadow-xl py-1 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuPageId(null);
                      onOpenPage?.(page);
                    }}
                    className="w-full px-3 py-2 text-left text-[13px] text-[#E3E3E3] hover:bg-white/[0.07] flex items-center gap-2 transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#8E8E8E]" strokeWidth={1.75} />
                    <span>Open page</span>
                  </button>
                  {onCreatePage && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleStartCreate(page.id)}
                      className="w-full px-3 py-2 text-left text-[13px] text-[#E3E3E3] hover:bg-white/[0.07] flex items-center gap-2 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#8E8E8E]" strokeWidth={1.85} />
                      <span>Add sub-page</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleCopyWikiLink(page).catch(() => {});
                    }}
                    className="w-full px-3 py-2 text-left text-[13px] text-[#E3E3E3] hover:bg-white/[0.07] flex items-center gap-2 transition-colors"
                  >
                    <Copy className="h-3.5 w-3.5 text-[#8E8E8E]" strokeWidth={1.75} />
                    <span>Copy link</span>
                  </button>
                  {onDeletePage && page.source === 'wiki' && (
                    <>
                      <div className="my-1 h-px bg-white/[0.07]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuPageId(null);
                          onDeletePage(page.id);
                        }}
                        className="w-full px-3 py-2 text-left text-[13px] text-[#F87171] hover:bg-white/[0.07] flex items-center gap-2 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span>Delete</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {onCreatePage && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStartCreate(page.id);
                }}
                title={`Add sub-page inside "${page.title}"`}
                aria-label={`Add sub-page inside ${page.title}`}
                className="h-7 w-7 rounded-[4px] flex items-center justify-center text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.08] transition-colors opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30"
              >
                <Plus className="h-4 w-4" strokeWidth={1.85} />
              </button>
            )}
          </div>
        </div>

        {/* Expanded Children / Empty State / Inline Sub-page Form */}
        {isExpanded && (
          <div>
            {renderInlineCreateForm(page.id, depth)}
            {visibleChildren.length > 0 ? (
              <div className="space-y-0.5">
                {visibleChildren.map((child) => renderNode(child))}
              </div>
            ) : (
              creatingParentId !== page.id && (
                <div
                  className="py-2 pr-3 text-[13.5px] font-medium text-[#8E8E8E] select-none"
                  style={{ paddingLeft: childEmptyIndentPx }}
                >
                  No pages inside
                </div>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  const renderedRoots = wikiTree.map((node) => renderNode(node)).filter(Boolean);

  return (
    <div
      className={`rounded-xl bg-[#191919] border border-white/[0.07] text-[#E3E3E3] font-sans ${className}`}
    >
      {showControls && wikiPages.length > 0 && (
        <div className="px-3 pt-3 pb-2 border-b border-white/[0.06] flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[160px] flex items-center gap-2 px-2.5 h-8 rounded-[6px] bg-white/[0.04] border border-white/[0.06] focus-within:border-white/[0.2] transition-colors">
            <Search className="h-3.5 w-3.5 text-[#8E8E8E] shrink-0" strokeWidth={1.8} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pages..."
              className="flex-1 min-w-0 bg-transparent text-[13px] text-[#E3E3E3] placeholder:text-[#8E8E8E] outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[#8E8E8E] hover:text-[#E3E3E3]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-[6px] bg-white/[0.04] shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2.5 h-7 rounded-[4px] text-[12px] font-medium transition-colors whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-white/[0.1] text-[#E3E3E3]'
                  : 'text-[#8E8E8E] hover:text-[#E3E3E3]'
              }`}
            >
              All <span className="font-mono tabular-nums opacity-75">{wikiPages.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('linked')}
              className={`px-2.5 h-7 rounded-[4px] text-[12px] font-medium transition-colors whitespace-nowrap ${
                filterMode === 'linked'
                  ? 'bg-white/[0.1] text-[#E3E3E3]'
                  : 'text-[#8E8E8E] hover:text-[#E3E3E3]'
              }`}
            >
              Referenced <span className="font-mono tabular-nums opacity-75">{linkedCount}</span>
            </button>
          </div>
        </div>
      )}

      <div className="p-2 space-y-0.5">
        {renderInlineCreateForm(null, 0)}

        {wikiPages.length === 0 ? (
          creatingParentId === null ? null : (
            <div className="px-4 py-8 text-center space-y-2.5">
              <p className="text-[13px] text-[#8E8E8E]">No pages inside</p>
              {onCreatePage && (
                <button
                  type="button"
                  onClick={() => handleStartCreate(null)}
                  className="h-8 px-3 rounded-[6px] bg-white/[0.08] hover:bg-white/[0.13] text-[#E3E3E3] text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Add a page</span>
                </button>
              )}
            </div>
          )
        ) : renderedRoots.length === 0 ? (
          <div className="px-4 py-6 text-center text-[13px] text-[#8E8E8E]">
            No matching pages
          </div>
        ) : (
          renderedRoots
        )}

        {onCreatePage && creatingParentId === undefined && wikiPages.length > 0 && (
          <button
            type="button"
            onClick={() => handleStartCreate(null)}
            className="mt-1 w-full min-h-[38px] px-2.5 rounded-[6px] flex items-center gap-2 text-[13.5px] font-semibold text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.06] transition-colors"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2.15} />
            <span>Add a page</span>
          </button>
        )}
      </div>
    </div>
  );
}
