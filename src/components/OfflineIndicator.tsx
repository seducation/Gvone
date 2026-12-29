import React from 'react';
import { Loader2, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  queuedCount?: number;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ queuedCount = 0 }) => {
  const isOnline = useOnlineStatus();

  if (isOnline && queuedCount <= 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)] md:bottom-4 left-4 z-[60] flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-white shadow-lg ${
        isOnline ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]' : 'bg-amber-600'
      }`}
    >
      {isOnline ? (
        <>
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span>
            Sending {queuedCount} queued {queuedCount === 1 ? 'message' : 'messages'}...
          </span>
        </>
      ) : (
        <>
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Offline mode — showing cached content
            {queuedCount > 0 ? ` · ${queuedCount} queued` : ''}
          </span>
        </>
      )}
    </div>
  );
};
