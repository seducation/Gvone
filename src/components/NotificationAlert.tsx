import { useEffect, useRef } from 'react';
import { Bell, MessageSquare, X } from 'lucide-react';
import { Avatar } from './Avatar';

export interface MessageAlertItem {
  id: string;
  conversationId: string;
  messageId?: string;
  title: string;
  senderName?: string;
  senderSeed: string;
  avatarUrl?: string;
  body: string;
  isGroup?: boolean;
  isTest?: boolean;
  createdAt: number;
}

interface NotificationAlertStackProps {
  alerts: MessageAlertItem[];
  onOpenAlert: (alert: MessageAlertItem) => void;
  onDismiss: (id: string) => void;
}

const AUTO_DISMISS_MS = 4800;

function AlertToastCard({
  alert,
  onOpen,
  onDismiss,
}: {
  alert: MessageAlertItem;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const pausedRef = useRef(false);
  const remainingRef = useRef(AUTO_DISMISS_MS);
  const startRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const startTimer = () => {
      startRef.current = Date.now();
      timerRef.current = setTimeout(() => {
        onDismiss();
      }, remainingRef.current);
    };
    startTimer();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [onDismiss]);

  const handleMouseEnter = () => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const elapsed = Date.now() - startRef.current;
    remainingRef.current = Math.max(1000, remainingRef.current - elapsed);
  };

  const handleMouseLeave = () => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    startRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss();
    }, remainingRef.current);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="alert-enter pointer-events-auto relative overflow-hidden rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-xl border border-[var(--border-subtle)] shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
    >
      <div className="flex items-start gap-3 p-3">
        <button
          type="button"
          onClick={onOpen}
          className="flex-1 min-w-0 flex items-start gap-3 text-left group"
        >
          {alert.isTest ? (
            <div className="h-9 w-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="h-4 w-4" strokeWidth={2} />
            </div>
          ) : (
            <div className="relative shrink-0 mt-0.5">
              <Avatar
                name={alert.senderName || alert.title}
                seed={alert.senderSeed}
                src={alert.avatarUrl}
                size="sm"
              />
              <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] border-2 border-[var(--bg-surface)] flex items-center justify-center">
                <MessageSquare className="h-2.5 w-2.5" strokeWidth={2.5} />
              </span>
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-primary)] transition-colors">
                {alert.title}
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">now</span>
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2 leading-snug mt-0.5">
              {alert.isGroup && alert.senderName ? (
                <>
                  <span className="font-medium text-[var(--text-primary)]">{alert.senderName}: </span>
                  {alert.body}
                </>
              ) : (
                alert.body
              )}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          className="h-6 w-6 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-[2px] w-full bg-transparent">
        <div
          className="alert-progress h-full bg-[var(--accent-primary)]/70"
          style={{ animationDuration: `${AUTO_DISMISS_MS}ms` }}
        />
      </div>
    </div>
  );
}

export function NotificationAlertStack({
  alerts,
  onOpenAlert,
  onDismiss,
}: NotificationAlertStackProps) {
  if (alerts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-3 right-3 sm:left-auto sm:right-4 sm:top-4 sm:w-[348px] z-[120] flex flex-col gap-2"
      aria-label="Message notifications"
    >
      {alerts.map((alert) => (
        <AlertToastCard
          key={alert.id}
          alert={alert}
          onOpen={() => onOpenAlert(alert)}
          onDismiss={() => onDismiss(alert.id)}
        />
      ))}
    </div>
  );
}
