import React, { useState } from 'react';
import { Check, ChevronRight, Copy, Info } from 'lucide-react';

interface NotionBlockRendererProps {
  text: string;
  onToggleChecklist?: (lineIndex: number, checked: boolean) => void;
  disabled?: boolean;
}

/**
 * Safely renders lightweight inline Markdown (**bold**, *italic*, `code`) as React nodes
 * without raw HTML injection.
 */
function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx++}`} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${partIdx++}`}
          className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono text-[12.5px] text-[var(--text-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${partIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [line];
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="my-1.5 rounded-xl bg-black/35 border border-[var(--border-subtle)] overflow-hidden">
      <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors"
          aria-label="Copy code"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="px-3.5 py-2.5 overflow-x-auto relay-scroll text-[12.5px] leading-relaxed font-mono text-[var(--text-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function ToggleBlock({
  title,
  bodyLines,
  onToggleChecklist,
  disabled,
  baseKey,
}: {
  title: string;
  bodyLines: { line: string; originalIndex: number }[];
  onToggleChecklist?: (lineIndex: number, checked: boolean) => void;
  disabled?: boolean;
  baseKey: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="my-0.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-start gap-1.5 py-0.5 text-left rounded-md hover:bg-[var(--bg-elevated)]/60 transition-colors px-1 -mx-1"
      >
        <ChevronRight
          className={`mt-[4px] h-4 w-4 text-[var(--text-secondary)] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        />
        <span className="flex-1 min-w-0 font-medium text-[var(--text-primary)] break-words">
          {renderInline(title, `${baseKey}-t`)}
        </span>
      </button>
      {open && (
        <div className="pl-6 pt-0.5 pb-1 space-y-1 text-[14px] text-[var(--text-secondary)]">
          {bodyLines.length === 0 ? (
            <p className="italic text-[12.5px] text-[var(--text-muted)]">Empty toggle</p>
          ) : (
            bodyLines.map(({ line, originalIndex }) => {
              const checkMatch = /^(\s*)[-*]\s+\[([ xX])\]\s*(.*)$/.exec(line);
              if (checkMatch) {
                const checked = checkMatch[2].toLowerCase() === 'x';
                return (
                  <div key={`${baseKey}-tc-${originalIndex}`} className="flex items-start gap-2.5 py-0.5">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      disabled={disabled || !onToggleChecklist}
                      onClick={() => onToggleChecklist?.(originalIndex, !checked)}
                      className={`mt-[3px] h-4 w-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                          : 'border-[var(--border-subtle)] bg-transparent hover:border-[var(--accent-primary)]'
                      }`}
                      aria-label={checked ? 'Mark incomplete' : 'Mark complete'}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2.6} />}
                    </button>
                    <span
                      className={`flex-1 min-w-0 break-words ${
                        checked ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {renderInline(checkMatch[3], `${baseKey}-tc-${originalIndex}`)}
                    </span>
                  </div>
                );
              }
              return (
                <p key={`${baseKey}-tb-${originalIndex}`} className="break-words text-[var(--text-primary)]/90">
                  {renderInline(line.trim(), `${baseKey}-tb-${originalIndex}`)}
                </p>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function NotionBlockRenderer({
  text,
  onToggleChecklist,
  disabled = false,
}: NotionBlockRendererProps) {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const trimmed = line.trim();

    if (!trimmed) {
      elements.push(<div key={`sp-${idx}`} className="h-2" aria-hidden="true" />);
      continue;
    }

    // Fenced code block: ```lang ... ```
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      idx += 1;
      while (idx < lines.length && !lines[idx].trim().startsWith('```')) {
        codeLines.push(lines[idx]);
        idx += 1;
      }
      elements.push(<CodeBlock key={`code-${idx}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Collapsible Toggle block: > Title followed by indented lines
    if (line.startsWith('> ')) {
      const title = line.slice(2);
      const bodyLines: { line: string; originalIndex: number }[] = [];
      const toggleIdx = idx;
      while (
        idx + 1 < lines.length &&
        (lines[idx + 1].startsWith('  ') || lines[idx + 1].startsWith('\t'))
      ) {
        idx += 1;
        bodyLines.push({ line: lines[idx], originalIndex: idx });
      }
      elements.push(
        <ToggleBlock
          key={`tog-${toggleIdx}`}
          baseKey={`tog-${toggleIdx}`}
          title={title}
          bodyLines={bodyLines}
          onToggleChecklist={onToggleChecklist}
          disabled={disabled}
        />
      );
      continue;
    }

    // Callout block: ! Highlighted note (flat hairline surface, no thick left bar)
    if (line.startsWith('! ')) {
      elements.push(
        <div
          key={`call-${idx}`}
          className="my-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-start gap-2.5"
        >
          <Info className="mt-[2px] h-4 w-4 text-[var(--accent-primary)] shrink-0" />
          <div className="flex-1 min-w-0 text-[13.5px] leading-[1.55] text-[var(--text-primary)] break-words">
            {renderInline(line.slice(2), `call-${idx}`)}
          </div>
        </div>
      );
      continue;
    }

    // H1
    if (line.startsWith('# ')) {
      elements.push(
        <h1
          key={`h1-${idx}`}
          className="font-display text-[22px] font-semibold tracking-tight leading-[1.28] pt-1 pb-0.5 text-[var(--text-primary)]"
        >
          {renderInline(line.slice(2), `h1-${idx}`)}
        </h1>
      );
      continue;
    }

    // H2
    if (line.startsWith('## ')) {
      elements.push(
        <h2
          key={`h2-${idx}`}
          className="font-display text-[18px] font-semibold tracking-tight leading-[1.32] pt-1 text-[var(--text-primary)]"
        >
          {renderInline(line.slice(3), `h2-${idx}`)}
        </h2>
      );
      continue;
    }

    // H3
    if (line.startsWith('### ')) {
      elements.push(
        <h3
          key={`h3-${idx}`}
          className="font-display text-[15.5px] font-semibold leading-[1.38] pt-0.5 text-[var(--text-primary)]"
        >
          {renderInline(line.slice(4), `h3-${idx}`)}
        </h3>
      );
      continue;
    }

    // Checklist item: - [ ] or - [x] / - [X]
    const checkMatch = /^(\s*)[-*]\s+\[([ xX])\]\s*(.*)$/.exec(line);
    if (checkMatch) {
      const checked = checkMatch[2].toLowerCase() === 'x';
      const content = checkMatch[3];
      const lineIndex = idx;
      elements.push(
        <div key={`chk-${lineIndex}`} className="flex items-start gap-2.5 py-0.5">
          <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            disabled={disabled || !onToggleChecklist}
            onClick={() => onToggleChecklist?.(lineIndex, !checked)}
            className={`mt-[3px] h-4 w-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
              checked
                ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                : 'border-[var(--border-subtle)] bg-transparent hover:border-[var(--accent-primary)]'
            } ${!onToggleChecklist || disabled ? 'cursor-default' : 'cursor-pointer'}`}
            aria-label={checked ? 'Mark incomplete' : 'Mark complete'}
          >
            {checked && <Check className="h-3 w-3" strokeWidth={2.6} />}
          </button>
          <span
            className={`flex-1 min-w-0 break-words ${
              checked ? 'line-through text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
            }`}
          >
            {renderInline(content, `chk-${lineIndex}`)}
          </span>
        </div>
      );
      continue;
    }

    // Bullet list
    const bulletMatch = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (bulletMatch) {
      const indentLevel = Math.min(2, Math.floor(bulletMatch[1].length / 2));
      elements.push(
        <div
          key={`ul-${idx}`}
          className="flex items-start gap-2.5"
          style={{ paddingLeft: indentLevel * 18 }}
        >
          <span
            aria-hidden="true"
            className="mt-[10px] h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)] shrink-0"
          />
          <span className="flex-1 min-w-0 break-words">
            {renderInline(bulletMatch[2], `ul-${idx}`)}
          </span>
        </div>
      );
      continue;
    }

    // Numbered list
    const numMatch = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
    if (numMatch) {
      const indentLevel = Math.min(2, Math.floor(numMatch[1].length / 2));
      elements.push(
        <div
          key={`ol-${idx}`}
          className="flex items-start gap-2"
          style={{ paddingLeft: indentLevel * 18 }}
        >
          <span className="font-mono text-[13px] tabular-nums text-[var(--text-secondary)] min-w-[18px] pt-[1px] shrink-0">
            {numMatch[2]}.
          </span>
          <span className="flex-1 min-w-0 break-words">
            {renderInline(numMatch[3], `ol-${idx}`)}
          </span>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      elements.push(
        <hr key={`hr-${idx}`} className="my-2 border-0 border-t border-[var(--border-subtle)]" />
      );
      continue;
    }

    // Regular paragraph
    elements.push(
      <p key={`p-${idx}`} className="break-words whitespace-pre-wrap">
        {renderInline(line, `p-${idx}`)}
      </p>
    );
  }

  return (
    <div className="space-y-1 text-left w-full text-[14.5px] leading-[1.6] text-[var(--text-primary)]">
      {elements}
    </div>
  );
}

/**
 * Toggles a checklist line between "- [ ]" and "- [x]" without disturbing any other lines.
 */
export function toggleChecklistLine(text: string, lineIndex: number, checked: boolean): string {
  const lines = text.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return text;
  const line = lines[lineIndex];
  const updated = line.replace(
    /^(\s*[-*]\s+)\[([ xX])\]/,
    `$1[${checked ? 'x' : ' '}]`
  );
  if (updated === line) return text;
  lines[lineIndex] = updated;
  return lines.join('\n');
}
