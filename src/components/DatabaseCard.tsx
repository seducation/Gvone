import { useState } from 'react';
import {
  Check,
  Columns3,
  Download,
  Maximize2,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import type { DatabaseMeta, DatabaseRow, DatabaseStatusTone } from '../types/chat';

interface DatabaseCardProps {
  database: DatabaseMeta;
  editable?: boolean;
  wide?: boolean;
  onChange?: (next: DatabaseMeta) => void;
  onOpenPage?: () => void;
}

type DatabaseView = 'table' | 'board';
type DatabaseFilter = 'all' | 'open' | 'done';

const TONE_CLASSES: Record<DatabaseStatusTone, string> = {
  neutral: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  blue: 'bg-sky-500/15 text-sky-400 border-sky-500/25',
  green: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25',
  red: 'bg-rose-500/15 text-rose-400 border-rose-500/25',
};

function csvEscape(val: string): string {
  const safe = val.replace(/"/g, '""');
  return `"${safe}"`;
}

export function DatabaseCard({
  database,
  editable = true,
  wide = false,
  onChange,
  onOpenPage,
}: DatabaseCardProps) {
  const [view, setView] = useState<DatabaseView>('table');
  const [filter, setFilter] = useState<DatabaseFilter>('all');
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  const statuses =
    database.statuses && database.statuses.length > 0
      ? database.statuses
      : [
          { id: 'not-started', label: 'Not started', tone: 'neutral' as const },
          { id: 'in-progress', label: 'In progress', tone: 'blue' as const },
          { id: 'done', label: 'Done', tone: 'green' as const },
          { id: 'blocked', label: 'Blocked', tone: 'red' as const },
        ];

  const totalCount = database.rows.length;
  const completedCount = database.rows.filter((r) => r.done).length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const visibleRows = database.rows.filter((row) => {
    if (filter === 'open') return !row.done;
    if (filter === 'done') return row.done;
    return true;
  });

  const commitDatabase = (nextRows: DatabaseRow[]) => {
    if (!onChange || !editable) return;
    onChange({
      ...database,
      statuses,
      rows: nextRows,
    });
  };

  const handleToggleDone = (row: DatabaseRow) => {
    const nextDone = !row.done;
    const doneStatus = statuses.find((s) => s.tone === 'green' || s.id === 'done');
    const defaultStatus = statuses.find((s) => s.tone === 'neutral') || statuses[0];
    const nextRows = database.rows.map((r) =>
      r.id === row.id
        ? {
            ...r,
            done: nextDone,
            statusId:
              nextDone && doneStatus
                ? doneStatus.id
                : !nextDone && row.statusId === doneStatus?.id && defaultStatus
                ? defaultStatus.id
                : r.statusId,
          }
        : r
    );
    commitDatabase(nextRows);
  };

  const handleStatusChange = (rowId: string, statusId: string) => {
    const chosen = statuses.find((s) => s.id === statusId);
    const nextRows = database.rows.map((r) =>
      r.id === rowId
        ? {
            ...r,
            statusId,
            done:
              chosen?.tone === 'green'
                ? true
                : r.done && statuses.find((s) => s.id === r.statusId)?.tone === 'green'
                ? false
                : r.done,
          }
        : r
    );
    commitDatabase(nextRows);
  };

  const handleDateChange = (rowId: string, date: string) => {
    const nextRows = database.rows.map((r) =>
      r.id === rowId ? { ...r, date: date || undefined } : r
    );
    commitDatabase(nextRows);
  };

  const handleStartEditText = (row: DatabaseRow) => {
    if (!editable || !onChange) return;
    setEditingRowId(row.id);
    setEditingText(row.text);
  };

  const handleCommitEditText = (rowId: string) => {
    const clean = editingText.trim().slice(0, 240);
    setEditingRowId(null);
    const existing = database.rows.find((r) => r.id === rowId);
    if (!existing || clean === existing.text) return;
    const nextRows = database.rows.map((r) =>
      r.id === rowId ? { ...r, text: clean || existing.text } : r
    );
    commitDatabase(nextRows);
  };

  const handleAddRow = (statusId?: string) => {
    if (database.rows.length >= 60) return;
    const targetStatusId = statusId || statuses[0]?.id || 'not-started';
    const targetStatus = statuses.find((s) => s.id === targetStatusId);
    const newId = crypto.randomUUID().slice(0, 10);
    const nextRows: DatabaseRow[] = [
      ...database.rows,
      {
        id: newId,
        text: 'New item',
        statusId: targetStatusId,
        done: targetStatus?.tone === 'green',
      },
    ];
    commitDatabase(nextRows);
    setEditingRowId(newId);
    setEditingText('New item');
  };

  const handleDeleteRow = (rowId: string) => {
    commitDatabase(database.rows.filter((r) => r.id !== rowId));
  };

  const handleExportCsv = () => {
    const header = ['Done', 'Item', 'Status', 'Date'].join(',');
    const lines = database.rows.map((row) => {
      const stLabel = statuses.find((s) => s.id === row.statusId)?.label || row.statusId;
      return [
        row.done ? 'Yes' : 'No',
        csvEscape(row.text),
        csvEscape(stLabel),
        csvEscape(row.date || ''),
      ].join(',');
    });
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(database.title || 'database').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`w-full rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden ${
        wide ? 'max-w-none' : 'max-w-[760px]'
      }`}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
              <Table2 className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.85} />
              <span className="truncate">{database.title}</span>
            </div>
            {database.description && (
              <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                {database.description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap pr-1">
              {completedCount}/{totalCount} done
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
              title="Export CSV"
              aria-label="Export CSV"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            {onOpenPage && (
              <button
                type="button"
                onClick={onOpenPage}
                className="h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap"
                title="Open as page"
              >
                <Maximize2 className="h-3 w-3" />
                <span className="hidden sm:inline">Open</span>
              </button>
            )}
          </div>
        </div>

        {/* Slim Completion Progress Bar */}
        {totalCount > 0 && (
          <div className="h-1 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden" aria-hidden="true">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* View Toggle (Table | Board) + Filters (All | Open | Done) */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-elevated)]">
            <button
              type="button"
              onClick={() => setView('table')}
              className={`h-6 px-2 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                view === 'table'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Table2 className="h-3 w-3" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setView('board')}
              className={`h-6 px-2 rounded-md text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                view === 'board'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Columns3 className="h-3 w-3" />
              Board
            </button>
          </div>

          <div className="inline-flex items-center gap-0.5">
            {(['all', 'open', 'done'] as DatabaseFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`h-6 px-2 rounded-md text-[11.5px] font-medium capitalize transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* View Body */}
      {view === 'table' ? (
        <div className="overflow-x-auto relay-scroll">
          <table className="w-full min-w-[460px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[11.5px] font-medium text-[var(--text-secondary)]">
                <th className="w-10 px-3 py-2 text-center">Done</th>
                <th className="px-2.5 py-2">Item</th>
                <th className="w-32 px-2.5 py-2">Status</th>
                <th className="w-32 px-2.5 py-2">Date</th>
                {editable && onChange && <th className="w-9 px-2 py-2" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={editable && onChange ? 5 : 4}
                    className="px-3.5 py-5 text-center text-[12.5px] text-[var(--text-secondary)]"
                  >
                    {totalCount === 0
                      ? 'No entries yet. Add the first row below.'
                      : 'No rows match this filter.'}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const status = statuses.find((s) => s.id === row.statusId) || statuses[0];
                  const toneClass = TONE_CLASSES[status?.tone || 'neutral'];
                  const isEditing = editingRowId === row.id;

                  return (
                    <tr
                      key={row.id}
                      className="h-[40px] border-b last:border-b-0 border-[var(--border-subtle)] hover:bg-white/[0.025] transition-colors"
                    >
                      <td className="px-3 py-1.5 text-center align-middle">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={row.done}
                          disabled={!editable || !onChange}
                          onClick={() => handleToggleDone(row)}
                          aria-label={row.done ? `Mark ${row.text} incomplete` : `Mark ${row.text} complete`}
                          className={`mx-auto h-4 w-4 rounded-[4px] border flex items-center justify-center transition-colors ${
                            row.done
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
                          }`}
                        >
                          {row.done && <Check className="h-3 w-3" strokeWidth={2.6} />}
                        </button>
                      </td>

                      <td className="px-2.5 py-1.5 align-middle">
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            maxLength={240}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            onBlur={() => handleCommitEditText(row.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleCommitEditText(row.id);
                              } else if (e.key === 'Escape') {
                                setEditingRowId(null);
                              }
                            }}
                            className="w-full px-2 py-1 rounded-md bg-[var(--bg-elevated)] border border-[var(--accent-primary)] text-[13px] text-[var(--text-primary)] outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEditText(row)}
                            disabled={!editable || !onChange}
                            className={`w-full text-left text-[13px] truncate block ${
                              row.done
                                ? 'line-through text-[var(--text-secondary)]'
                                : 'text-[var(--text-primary)]'
                            } ${editable && onChange ? 'hover:text-[var(--accent-primary)] cursor-text' : 'cursor-default'}`}
                            title={row.text}
                          >
                            {row.text}
                          </button>
                        )}
                      </td>

                      <td className="px-2.5 py-1.5 align-middle">
                        <select
                          value={status?.id || ''}
                          disabled={!editable || !onChange}
                          onChange={(e) => handleStatusChange(row.id, e.target.value)}
                          aria-label={`Status for ${row.text}`}
                          className={`w-full h-7 px-2 rounded-md border text-[11.5px] font-medium outline-none cursor-pointer ${toneClass}`}
                        >
                          {statuses.map((st) => (
                            <option key={st.id} value={st.id} className="bg-[#161618] text-[#f5f5f7]">
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-2.5 py-1.5 align-middle">
                        <input
                          type="date"
                          value={row.date || ''}
                          disabled={!editable || !onChange}
                          onChange={(e) => handleDateChange(row.id, e.target.value)}
                          aria-label={`Date for ${row.text}`}
                          className="w-full h-7 px-1.5 rounded-md bg-transparent hover:bg-[var(--bg-elevated)] text-[11.5px] font-mono tabular-nums text-[var(--text-secondary)] outline-none focus:bg-[var(--bg-elevated)] focus:text-[var(--text-primary)]"
                        />
                      </td>

                      {editable && onChange && (
                        <td className="px-1.5 py-1.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row.id)}
                            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                            aria-label={`Delete ${row.text}`}
                            title="Delete row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Kanban Board View */
        <div className="p-3 overflow-x-auto relay-scroll">
          <div className="grid grid-flow-col auto-cols-[minmax(190px,1fr)] gap-2.5">
            {statuses.map((st) => {
              const colRows = visibleRows.filter((r) => r.statusId === st.id);
              const toneClass = TONE_CLASSES[st.tone || 'neutral'];
              return (
                <div
                  key={st.id}
                  className="rounded-lg bg-[var(--bg-elevated)]/50 border border-[var(--border-subtle)] p-2 flex flex-col gap-2 min-h-[120px]"
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium truncate ${toneClass}`}>
                      {st.label}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                      {colRows.length}
                    </span>
                  </div>

                  <div className="space-y-1.5 flex-1">
                    {colRows.map((row) => (
                      <div
                        key={row.id}
                        className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2 space-y-1.5"
                      >
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={row.done}
                            disabled={!editable || !onChange}
                            onClick={() => handleToggleDone(row)}
                            className={`mt-0.5 h-3.5 w-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                              row.done
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
                            }`}
                            aria-label={row.done ? 'Mark incomplete' : 'Mark complete'}
                          >
                            {row.done && <Check className="h-2.5 w-2.5" strokeWidth={2.8} />}
                          </button>
                          {editingRowId === row.id ? (
                            <input
                              type="text"
                              autoFocus
                              maxLength={240}
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              onBlur={() => handleCommitEditText(row.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleCommitEditText(row.id);
                                } else if (e.key === 'Escape') {
                                  setEditingRowId(null);
                                }
                              }}
                              className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--accent-primary)] text-[12px] text-[var(--text-primary)] outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartEditText(row)}
                              className={`flex-1 min-w-0 text-left text-[12.5px] leading-snug break-words ${
                                row.done ? 'line-through text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {row.text}
                            </button>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10.5px] text-[var(--text-muted)]">
                          <span className="font-mono tabular-nums">{row.date || ''}</span>
                          {editable && onChange && (
                            <div className="flex items-center gap-1">
                              <select
                                value={row.statusId}
                                onChange={(e) => handleStatusChange(row.id, e.target.value)}
                                aria-label={`Move ${row.text} to status`}
                                className="h-5 px-1 rounded bg-[var(--bg-elevated)] text-[10.5px] text-[var(--text-secondary)] outline-none cursor-pointer"
                              >
                                {statuses.map((opt) => (
                                  <option key={opt.id} value={opt.id} className="bg-[#161618] text-[#f5f5f7]">
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row.id)}
                                className="h-5 w-5 rounded flex items-center justify-center hover:text-rose-500"
                                aria-label={`Delete ${row.text}`}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {editable && onChange && database.rows.length < 60 && (
                    <button
                      type="button"
                      onClick={() => handleAddRow(st.id)}
                      className="h-6 px-1.5 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] inline-flex items-center gap-1 transition-colors"
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Add Row */}
      {editable && onChange && database.rows.length < 60 && view === 'table' && (
        <div className="px-2.5 py-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleAddRow()}
            className="h-7 px-2 rounded-md text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add row</span>
          </button>
          <span className="text-[11px] text-[var(--text-muted)] pr-1 whitespace-nowrap">
            Shared · Anyone can edit
          </span>
        </div>
      )}
    </div>
  );
}
