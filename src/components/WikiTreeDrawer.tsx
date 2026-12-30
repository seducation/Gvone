import { BookOpen, X } from 'lucide-react';
import type { WikiIndex, WikiPageRecord } from '../lib/wikiLinks';
import { NotionWikiTree } from './NotionWikiTree';

interface WikiTreeDrawerProps {
  open: boolean;
  wikiIndex: WikiIndex;
  activePageId: string | null;
  onClose: () => void;
  onOpenPage: (page: WikiPageRecord) => void;
  onCreatePage: (title: string, parentId: string | null) => WikiPageRecord;
  onDeletePage?: (pageId: string) => void;
}

export function WikiTreeDrawer({
  open,
  wikiIndex,
  activePageId,
  onClose,
  onOpenPage,
  onCreatePage,
  onDeletePage,
}: WikiTreeDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Wiki pages"
      className="panel-enter w-full sm:w-[340px] md:w-[332px] lg:w-[356px] h-full bg-[#191919] text-[#E3E3E3] border-l border-white/[0.07] flex flex-col shrink-0 z-30 absolute md:relative right-0 top-0 bottom-0 font-sans"
    >
      {/* Header */}
      <header className="px-4 h-[52px] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="h-4 w-4 text-[#8E8E8E] shrink-0" strokeWidth={1.75} />
          <h2 className="text-[14px] font-semibold text-[#E3E3E3] truncate">
            Wiki
          </h2>
          <span className="text-[12px] font-mono tabular-nums text-[#8E8E8E] shrink-0">
            {wikiIndex.pages.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="h-7 w-7 rounded-[5px] flex items-center justify-center text-[#8E8E8E] hover:text-[#E3E3E3] hover:bg-white/[0.08] transition-colors"
          aria-label="Close wiki drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Notion-style Nested Tree */}
      <div className="flex-1 overflow-y-auto relay-scroll">
        <NotionWikiTree
          wikiIndex={wikiIndex}
          activePageId={activePageId}
          onOpenPage={onOpenPage}
          onCreatePage={onCreatePage}
          onDeletePage={onDeletePage}
          className="border-0 rounded-none min-h-full"
        />
      </div>

      {/* Subtle footer tip */}
      <div className="px-4 py-2.5 border-t border-white/[0.06] text-[12px] text-[#8E8E8E] shrink-0">
        Type <code className="font-mono text-[#E3E3E3]/80">[[</code> in any chat to link a page
      </div>
    </aside>
  );
}
