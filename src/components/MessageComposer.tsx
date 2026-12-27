import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import {
  ArrowUp,
  BarChart3,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  Clock,
  KeyRound,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  ShieldCheck,
  Smile,
  Trash2,
  Wrench,
} from 'lucide-react';
import { formatDuration } from '../lib/appwriteConfig';
import { EmojiPicker } from './EmojiPicker';

export type ComposerMode = 'default' | 'keep' | 'ephemeral';

interface MessageComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  placeholder?: string;
  uploading?: boolean;
  recording?: boolean;
  recordSeconds?: number;
  emojiOpen: boolean;
  onToggleEmoji: () => void;
  onCloseEmoji: () => void;
  onAttachFile: () => void;
  onStartRecording: () => void;
  onStopRecording: (cancel: boolean) => void;
  onOpenSnapCamera?: () => void;
  isBot?: boolean;
  isMcpBot?: boolean;
  isRss?: boolean;
  composerMode: ComposerMode;
  onComposerModeChange: (mode: ComposerMode) => void;
  deleteAfterViewing?: boolean;
  onOpenBotSettings?: () => void;
  onRefreshMcpTools?: () => void;
  onOpenPollModal?: () => void;
  onOpenScheduleModal?: (draftText: string) => void;
  scheduledCount?: number;
}

const MODE_LABELS: Record<ComposerMode, string> = {
  default: 'Default',
  keep: 'Keep',
  ephemeral: 'Ephemeral',
};

