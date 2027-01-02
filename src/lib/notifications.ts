import type { ChatConversation, ChatMessage, ScheduledMessage } from '../types/chat';

export interface NotificationPrefs {
  enabled: boolean;
  sound: boolean;
  desktop: boolean;
  previews: boolean;
  vibration: boolean;
  headsUp: boolean;
  groupByConversation: boolean;
  badge: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string;   // HH:mm
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  sound: true,
  desktop: true,
  previews: true,
  vibration: true,
  headsUp: true,
  groupByConversation: true,
  badge: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
};

export const ANDROID_NOTIFICATION_CHANNELS = {
  MESSAGES: 'gvone_messages',
  QUIET_MESSAGES: 'gvone_messages_quiet',
  CALLS: 'gvone_calls',
  SCHEDULED: 'gvone_scheduled',
} as const;

const STORAGE_KEY = 'gvone_notification_prefs_v1';
const SOUND_COOLDOWN_MS = 900;
const BASE_TITLE = 'Gvone — Real-time Chat';

let sharedAudioCtx: AudioContext | null = null;
let lastSoundPlayedAt = 0;

function isValidTimeHHMM(val: unknown): val is string {
  return typeof val === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(val);
}

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_NOTIFICATION_PREFS.enabled,
      sound: typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULT_NOTIFICATION_PREFS.sound,
      desktop: typeof parsed.desktop === 'boolean' ? parsed.desktop : DEFAULT_NOTIFICATION_PREFS.desktop,
      previews: typeof parsed.previews === 'boolean' ? parsed.previews : DEFAULT_NOTIFICATION_PREFS.previews,
      vibration: typeof parsed.vibration === 'boolean' ? parsed.vibration : DEFAULT_NOTIFICATION_PREFS.vibration,
      headsUp: typeof parsed.headsUp === 'boolean' ? parsed.headsUp : DEFAULT_NOTIFICATION_PREFS.headsUp,
      groupByConversation:
        typeof parsed.groupByConversation === 'boolean'
          ? parsed.groupByConversation
          : DEFAULT_NOTIFICATION_PREFS.groupByConversation,
      badge: typeof parsed.badge === 'boolean' ? parsed.badge : DEFAULT_NOTIFICATION_PREFS.badge,
      quietHoursEnabled:
        typeof parsed.quietHoursEnabled === 'boolean'
          ? parsed.quietHoursEnabled
          : DEFAULT_NOTIFICATION_PREFS.quietHoursEnabled,
      quietHoursStart: isValidTimeHHMM(parsed.quietHoursStart)
        ? parsed.quietHoursStart
        : DEFAULT_NOTIFICATION_PREFS.quietHoursStart,
      quietHoursEnd: isValidTimeHHMM(parsed.quietHoursEnd)
        ? parsed.quietHoursEnd
        : DEFAULT_NOTIFICATION_PREFS.quietHoursEnd,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isWithinQuietHours(prefs: NotificationPrefs, now: Date = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const start = parseMinutes(prefs.quietHoursStart);
  const end = parseMinutes(prefs.quietHoursEnd);
  if (start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight window (e.g. 22:00 -> 07:00)
  return current >= start || current < end;
}

// --- Capacitor native LocalNotifications & App bridge (zero build-time dependency) ---
interface CapLocalNotificationsPlugin {
  checkPermissions?: () => Promise<{ display?: string }>;
  requestPermissions?: () => Promise<{ display?: string }>;
  createChannel?: (channel: {
    id: string;
    name: string;
    description?: string;
    importance?: number;
    visibility?: number;
    vibration?: boolean;
    lights?: boolean;
    lightColor?: string;
  }) => Promise<void>;
  registerActionTypes?: (options: {
    types: Array<{
      id: string;
      actions: Array<{
        id: string;
        title: string;
        input?: boolean;
        inputPlaceholder?: string;
        inputButtonTitle?: string;
        foreground?: boolean;
        destructive?: boolean;
      }>;
    }>;
  }) => Promise<void>;
  schedule?: (options: {
    notifications: Array<{
      id: number;
      title: string;
      body: string;
      largeBody?: string;
      summaryText?: string;
      inboxList?: string[];
      channelId?: string;
      actionTypeId?: string;
      group?: string;
      groupSummary?: boolean;
      ongoing?: boolean;
      autoCancel?: boolean;
      smallIcon?: string;
      largeIcon?: string;
      iconColor?: string;
      sound?: string;
      extra?: Record<string, unknown>;
      schedule?: { at?: Date; allowWhileIdle?: boolean };
      attachments?: Array<{ id: string; url: string }>;
    }>;
  }) => Promise<void>;
  cancel?: (options: { notifications: Array<{ id: number }> }) => Promise<void>;
  getPending?: () => Promise<{ notifications?: Array<{ id: number; extra?: Record<string, unknown> }> }>;
  getDeliveredNotifications?: () => Promise<{
    notifications?: Array<{ id: number; tag?: string; extra?: Record<string, unknown> }>;
  }>;
  removeDeliveredNotifications?: (options: {
    notifications: Array<{ id: number; tag?: string }>;
  }) => Promise<void>;
  addListener?: (
    eventName: string,
    cb: (event: {
      actionId?: string;
      inputValue?: string;
      notification?: { id?: number; extra?: Record<string, unknown> };
    }) => void
  ) => Promise<{ remove: () => void }> | { remove: () => void };
}

interface CapAppStatePlugin {
  addListener?: (
    eventName: string,
    cb: (event?: { isActive?: boolean }) => void
  ) => Promise<{ remove: () => void }> | { remove: () => void };
}

interface CapHttpPlugin {
  request?: (options: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    data?: unknown;
    responseType?: string;
    connectTimeout?: number;
    readTimeout?: number;
  }) => Promise<{ status?: number; data?: unknown }>;
}

function getCapacitorGlobal(): {
  isNativePlatform?: () => boolean;
  Plugins?: {
    LocalNotifications?: CapLocalNotificationsPlugin;
    App?: CapAppStatePlugin;
    CapacitorHttp?: CapHttpPlugin;
  };
} | null {
  if (typeof window === 'undefined') return null;
  return (
    (
      window as unknown as {
        Capacitor?: {
          isNativePlatform?: () => boolean;
          Plugins?: {
            LocalNotifications?: CapLocalNotificationsPlugin;
            App?: CapAppStatePlugin;
            CapacitorHttp?: CapHttpPlugin;
          };
        };
      }
    ).Capacitor || null
  );
}

function getCapacitorLocalNotifications(): CapLocalNotificationsPlugin | null {
  const cap = getCapacitorGlobal();
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.LocalNotifications || null;
}

export function isCapacitorNative(): boolean {
  const cap = getCapacitorGlobal();
  return Boolean(cap?.isNativePlatform?.());
}

