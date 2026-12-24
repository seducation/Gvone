import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'relay-store.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface StoredUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  about: string;
  avatarUrl: string;
  lastSeen: string;
  createdAt: string;
}

interface StoredConversation {
  id: string;
  type: 'direct' | 'group';
  title: string;
  description: string;
  avatarUrl: string;
  participantIds: string[];
  directKey: string;
  createdBy: string;
  lastMessageText: string;
  lastMessageSenderId: string;
  lastMessageAt: string;
  lastMessageStatus: 'sent' | 'delivered' | 'read';
  pinnedBy: string[];
  mutedBy: string[];
  archivedBy: string[];
  createdAt: string;
}

interface StoredSnapMeta {
  isSnap: true;
  mediaKind: 'image' | 'video';
  maxViews: number;
  views: Record<string, number>;
  replayedBy?: string[];
}

interface StoredAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  duration?: number;
  snap?: StoredSnapMeta;
}

interface StoredMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  text: string;
  type: 'text' | 'image' | 'file' | 'audio';
  attachment?: StoredAttachment;
  replyToId?: string;
  replyPreview?: string;
  replySenderName?: string;
  reactions: Record<string, string[]>;
  readBy: string[];
  starredBy: string[];
  edited: boolean;
  deleted: boolean;
  deleteAfterViewing?: boolean;
  expiredBy?: string[];
  createdAt: string;
}

interface StoredPost {
  id: string;
  authorId: string;
  authorName: string;
  caption: string;
  media?: StoredAttachment;
  likes: string[];
  createdAt: string;
}

interface StoreState {
  users: StoredUser[];
  conversations: StoredConversation[];
  messages: StoredMessage[];
  posts: StoredPost[];
}

function loadStore(): StoreState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      };
    }
  } catch (err) {
    console.error('Failed to read relay store, starting fresh:', err);
  }
  return { users: [], conversations: [], messages: [], posts: [] };
}

const store = loadStore();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist relay store:', err);
    }
  }, 150);
}

// Active WebSocket sockets mapped to user IDs
const socketUsers = new Map<WebSocket, string>();
const userSockets = new Map<string, Set<WebSocket>>();

function isUserOnline(userId: string): boolean {
  const set = userSockets.get(userId);
  return Boolean(set && set.size > 0);
}

function publicUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email || '',
    phone: u.phone || '',
    about: u.about,
    avatarUrl: u.avatarUrl,
    isOnline: isUserOnline(u.id),
    lastSeen: u.lastSeen,
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown) {
  const data = JSON.stringify(payload);
  for (const ws of socketUsers.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

function broadcastToParticipants(participantIds: string[], payload: unknown) {
  const data = JSON.stringify(payload);
  const targets = new Set(participantIds);
  for (const uid of targets) {
    const sockets = userSockets.get(uid);
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function computeMessagePreview(msg: { type: string; text: string; attachment?: StoredAttachment; deleted?: boolean }): string {
  if (msg.deleted) return 'This message was deleted';
  if (msg.attachment?.snap?.isSnap) {
    return msg.attachment.snap.mediaKind === 'video' ? 'Snap video' : 'Snap photo';
  }
  if (msg.type === 'image') return msg.text ? `Photo · ${msg.text}` : 'Photo';
  if (msg.type === 'audio') return 'Voice message';
  if (msg.type === 'file') return msg.attachment?.name || 'Document';
  return msg.text;
}

const ALLOWED_MIME_PREFIXES = ['image/', 'audio/', 'video/', 'application/pdf', 'text/plain', 'application/zip', 'application/vnd.openxmlformats'];
const MIME_EXT_MAP: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/zip': 'zip',
};
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function isAllowedMime(mime: string): boolean {
  return ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, connectedClients: socketUsers.size });
  });

  app.post('/api/uploads', (req, res) => {
    const { name, mimeType, dataBase64, duration } = req.body ?? {};
    const cleanMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : '';
    if (!cleanMime || !isAllowedMime(cleanMime)) {
      res.status(400).json({ error: 'Unsupported file type.' });
      return;
    }
    if (typeof dataBase64 !== 'string' || !dataBase64.length) {
      res.status(400).json({ error: 'Missing file content.' });
      return;
    }
    const base64Payload = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'File must be smaller than 10 MB.' });
      return;
    }

    const ext = MIME_EXT_MAP[cleanMime] || 'bin';
    const fileId = crypto.randomUUID();
    const safeFilename = `${fileId}.${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeFilename);
    fs.writeFileSync(destPath, buffer);

    const safeOriginalName = sanitizeText(name, 140).replace(/[^\w.\- ]+/g, '_') || `file.${ext}`;
    res.json({
      id: fileId,
      name: safeOriginalName,
      mimeType: cleanMime,
      size: buffer.length,
      url: `/api/uploads/${safeFilename}`,
      duration: typeof duration === 'number' && Number.isFinite(duration) ? duration : undefined,
    });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const raw = req.params.filename;
    if (!/^[0-9a-f-]{36}\.[a-z0-9]{1,6}$/i.test(raw)) {
      res.status(400).end();
      return;
    }
    const resolved = path.join(UPLOADS_DIR, path.basename(raw));
    if (!resolved.startsWith(UPLOADS_DIR) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: { type: string; requestId?: string; payload?: Record<string, any> };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const payload = msg.payload || {};
      const reply = (type: string, data: unknown) =>
        sendJson(ws, { type, requestId: msg.requestId, payload: data });

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (msg.type === 'auth:phone' || msg.type === 'auth:register' || msg.type === 'auth:login') {
        const rawPhone = sanitizeText(payload.phone, 32).replace(/[^\d+]/g, '');
        const email = sanitizeText(payload.email, 180).toLowerCase();
        const name = sanitizeText(payload.name, 80);

        let user: StoredUser | undefined;
        if (msg.type === 'auth:phone') {
          if (!/^\+[1-9]\d{6,14}$/.test(rawPhone)) {
            reply('error', { message: 'Enter a valid mobile number with country code (e.g. +919876543210).' });
            return;
          }
          user = store.users.find((u) => u.phone === rawPhone);
          if (!user) {
            user = {
              id: crypto.randomUUID(),
              name: name || rawPhone,
              email: '',
              phone: rawPhone,
              about: 'Available on Relay',
              avatarUrl: '',
              lastSeen: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            };
            store.users.push(user);
            scheduleSave();
          } else if (name && name !== user.name) {
            user.name = name;
            scheduleSave();
          }
        } else {
          if (!email || !email.includes('@')) {
            reply('error', { message: 'Please enter a valid email address.' });
            return;
          }
          user = store.users.find((u) => u.email && u.email.toLowerCase() === email);
          if (!user) {
            if (msg.type === 'auth:login' && !name) {
              reply('error', { message: 'Account not found. Switch to Create Account.' });
              return;
            }
            user = {
              id: crypto.randomUUID(),
              name: name || email.split('@')[0],
              email,
              phone: '',
              about: 'Available on Relay',
              avatarUrl: '',
              lastSeen: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            };
            store.users.push(user);
            scheduleSave();
          } else if (name && msg.type === 'auth:register') {
            user.name = name;
            scheduleSave();
          }
        }

        // Remove previous mapping if socket re-authed
        const prevUid = socketUsers.get(ws);
        if (prevUid && prevUid !== user.id) {
          userSockets.get(prevUid)?.delete(ws);
        }
        socketUsers.set(ws, user.id);
        let set = userSockets.get(user.id);
        if (!set) {
          set = new Set();
          userSockets.set(user.id, set);
        }
        set.add(ws);
        user.lastSeen = new Date().toISOString();

        const userConversations = store.conversations
          .filter((c) => c.participantIds.includes(user!.id))
          .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));

        const conversationIds = new Set(userConversations.map((c) => c.id));
        const userMessages = store.messages.filter((m) => conversationIds.has(m.conversationId));

        reply('auth:ready', {
          user: publicUser(user),
          profiles: store.users.map(publicUser),
          conversations: userConversations,
          messages: userMessages,
        });

        broadcastAll({
          type: 'profile:updated',
          payload: publicUser(user),
        });
        return;
      }

      const currentUserId = socketUsers.get(ws);
      if (!currentUserId) {
        reply('error', { message: 'Sign in required.' });
        return;
      }
      const currentUser = store.users.find((u) => u.id === currentUserId);
      if (!currentUser) {
        reply('error', { message: 'Session user not found.' });
        return;
      }

      if (msg.type === 'profile:update') {
        const nextName = sanitizeText(payload.name, 80);
        const nextAbout = sanitizeText(payload.about, 200);
        if (nextName) currentUser.name = nextName;
        if (typeof payload.about === 'string') currentUser.about = nextAbout || 'Available on Relay';
        currentUser.lastSeen = new Date().toISOString();
        scheduleSave();
        const pub = publicUser(currentUser);
        reply('profile:updated', pub);
        broadcastAll({ type: 'profile:updated', payload: pub });
        return;
      }

      if (msg.type === 'conversation:direct') {
        const targetId = sanitizeText(payload.targetUserId, 80);
        const targetUser = store.users.find((u) => u.id === targetId);
        if (!targetUser) {
          reply('error', { message: 'User not found.' });
          return;
        }
        const pair = [currentUser.id, targetUser.id].sort();
        const directKey = pair.join(':');
        let conv = store.conversations.find((c) => c.type === 'direct' && c.directKey === directKey);
        if (!conv) {
          conv = {
            id: crypto.randomUUID(),
            type: 'direct',
            title: '',
            description: '',
            avatarUrl: '',
            participantIds: pair,
            directKey,
            createdBy: currentUser.id,
            lastMessageText: '',
            lastMessageSenderId: '',
            lastMessageAt: new Date().toISOString(),
            lastMessageStatus: 'sent',
            pinnedBy: [],
            mutedBy: [],
            archivedBy: [],
            createdAt: new Date().toISOString(),
          };
          store.conversations.push(conv);
          scheduleSave();
        }
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:group') {
        const title = sanitizeText(payload.title, 100);
        const description = sanitizeText(payload.description, 260);
        const participantIdsRaw: unknown[] = Array.isArray(payload.participantIds) ? payload.participantIds : [];
        const validSet = new Set<string>([currentUser.id]);
        for (const id of participantIdsRaw) {
          if (typeof id === 'string' && store.users.some((u) => u.id === id)) {
            validSet.add(id);
          }
        }
        if (!title) {
          reply('error', { message: 'Group name is required.' });
          return;
        }
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description,
          avatarUrl: '',
          participantIds: Array.from(validSet),
          directKey: '',
          createdBy: currentUser.id,
          lastMessageText: `${currentUser.name} created group "${title}"`,
          lastMessageSenderId: currentUser.id,
          lastMessageAt: new Date().toISOString(),
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: new Date().toISOString(),
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:thread') {
        const parentId = sanitizeText(payload.parentConversationId, 100);
        const title = sanitizeText(payload.title, 100);
        const starterMessage = sanitizeText(payload.starterMessage, 2000);
        const parent = store.conversations.find((c) => c.id === parentId);
        if (!parent || !parent.participantIds.includes(currentUser.id)) {
          reply('error', { message: 'Parent chat not found.' });
          return;
        }
        if (!title) {
          reply('error', { message: 'Thread name is required.' });
          return;
        }
        const now = new Date().toISOString();
        const conv: StoredConversation = {
          id: crypto.randomUUID(),
          type: 'group',
          title,
          description: starterMessage.slice(0, 260),
          avatarUrl: '',
          participantIds: Array.from(new Set([currentUser.id, ...parent.participantIds])),
          directKey: `thread:${parent.id}`,
          createdBy: currentUser.id,
          lastMessageText: starterMessage || `${currentUser.name} started a thread`,
          lastMessageSenderId: currentUser.id,
          lastMessageAt: now,
          lastMessageStatus: 'sent',
          pinnedBy: [],
          mutedBy: [],
          archivedBy: [],
          createdAt: now,
        };
        store.conversations.push(conv);
        scheduleSave();
        reply('conversation:upserted', conv);
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:pref') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const field = payload.field as 'pinnedBy' | 'mutedBy' | 'archivedBy';
        if (!['pinnedBy', 'mutedBy', 'archivedBy'].includes(field)) return;
        const active = Boolean(payload.active);
        const set = new Set(conv[field]);
        if (active) set.add(currentUser.id);
        else set.delete(currentUser.id);
        conv[field] = Array.from(set);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'conversation:clear') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        store.messages = store.messages.filter((m) => m.conversationId !== conv.id);
        conv.lastMessageText = '';
        conv.lastMessageSenderId = '';
        scheduleSave();
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:cleared',
          payload: { conversationId: conv.id, conversation: conv },
        });
        return;
      }

      if (msg.type === 'message:send') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) {
          reply('error', { message: 'Conversation not found.' });
          return;
        }
        const messageId = sanitizeText(payload.id, 80) || crypto.randomUUID();
        // Idempotency guard against retries/reconnection duplicates
        const existing = store.messages.find((m) => m.id === messageId);
        if (existing) {
          reply('message:created', existing);
          return;
        }

        const msgType = ['text', 'image', 'file', 'audio'].includes(payload.type) ? payload.type : 'text';
        const text = sanitizeText(payload.text, 4000);
        const rawSnap = payload.attachment?.snap;
        const snapMeta: StoredSnapMeta | undefined =
          rawSnap && rawSnap.isSnap
            ? {
                isSnap: true,
                mediaKind: rawSnap.mediaKind === 'video' ? 'video' : 'image',
                maxViews: Number(rawSnap.maxViews) === 2 ? 2 : 1,
                views: {},
                replayedBy: [],
              }
            : undefined;

        const attachment: StoredAttachment | undefined =
          payload.attachment && typeof payload.attachment.url === 'string'
            ? {
                id: sanitizeText(payload.attachment.id, 80) || crypto.randomUUID(),
                name: sanitizeText(payload.attachment.name, 140) || 'Attachment',
                mimeType: sanitizeText(payload.attachment.mimeType, 100) || 'application/octet-stream',
                size: Number(payload.attachment.size) || 0,
                url: sanitizeText(payload.attachment.url, 300),
                duration: typeof payload.attachment.duration === 'number' ? payload.attachment.duration : undefined,
                snap: snapMeta,
              }
            : undefined;

        if (!text && !attachment) return;

        const now = new Date().toISOString();
        const othersOnline = conv.participantIds.some((pid) => pid !== currentUser.id && isUserOnline(pid));
        const deleteAfterViewing =
          msgType === 'text' ? payload.deleteAfterViewing !== false : false;
        const message: StoredMessage = {
          id: messageId,
          conversationId: conv.id,
          senderId: currentUser.id,
          senderName: currentUser.name,
          text,
          type: msgType,
          attachment,
          replyToId: sanitizeText(payload.replyToId, 80) || undefined,
          replyPreview: sanitizeText(payload.replyPreview, 240) || undefined,
          replySenderName: sanitizeText(payload.replySenderName, 80) || undefined,
          reactions: {},
          readBy: [currentUser.id],
          starredBy: [],
          edited: false,
          deleted: false,
          deleteAfterViewing,
          expiredBy: [],
          createdAt: now,
        };

        store.messages.push(message);
        conv.lastMessageText = computeMessagePreview(message);
        conv.lastMessageSenderId = currentUser.id;
        conv.lastMessageAt = now;
        conv.lastMessageStatus = othersOnline ? 'delivered' : 'sent';
        scheduleSave();

        broadcastToParticipants(conv.participantIds, {
          type: 'message:created',
          payload: message,
        });
        broadcastToParticipants(conv.participantIds, {
          type: 'conversation:upserted',
          payload: conv,
        });
        return;
      }

      if (msg.type === 'message:edit') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.senderId !== currentUser.id || message.deleted) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv) return;
        const nextText = sanitizeText(payload.text, 4000);
        if (!nextText) return;
        message.text = nextText;
        message.edited = true;
        const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
        if (lastMsg && lastMsg.id === message.id) {
          conv.lastMessageText = computeMessagePreview(message);
          broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:delete') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.senderId !== currentUser.id) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv) return;
        message.deleted = true;
        message.text = '';
        message.attachment = undefined;
        const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
        if (lastMsg && lastMsg.id === message.id) {
          conv.lastMessageText = 'This message was deleted';
          broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
        }
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:react') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || message.deleted) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const emoji = sanitizeText(payload.emoji, 12);
        if (!emoji) return;
        const users = new Set(message.reactions[emoji] || []);
        if (users.has(currentUser.id)) users.delete(currentUser.id);
        else users.add(currentUser.id);
        if (users.size === 0) delete message.reactions[emoji];
        else message.reactions[emoji] = Array.from(users);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:star') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message) return;
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const set = new Set(message.starredBy);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        message.starredBy = Array.from(set);
        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        return;
      }

      if (msg.type === 'message:snap-view') {
        const message = store.messages.find((m) => m.id === payload.messageId);
        if (!message || !message.attachment?.snap?.isSnap) {
          reply('message:snap-view', null);
          return;
        }
        const conv = store.conversations.find((c) => c.id === message.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) {
          reply('message:snap-view', null);
          return;
        }
        const action = payload.action === 'replay' ? 'replay' : 'view';
        const snap = message.attachment.snap;
        const prevViews = snap.views[currentUser.id] || 0;
        const replayedSet = new Set(snap.replayedBy || []);

        if (action === 'replay') {
          if (replayedSet.has(currentUser.id) || prevViews >= 2) {
            reply('message:snap-view', message);
            return;
          }
          replayedSet.add(currentUser.id);
        } else if (prevViews >= 1) {
          reply('message:snap-view', message);
          return;
        }

        snap.views[currentUser.id] = prevViews + 1;
        snap.maxViews = Math.max(snap.maxViews || 1, action === 'replay' ? 2 : 1);
        snap.replayedBy = Array.from(replayedSet);
        if (!message.readBy.includes(currentUser.id)) {
          message.readBy.push(currentUser.id);
        }

        const recipients = conv.participantIds.filter((uid) => uid !== message.senderId);
        const allFullyViewed =
          recipients.length > 0 &&
          recipients.every((uid) => {
            const v = snap.views[uid] || 0;
            return v >= 2 || (v >= 1 && replayedSet.has(uid));
          });
        if (allFullyViewed) {
          message.attachment.url = '';
        }

        scheduleSave();
        broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        reply('message:snap-view', message);
        return;
      }

      if (msg.type === 'message:expire') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const ids = Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : [];
        let changed = false;
        for (const id of ids) {
          const message = store.messages.find((m) => m.id === id && m.conversationId === conv.id);
          if (!message || message.deleted || message.type !== 'text') continue;
          if (message.deleteAfterViewing === false) continue;
          if (message.starredBy.includes(currentUser.id)) continue;

          const expired = new Set(message.expiredBy || []);
          expired.add(currentUser.id);
          message.expiredBy = Array.from(expired);
          if (conv.type === 'direct' && message.senderId !== currentUser.id) {
            message.deleted = true;
            message.text = '';
          }
          changed = true;
          broadcastToParticipants(conv.participantIds, { type: 'message:updated', payload: message });
        }
        if (changed) {
          const lastMsg = store.messages.filter((m) => m.conversationId === conv.id).slice(-1)[0];
          if (lastMsg && lastMsg.deleted) {
            conv.lastMessageText = 'Disappeared after viewing';
            broadcastToParticipants(conv.participantIds, { type: 'conversation:upserted', payload: conv });
          }
          scheduleSave();
        }
        return;
      }

      if (msg.type === 'conversation:read') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        const updatedMessages: StoredMessage[] = [];
        for (const m of store.messages) {
          if (m.conversationId === conv.id && !m.readBy.includes(currentUser.id)) {
            m.readBy.push(currentUser.id);
            updatedMessages.push(m);
          }
        }
        if (updatedMessages.length > 0) {
          if (conv.lastMessageSenderId && conv.lastMessageSenderId !== currentUser.id) {
            conv.lastMessageStatus = 'read';
          }
          scheduleSave();
          broadcastToParticipants(conv.participantIds, {
            type: 'messages:read',
            payload: {
              conversationId: conv.id,
              userId: currentUser.id,
              messageIds: updatedMessages.map((m) => m.id),
            },
          });
          broadcastToParticipants(conv.participantIds, {
            type: 'conversation:upserted',
            payload: conv,
          });
        }
        return;
      }

      if (msg.type === 'typing:update') {
        const conv = store.conversations.find((c) => c.id === payload.conversationId);
        if (!conv || !conv.participantIds.includes(currentUser.id)) return;
        broadcastToParticipants(
          conv.participantIds.filter((pid) => pid !== currentUser.id),
          {
            type: 'typing:update',
            payload: {
              conversationId: conv.id,
              userId: currentUser.id,
              userName: currentUser.name,
              isTyping: Boolean(payload.isTyping),
            },
          }
        );
        return;
      }

      if (msg.type === 'post:list') {
        const sorted = [...store.posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        reply('post:list', { posts: sorted });
        return;
      }

      if (msg.type === 'post:create') {
        const caption = sanitizeText(payload.caption, 2000);
        const rawMedia = payload.media as StoredAttachment | undefined;
        const media =
          rawMedia && typeof rawMedia.url === 'string' && rawMedia.url.startsWith('/api/uploads/')
            ? {
                id: sanitizeText(rawMedia.id, 80),
                name: sanitizeText(rawMedia.name, 140),
                mimeType: sanitizeText(rawMedia.mimeType, 80),
                size: Number(rawMedia.size) || 0,
                url: rawMedia.url,
              }
            : undefined;
        if (!caption && !media) {
          reply('error', { message: 'Add a photo or caption to post.' });
          return;
        }
        const post: StoredPost = {
          id: crypto.randomUUID(),
          authorId: currentUser.id,
          authorName: currentUser.name,
          caption,
          media,
          likes: [],
          createdAt: new Date().toISOString(),
        };
        store.posts.unshift(post);
        scheduleSave();
        reply('post:upserted', post);
        broadcastAll({ type: 'post:upserted', payload: post });
        return;
      }

      if (msg.type === 'post:like') {
        const post = store.posts.find((p) => p.id === payload.postId);
        if (!post) {
          reply('error', { message: 'Post not found.' });
          return;
        }
        const set = new Set(post.likes);
        if (set.has(currentUser.id)) set.delete(currentUser.id);
        else set.add(currentUser.id);
        post.likes = Array.from(set);
        scheduleSave();
        reply('post:upserted', post);
        broadcastAll({ type: 'post:upserted', payload: post });
        return;
      }

      if (msg.type === 'post:delete') {
        const idx = store.posts.findIndex((p) => p.id === payload.postId);
        if (idx === -1 || store.posts[idx].authorId !== currentUser.id) {
          reply('error', { message: 'Cannot delete post.' });
          return;
        }
        const [removed] = store.posts.splice(idx, 1);
        scheduleSave();
        reply('post:deleted', { ok: true, postId: removed.id });
        broadcastAll({ type: 'post:deleted', payload: { postId: removed.id } });
      }
    });

    ws.on('close', () => {
      const uid = socketUsers.get(ws);
      socketUsers.delete(ws);
      if (!uid) return;
      const set = userSockets.get(uid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) userSockets.delete(uid);
      }
      const user = store.users.find((u) => u.id === uid);
      if (user) {
        user.lastSeen = new Date().toISOString();
        scheduleSave();
        broadcastAll({ type: 'profile:updated', payload: publicUser(user) });
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Relay server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
