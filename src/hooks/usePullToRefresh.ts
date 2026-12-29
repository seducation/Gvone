import { useRef, useState, type RefObject, type TouchEvent } from 'react';
import { triggerHaptic } from '../lib/notifications';

interface UsePullToRefreshOptions {
  scrollRef: RefObject<HTMLElement | null>;
  onRefresh?: () => Promise<void> | void;
  disabled?: boolean;
  threshold?: number;
  maxPull?: number;
}

export function usePullToRefresh({
  scrollRef,
  onRefresh,
  disabled = false,
  threshold = 68,
  maxPull = 112,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const crossedThresholdRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);

  const reset = () => {
    startRef.current = null;
    crossedThresholdRef.current = false;
    pullDistanceRef.current = 0;
    setPullDistance(0);
  };

  const handleTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (disabled || !onRefresh || refreshingRef.current || e.touches.length !== 1) {
      startRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
      startRef.current = null;
      return;
    }
    const el = scrollRef.current;
    if (!el || el.scrollTop > 2) {
      startRef.current = null;
      return;
    }
    const touch = e.touches[0];
    startRef.current = { x: touch.clientX, y: touch.clientY, active: false };
    crossedThresholdRef.current = false;
  };

  const handleTouchMove = (e: TouchEvent<HTMLElement>) => {
    const start = startRef.current;
    if (!start || disabled || !onRefresh || refreshingRef.current || e.touches.length !== 1) {
      return;
    }
    const el = scrollRef.current;
    if (!el || el.scrollTop > 2) {
      reset();
      return;
    }

    const touch = e.touches[0];
    const dy = touch.clientY - start.y;
    const dx = touch.clientX - start.x;

    if (!start.active) {
      if (dy < 8) return;
      if (Math.abs(dx) > dy * 0.75) {
        startRef.current = null;
        return;
      }
      start.active = true;
    }

    if (dy <= 0) {
      pullDistanceRef.current = 0;
      setPullDistance(0);
      return;
    }

    // Smooth elastic resistance curve (feels native on Android)
    const damped = Math.min(maxPull, Math.round(dy * 0.52));
    pullDistanceRef.current = damped;
    setPullDistance(damped);

    if (damped >= threshold && !crossedThresholdRef.current) {
      crossedThresholdRef.current = true;
      triggerHaptic('light');
    } else if (damped < threshold && crossedThresholdRef.current) {
      crossedThresholdRef.current = false;
    }
  };

  const handleTouchEnd = () => {
    const start = startRef.current;
    startRef.current = null;
    if (!start?.active || !onRefresh || refreshingRef.current) {
      reset();
      return;
    }

    const releasedAt = pullDistanceRef.current;
    if (releasedAt >= threshold) {
      refreshingRef.current = true;
      setRefreshing(true);
      setPullDistance(threshold * 0.75);
      Promise.resolve(onRefresh())
        .catch(() => {})
        .finally(() => {
          setTimeout(() => {
            refreshingRef.current = false;
            setRefreshing(false);
            pullDistanceRef.current = 0;
            crossedThresholdRef.current = false;
            setPullDistance(0);
          }, 260);
        });
    } else {
      reset();
    }
  };

  return {
    pullDistance,
    refreshing,
    threshold,
    touchHandlers: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: reset,
    },
  };
}