let cachedNativePermission: NotificationPermission | null = null;
const conversationInboxLines = new Map<string, string[]>();
const MAX_INBOX_LINES = 6;

function normalizeNativePermission(display?: string): NotificationPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

function pushConversationInboxLine(conversationId: string, line: string): string[] {
  const clean = line.replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!clean) return conversationInboxLines.get(conversationId) || [];
  const existing = conversationInboxLines.get(conversationId) || [];
  const next = [...existing, clean].slice(-MAX_INBOX_LINES);
  conversationInboxLines.set(conversationId, next);
  return next;
}

function clearConversationInboxLines(conversationId: string): void {
  conversationInboxLines.delete(conversationId);
}

export function registerNativeAppResumeListener(onResume: () => void): () => void {
  const cap = getCapacitorGlobal();
  const appPlugin = cap?.isNativePlatform?.() ? cap.Plugins?.App : null;
  if (!appPlugin?.addListener) return () => {};

  let disposed = false;
  const removers: Array<() => void> = [];

  const attach = (eventName: string, handler: (event?: { isActive?: boolean }) => void) => {
    const res = appPlugin.addListener?.(eventName, handler);
    if (!res) return;
    Promise.resolve(res)
      .then((handle) => {
        if (disposed) {
          try {
            handle?.remove?.();
          } catch {
            // Ignore
          }
        } else if (handle && typeof handle.remove === 'function') {
          removers.push(() => {
            try {
              handle.remove();
            } catch {
              // Ignore
            }
          });
        }
      })
      .catch(() => {});
  };

  attach('appStateChange', (state) => {
    if (state?.isActive) onResume();
  });
  attach('resume', () => onResume());

  return () => {
    disposed = true;
    for (const remove of removers) remove();
  };
}

export function registerNativeAppStateListener(onStateChange: (isActive: boolean) => void): () => void {
  const cap = getCapacitorGlobal();
  const appPlugin = cap?.isNativePlatform?.() ? cap.Plugins?.App : null;
  if (!appPlugin?.addListener) return () => {};

  let disposed = false;
  const removers: Array<() => void> = [];

  const attach = (eventName: string, handler: (event?: { isActive?: boolean }) => void) => {
    const res = appPlugin.addListener?.(eventName, handler);
    if (!res) return;
    Promise.resolve(res)
      .then((handle) => {
        if (disposed) {
          try {
            handle?.remove?.();
          } catch {
            // Ignore
          }
        } else if (handle && typeof handle.remove === 'function') {
          removers.push(() => {
            try {
              handle.remove();
            } catch {
              // Ignore
            }
          });
        }
      })
      .catch(() => {});
  };

  attach('appStateChange', (state) => {
    if (typeof state?.isActive === 'boolean') {
      onStateChange(state.isActive);
    }
  });
  attach('resume', () => onStateChange(true));
  attach('pause', () => onStateChange(false));

  return () => {
    disposed = true;
    for (const remove of removers) remove();
  };
}

interface GvoneNotifyNativeBridge {
  configure?: (configJson: string) => void;
  setAppForeground?: (inForeground: boolean) => void;
  markSeen?: (messageId: string) => void;
  consumePendingConversationId?: () => string;
  consumePendingCallAction?: () => string;
  showNotification?: (
    title: string,
    body: string,
    conversationId: string,
    quiet: boolean,
    vibrate: boolean
  ) => void;
  showCallNotification?: (
    callId: string,
    conversationId: string,
    callType: string,
    title: string,
    body: string
  ) => void;
  cancelCallNotification?: (callId: string) => void;
  isIgnoringBatteryOptimizations?: () => boolean;
  areNotificationsEnabled?: () => boolean;
  requestIgnoreBatteryOptimizations?: () => void;
  openAppSettings?: () => void;
  isFcmConfigured?: () => boolean;
  getFcmToken?: () => string;
  refreshFcmToken?: () => void;
  stop?: () => void;
  isServiceRunning?: () => boolean;
}

function getGvoneNotifyBridge(): GvoneNotifyNativeBridge | null {
  if (typeof window === 'undefined' || !isCapacitorNative()) return null;
  return (window as unknown as { GvoneNotify?: GvoneNotifyNativeBridge }).GvoneNotify || null;
}

export function syncNativeBackgroundNotifier(input: {
  endpoint: string;
  projectId: string;
  databaseId: string;
  conversationsCollectionId: string;
  messagesCollectionId: string;
  profilesCollectionId: string;
  userId: string;
  prefs: NotificationPrefs;
  mutedIds: string[];
  seenMessageIds?: string[];
  permissionGranted: boolean;
}): void {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.configure) return;
  try {
    let cookieFallback = '';
    try {
      cookieFallback = localStorage.getItem('cookieFallback') || '';
    } catch {
      cookieFallback = '';
    }
    bridge.configure(
      JSON.stringify({
        endpoint: input.endpoint,
        projectId: input.projectId,
        databaseId: input.databaseId,
        conversationsCollectionId: input.conversationsCollectionId,
        messagesCollectionId: input.messagesCollectionId,
        profilesCollectionId: input.profilesCollectionId,
        userId: input.userId,
        cookieFallback,
        pushApiUrl: getPushApiBase(),
        useTablesApi: true,
        enabled: input.prefs.enabled && input.prefs.desktop && input.permissionGranted,
        previews: input.prefs.previews,
        sound: input.prefs.sound,
        vibration: input.prefs.vibration,
        headsUp: input.prefs.headsUp,
        quietHoursEnabled: input.prefs.quietHoursEnabled,
        quietHoursStart: input.prefs.quietHoursStart,
        quietHoursEnd: input.prefs.quietHoursEnd,
        mutedIds: input.mutedIds,
        ...(input.seenMessageIds ? { seenMessageIds: input.seenMessageIds } : {}),
      })
    );
  } catch {
    // Ignore native bridge serialization errors
  }
}

export function setNativeBackgroundNotifierForeground(inForeground: boolean): void {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.setAppForeground) return;
  try {
    bridge.setAppForeground(inForeground);
  } catch {
    // Ignore
  }
}

export function markNativeMessageSeen(messageId: string): void {
  if (!messageId) return;
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.markSeen) return;
  try {
    bridge.markSeen(messageId);
  } catch {
    // Ignore
  }
}

export function stopNativeBackgroundNotifier(): void {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.stop) return;
  try {
    bridge.stop();
  } catch {
    // Ignore
  }
}

export function consumeNativePendingConversationId(): string {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.consumePendingConversationId) return '';
  try {
    return bridge.consumePendingConversationId() || '';
  } catch {
    return '';
  }
}

