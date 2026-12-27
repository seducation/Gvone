import { useEffect, useState } from 'react';
import { Check, Copy, FileText, Table2, X } from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import type { ChatMessage, DatabaseMeta } from '../types/chat';
import { DatabaseCard } from './DatabaseCard';
import { NotionBlockRenderer, toggleChecklistLine } from './NotionBlockRenderer';

interface NotionSidePeekDrawerProps {
  message: ChatMessage | null;
  onClose: () => void;
  onUpdateDatabase?: (messageId: string, database: DatabaseMeta) => void;
  onToggleChecklist?: (messageId: string, nextText: string) => void;
}

export function NotionSidePeekDrawer({
  message,
  onClose,
  onUpdateDatabase,
  onToggleChecklist,
}: NotionSidePeekDrawerProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!message) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [message, onClose]);

  if (!message) return null;

  const database = message.attachment?.database?.isDatabase ? message.attachment.database : null;
  const title = database ? database.title : 'Content page';

  const handleCopyMarkdown = () => {
    if (!message.text) return;
    navigator.clipboard?.writeText(message.text).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="panel-enter h-full w-full max-w-2xl bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col"
      >
        <header className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-lg bg-[var(--bg-elevated)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {database ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                {title}
              </h2>
              <p className="text-[11.5px] text-[var(--text-secondary)] truncate">
                {message.senderName} · {formatTimeShort(message.createdAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!database && message.text && (
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="h-8 px-2.5 rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-85 transition-opacity whitespace-nowrap"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Markdown'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              aria-label="Close side peek"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto relay-scroll p-5 sm:p-7">
          {database ? (
            <DatabaseCard
              database={database}
              wide
              editable={Boolean(onUpdateDatabase)}
              onChange={
                onUpdateDatabase
                  ? (nextDb) => onUpdateDatabase(message.id, nextDb)
                  : undefined
              }
            />
          ) : (
            <NotionBlockRenderer
              text={message.text}
              onToggleChecklist={
                onToggleChecklist
                  ? (lineIdx, checked) => {
                      const nextText = toggleChecklistLine(message.text, lineIdx, checked);
                      if (nextText !== message.text) {
                        onToggleChecklist(message.id, nextText);
                      }
                    }
                  : undefined
              }
            />
          )}
        </div>
      </aside>
    </div>
  );
}
