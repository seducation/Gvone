import { useState } from 'react';
import { Maximize2, Plus, Table2, Trash2 } from 'lucide-react';
import type { DatabaseMeta, DatabaseRow, DatabaseStatusTone } from '../types/chat';

interface DatabaseCardProps {
  database: DatabaseMeta;
  editable?: boolean;
  onChange?: (nextDb: DatabaseMeta) => void;
  onOpenPage?: () => void;
}

const TONE_CLASSES: Record<DatabaseStatusTone, string> = {
  neutral: 'bg-black/[0.06] dark:bg-white/[0.1] text-[var(--text-secondary)] dark:text-[var(--text-primary)]',
  blue: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  green: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  red: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

export function DatabaseCard({ database, editable = false, onChange, onOpenPage }: DatabaseCardProps) {
  const [newRowText, setNewRowText] = useState('');

  const statuses = database.statuses.length > 0
    ? database.statuses
    : [
        { id: 'todo', label: 'To do', tone: 'neutral' as const },
        { id: 'doing', label: 'In progress', tone: 'blue' as const },
        { id: 'done', label: 'Done', tone: 'green' as const },
      ];

  const updateRow = (rowId: string, patch: Partial<DatabaseRow>) => {
    if (!editable || !onChange) return;
    onChange({
      ...database,
      rows: database.rows.map((r) =>
        r.id === rowId ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r
      ),
    });
  };

  const cycleStatus = (row: DatabaseRow) => {
    if (!editable || !onChange) return;
    const idx = statuses.findIndex((s) => s.id === row.statusId);
    const next = statuses[(idx + 1) % statuses.length];
    updateRow(row.id, { statusId: next.id, done: next.tone === 'green' || row.done });
  };

  const deleteRow = (rowId: string) => {
    if (!editable || !onChange) return;
    onChange({
      ...database,
      rows: database.rows.filter((r) => r.id !== rowId),
    });
  };

  const addRow = () => {
    if (!editable || !onChange) return;
    const text = newRowText.trim();
    if (!text) return;
    onChange({
      ...database,
      rows: [
        ...database.rows,
        {
          id: crypto.randomUUID().slice(0, 12),
          text,
          statusId: statuses[0].id,
          done: false,
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    setNewRowText('');
  };

  const doneCount = database.rows.filter((r) => r.done).length;

  return (
    <div className="w-full max-w-[600px] rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-[var(--bg-surface)] overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
          <div className="min-w-0">
            <div className="font-display text-[13.5px] font-semibold text-[var(--text-primary)] truncate">
              {database.title || 'Untitled table'}
            </div>
            {database.description && (
              <div className="text-[11.5px] text-[var(--text-secondary)] truncate">
                {database.description}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
            {doneCount}/{database.rows.length}
          </span>
          {onOpenPage && (
            <button
              type="button"
              onClick={onOpenPage}
              className="h-7 px-2 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1 transition-colors"
              title="Open in side peek"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Open</span>
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {database.rows.length === 0 ? (
          <div className="px-3.5 py-4 text-xs text-[var(--text-muted)] text-center">
            No rows yet.
          </div>
        ) : (
          database.rows.map((row) => {
            const status = statuses.find((s) => s.id === row.statusId) || statuses[0];
            return (
              <div
                key={row.id}
                className="px-3.5 py-2 flex items-center gap-2.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors group"
              >
                <input
                  type="checkbox"
                  checked={row.done}
                  disabled={!editable}
                  onChange={(e) => updateRow(row.id, { done: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)] cursor-pointer disabled:cursor-default shrink-0"
                />
                <span
                  className={`flex-1 min-w-0 text-[13px] truncate ${
                    row.done
                      ? 'line-through text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {row.text}
                </span>
                {row.date && (
                  <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                    {row.date}
                  </span>
                )}
                <button
                  type="button"
                  disabled={!editable}
                  onClick={() => cycleStatus(row)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 transition-opacity ${
                    TONE_CLASSES[status.tone] || TONE_CLASSES.neutral
                  } ${editable ? 'cursor-pointer hover:opacity-85' : 'cursor-default'}`}
                  title={editable ? 'Click to change status' : status.label}
                >
                  {status.label}
                </button>
                {editable && (
                  <button
                    type="button"
                    onClick={() => deleteRow(row.id)}
                    className="h-6 w-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all shrink-0"
                    aria-label="Delete row"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {editable && (
        <div className="px-3 py-2 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2 bg-black/[0.015] dark:bg-white/[0.02]">
          <input
            type="text"
            value={newRowText}
            onChange={(e) => setNewRowText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addRow();
              }
            }}
            placeholder="Add a row..."
            maxLength={140}
            className="flex-1 min-w-0 bg-transparent text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          <button
            type="button"
            onClick={addRow}
            disabled={!newRowText.trim()}
            className="h-6 px-2 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-40 hover:opacity-90 transition-opacity shrink-0"
          >
            <Plus className="h-3 w-3" />
            <span>Add</span>
          </button>
        </div>
      )}
    </div>
  );
}