export function consumeNativePendingCallAction(): {
  callId: string;
  action: 'answer' | 'decline' | 'open';
  conversationId: string;
} | null {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.consumePendingCallAction) return null;
  try {
    const raw = bridge.consumePendingCallAction();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      callId?: string;
      action?: string;
      conversationId?: string;
    };
    const action = parsed?.action;
    if (action !== 'answer' && action !== 'decline' && action !== 'open') return null;
    return {
      callId: typeof parsed.callId === 'string' ? parsed.callId : '',
      action,
      conversationId: typeof parsed.conversationId === 'string' ? parsed.conversationId : '',
    };
  } catch {
    return null;
  }
}

export function isNativeBatteryOptimizationIgnored(): boolean {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.isIgnoringBatteryOptimizations) return true;
  try {
    return Boolean(bridge.isIgnoringBatteryOptimizations());
  } catch {
    return false;
  }
}

export function requestNativeIgnoreBatteryOptimizations(): boolean {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.requestIgnoreBatteryOptimizations) return false;
  try {
    bridge.requestIgnoreBatteryOptimizations();
    return true;
  } catch {
    return false;
  }
}

export function openNativeAppSettings(): boolean {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.openAppSettings) return false;
  try {
    bridge.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

export function getPushApiBase(): string {
  const raw = String((import.meta.env.VITE_PUSH_API_URL as string) || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (raw.startsWith('https://')) return raw;
  return '';
}

function resolvePushApiEndpoint(routePath: string): string | null {
  const normalized = routePath.startsWith('/') ? routePath : `/${routePath}`;
  if (isCapacitorNative()) {
    const base = getPushApiBase();
    return base ? `${base}${normalized}` : null;
  }
  return `.${normalized}`;
}

export function isNativeFcmConfigured(): boolean {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.isFcmConfigured) return false;
  try {
    return Boolean(bridge.isFcmConfigured());
  } catch {
    return false;
  }
}

export function getNativeFcmToken(): string {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.getFcmToken) return '';
  try {
    return String(bridge.getFcmToken() || '').trim();
  } catch {
    return '';
  }
}

export function refreshNativeFcmToken(): void {
  const bridge = getGvoneNotifyBridge();
  if (!bridge?.refreshFcmToken) return;
  try {
    bridge.refreshFcmToken();
  } catch {
    // Ignore
  }
}

let lastFcmDiagnostic = '';

export function getFcmDiagnosticMessage(): string {
  return lastFcmDiagnostic;
}

async function pushApiPost(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const capHttp = isCapacitorNative() ? getCapacitorGlobal()?.Plugins?.CapacitorHttp : null;
  if (capHttp?.request) {
    try {
      const res = await capHttp.request({
        url: endpoint,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        data: payload,
        responseType: 'text',
        connectTimeout: 10000,
        readTimeout: 12000,
      });
      const status = typeof res?.status === 'number' ? res.status : 0;
      let parsed: Record<string, unknown> | null = null;
      if (res?.data && typeof res.data === 'object') {
        parsed = res.data as Record<string, unknown>;
      } else if (typeof res?.data === 'string' && res.data.trim()) {
        try {
          parsed = JSON.parse(res.data) as Record<string, unknown>;
        } catch {
          parsed = null;
        }
      }
      return { ok: status >= 200 && status < 300, status, data: parsed };
    } catch {
      // Fall back to standard fetch below
    }
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = (await res.json()) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  return { ok: res.ok, status: res.status, data: parsed };
}

export async function syncFcmTokenWithServer(userId: string, tokenOverride?: string): Promise<boolean> {
  if (!userId || !isCapacitorNative()) {
    lastFcmDiagnostic = '';
    return false;
  }
  if (!isNativeFcmConfigured()) {
    lastFcmDiagnostic = 'FCM missing in APK (rebuild with GOOGLE_SERVICES_JSON)';
    return false;
  }
  const endpoint = resolvePushApiEndpoint('/api/push/fcm-register');
  if (!endpoint) {
    lastFcmDiagnostic = 'Push server URL missing (set VITE_PUSH_API_URL in APK build)';
    return false;
  }
  const token = (tokenOverride || getNativeFcmToken()).trim();
  if (!token) {
    lastFcmDiagnostic = 'Waiting for Firebase token from Google Play Services';
    refreshNativeFcmToken();
    return false;
  }
  try {
    const res = await pushApiPost(endpoint, { userId, token, platform: 'android' });
    if (!res.ok) {
      lastFcmDiagnostic = `Push server rejected token (HTTP ${res.status || 'network'})`;
      return false;
    }
    const ok = Boolean(res.data?.ok);
    const fcmReady = Boolean(res.data?.fcmReady);
    if (!ok || !fcmReady) {
      lastFcmDiagnostic = 'Server reached, but FIREBASE_SERVICE_ACCOUNT_JSON is missing';
      return false;
    }
    lastFcmDiagnostic = '';
    return true;
  } catch {
    lastFcmDiagnostic = 'Cannot reach push server (check VITE_PUSH_API_URL)';
    return false;
  }
}

export async function unregisterFcmTokenWithServer(userId: string): Promise<void> {
  if (!userId || !isCapacitorNative()) return;
  const endpoint = resolvePushApiEndpoint('/api/push/fcm-unregister');
  const token = getNativeFcmToken();
  if (!endpoint || !token) return;
  try {
    await pushApiPost(endpoint, { userId, token }).catch(() => {});
  } catch {
    // Ignore
  }
}

function stableNotifId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 2_000_000_000) + 1;
}

let channelsInitialized = false;
let channelsPromise: Promise<void> | null = null;