export function MessageComposer({
  draft,
  onDraftChange,
  onSubmit,
  onKeyDown,
  textareaRef,
  placeholder = 'Make changes, add new features, ask for anything',
  uploading = false,
  recording = false,
  recordSeconds = 0,
  emojiOpen,
  onToggleEmoji,
  onCloseEmoji,
  onAttachFile,
  onStartRecording,
  onStopRecording,
  onOpenSnapCamera,
  isBot = false,
  isMcpBot = false,
  isRss = false,
  composerMode,
  onComposerModeChange,
  deleteAfterViewing = true,
  onOpenBotSettings,
  onRefreshMcpTools,
  onOpenPollModal,
  onOpenScheduleModal,
  scheduledCount = 0,
}: MessageComposerProps) {
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const plusContainerRef = useRef<HTMLDivElement>(null);
  const modeContainerRef = useRef<HTMLDivElement>(null);

  const canSend = draft.trim().length > 0 && !uploading;

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!plusMenuOpen && !modeMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (plusMenuOpen && plusContainerRef.current && !plusContainerRef.current.contains(target)) {
        setPlusMenuOpen(false);
      }
      if (modeMenuOpen && modeContainerRef.current && !modeContainerRef.current.contains(target)) {
        setModeMenuOpen(false);
      }
    };
    const handleEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlusMenuOpen(false);
        setModeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [plusMenuOpen, modeMenuOpen]);

  const showIdleCaret = !isFocused && draft.length === 0 && !recording;

  return (
    <div className="relative px-3 sm:px-4 pt-1 pb-2.5 bg-transparent pointer-events-none shrink-0">
      {emojiOpen && (
        <div className="pointer-events-auto absolute bottom-full left-3 sm:left-4 mb-2 z-30">
          <EmojiPicker
            onSelect={(emoji) => {
              onDraftChange(draft + emoji);
              textareaRef.current?.focus();
            }}
            onClose={onCloseEmoji}
          />
        </div>
      )}

      <div className="pointer-events-auto w-full rounded-[24px] bg-white dark:bg-[var(--bg-surface)] border border-black/[0.1] dark:border-[var(--border-subtle)] focus-within:border-[#3B82F6]/60 dark:focus-within:border-[#4D4D4D] transition-colors px-3.5 pt-2.5 pb-2">
        {recording ? (
          <div className="flex items-center justify-between gap-3 py-0.5 min-h-[48px]">
            <button
              type="button"
              onClick={() => onStopRecording(true)}
              className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] dark:hover:bg-[#444444] flex items-center justify-center text-rose-500 transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
              title="Discard recording"
              aria-label="Discard recording"
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.85} />
            </button>

            <div className="flex items-center gap-2 text-[13px] font-mono tabular-nums text-[var(--text-primary)] dark:text-[var(--text-primary)]">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              <span>Recording {formatDuration(recordSeconds)}</span>
            </div>

            <button
              type="button"
              onClick={() => onStopRecording(false)}
              className="h-8 w-8 rounded-full bg-[#0D1117] hover:bg-[#242424] dark:bg-white dark:hover:bg-[var(--bg-elevated)] text-white dark:text-[var(--accent-primary-ink)] flex items-center justify-center transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
              title="Send voice message"
              aria-label="Send voice message"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.2} />
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {/* Top Section: Multi-line Text Area */}
            <div className="relative flex items-start min-h-[26px]">
              {showIdleCaret && (
                <span
                  aria-hidden="true"
                  className="composer-caret pointer-events-none absolute left-0 top-[2px] h-[16px] w-[1.5px] rounded-full bg-[#3B82F6]"
                />
              )}
              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={onKeyDown}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
                placeholder={placeholder}
                className="w-full min-h-[26px] max-h-[120px] resize-none bg-transparent pl-[4px] text-[14px] leading-[1.4] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#8E8E8E] caret-[#3B82F6] outline-none relay-scroll"
              />
            </div>

            {/* Bottom Toolbar */}
            <div className="flex items-center justify-between gap-2">
              {/* Left: Circular "+" button */}
              <div ref={plusContainerRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setModeMenuOpen(false);
                    onCloseEmoji();
                    setPlusMenuOpen((v) => !v);
                  }}
                  disabled={uploading}
                  className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-white flex items-center justify-center transition-colors active:scale-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0"
                  title="Add attachment or action"
                  aria-label="Add attachment or action"
                  aria-expanded={plusMenuOpen}
                  aria-haspopup="menu"
                >
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                  ) : (
                    <Plus
                      className={`h-4 w-4 transition-transform duration-150 ${
                        plusMenuOpen ? 'rotate-45' : ''
                      }`}
                      strokeWidth={2}
                    />
                  )}
                </button>

                {plusMenuOpen && (
                  <div
                    role="menu"
                    className="panel-enter absolute bottom-full left-0 mb-2.5 z-30 min-w-[208px] rounded-2xl bg-white dark:bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)] py-1.5 overflow-hidden"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        onAttachFile();
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                    >
                      <Paperclip className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                      <span>Attach file or photo</span>
                    </button>
                    {onOpenSnapCamera && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onOpenSnapCamera();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <Camera className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                        <span>Send Snap</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        onToggleEmoji();
                      }}
                      className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                    >
                      <Smile className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                      <span>Insert emoji</span>
                    </button>
                    {!isBot && !isRss && onOpenPollModal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onOpenPollModal();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <BarChart3 className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                        <span>Create poll</span>
                      </button>
                    )}
                    {!isBot && !isRss && onOpenScheduleModal && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onOpenScheduleModal(draft);
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-between gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <CalendarClock className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                          <span>Schedule message</span>
                        </span>
                        {scheduledCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent-primary)]/15 dark:bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] text-[10px] font-semibold tabular-nums flex items-center justify-center shrink-0">
                            {scheduledCount}
                          </span>
                        )}
                      </button>
                    )}
                    {isMcpBot && onRefreshMcpTools && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onRefreshMcpTools();
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-[13.5px] text-[var(--text-primary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                      >
                        <Wrench className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                        <span>Refresh MCP tools</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Right: Dropdown + Mic + Send */}
              <div className="flex items-center gap-2 shrink-0">
                <div ref={modeContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setModeMenuOpen((v) => !v);
                    }}
                    className="h-8 px-2 rounded-full text-[13px] font-medium text-[var(--text-secondary)] dark:text-[var(--text-primary)] hover:text-[var(--text-primary)] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
                    aria-expanded={modeMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Message mode"
                  >
                    <span>{MODE_LABELS[composerMode]}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[var(--text-muted)] dark:text-[var(--text-secondary)] transition-transform duration-150 ${
                        modeMenuOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.85}
                    />
                  </button>

                  {modeMenuOpen && (
                    <div
                      role="menu"
                      className="panel-enter absolute bottom-full right-0 mb-2.5 z-30 min-w-[216px] rounded-2xl bg-white dark:bg-[var(--bg-surface)] border border-black/[0.08] dark:border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)] py-1.5 overflow-hidden"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onComposerModeChange('default');
                          setModeMenuOpen(false);
                        }}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                            Default
                          </div>
                          <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-muted)] truncate">
                            {isBot
                              ? 'Standard bot reply'
                              : isRss
                              ? 'Standard message'
                              : deleteAfterViewing
                              ? 'Follows chat (ephemeral)'
                              : 'Follows chat (kept)'}
                          </div>
                        </div>
                        {composerMode === 'default' && (
                          <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                        )}
                      </button>

                      {!isBot && !isRss && (
                        <>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onComposerModeChange('keep');
                              setModeMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ShieldCheck className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                                  Keep
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-muted)] truncate">
                                  Save in chat history
                                </div>
                              </div>
                            </div>
                            {composerMode === 'keep' && (
                              <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                            )}
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              onComposerModeChange('ephemeral');
                              setModeMenuOpen(false);
                            }}
                            className="w-full px-3.5 py-2.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Clock className="h-4 w-4 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                                  Ephemeral
                                </div>
                                <div className="text-[11.5px] text-[var(--text-muted)] dark:text-[var(--text-muted)] truncate">
                                  Delete after viewing
                                </div>
                              </div>
                            </div>
                            {composerMode === 'ephemeral' && (
                              <Check className="h-4 w-4 text-[#3B82F6] shrink-0" strokeWidth={2.2} />
                            )}
                          </button>
                        </>
                      )}

                      {isBot && onOpenBotSettings && (
                        <>
                          <div className="my-1 border-t border-black/[0.06] dark:border-[var(--border-subtle)]" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setModeMenuOpen(false);
                              onOpenBotSettings();
                            }}
                            className="w-full px-3.5 py-2 text-left text-[13px] text-[var(--text-secondary)] dark:text-[var(--text-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-2.5 transition-colors whitespace-nowrap"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-[var(--text-secondary)] dark:text-[var(--text-secondary)] shrink-0" strokeWidth={1.8} />
                            <span>Configure model &amp; key</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Circular Microphone Button */}
                <button
                  type="button"
                  onClick={onStartRecording}
                  disabled={uploading}
                  className="h-8 w-8 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-white flex items-center justify-center transition-colors active:scale-95 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0"
                  title="Record voice message"
                  aria-label="Record voice message"
                >
                  <Mic className="h-4 w-4" strokeWidth={1.85} />
                </button>

                {/* Circular Send Button (Upward Arrow) */}
                <button
                  type="button"
                  onClick={onSubmit}
                  disabled={!canSend}
                  className={`h-8 w-8 rounded-full flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60 shrink-0 ${
                    canSend
                      ? 'bg-[#0D1117] hover:bg-[#242424] dark:bg-white dark:hover:bg-[var(--bg-elevated)] text-white dark:text-[var(--accent-primary-ink)] cursor-pointer active:scale-95'
                      : 'bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[#9A9A9A] dark:text-[var(--text-muted)] cursor-not-allowed'
                  }`}
                  title="Send message"
                  aria-label="Send message"
                >
                  <ArrowUp className="h-4 w-4" strokeWidth={2.1} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
