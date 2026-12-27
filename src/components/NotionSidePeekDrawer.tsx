import { FileText, Table2, X } from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import type { ChatMessage, DatabaseMeta } from '../types/chat';
import { DatabaseCard } from './DatabaseCard';
import { NotionBlockRenderer, toggleChecklistLine } from './NotionBlockRenderer';

interface NotionSidePeekDrawerProps {
  message: ChatMessage | null;
  onClose: () => void;
  onUpdateDatabase: (messageId: string, nextDb: DatabaseMeta) => void;
  onToggleChecklist: (messageId: string, nextText: string) => void;
}

export function NotionSidePeekDrawer({
  message,
  onClose,
  onUpdateDatabase,
  onToggleChecklist,
}: NotionSidePeekDrawerProps) {
  if (!message) return null;

  const databaseMeta = message.attachment?.database?.isDatabase
    ? message.attachment.database
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={databaseMeta ? databaseMeta.title : 'Page preview'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-full bg-[var(--bg-canvas)] border-l border-black/[0.08] dark:border-white/[0.1] shadow-2xl flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-7 w-7 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {databaseMeta ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                {databaseMeta ? databaseMeta.title : message.senderName || 'Content block'}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                {message.senderName} · {formatTimeShort(message.createdAt)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            aria-label="Close side peek"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto relay-scroll p-5 space-y-4">
          {databaseMeta ? (
            <DatabaseCard
              database={databaseMeta}
              editable
              onChange={(nextDb) => onUpdateDatabase(message.id, nextDb)}
            />
          ) : (
            <NotionBlockRenderer
              text={message.text}
              onToggleChecklist={(lineIdx, checked) => {
                const nextText = toggleChecklistLine(message.text, lineIdx, checked);
                if (nextText !== message.text) {
                  onToggleChecklist(message.id, nextText);
                }
              }}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