export async function ensureAndroidNotificationChannels(): Promise<void> {
  const plugin = getCapacitorLocalNotifications();
  if (!plugin || channelsInitialized) return;
  if (channelsPromise) return channelsPromise;

  channelsPromise = (async () => {
    try {
      // Omit `sound` on loud channels so Android uses the device's default notification tone
      await Promise.all([
        plugin.createChannel?.({
          id: ANDROID_NOTIFICATION_CHANNELS.MESSAGES,
          name: 'Messages',
          description: 'New chat messages and replies',
          importance: 4, // HIGH (heads-up pop-ups)
          visibility: 1, // PUBLIC
          vibration: true,
          lights: true,
          lightColor: '#3EA6FF',
        }),
        plugin.createChannel?.({
          id: ANDROID_NOTIFICATION_CHANNELS.QUIET_MESSAGES,
          name: 'Quiet Messages',
          description: 'Silent messages during Quiet Hours or muted alerts',
          importance: 2, // LOW (no sound/heads-up)
          visibility: 0, // PRIVATE
          vibration: false,
          lights: false,
        }),
        plugin.createChannel?.({
          id: ANDROID_NOTIFICATION_CHANNELS.CALLS,
          name: 'Voice & Video Calls',
          description: 'Incoming and missed voice or video calls',
          importance: 5, // MAX
          visibility: 1,
          vibration: true,
          lights: true,
          lightColor: '#22C55E',
        }),
        plugin.createChannel?.({
          id: ANDROID_NOTIFICATION_CHANNELS.SCHEDULED,
          name: 'Scheduled Reminders',
          description: 'Exact-time reminders for scheduled messages',
          importance: 4,
          visibility: 1,
          vibration: true,
          lights: true,
          lightColor: '#F59E0B',
        }),
      ]);

      try {
        await plugin.registerActionTypes?.({
          types: [
            {
              id: 'GVONE_MESSAGE_ACTIONS',
              actions: [
                {
                  id: 'reply',
                  title: 'Reply',
                  input: true,
                  inputPlaceholder: 'Write a reply...',
                  inputButtonTitle: 'Send',
                  foreground: false,
                },
                {
                  id: 'mark_read',
                  title: 'Mark read',
                  foreground: false,
                },
              ],
            },
            {
              id: 'GVONE_CALL_ACTIONS',
              actions: [
                { id: 'answer', title: 'Answer', foreground: true },
                { id: 'decline', title: 'Decline', foreground: false, destructive: true },
              ],
            },
            {
              id: 'GVONE_MISSED_CALL_ACTIONS',
              actions: [{ id: 'callback', title: 'Call back', foreground: true }],
            },
          ],
        });
      } catch {
        // Some Android OEMs reject inline RemoteInput action types; keep channels active
      }

      if (typeof plugin.createChannel === 'function') {
        channelsInitialized = true;
      }
    } catch {
      channelsInitialized = false;
    } finally {
      channelsPromise = null;
    }
  })();

  return channelsPromise;
}

export function registerNativeNotificationListeners(handlers: {
  onOpenConversation: (conversationId: string, messageId?: string) => void;
  onReplyMessage: (conversationId: string, replyText: string, messageId?: string) => void;
  onMarkRead: (conversationId: string, messageId?: string) => void;
  onCallAction: (
    action: 'answer' | 'decline' | 'callback' | 'open',
    conversationId?: string,
    callId?: string,
    callType?: 'audio' | 'video'
  ) => void;
}): () => void {
  const plugin = getCapacitorLocalNotifications();
  if (!plugin?.addListener) return () => {};

  let disposed = false;
  let removeFn: (() => void) | null = null;

  const result = plugin.addListener('localNotificationActionPerformed', (event) => {
    const actionId = event.actionId || 'tap';
    const extra = event.notification?.extra || {};
    const kind = String(extra.kind || 'message');
    const conversationId = String(extra.conversationId || '');
    const messageId = extra.messageId ? String(extra.messageId) : undefined;
    const callId = extra.callId ? String(extra.callId) : undefined;
    const callType: 'audio' | 'video' = extra.callType === 'video' ? 'video' : 'audio';

    if (kind === 'call' || kind === 'missed_call') {
      if (actionId === 'answer' || actionId === 'decline' || actionId === 'callback') {
        handlers.onCallAction(actionId, conversationId || undefined, callId, callType);
      } else {
        handlers.onCallAction('open', conversationId || undefined, callId, callType);
      }
      return;
    }

    if (actionId === 'mark_read' && conversationId) {
      clearConversationInboxLines(conversationId);
      handlers.onMarkRead(conversationId, messageId);
      return;
    }
    if (actionId === 'reply' && conversationId && event.inputValue?.trim()) {
      clearConversationInboxLines(conversationId);
      handlers.onReplyMessage(conversationId, event.inputValue.trim(), messageId);
      return;
    }
    if (conversationId) {
      clearConversationInboxLines(conversationId);
      handlers.onOpenConversation(conversationId, messageId);
    }
  });

  Promise.resolve(result)
    .then((handle) => {
      if (disposed) {
        try {
          handle?.remove?.();
        } catch {
          // Ignore
        }
      } else if (handle && typeof handle.remove === 'function') {
        removeFn = () => {
          try {
            handle.remove();
          } catch {
            // Ignore
          }
        };
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    removeFn?.();
  };
}

export async function syncScheduledMessageReminders(
  scheduled: ScheduledMessage[],
  getConversationTitle: (conversationId: string) => string,
  prefs: NotificationPrefs
): Promise<void> {
  const plugin = getCapacitorLocalNotifications();
  if (!plugin?.schedule) return;
  try {
    await ensureAndroidNotificationChannels();
    // Cancel previously scheduled reminder notifications so edits/cancellations stay in sync
    const pending = await plugin.getPending?.();
    const oldReminderIds = (pending?.notifications || [])
      .filter((n) => n.extra?.kind === 'scheduled_reminder')
      .map((n) => ({ id: n.id }));
    if (oldReminderIds.length > 0 && plugin.cancel) {
      await plugin.cancel({ notifications: oldReminderIds });
    }
    if (!prefs.enabled) return;

    const now = Date.now();
    const quiet = isWithinQuietHours(prefs);
    const items = scheduled
      .filter((s) => {
        const atMs = new Date(s.sendAt).getTime();
        return Number.isFinite(atMs) && atMs > now + 2000;
      })
      .slice(0, 50)
      .map((s) => {
        const convTitle = getConversationTitle(s.conversationId) || 'Scheduled message';
        const body = prefs.previews
          ? s.text.replace(/\s+/g, ' ').trim().slice(0, 140) || 'Scheduled reminder'
          : 'Scheduled message due now';
        return {
          id: stableNotifId(`sched_${s.id}`),
          title: convTitle,
          body,
          channelId: quiet
            ? ANDROID_NOTIFICATION_CHANNELS.QUIET_MESSAGES
            : ANDROID_NOTIFICATION_CHANNELS.SCHEDULED,
          smallIcon: 'ic_stat_gvone',
          iconColor: '#F59E0B',
          schedule: {
            at: new Date(s.sendAt),
            allowWhileIdle: true,
          },
          extra: {
            kind: 'scheduled_reminder',
            scheduledId: s.id,
            conversationId: s.conversationId,
          },
        };
      });

    if (items.length > 0) {
      try {
        await plugin.schedule({ notifications: items });
      } catch {
        // Android 14+ may restrict exact alarms if SCHEDULE_EXACT_ALARM isn't granted
        const relaxedItems = items.map((item) => ({
          ...item,
          schedule: { at: item.schedule?.at },
        }));
        await plugin.schedule({ notifications: relaxedItems });
      }
    }
  } catch {
    // Ignore native scheduling errors
  }
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isCapacitorNative()) {
    if (cachedNativePermission !== null) {
      return cachedNativePermission;
    }
    return 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function refreshNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNative()) {
    const bridge = getGvoneNotifyBridge();
    if (bridge?.areNotificationsEnabled) {
      try {
        if (bridge.areNotificationsEnabled()) {
          cachedNativePermission = 'granted';
          return 'granted';
        }
      } catch {
        // Fall through to Capacitor plugin check
      }
    }
    const nativePlugin = getCapacitorLocalNotifications();
    if (!nativePlugin?.checkPermissions) {
      return cachedNativePermission ?? 'default';
    }
    try {
      const res = await nativePlugin.checkPermissions();
      const normalized = normalizeNativePermission(res?.display);
      cachedNativePermission = normalized;
      return normalized;
    } catch {
      return cachedNativePermission ?? 'default';
    }
  }
  return getNotificationPermission();
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNative()) {
    const bridge = getGvoneNotifyBridge();
    const isOsGranted = (): boolean => {
      try {
        return Boolean(bridge?.areNotificationsEnabled?.());
      } catch {
        return false;
      }
    };

    if (isOsGranted()) {
      cachedNativePermission = 'granted';
      ensureAndroidNotificationChannels().catch(() => {});
      return 'granted';
    }

    const nativePlugin = getCapacitorLocalNotifications();
    if (!nativePlugin?.requestPermissions) {
      return cachedNativePermission ?? 'unsupported';
    }
    try {
      await ensureAndroidNotificationChannels().catch(() => {});
      const current = await nativePlugin.checkPermissions?.();
      if (current?.display === 'granted' || isOsGranted()) {
        cachedNativePermission = 'granted';
        return 'granted';
      }
      const res = await nativePlugin.requestPermissions();
      if (res?.display === 'granted' || isOsGranted()) {
        cachedNativePermission = 'granted';
        return 'granted';
      }
      const normalized = normalizeNativePermission(res?.display);
      cachedNativePermission = normalized;
      return normalized;
    } catch {
      if (isOsGranted()) {
        cachedNativePermission = 'granted';
        return 'granted';
      }
      return cachedNativePermission ?? 'default';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    // Legacy callback-style fallback (older Safari)
    return new Promise((resolve) => {
      try {
        Notification.requestPermission((perm) => resolve(perm));
      } catch {
        resolve('denied');
      }
    });
  }
}

export function isLikelyStandaloneIOS(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/i.test(ua);
  if (!isIOS) return false;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
  return !isStandalone;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockNotificationAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore
  }
}

