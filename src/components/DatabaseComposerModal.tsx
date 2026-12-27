import { useState, type FormEvent } from 'react';
import { Plus, Table2, Trash2, X } from 'lucide-react';
import type { DatabaseMeta, DatabaseStatusOption } from '../types/chat';

interface DatabaseComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreateDatabase: (database: DatabaseMeta) => Promise<void>;
}

const DEFAULT_STATUSES: DatabaseStatusOption[] = [
  { id: 'todo', label: 'To do', tone: 'neutral' },
  { id: 'in_progress', label: 'In progress', tone: 'blue' },
  { id: 'done', label: 'Done', tone: 'green' },
];

export function DatabaseComposerModal({
  open,
  onClose,
  onCreateDatabase,
}: DatabaseComposerModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState<string[]>(['', '']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const updateRow = (idx: number, val: string) => {
    setRows((prev) => prev.map((item, i) => (i === idx ? val : item)));
  };

  const addRow = () => {
    if (rows.length >= 20) return;
    setRows((prev) => [...prev, '']);
  };

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a table title.');
      return;
    }

    const cleanRows = rows
      .map((r) => r.trim())
      .filter(Boolean)
      .map((text) => ({
        id: crypto.randomUUID().slice(0, 12),
        text,
        statusId: DEFAULT_STATUSES[0].id,
        done: false,
        updatedAt: new Date().toISOString(),
      }));

    setSubmitting(true);
    try {
      await onCreateDatabase({
        isDatabase: true,
        title: cleanTitle,
        description: description.trim() || undefined,
        statuses: DEFAULT_STATUSES,
        rows: cleanRows,
      });
      setTitle('');
      setDescription('');
      setRows(['', '']);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create database table.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Create database table"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Table2 className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              Create database table
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Title
            </label>
            <input
              type="text"
              autoFocus
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sprint checklist"
              className="w-full h-10 px-3 rounded-xl bg-[var(--bg-canvas)] border border-black/[0.09] dark:border-white/[0.1] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Description (optional)
            </label>
            <input
              type="text"
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short context for collaborators"
              className="w-full h-9 px-3 rounded-xl bg-[var(--bg-canvas)] border border-black/[0.09] dark:border-white/[0.1] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Rows
              </label>
              <button
                type="button"
                onClick={addRow}
                disabled={rows.length >= 20}
                className="text-xs font-medium text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add row</span>
              </button>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto relay-scroll pr-0.5">
              {rows.map((val, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={140}
                    value={val}
                    onChange={(e) => updateRow(idx, e.target.value)}
                    placeholder={`Item ${idx + 1}`}
                    className="flex-1 h-9 px-3 rounded-xl bg-[var(--bg-canvas)] border border-black/[0.09] dark:border-white/[0.1] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                  />
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10"
                      aria-label="Remove row"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-500 font-medium">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create table'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
