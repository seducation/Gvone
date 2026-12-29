import { RefreshCw } from 'lucide-react';

interface PullToRefreshIndicatorProps {
  pullDistance: number;
  refreshing: boolean;
  threshold?: number;
}

export function PullToRefreshIndicator({
  pullDistance,
  refreshing,
  threshold = 68,
}: PullToRefreshIndicatorProps) {
  const visible = refreshing || pullDistance > 6;
  const progress = Math.min(1, pullDistance / threshold);
  const translateY = refreshing ? 14 : Math.max(-44, pullDistance * 0.65 - 38);
  const rotation = Math.round(progress * 270);
  const ready = progress >= 1;

  return (
    <div
      aria-hidden={!visible}
      className={`pointer-events-none absolute left-0 right-0 top-0 z-30 flex justify-center transition-opacity duration-150 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div
        className={`h-9 w-9 rounded-full bg-[var(--bg-surface)] border shadow-md flex items-center justify-center transition-transform ${
          refreshing || pullDistance === 0 ? 'duration-200 ease-out' : 'duration-0'
        } ${
          ready || refreshing
            ? 'border-[var(--accent-primary)]/40 text-[var(--accent-primary)]'
            : 'border-black/[0.09] dark:border-white/[0.12] text-[var(--text-secondary)]'
        }`}
        style={{
          transform: `translate3d(0, ${translateY}px, 0) scale(${refreshing ? 1 : 0.72 + progress * 0.28})`,
        }}
      >
        <RefreshCw
          className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
          strokeWidth={2.1}
          style={refreshing ? undefined : { transform: `rotate(${rotation}deg)` }}
        />
      </div>
    </div>
  );
}
