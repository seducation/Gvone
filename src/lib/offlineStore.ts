import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  MessageAttachment,
  ProfilePost,
  ScheduledMessage,
  UserStatus,
} from '../types/chat';

const DB_NAME = 'gvone_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const LS_PREFIX = 'gvone_offline_ls_v1:';
const OUTBOX_SUFFIX = ':outbox';
export const OFFLINE_MEDIA_CACHE_NAME = 'gvone-media-cache';

export interface QueuedTextMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  attachment?: MessageAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  deleteAfterViewing?: boolean;
  createdAt: string;
}

export interface OfflineSnapshot {
  version: 1;
  scopeKey: string;
  user: ChatUser;
  profiles: ChatUser[];
  conversations: ChatConversation[];
  messages: ChatMessage[];
  profilePosts: ProfilePost[];
  statuses: UserStatus[];
  scheduledMessages: ScheduledMessage[];
  updatedAt: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function readLocalFallback<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalFallback<T>(key: string, value: T): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeLocalFallback(key: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LS_PREFIX + key);
  } catch {
    // Ignore storage removal errors
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return readLocalFallback<T>(key);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result !== undefined) {
          resolve(req.result as T);
        } else {
          resolve(readLocalFallback<T>(key));
        }
      };
      req.onerror = () => {
        resolve(readLocalFallback<T>(key));
      };
    } catch {
      resolve(readLocalFallback<T>(key));
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openOfflineDb();
  if (!db) {
    if (!writeLocalFallback(key, value) && isSnapshotShape(value)) {
      // Last-resort trim if localStorage quota is full in fallback mode
      const trimmed: OfflineSnapshot = {
        ...value,
        messages: value.messages.slice(-250),
        profilePosts: value.profilePosts.slice(0, 60),
        statuses: value.statuses.slice(-60),
      };
      writeLocalFallback(key, trimmed);
    }
    return;
  }

  const savedInIdb = await new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });

  if (!savedInIdb) {
    if (!writeLocalFallback(key, value) && isSnapshotShape(value)) {
      const trimmed: OfflineSnapshot = {
        ...value,
        messages: value.messages.slice(-250),
        profilePosts: value.profilePosts.slice(0, 60),
        statuses: value.statuses.slice(-60),
      };
      writeLocalFallback(key, trimmed);
    }
  }
}

async function idbDelete(key: string): Promise<void> {
  removeLocalFallback(key);
  const db = await openOfflineDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function isSnapshotShape(value: unknown): value is OfflineSnapshot {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'user' in value &&
      Array.isArray((value as OfflineSnapshot).messages)
  );
}

export function buildOfflineScopeKey(mode: 'appwrite' | 'local', projectId?: string): string {
  if (mode === 'appwrite' && projectId && projectId.trim()) {
    return `appwrite:${projectId.trim()}`;
  }
  return 'local:default';
}

export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  if (typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (code === 0) return true;
  }
  if (err instanceof TypeError) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|load failed|network request failed|timed out|offline|origin blocked|websocket|could not connect|econnreset|enotfound|err_internet_disconnected/i.test(
    msg
  );
}

export function isSessionInvalidError(err: unknown): boolean {
  if (!err || isOfflineOrNetworkError(err)) return false;
  if (typeof err === 'object' && 'code' in err) {
    const code = Number((err as { code?: unknown }).code);
    if (code === 401) return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /user_unauthorized|general_unauthorized_scope|invalid session|session expired|missing scope.*account/i.test(
    msg
  );
}

export async function loadOfflineSnapshot(scopeKey: string): Promise<OfflineSnapshot | null> {
  const data = await idbGet<OfflineSnapshot>(scopeKey);
  if (!data || data.version !== 1 || !data.user || !data.user.id) return null;
  return {
    ...data,
    profiles: Array.isArray(data.profiles) ? data.profiles : [],
    conversations: Array.isArray(data.conversations) ? data.conversations : [],
    messages: Array.isArray(data.messages) ? data.messages : [],
    profilePosts: Array.isArray(data.profilePosts) ? data.profilePosts : [],
    statuses: Array.isArray(data.statuses) ? data.statuses : [],
    scheduledMessages: Array.isArray(data.scheduledMessages) ? data.scheduledMessages : [],
  };
}

export async function saveOfflineSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  await idbSet<OfflineSnapshot>(snapshot.scopeKey, snapshot);
}

export async function loadOfflineOutbox(scopeKey: string): Promise<QueuedTextMessage[]> {
  const list = await idbGet<QueuedTextMessage[]>(scopeKey + OUTBOX_SUFFIX);
  if (!Array.isArray(list)) return [];
  return list.filter((item) => Boolean(item && item.id && item.conversationId));
}

export async function saveOfflineOutbox(
  scopeKey: string,
  outbox: QueuedTextMessage[]
): Promise<void> {
  await idbSet<QueuedTextMessage[]>(scopeKey + OUTBOX_SUFFIX, outbox);
}

export async function clearOfflineSnapshot(scopeKey: string): Promise<void> {
  await Promise.all([idbDelete(scopeKey), idbDelete(scopeKey + OUTBOX_SUFFIX)]);
}

export async function clearOfflineMediaCache(): Promise<void> {
  try {
    if (typeof caches !== 'undefined' && typeof caches.delete === 'function') {
      await caches.delete(OFFLINE_MEDIA_CACHE_NAME);
    }
  } catch {
    // Ignore cache deletion errors
  }
}

export function toQueuedChatMessage(item: QueuedTextMessage): ChatMessage {
  return {
    id: item.id,
    conversationId: item.conversationId,
    senderId: item.senderId,
    senderName: item.senderName,
    text: item.text,
    type: 'text',
    attachment: item.attachment,
    replyToId: item.replyToId,
    replyPreview: item.replyPreview,
    replySenderName: item.replySenderName,
    reactions: {},
    readBy: [item.senderId],
    starredBy: [],
    edited: false,
    deleted: false,
    deleteAfterViewing: item.deleteAfterViewing,
    createdAt: item.createdAt,
    pending: true,
    queued: true,
    failed: false,
  };
}

export function mergeMessagesWithOutbox(
  serverMessages: ChatMessage[],
  outbox: QueuedTextMessage[]
): ChatMessage[] {
  if (outbox.length === 0) return serverMessages;
  const existingIds = new Set(serverMessages.map((m) => m.id));
  const merged = [...serverMessages];
  for (const item of outbox) {
    if (!existingIds.has(item.id)) {
      merged.push(toQueuedChatMessage(item));
      existingIds.add(item.id);
    }
  }
  return merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