export function triggerNotificationVibration(enabled = true): void {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Ignore on browsers that block vibration
  }
}

export function triggerHaptic(kind: 'light' | 'medium' | 'success' | 'error' = 'light'): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (!loadNotificationPrefs().vibration) return;
    if (kind === 'light') navigator.vibrate(12);
    else if (kind === 'medium') navigator.vibrate(24);
    else if (kind === 'success') navigator.vibrate([14, 36, 18]);
    else navigator.vibrate([32, 40, 32]);
  } catch {
    // Ignore on unsupported devices
  }
}

export async function clearConversationNotifications(conversationId: string): Promise<void> {
  if (!conversationId) return;
  clearConversationInboxLines(conversationId);
  const tag = `gvone_conv_${conversationId}`;

  const nativePlugin = getCapacitorLocalNotifications();
  if (nativePlugin) {
    try {
      const idsToCancel = new Set<number>([stableNotifId(`conv_${conversationId}`)]);
      const delivered = await nativePlugin.getDeliveredNotifications?.();
      const matchedDelivered: Array<{ id: number; tag?: string }> = [];
      for (const n of delivered?.notifications || []) {
        if (
          n.extra?.conversationId === conversationId &&
          n.extra?.kind !== 'call' &&
          n.extra?.kind !== 'scheduled_reminder'
        ) {
          matchedDelivered.push({ id: n.id, tag: n.tag });
          idsToCancel.add(n.id);
        }
      }
      if (matchedDelivered.length > 0 && nativePlugin.removeDeliveredNotifications) {
        await nativePlugin.removeDeliveredNotifications({ notifications: matchedDelivered });
      }
      if (nativePlugin.cancel) {
        await nativePlugin.cancel({
          notifications: Array.from(idsToCancel).map((id) => ({ id })),
        });
      }
    } catch {
      // Ignore native clear failures
    }
  }

  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = (await navigator.serviceWorker.getRegistration()) || (await getReadyServiceWorker());
    if (!reg || typeof reg.getNotifications !== 'function') return;
    const all = await reg.getNotifications();
    for (const n of all) {
      const data = (n.data || {}) as { conversationId?: string; kind?: string };
      if (
        n.tag === tag ||
        (data.conversationId === conversationId && data.kind === 'message')
      ) {
        n.close();
      }
    }
  } catch {
    // Ignore
  }
}

export function playMessageAlertSound(force = false): void {
  const nowMs = Date.now();
  if (!force && nowMs - lastSoundPlayedAt < SOUND_COOLDOWN_MS) return;
  lastSoundPlayedAt = nowMs;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    // Subtle crisp two-tone chime (E5 -> A5)
    const notes = [659.25, 880.0];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.075);
      osc.connect(gain);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.22);
    });
  } catch {
    // Autoplay blocked or Web Audio unavailable
  }
}

export function formatMessageAlertPreview(msg: ChatMessage, showPreview = true): string {
  if (!showPreview) return 'New message';
  if (msg.attachment?.snap?.isSnap) {
    return msg.attachment.snap.mediaKind === 'video' ? 'Sent a Snap video' : 'Sent a Snap photo';
  }
  if (msg.attachment?.call?.isCall) {
    const label = msg.attachment.call.callType === 'video' ? 'video call' : 'voice call';
    if (msg.attachment.call.status === 'missed') return `Missed ${label}`;
    if (msg.attachment.call.status === 'declined') return `Declined ${label}`;
    if (msg.attachment.call.status === 'canceled') return `Canceled ${label}`;
    return msg.attachment.call.callType === 'video' ? 'Video call' : 'Voice call';
  }
  if (msg.attachment?.poll?.isPoll) {
    return `Poll: ${msg.attachment.poll.question}`.slice(0, 120);
  }
  if (msg.attachment?.database?.isDatabase) {
    return `Database: ${msg.attachment.database.title}`.slice(0, 120);
  }
  if (msg.attachment?.rss?.isRss) {
    return (msg.attachment.rss.title || msg.text || 'New RSS article').slice(0, 120);
  }
  if (msg.type === 'image') {
    const trimmed = msg.text.trim();
    return trimmed ? `Photo: ${trimmed.slice(0, 100)}` : 'Sent a photo';
  }
  if (msg.type === 'audio') {
    return 'Sent a voice message';
  }
  if (msg.type === 'file') {
    return msg.attachment?.name ? `File: ${msg.attachment.name}` : 'Sent a file';
  }
  const clean = msg.text.replace(/\s+/g, ' ').trim();
  return clean ? clean.slice(0, 140) : 'New message';
}

