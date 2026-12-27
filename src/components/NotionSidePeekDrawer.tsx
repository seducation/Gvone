import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  Heading1,
  Heading2,
  Info,
  List,
  Minus,
  Table2,
  X,
} from 'lucide-react';
import { formatTimeShort } from '../lib/appwriteConfig';
import { extractDocTitle } from '../lib/productivity';
import type { ChatMessage, ChatUser, DatabaseMeta } from '../types/chat';
import { DatabaseCard } from './DatabaseCard';
import { NotionBlockRenderer, toggleChecklistLine } from './NotionBlockRenderer';

interface NotionSidePeekDrawerProps {
  message: ChatMessage | null;
  currentUserId?: string;
  members?: ChatUser[];
  canEditDoc?: boolean;
  onClose: () => void;
  onUpdateDatabase: (messageId: string, nextDb: DatabaseMeta) => void;
  onToggleChecklist: (messageId: string, nextText: string) => void;
  onSaveDocText?: (messageId: string, nextText: string) => Promise<void> | void;
  onJumpToMessage?: (conversationId: string, messageId: string) => void;
}

export function NotionSidePeekDrawer({
  message,
  currentUserId,
  members = [],
  canEditDoc = false,
  onClose,
  onUpdateDatabase,
  onToggleChecklist,
  onSaveDocText,
  onJumpToMessage,
}: NotionSidePeekDrawerProps) {
  const [docMode, setDocMode] = useState<'preview' | 'write'>('preview');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!message) return;
    setDraft(message.text || '');
    setDocMode('preview');
    setSaveError(null);
    setSelectedRowId(null);
  }, [message?.id]);

  useEffect(() => {
    if (!message) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedRowId) {
          setSelectedRowId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [message, selectedRowId, onClose]);

  if (!message) return null;

  const databaseMeta = message.attachment?.database?.isDatabase
    ? message.attachment.database
    : null;

  const isDirty = !databaseMeta && draft !== (message.text || '');
  const title = databaseMeta ? databaseMeta.title || 'Untitled table' : extractDocTitle(message);
  const editableDoc = !databaseMeta && canEditDoc && Boolean(onSaveDocText);

  const handleSaveDoc = async () => {
    if (!onSaveDocText || !isDirty || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSaveDocText(message.id, draft);
      setDocMode('preview');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyMarkdown = () => {
    navigator.clipboard?.writeText(databaseMeta ? JSON.stringify(databaseMeta, null, 2) : draft || message.text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const insertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraft((d) => (d ? `${d}\n${prefix}` : prefix));
      return;
    }
    const start = el.selectionStart ?? draft.length;
    const lineStart = draft.lastIndexOf('\n', start - 1) + 1;
    const next = draft.slice(0, lineStart) + prefix + draft.slice(lineStart);
    setDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + prefix.length;
      el.setSelectionRange(pos, pos);
    });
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
        className={`panel-enter w-full ${
          databaseMeta ? 'max-w-4xl' : 'max-w-xl'
        } h-full bg-[var(--bg-canvas)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col transition-all`}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              {databaseMeta ? <Table2 className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-[15px] font-semibold text-[var(--text-primary)] truncate">
                {title}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                {message.senderName} · {formatTimeShort(message.createdAt)}
                {message.edited ? ' · Edited' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {editableDoc && (
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] mr-1">
                <button
                  type="button"
                  onClick={() => setDocMode('preview')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    docMode === 'preview'
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => setDocMode('write')}
                  className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    docMode === 'write'
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  Write
                </button>
              </div>
            )}

            {!databaseMeta && (
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                title="Copy Markdown"
                aria-label="Copy Markdown"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
              </button>
            )}

            {onJumpToMessage && (
              <button
                type="button"
                onClick={() => {
                  onJumpToMessage(message.conversationId, message.id);
                  onClose();
                }}
                className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
                title="Jump to message in chat"
                aria-label="Jump to message in chat"
              >
                <ArrowUpRight className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] transition-colors"
              aria-label="Close side peek"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto relay-scroll p-5 space-y-4">
          {databaseMeta ? (
            <DatabaseCard
              database={databaseMeta}
              databaseId={message.id}
              editable
              expanded
              members={members}
              currentUserId={currentUserId}
              selectedRowId={selectedRowId}
              onSelectRowDetail={setSelectedRowId}
              onChange={(nextDb) => onUpdateDatabase(message.id, nextDb)}
            />
          ) : docMode === 'write' && editableDoc ? (
            <div className="space-y-3 h-full flex flex-col">
              <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-x-auto no-scrollbar shrink-0">
                <button
                  type="button"
                  onClick={() => insertLinePrefix('# ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Heading 1"
                >
                  <Heading1 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('## ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Heading 2"
                >
                  <Heading2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('- [ ] ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="To-do item"
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('- ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Bullet item"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('> ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Toggle block"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('! ')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Callout box"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('```\n\n```')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Code block"
                >
                  <Code2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => insertLinePrefix('\n---\n')}
                  className="h-7 px-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  title="Divider"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
              </div>

              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveDoc();
                  }
                }}
                placeholder="Write Markdown content blocks..."
                className="flex-1 min-h-[320px] w-full p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[14px] font-mono leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] resize-none relay-scroll"
              />

              {saveError && <p className="text-xs font-medium text-rose-500">{saveError}</p>}

              <div className="flex items-center justify-between gap-2 pt-1 shrink-0">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {isDirty ? 'Unsaved changes · Cmd/Ctrl+Enter to save' : 'Up to date'}
                </span>
                <div className="flex items-center gap-2">
                  {isDirty && (
                    <button
                      type="button"
                      onClick={() => setDraft(message.text || '')}
                      className="h-8 px-3 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    >
                      Revert
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!isDirty || saving}
                    onClick={handleSaveDoc}
                    className="h-8 px-4 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition-opacity"
                  >
                    {saving ? 'Saving...' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <NotionBlockRenderer
                text={message.text}
                onToggleChecklist={(lineIdx, checked) => {
                  const nextText = toggleChecklistLine(message.text, lineIdx, checked);
                  if (nextText !== message.text) {
                    setDraft(nextText);
                    onToggleChecklist(message.id, nextText);
                  }
                }}
              />
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
