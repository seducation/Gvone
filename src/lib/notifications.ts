import type { ChatConversation, ChatMessage } from '../types/chat';

export interface NotificationPrefs {
  enabled: boolean;
  sound: boolean;
  desktop: boolean;
  previews: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  sound: true,
  desktop: true,
  previews: true,
};

const STORAGE_KEY = 'gvone_notification_prefs_v1';
const SOUND_COOLDOWN_MS = 900;
const BASE_TITLE = 'Gvone — Real-time Chat';

let sharedAudioCtx: AudioContext | null = null;
let lastSoundPlayedAt = 0;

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

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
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

export function triggerNotificationVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Ignore on browsers that block vibration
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
  conversationId?: string;
  messageId?: string;
  onClick?: () => void;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const iconUrl = options.icon || './pwa-192x192.png';
  const swOptions: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: options.body,
    tag: options.tag || (options.conversationId ? `gvone_conv_${options.conversationId}` : 'gvone_msg'),
    icon: iconUrl,
    badge: './pwa-192x192.png',
    renotify: true,
    silent: false,
    vibrate: [120, 60, 120],
    data: {
      conversationId: options.conversationId || '',
      messageId: options.messageId || '',
    },
  };

  // Prefer ServiceWorkerRegistration.showNotification (required on Android Chrome & iOS PWAs)
  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race<ServiceWorkerRegistration | undefined>([
          navigator.serviceWorker.ready,
          new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
        ]));
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(options.title, swOptions);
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
      badge: './pwa-192x192.png',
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
    setTimeout(() => {
      notification.close();
    }, 5500);
    return true;
  } catch {
    return false;
  }
}

export function updateDocumentTitleUnread(unreadCount: number): void {
  if (typeof document === 'undefined') return;
  document.title = unreadCount > 0 ? `(${unreadCount > 99 ? '99+' : unreadCount}) ${BASE_TITLE}` : BASE_TITLE;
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

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return ready;
  } catch {
    return null;
  }
}

export async function syncPushSubscription(userId: string): Promise<boolean> {
  if (!userId) return false;
  if (typeof window === 'undefined' || !('Notification' in window) || !('PushManager' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await getReadyServiceWorker();
    if (!reg || !reg.pushManager) return false;

    const keyRes = await fetch('./api/push/public-key');
    if (!keyRes.ok) return false;
    const keyData = (await keyRes.json()) as { publicKey?: string };
    if (!keyData?.publicKey) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(keyData.publicKey);
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey.buffer as ArrayBuffer,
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
  if (!userId) return;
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
  try {
    const res = await fetch('./api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId,
        title: 'Gvone Chat',
        body: body || 'Background push alerts are working even when your screen is off.',
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { sent?: number };
    return Boolean(data?.sent && data.sent > 0);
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
}): void {
  if (!input.senderId || !input.conversationId || input.recipientIds.length === 0) return;
  fetch('./api/push/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {});
}