export async function showSystemMessageNotification(options: {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  image?: string;
  conversationId?: string;
  messageId?: string;
  prefs?: NotificationPrefs;
  forceLoud?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  const prefs = options.prefs || loadNotificationPrefs();
  const quiet = !options.forceLoud && (isWithinQuietHours(prefs) || (!prefs.sound && !prefs.headsUp));
  const useVibration = !quiet && prefs.vibration;
  const tag =
    options.tag ||
    (prefs.groupByConversation && options.conversationId
      ? `gvone_conv_${options.conversationId}`
      : options.messageId
        ? `gvone_msg_${options.messageId}`
        : `gvone_msg_${Date.now()}`);
  const imageUrl =
    options.image && /^https?:\/\//i.test(options.image) ? options.image : undefined;

  // Prefer native Capacitor LocalNotifications when running inside the Android APK
  if (isCapacitorNative()) {
    const nativeBridge = getGvoneNotifyBridge();
    const nativePlugin = getCapacitorLocalNotifications();
    if (!nativePlugin?.schedule) {
      if (nativeBridge?.showNotification) {
        try {
          nativeBridge.showNotification(
            options.title,
            options.body,
            options.conversationId || '',
            quiet,
            useVibration
          );
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
    try {
      await ensureAndroidNotificationChannels();
      const perm = await nativePlugin.checkPermissions?.();
      const normalized = normalizeNativePermission(perm?.display);
      cachedNativePermission = normalized;
      if (normalized !== 'granted') return false;

      const isGrouped = Boolean(prefs.groupByConversation && options.conversationId);
      const notifId = stableNotifId(
        isGrouped
          ? `conv_${options.conversationId}`
          : options.messageId || `${options.title}_${Date.now()}`
      );
      const channelId = quiet
        ? ANDROID_NOTIFICATION_CHANNELS.QUIET_MESSAGES
        : ANDROID_NOTIFICATION_CHANNELS.MESSAGES;
      const inboxLines =
        isGrouped && options.conversationId
          ? pushConversationInboxLine(options.conversationId, options.body)
          : [];
      const useInbox = isGrouped && inboxLines.length >= 2;
      const extra = {
        kind: 'message',
        conversationId: options.conversationId || '',
        messageId: options.messageId || '',
      };

      // Omit remote https:// attachments on Android because Capacitor 7 LocalNotifications only accepts local URIs
      try {
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body: options.body,
              ...(useInbox
                ? {
                    inboxList: inboxLines,
                    summaryText: `${inboxLines.length} new messages`,
                  }
                : { largeBody: options.body }),
              channelId,
              actionTypeId: options.conversationId ? 'GVONE_MESSAGE_ACTIONS' : undefined,
              smallIcon: 'ic_stat_gvone',
              iconColor: '#3EA6FF',
              autoCancel: true,
              ongoing: false,
              extra,
            },
          ],
        });
        return true;
      } catch {
        // Retry with minimal payload for OEM Android compatibility
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body: options.body,
              channelId,
              smallIcon: 'ic_stat_gvone',
              iconColor: '#3EA6FF',
              autoCancel: true,
              extra,
            },
          ],
        });
        return true;
      }
    } catch (err) {
      console.warn('[Notifications] Android LocalNotifications schedule failed:', err);
      if (nativeBridge?.showNotification) {
        try {
          nativeBridge.showNotification(
            options.title,
            options.body,
            options.conversationId || '',
            quiet,
            useVibration
          );
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const iconUrl = options.icon || './pwa-192x192.png';
  const swOptions: NotificationOptions & {
    vibrate?: number[];
    renotify?: boolean;
    image?: string;
    actions?: Array<{ action: string; title: string; type?: string; placeholder?: string }>;
  } = {
    body: options.body,
    tag,
    dir: 'auto',
    icon: iconUrl,
    badge: './ic_stat_gvone.png',
    ...(imageUrl ? { image: imageUrl } : {}),
    renotify: prefs.groupByConversation,
    requireInteraction: false,
    silent: quiet,
    ...(useVibration ? { vibrate: [120, 60, 120] } : {}),
    actions: options.conversationId
      ? [
          {
            action: 'reply',
            title: 'Reply',
            type: 'text',
            placeholder: 'Write a reply...',
          },
          { action: 'mark_read', title: 'Mark read' },
        ]
      : [],
    data: {
      kind: 'message',
      conversationId: options.conversationId || '',
      messageId: options.messageId || '',
    },
  };

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome & iOS PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg = await getReadyServiceWorker();
      if (reg && typeof reg.showNotification === 'function') {
        await showSwNotificationWithFallback(reg, options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  // Fallback for desktop browsers without an active service worker
  try {
    const notification = new Notification(options.title, {
      body: options.body,
      tag: swOptions.tag,
      icon: iconUrl,
      badge: './ic_stat_gvone.png',
      silent: quiet,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    setTimeout(() => {
      notification.close();
    }, 5500);
    return true;
  } catch {
    return false;
  }
}

let savedNormalTitle = BASE_TITLE;
let callTitleTimer: ReturnType<typeof setInterval> | null = null;

export function syncAppIconBadge(unreadCount: number, enabled = true): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (count?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (enabled && unreadCount > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(unreadCount).catch(() => {});
    } else if (typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Unsupported or blocked
  }
}

export function updateDocumentTitleUnread(unreadCount: number, badgeEnabled = true): void {
  if (typeof document !== 'undefined') {
    savedNormalTitle =
      unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${BASE_TITLE}` : BASE_TITLE;
    if (!callTitleTimer) {
      document.title = savedNormalTitle;
    }
  }
  syncAppIconBadge(unreadCount, badgeEnabled);
}

export function startIncomingCallTitleAlert(callerName: string, callType: 'audio' | 'video'): () => void {
  if (typeof document === 'undefined') return () => {};
  if (callTitleTimer) {
    clearInterval(callTitleTimer);
    callTitleTimer = null;
  }
  const label = callType === 'video' ? 'Video call' : 'Voice call';
  const alertTitle = `${label}: ${callerName}`;
  let toggle = true;
  document.title = alertTitle;
  callTitleTimer = setInterval(() => {
    toggle = !toggle;
    document.title = toggle ? alertTitle : savedNormalTitle;
  }, 950);

  return () => {
    if (callTitleTimer) {
      clearInterval(callTitleTimer);
      callTitleTimer = null;
    }
    document.title = savedNormalTitle;
  };
}

export function startCallVibrationLoop(): () => void {
  const prefs = loadNotificationPrefs();
  if (!prefs.vibration || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return () => {};
  }
  let stopped = false;
  const vibrateOnce = () => {
    if (stopped) return;
    try {
      navigator.vibrate([420, 200, 420]);
    } catch {
      // Blocked or unsupported
    }
  };
  vibrateOnce();
  const timer = setInterval(vibrateOnce, 2200);
  return () => {
    stopped = true;
    clearInterval(timer);
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  };
}

export function startCallToneLoop(kind: 'incoming' | 'outgoing'): () => void {
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const playBurst = () => {
    if (stopped) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.connect(ctx.destination);

      if (kind === 'incoming') {
        // Warm, unmistakable dual-pulse ringtone (C5 -> E5 -> G5)
        const pattern = [
          { freq: 523.25, offset: 0, dur: 0.16 },
          { freq: 659.25, offset: 0.16, dur: 0.18 },
          { freq: 783.99, offset: 0.34, dur: 0.26 },
          { freq: 659.25, offset: 0.72, dur: 0.22 },
          { freq: 783.99, offset: 0.94, dur: 0.32 },
        ];
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.11, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.32);
        for (const note of pattern) {
          const osc = ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(note.freq, now + note.offset);
          osc.connect(gain);
          osc.start(now + note.offset);
          osc.stop(now + note.offset + note.dur);
        }
      } else {
        // Soft ringback tone
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(480, now);
        osc.connect(gain);
        osc2.connect(gain);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
        osc.start(now);
        osc2.start(now);
        osc.stop(now + 1.1);
        osc2.stop(now + 1.1);
      }
    } catch {
      // Autoplay blocked or Web Audio unavailable
    }
  };

  playBurst();
  timer = setInterval(playBurst, kind === 'incoming' ? 2300 : 3200);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
  };
}

export async function showSystemCallNotification(options: {
  callId: string;
  callType: 'audio' | 'video';
  conversationId: string;
  callerId: string;
  callerName: string;
  title: string;
  icon?: string;
  isGroup?: boolean;
  onClick?: () => void;
}): Promise<boolean> {
  const typeLabel = options.callType === 'video' ? 'video' : 'voice';
  const body = options.isGroup
    ? `Incoming group ${typeLabel} call — tap to answer`
    : `Incoming ${typeLabel} call — tap to answer`;
  const tag = `gvone_call_${options.callId}`;

  // Native Capacitor APK call channel: prefer native GvoneNotify bridge for real ringtone,
  // FLAG_INSISTENT looping, full-screen intent, and instant Answer/Decline actions.
  if (isCapacitorNative()) {
    const bridge = getGvoneNotifyBridge();
    if (bridge?.showCallNotification) {
      try {
        bridge.showCallNotification(
          options.callId,
          options.conversationId,
          options.callType,
          options.title,
          body
        );
        return true;
      } catch {
        // Fall through to Capacitor LocalNotifications
      }
    }
    const nativePlugin = getCapacitorLocalNotifications();
    if (!nativePlugin?.schedule) return false;
    try {
      await ensureAndroidNotificationChannels();
      const perm = await nativePlugin.checkPermissions?.();
      const normalized = normalizeNativePermission(perm?.display);
      cachedNativePermission = normalized;
      if (normalized !== 'granted') return false;

      const notifId = stableNotifId(tag);
      const extra = {
        kind: 'call',
        callId: options.callId,
        callType: options.callType,
        callerId: options.callerId,
        callerName: options.callerName,
        isGroup: Boolean(options.isGroup),
        conversationId: options.conversationId,
      };
      try {
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body,
              largeBody: body,
              channelId: ANDROID_NOTIFICATION_CHANNELS.CALLS,
              actionTypeId: 'GVONE_CALL_ACTIONS',
              smallIcon: 'ic_stat_gvone',
              iconColor: '#22C55E',
              ongoing: true,
              autoCancel: false,
              extra,
            },
          ],
        });
        return true;
      } catch {
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body,
              channelId: ANDROID_NOTIFICATION_CHANNELS.CALLS,
              smallIcon: 'ic_stat_gvone',
              iconColor: '#22C55E',
              extra,
            },
          ],
        });
        return true;
      }
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const iconUrl = options.icon || './pwa-192x192.png';
  const swOptions = {
    body,
    tag,
    icon: iconUrl,
    badge: './ic_stat_gvone.png',
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [400, 200, 400, 200, 400],
    actions: [
      { action: 'answer', title: options.callType === 'video' ? 'Answer Video' : 'Answer' },
      { action: 'decline', title: 'Decline' },
    ],
    data: {
      kind: 'call',
      callId: options.callId,
      callType: options.callType,
      callerId: options.callerId,
      callerName: options.callerName,
      isGroup: Boolean(options.isGroup),
      conversationId: options.conversationId,
    },
  } as NotificationOptions;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await getReadyServiceWorker();
      if (reg && typeof reg.showNotification === 'function') {
        await showSwNotificationWithFallback(reg, options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification constructor
    }
  }

  try {
    const notification = new Notification(options.title, {
      body,
      tag,
      icon: iconUrl,
      badge: './ic_stat_gvone.png',
      requireInteraction: true,
      silent: false,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function closeSystemCallNotification(callId: string): Promise<void> {
  if (!callId) return;
  const bridge = getGvoneNotifyBridge();
  if (bridge?.cancelCallNotification) {
    try {
      bridge.cancelCallNotification(callId);
    } catch {
      // Ignore
    }
  }
  const nativePlugin = getCapacitorLocalNotifications();
  if (nativePlugin?.cancel) {
    try {
      await nativePlugin.cancel({ notifications: [{ id: stableNotifId(`gvone_call_${callId}`) }] });
    } catch {
      // Ignore
    }
  }
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || typeof reg.getNotifications !== 'function') return;
    const list = await reg.getNotifications({ tag: `gvone_call_${callId}` });
    for (const n of list) {
      n.close();
    }
  } catch {
    // Ignore
  }
}

export async function showMissedCallSystemNotification(options: {
  callId: string;
  callType: 'audio' | 'video';
  conversationId: string;
  callerName: string;
  title: string;
  icon?: string;
  onClick?: () => void;
}): Promise<boolean> {
  const typeLabel = options.callType === 'video' ? 'video' : 'voice';
  const body = `Missed ${typeLabel} call from ${options.callerName}`;
  const tag = `gvone_call_${options.callId}`;
  const prefs = loadNotificationPrefs();

  if (isCapacitorNative()) {
    const nativePlugin = getCapacitorLocalNotifications();
    if (!nativePlugin?.schedule) return false;
    try {
      await ensureAndroidNotificationChannels();
      const perm = await nativePlugin.checkPermissions?.();
      const normalized = normalizeNativePermission(perm?.display);
      cachedNativePermission = normalized;
      if (normalized !== 'granted') return false;

      const notifId = stableNotifId(tag);
      const channelId = isWithinQuietHours(prefs)
        ? ANDROID_NOTIFICATION_CHANNELS.QUIET_MESSAGES
        : ANDROID_NOTIFICATION_CHANNELS.CALLS;
      const extra = {
        kind: 'missed_call',
        callId: options.callId,
        callType: options.callType,
        callerName: options.callerName,
        conversationId: options.conversationId,
      };
      try {
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body,
              largeBody: body,
              channelId,
              actionTypeId: 'GVONE_MISSED_CALL_ACTIONS',
              smallIcon: 'ic_stat_gvone',
              iconColor: '#F43F5E',
              autoCancel: true,
              ongoing: false,
              extra,
            },
          ],
        });
        return true;
      } catch {
        await nativePlugin.schedule({
          notifications: [
            {
              id: notifId,
              title: options.title,
              body,
              channelId,
              smallIcon: 'ic_stat_gvone',
              iconColor: '#F43F5E',
              autoCancel: true,
              extra,
            },
          ],
        });
        return true;
      }
    } catch {
      return false;
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const iconUrl = options.icon || './pwa-192x192.png';

  const swOptions = {
    body,
    tag,
    icon: iconUrl,
    badge: './ic_stat_gvone.png',
    renotify: true,
    silent: isWithinQuietHours(prefs),
    vibrate: prefs.vibration && !isWithinQuietHours(prefs) ? [180, 90, 180] : undefined,
    actions: [{ action: 'callback', title: 'Call back' }],
    data: {
      kind: 'missed_call',
      callId: options.callId,
      callType: options.callType,
      callerName: options.callerName,
      conversationId: options.conversationId,
    },
  } as NotificationOptions;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await getReadyServiceWorker();
      if (reg && typeof reg.showNotification === 'function') {
        await showSwNotificationWithFallback(reg, options.title, swOptions);
        return true;
      }
    } catch {
      // Fall through
    }
  }

  try {
    const notification = new Notification(options.title, {
      body,
      tag,
      icon: iconUrl,
      badge: './ic_stat_gvone.png',
      silent: isWithinQuietHours(prefs),
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      options.onClick?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function isConversationMuted(conv: ChatConversation | undefined, userId: string): boolean {
  if (!conv) return false;
  return Array.isArray(conv.mutedBy) && conv.mutedBy.includes(userId);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function showSwNotificationWithFallback(
  reg: ServiceWorkerRegistration,
  title: string,
  options: NotificationOptions & {
    actions?: Array<{ action: string; title: string; type?: string; placeholder?: string }>;
    image?: string;
  }
): Promise<void> {
  try {
    await reg.showNotification(title, options);
    return;
  } catch {
    if (Array.isArray(options.actions) && options.actions.length > 0) {
      const sanitizedActions = options.actions.map(({ type: _type, placeholder: _placeholder, ...rest }) => rest);
      try {
        await reg.showNotification(title, { ...options, actions: sanitizedActions } as NotificationOptions);
        return;
      } catch {
        // Retry without actions / image
      }
    }
    const { actions: _actions, image: _image, ...minimal } = options;
    await reg.showNotification(title, minimal);
  }
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    return ready || existing || null;
  } catch {
    return null;
  }
}

export async function syncPushSubscription(userId: string): Promise<boolean> {
  if (!userId || isCapacitorNative()) return false;
  if (typeof window === 'undefined' || !('Notification' in window) || !('PushManager' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await getReadyServiceWorker();
    if (!reg || !reg.active || !reg.pushManager) return false;

    const keyRes = await fetch('./api/push/public-key');
    if (!keyRes.ok) return false;
    const keyData = (await keyRes.json()) as { publicKey?: string };
    if (!keyData?.publicKey) return false;

    const expectedKey = urlBase64ToUint8Array(keyData.publicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub && sub.options?.applicationServerKey) {
      const currentKey = new Uint8Array(sub.options.applicationServerKey);
      const keysMatch =
        currentKey.length === expectedKey.length &&
        currentKey.every((byte, idx) => byte === expectedKey[idx]);
      if (!keysMatch) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey.buffer as ArrayBuffer,
      });
    }

    const res = await fetch('./api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        subscription: sub.toJSON(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function unsubscribePushDevice(userId: string): Promise<void> {
  if (!userId || isCapacitorNative()) return;
  try {
    const reg = await getReadyServiceWorker();
    if (!reg || !reg.pushManager) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await fetch('./api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, endpoint: sub.endpoint }),
    }).catch(() => {});
  } catch {
    // Ignore
  }
}

export async function sendServerTestPush(userId: string, body?: string): Promise<boolean> {
  if (!userId) return false;
  const endpoint = resolvePushApiEndpoint('/api/push/test');
  if (!endpoint) return false;
  try {
    const res = await pushApiPost(endpoint, {
      userId,
      title: 'Gvone Chat',
      body: body || 'Background push alerts are working even when your screen is off.',
    });
    if (!res.ok) return false;
    return Boolean(res.data?.sent && Number(res.data.sent) > 0);
  } catch {
    return false;
  }
}

export function notifyRecipientsViaServerPush(input: {
  senderId: string;
  recipientIds: string[];
  conversationId: string;
  messageId?: string;
  title: string;
  body: string;
  icon?: string;
  image?: string;
}): void {
  const endpoint = resolvePushApiEndpoint('/api/push/notify');
  if (!endpoint) return;
  if (!input.senderId || !input.conversationId || input.recipientIds.length === 0) return;
  pushApiPost(endpoint, input).catch(() => {});
}

export async function notifyCallTargetsViaServerPush(input: {
  callerId: string;
  callId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  callerName: string;
  callerAvatarUrl?: string;
  conversationTitle: string;
  isGroup: boolean;
  targetUserIds: string[];
}): Promise<{ sent: number; pushTargets: string[] }> {
  const endpoint = resolvePushApiEndpoint('/api/push/call-alert');
  if (!endpoint) {
    return { sent: 0, pushTargets: [] };
  }
  if (!input.callerId || !input.callId || input.targetUserIds.length === 0) {
    return { sent: 0, pushTargets: [] };
  }
  try {
    const res = await pushApiPost(endpoint, input);
    if (!res.ok) return { sent: 0, pushTargets: [] };
    return {
      sent: Number(res.data?.sent || 0),
      pushTargets: Array.isArray(res.data?.pushTargets) ? (res.data.pushTargets as string[]) : [],
    };
  } catch {
    return { sent: 0, pushTargets: [] };
  }
}

export function notifyCallEndedViaServerPush(input: {
  callerId: string;
  callId: string;
  conversationId: string;
  callType: 'audio' | 'video';
  callerName: string;
  callerAvatarUrl?: string;
  conversationTitle: string;
  isGroup: boolean;
  reason: 'ended' | 'missed' | 'canceled' | 'declined' | 'busy';
  targetUserIds: string[];
}): void {
  const endpoint = resolvePushApiEndpoint('/api/push/call-ended');
  if (!endpoint) return;
  if (!input.callId || input.targetUserIds.length === 0) return;
  pushApiPost(endpoint, input).catch(() => {});
}
