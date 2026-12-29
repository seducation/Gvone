import { useEffect, useRef, useState } from 'react';

const HISTORY_MARKER = '__gvoneBackNav';
const DEPTH_KEY = '__gvoneBackDepth';

export const BACK_PRIORITY = {
  TAB: 100,
  CONVERSATION: 200,
  THREAD: 300,
  SUB_TAB: 500,
  COMPOSER: 600,
  SEARCH: 610,
  PICKER: 620,
  MENU: 630,
  DRAWER: 700,
  THREADS_DRAWER: 710,
  INFO_DRAWER: 720,
  SIDE_PEEK: 740,
  MODAL: 800,
  NEW_CHAT: 805,
  POLL_MODAL: 810,
  DATABASE_MODAL: 820,
  SCHEDULE_MODAL: 830,
  GLOBAL_SEARCH: 840,
  FORWARD_MODAL: 850,
  POST_MODAL: 890,
  STATUS_VIEWER: 900,
  STATUS_COMPOSER: 910,
  SNAP_MODAL: 920,
  CALL_FULLSCREEN: 950,
  LIGHTBOX: 1000,
} as const;

interface BackHandlerEntry {
  id: string;
  priority: number;
  order: number;
  getOnBack: () => () => void;
}

const registry = new Map<string, BackHandlerEntry>();
const listeners = new Set<() => void>();
let registrationSeq = 0;

function notifyRegistryListeners() {
  for (const listener of listeners) {
    listener();
  }
}

function getSortedEntries(): BackHandlerEntry[] {
  return Array.from(registry.values()).sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.order - a.order;
  });
}

function getCurrentHistoryDepth(): number | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state as Record<string, unknown> | null;
  if (state && state[HISTORY_MARKER] === true && typeof state[DEPTH_KEY] === 'number') {
    return state[DEPTH_KEY] as number;
  }
  return null;
}

function buildHistoryState(depth: number): Record<string, unknown> {
  const existing =
    window.history.state && typeof window.history.state === 'object'
      ? (window.history.state as Record<string, unknown>)
      : {};
  return {
    ...existing,
    [HISTORY_MARKER]: true,
    [DEPTH_KEY]: depth,
  };
}

/**
 * Registers an active back-navigable layer (modal, drawer, tab, conversation, etc.).
 * Higher `priority` layers are closed first when the Android back button or browser back is pressed.
 * When priorities match, the most recently opened layer wins.
 */
export function useRegisterBackHandler(
  id: string,
  active: boolean,
  onBack: () => void,
  priority: number
) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;

    registrationSeq += 1;
    const entry: BackHandlerEntry = {
      id,
      priority,
      order: registrationSeq,
      getOnBack: () => onBackRef.current,
    };
    registry.set(id, entry);
    notifyRegistryListeners();

    return () => {
      const current = registry.get(id);
      if (current === entry) {
        registry.delete(id);
        notifyRegistryListeners();
      }
    };
  }, [id, active, priority]);
}

interface CapacitorAppHandle {
  remove?: () => void;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: string,
    cb: () => void
  ) => Promise<CapacitorAppHandle> | CapacitorAppHandle;
  minimizeApp?: () => Promise<void> | void;
  exitApp?: () => Promise<void> | void;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    App?: CapacitorAppPlugin;
  };
}

function getCapacitorAppPlugin(): CapacitorAppPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.App?.addListener ? cap.Plugins.App : null;
}

function isCapacitorAndroidRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Syncs the active navigation layer stack with either:
 * - Capacitor's native Android `App.addListener('backButton')` inside the APK
 *   (skipping `window.history` mutations so WebView history and hardware back
 *   can never double-pop or fall out of sync), OR
 * - The browser History API on Android Chrome / PWA / desktop web, using real
 *   `pushState` entries triggered on user navigation (never inside `popstate`).
 */
