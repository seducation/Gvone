import { useState, type FormEvent } from 'react';
import { Plus, Table2, Trash2, X } from 'lucide-react';
import type { DatabaseMeta, DatabaseRow, DatabaseStatusOption } from '../types/chat';

interface DatabaseComposerModalProps {
  open: boolean;
  onClose: () => void;
  onCreateDatabase: (database: DatabaseMeta) => Promise<void>;
}

const DEFAULT_STATUSES: DatabaseStatusOption[] = [
  { id: 'not-started', label: 'Not started', tone: 'neutral' },
  { id: 'in-progress', label: 'In progress', tone: 'blue' },
  { id: 'done', label: 'Done', tone: 'green' },
  { id: 'blocked', label: 'Blocked', tone: 'red' },
];

interface DraftRow {
  text: string;
  statusId: string;
  date: string;
}

export function DatabaseComposerModal({
  open,
  onClose,
  onCreateDatabase,
}: DatabaseComposerModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState<DraftRow[]>([
    { text: '', statusId: 'not-started', date: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const updateRow = (idx: number, patch: Partial<DraftRow>) => {
    setRows((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    if (rows.length >= 12) return;
    setRows((prev) => [...prev, { text: '', statusId: 'not-started', date: '' }]);
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Enter a database title.');
      return;
    }

    const cleanRows: DatabaseRow[] = rows
      .filter((r) => r.text.trim().length > 0)
      .map((r) => ({
        id: crypto.randomUUID().slice(0, 10),
        text: r.text.trim().slice(0, 240),
        statusId: r.statusId || 'not-started',
        done: r.statusId === 'done',
        date: r.date ? r.date : undefined,
      }));

    setSubmitting(true);
    try {
      await onCreateDatabase({
        isDatabase: true,
        title: cleanTitle.slice(0, 140),
        description: description.trim().slice(0, 300) || undefined,
        statuses: DEFAULT_STATUSES,
        rows: cleanRows,
      });
      setTitle('');
      setDescription('');
      setRows([{ text: '', statusId: 'not-started', date: '' }]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create database.');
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
        aria-label="Create database"
        onClick={(e) => e.stopPropagation()}
        className="modal-enter w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Table2 className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              Create database
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Database title
            </label>
            <input
              type="text"
              autoFocus
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sprint tasks, Study plan, Reading list"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Description (optional)
            </label>
            <input
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Anyone in this chat can add and edit rows"
              className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Starter rows (optional)
              </label>
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                Done · Item · Status · Date
              </span>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto relay-scroll pr-0.5">
              {rows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_118px_124px_32px] gap-1.5 items-center">
                  <input
                    type="text"
                    maxLength={240}
                    value={row.text}
                    onChange={(e) => updateRow(idx, { text: e.target.value })}
                    placeholder={`Item ${idx + 1}`}
                    className="min-w-0 px-3 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]"
                  />
                  <select
                    value={row.statusId}
                    onChange={(e) => updateRow(idx, { statusId: e.target.value })}
                    aria-label={`Status for row ${idx + 1}`}
                    className="min-w-0 px-2 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  >
                    {DEFAULT_STATUSES.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={row.date}
                    onChange={(e) => updateRow(idx, { date: e.target.value })}
                    aria-label={`Due date for row ${idx + 1}`}
                    className="min-w-0 px-2 py-2 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11.5px] font-mono tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                    aria-label={`Remove row ${idx + 1}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {rows.length < 12 && (
              <button
                type="button"
                onClick={addRow}
                className="text-xs font-medium text-[var(--accent-primary)] hover:opacity-80 inline-flex items-center gap-1 pt-0.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Add row
              </button>
            )}
          </div>

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {submitting ? 'Creating...' : 'Send database'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
