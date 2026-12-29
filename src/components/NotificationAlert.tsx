import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { Bell, MessageSquare, PhoneMissed, PhoneOutgoing, Video, X } from 'lucide-react';
import type { CallType } from '../types/chat';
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
  isMissedCall?: boolean;
  callType?: CallType;
  createdAt: number;
}

interface NotificationAlertStackProps {
  alerts: MessageAlertItem[];
  onOpenAlert: (alert: MessageAlertItem) => void;
  onCallBack?: (alert: MessageAlertItem) => void;
  onDismiss: (id: string) => void;
}

const AUTO_DISMISS_MS = 4800;
const MISSED_CALL_DISMISS_MS = 9500;

function AlertToastCard({
  alert,
  onOpen,
  onCallBack,
  onDismiss,
}: {
  alert: MessageAlertItem;
  onOpen: () => void;
  onCallBack?: () => void;
  onDismiss: () => void;
}) {
  const dismissMs = alert.isMissedCall ? MISSED_CALL_DISMISS_MS : AUTO_DISMISS_MS;
  const pausedRef = useRef(false);
  const remainingRef = useRef(dismissMs);
  const startRef = useRef(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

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

  const pauseTimer = () => {
    if (pausedRef.current) return;
    pausedRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const elapsed = Date.now() - startRef.current;
    remainingRef.current = Math.max(1000, remainingRef.current - elapsed);
  };

  const resumeTimer = () => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    startRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss();
    }, remainingRef.current);
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    pauseTimer();
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    setDragging(true);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    // Allow swiping left/right or upward (like Android heads-up shade)
    setDragOffset({ x: dx, y: Math.min(0, dy) });
  };

  const handleTouchEnd = () => {
    const { x, y } = dragOffset;
    touchStartRef.current = null;
    setDragging(false);
    if (Math.abs(x) > 84 || y < -42) {
      onDismiss();
      return;
    }
    setDragOffset({ x: 0, y: 0 });
    resumeTimer();
  };

  const dismissOpacity = Math.max(
    0.25,
    1 - Math.max(Math.abs(dragOffset.x) / 220, Math.abs(dragOffset.y) / 96)
  );

  return (
    <div
      role="status"
      aria-live={alert.isMissedCall ? 'assertive' : 'polite'}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      style={{
        transform:
          dragOffset.x !== 0 || dragOffset.y !== 0
            ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`
            : undefined,
        opacity: dragOffset.x !== 0 || dragOffset.y !== 0 ? dismissOpacity : undefined,
        transition: dragging ? 'none' : 'transform 180ms ease, opacity 180ms ease',
      }}
      className={`alert-enter pointer-events-auto touch-pan-x relative overflow-hidden rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-xl border shadow-[0_12px_32px_rgba(0,0,0,0.28)] ${
        alert.isMissedCall ? 'border-rose-500/40' : 'border-[var(--border-subtle)]'
      }`}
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
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2 border-[var(--bg-surface)] flex items-center justify-center ${
                  alert.isMissedCall
                    ? 'bg-rose-600 text-white'
                    : 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]'
                }`}
              >
                {alert.isMissedCall ? (
                  <PhoneMissed className="h-2.5 w-2.5" strokeWidth={2.5} />
                ) : (
                  <MessageSquare className="h-2.5 w-2.5" strokeWidth={2.5} />
                )}
              </span>
            </div>
          )}

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[13px] font-semibold truncate transition-colors ${
                  alert.isMissedCall
                    ? 'text-rose-500 dark:text-rose-400'
                    : 'text-[var(--text-primary)] group-hover:text-[var(--accent-primary)]'
                }`}
              >
                {alert.title}
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">now</span>
            </div>
            <p className="text-[12.5px] text-[var(--text-secondary)] line-clamp-2 leading-snug mt-0.5">
              {alert.isGroup && alert.senderName && !alert.isMissedCall ? (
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

      {alert.isMissedCall && onCallBack && (
        <div className="px-3 pb-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCallBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors active:scale-95"
          >
            {alert.callType === 'video' ? (
              <Video className="h-3.5 w-3.5" />
            ) : (
              <PhoneOutgoing className="h-3.5 w-3.5" />
            )}
            <span>Call back</span>
          </button>
        </div>
      )}

      <div className="h-[2px] w-full bg-transparent">
        <div
          className={`alert-progress h-full ${
            alert.isMissedCall ? 'bg-rose-500/75' : 'bg-[var(--accent-primary)]/70'
          }`}
          style={{ animationDuration: `${dismissMs}ms` }}
        />
      </div>
    </div>
  );
}

export function NotificationAlertStack({
  alerts,
  onOpenAlert,
  onCallBack,
  onDismiss,
}: NotificationAlertStackProps) {
  if (alerts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-3 right-3 sm:left-auto sm:right-4 sm:top-4 sm:w-[348px] z-[120] flex flex-col gap-2"
      aria-label="Notifications"
    >
      {alerts.map((alert) => (
        <AlertToastCard
          key={alert.id}
          alert={alert}
          onOpen={() => onOpenAlert(alert)}
          onCallBack={onCallBack ? () => onCallBack(alert) : undefined}
          onDismiss={() => onDismiss(alert.id)}
        />
      ))}
    </div>
  );
}