export function useAndroidBackNavigation(enabled: boolean) {
  const [layerCount, setLayerCount] = useState(() => registry.size);

  const syncedDepthRef = useRef(0);
  const desiredDepthRef = useRef(0);
  const initializedRef = useRef(false);
  const nativeModeRef = useRef(false);
  const pendingPopRef = useRef<{
    targetDepth: number;
    timeoutId: ReturnType<typeof setTimeout>;
  } | null>(null);
  const reconcileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconcileRef = useRef<() => void>(() => {});

  useEffect(() => {
    const syncCount = () => {
      setLayerCount(registry.size);
    };
    listeners.add(syncCount);
    syncCount();
    return () => {
      listeners.delete(syncCount);
    };
  }, []);

  const clearPendingPop = () => {
    if (pendingPopRef.current) {
      clearTimeout(pendingPopRef.current.timeoutId);
      pendingPopRef.current = null;
    }
  };

  const clearReconcileTimer = () => {
    if (reconcileTimerRef.current) {
      clearTimeout(reconcileTimerRef.current);
      reconcileTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const isNative = isCapacitorAndroidRuntime();
    nativeModeRef.current = isNative;

    // Inside the native Capacitor APK, handle Android hardware/gesture back
    // solely through the native App plugin so WebView history never fights it.
    if (isNative) {
      clearPendingPop();
      clearReconcileTimer();

      let disposed = false;
      let attached = false;
      let removeNativeBack: (() => void) | null = null;
      let retryTimer: ReturnType<typeof setInterval> | null = null;
      let retryCount = 0;
      let lastBackAt = 0;
      let lastHandledEntry: BackHandlerEntry | null = null;

      const stopRetrying = () => {
        if (retryTimer) {
          clearInterval(retryTimer);
          retryTimer = null;
        }
      };

      const handleNativeBack = () => {
        const now = Date.now();
        // Prevent a single Android gesture/hardware press from closing two layers before React re-renders
        if (now - lastBackAt < 120) {
          return;
        }
        const top = getSortedEntries()[0];
        if (top) {
          if (top === lastHandledEntry && now - lastBackAt < 450) {
            return;
          }
          lastBackAt = now;
          lastHandledEntry = top;
          top.getOnBack()();
          return;
        }

        lastBackAt = now;
        lastHandledEntry = null;
        const currentPlugin = getCapacitorAppPlugin();
        if (!currentPlugin) return;
        if (typeof currentPlugin.minimizeApp === 'function') {
          Promise.resolve(currentPlugin.minimizeApp()).catch(() => {
            if (typeof currentPlugin.exitApp === 'function') {
              Promise.resolve(currentPlugin.exitApp()).catch(() => {});
            }
          });
        } else if (typeof currentPlugin.exitApp === 'function') {
          Promise.resolve(currentPlugin.exitApp()).catch(() => {});
        }
      };

      const tryAttach = () => {
        if (disposed || attached) return;
        const appPlugin = getCapacitorAppPlugin();
        if (!appPlugin?.addListener) return;

        attached = true;
        stopRetrying();

        try {
          const result = appPlugin.addListener('backButton', handleNativeBack);
          Promise.resolve(result)
            .then((handle) => {
              if (disposed) {
                try {
                  handle?.remove?.();
                } catch {
                  // Ignore
                }
              } else if (handle && typeof handle.remove === 'function') {
                removeNativeBack = () => {
                  try {
                    handle.remove?.();
                  } catch {
                    // Ignore
                  }
                };
              }
            })
            .catch(() => {
              attached = false;
            });
        } catch {
          attached = false;
        }
      };

      tryAttach();
      document.addEventListener('deviceready', tryAttach);
      if (!attached) {
        retryTimer = setInterval(() => {
          retryCount += 1;
          tryAttach();
          if (attached || retryCount >= 40) {
            stopRetrying();
          }
        }, 150);
      }

      return () => {
        disposed = true;
        stopRetrying();
        document.removeEventListener('deviceready', tryAttach);
        removeNativeBack?.();
      };
    }

    const scheduleReconcile = () => {
      clearReconcileTimer();
      reconcileTimerRef.current = setTimeout(() => {
        reconcileTimerRef.current = null;
        reconcileRef.current();
      }, 0);
    };

    const reconcile = () => {
      if (nativeModeRef.current || isCapacitorAndroidRuntime() || pendingPopRef.current) return;

      const targetDepth = desiredDepthRef.current;
      const syncedDepth = syncedDepthRef.current;

      if (targetDepth > syncedDepth) {
        for (let next = syncedDepth + 1; next <= targetDepth; next += 1) {
          try {
            window.history.pushState(buildHistoryState(next), '');
            syncedDepthRef.current = next;
          } catch {
            break;
          }
        }
      } else if (targetDepth < syncedDepth) {
        const delta = targetDepth - syncedDepth;
        const timeoutId = setTimeout(() => {
          pendingPopRef.current = null;
          const actual = getCurrentHistoryDepth();
          syncedDepthRef.current = actual !== null ? actual : targetDepth;
          if (desiredDepthRef.current !== syncedDepthRef.current) {
            scheduleReconcile();
          }
        }, 300);
        pendingPopRef.current = { targetDepth, timeoutId };
        try {
          window.history.go(delta);
        } catch {
          clearPendingPop();
          syncedDepthRef.current = targetDepth;
        }
      }
    };

    reconcileRef.current = reconcile;

    if (!initializedRef.current) {
      initializedRef.current = true;
      syncedDepthRef.current = 0;
      try {
        window.history.replaceState(buildHistoryState(0), '');
      } catch {
        // Ignore restricted history environments
      }
    }

    const handlePopState = () => {
      const incomingDepth = getCurrentHistoryDepth();
      const prevSynced = syncedDepthRef.current;

      if (pendingPopRef.current) {
        clearPendingPop();
        syncedDepthRef.current = incomingDepth !== null ? incomingDepth : desiredDepthRef.current;
        if (desiredDepthRef.current !== syncedDepthRef.current) {
          scheduleReconcile();
        }
        return;
      }

      if (incomingDepth === null) {
        syncedDepthRef.current = 0;
        if (prevSynced === 0) {
          return;
        }
      } else if (incomingDepth >= prevSynced) {
        // Forward navigation or duplicate state: never close an active view
        syncedDepthRef.current = incomingDepth;
        if (desiredDepthRef.current !== syncedDepthRef.current) {
          scheduleReconcile();
        }
        return;
      } else {
        syncedDepthRef.current = incomingDepth;
      }

      const top = getSortedEntries()[0];
      if (top) {
        top.getOnBack()();
      } else if (desiredDepthRef.current !== syncedDepthRef.current) {
        scheduleReconcile();
      }
    };

    window.addEventListener('popstate', handlePopState);
    scheduleReconcile();

    return () => {
      window.removeEventListener('popstate', handlePopState);
      clearPendingPop();
      clearReconcileTimer();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || nativeModeRef.current || isCapacitorAndroidRuntime()) return;
    desiredDepthRef.current = layerCount;
    const timer = setTimeout(() => {
      reconcileRef.current();
    }, 0);
    return () => clearTimeout(timer);
  }, [enabled, layerCount]);
}
