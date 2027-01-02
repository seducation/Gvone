import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppwriteSetupModal } from './components/AppwriteSetupModal';
import { AuthScreen } from './components/AuthScreen';
import { CallModal } from './components/CallModal';
import { ChatThread } from './components/ChatThread';
import { useWebRTCCall, type MissedCallAlertInfo } from './hooks/useWebRTCCall';
import {
  BACK_PRIORITY,
  useAndroidBackNavigation,
  useRegisterBackHandler,
} from './hooks/useAndroidBackNavigation';
import { FloatingBottomNav, type NavTab } from './components/FloatingBottomNav';
import { ForwardMessageModal, type ForwardTarget } from './components/ForwardMessageModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HomeView } from './components/HomeView';
import { InfoDrawer } from './components/InfoDrawer';
import { LightboxModal } from './components/LightboxModal';
import { CalendarEventModal } from './components/CalendarEventModal';
import { DatabaseComposerModal } from './components/DatabaseComposerModal';
import { NewChatModal, type CreateBotInput, type CreateSpaceInput, type CreateWebInput } from './components/NewChatModal';
import { SpacesHome } from './components/SpacesHome';
import { SpaceWorkspace } from './components/SpaceWorkspace';
import { WebHome } from './components/WebHome';
import { WebWorkspace } from './components/WebWorkspace';
import { toggleChecklistLine } from './components/NotionBlockRenderer';
import { NotionSidePeekDrawer } from './components/NotionSidePeekDrawer';
import { NotificationAlertStack, type MessageAlertItem } from './components/NotificationAlert';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PollComposerModal } from './components/PollComposerModal';
import { PostModal } from './components/PostModal';
import { ProfileView } from './components/ProfileView';
import { ScheduleMessageModal } from './components/ScheduleMessageModal';
import { Sidebar } from './components/Sidebar';
import { SnapModal } from './components/SnapModal';
import { StatusComposerModal } from './components/StatusComposerModal';
import { StatusViewerModal, type StatusAuthorGroup } from './components/StatusViewerModal';
import { ThreadsDrawer } from './components/ThreadsDrawer';
import { ThreadsView } from './components/ThreadsView';
import { WikiTreeDrawer } from './components/WikiTreeDrawer';
import { WorkspaceHubModal } from './components/WorkspaceHubModal';
import { UpdateModal, UpdateNotificationBanner } from './components/UpdateModal';
import { useAppUpdater } from './hooks/useAppUpdater';
import { createAppwriteAdapter } from './lib/appwriteAdapter';
import { prepareAvatarFile } from './lib/avatarImage';
import {
  buildPageExcerpt,
  buildWikiIndex,
  loadWikiStore,
  msgPageId,
  parseWikiLinks,
  resolveWikiLink,
  saveWikiStore,
  stripWikiPrefix,
  wikiPageId,
  wouldCreateCycle,
  type CustomWikiPage,
  type WikiPageRecord,
  type WikiStoreState,
} from './lib/wikiLinks';
import {
  getBotConfig,
  getConversationDisplay,
  getRssFeedUrl,
  getSafeWebUrl,
  getSpaceConfig,
  getThreadParentId,
  getWebConfig,
  getWebHostLabel,
  isAppwriteConfigured,
  isBotConversation,
  isRssConversation,
  isSpaceConversation,
  isWebConversation,
  loadAppwriteConfig,
  makeThreadDirectKey,
  serializeBotConfig,
  serializeSpaceConfig,
  serializeWebConfig,
} from './lib/appwriteConfig';
import { fetchWebPreview, getFaviconForUrl } from './lib/webClient';
import {
  applyThemeToDocument,
  loadStoredThemeId,
  saveStoredThemeId,
  type ThemeId,
} from './lib/themes';
import {
  fetchMcpTools,
  isBotKeyRemembered,
  loadBotKey,
  loadBotRouterKey,
  loadCachedMcpTools,
  removeBotKey,
  saveBotKey,
  saveBotRouterKey,
  saveCachedMcpTools,
  sendBotChat,
} from './lib/botClient';
import type { ChatAdapter } from './lib/chatAdapter';
import { createLocalWsAdapter } from './lib/localWsAdapter';
import {
  clearConversationNotifications,
  consumeNativePendingCallAction,
  consumeNativePendingConversationId,
  ensureAndroidNotificationChannels,
  formatMessageAlertPreview,
  getNotificationPermission,
  isCapacitorNative,
  isConversationMuted,
  isWithinQuietHours,
  loadNotificationPrefs,
  markNativeMessageSeen,
  notifyRecipientsViaServerPush,
  openNativeAppSettings,
  playMessageAlertSound,
  refreshNotificationPermission,
  registerNativeAppResumeListener,
  registerNativeAppStateListener,
  registerNativeNotificationListeners,
  requestNotificationPermission,
  saveNotificationPrefs,
  sendServerTestPush,
  setNativeBackgroundNotifierForeground,
  showSystemMessageNotification,
  stopNativeBackgroundNotifier,
  syncFcmTokenWithServer,
  syncNativeBackgroundNotifier,
  syncPushSubscription,
  syncScheduledMessageReminders,
  triggerNotificationVibration,
  unlockNotificationAudio,
  unregisterFcmTokenWithServer,
  unsubscribePushDevice,
  updateDocumentTitleUnread,
  type NotificationPrefs,
} from './lib/notifications';
import {
  buildOfflineScopeKey,
  clearOfflineMediaCache,
  clearOfflineSnapshot,
  isOfflineOrNetworkError,
  loadOfflineOutbox,
  loadOfflineSnapshot,
  mergeMessagesWithOutbox,
  saveOfflineOutbox,
  saveOfflineSnapshot,
  type QueuedTextMessage,
} from './lib/offlineStore';
import {
  loadCalendarEvents,
  loadThreadOrders,
  loadThreadSortModes,
  mergeDatabaseChanges,
  parseChecklistTasksFromMessage,
  saveCalendarEvents,
  saveThreadOrders,
  saveThreadSortModes,
  type ChatSortMode,
} from './lib/productivity';
import { fetchRssFeed, type FetchedRssItem } from './lib/rssClient';
import {
  loadSavedProfiles,
  rememberProfile,
  removeSavedProfile,
  type SavedProfileEntry,
} from './lib/savedProfiles';
import {
  applyCloudVersionForConflict,
  buildConversationConfigFromSpace,
  buildSpaceBundlePayload,
  flushPendingSpaceSyncs,
  reconcileCloudSpaceConversation,
  syncSpaceToCloud,
} from './lib/spaces/cloudSync';
import { generateSpaceWithAi } from './lib/spaces/generator';
import { sanitizeManifest, validateSpaceFiles } from './lib/spaces/security';
import {
  deleteSpaceLocal,
  listSpacesLocal,
  saveSpaceLocal,
  saveSpaceVersion,
} from './lib/spaces/storage';
import { SPACE_STARTER_TEMPLATES, type SpaceStarterTemplate } from './lib/spaces/templates';
import type { SpaceRecord } from './lib/spaces/types';
import type {
  AppwriteConfig,
  CalendarEvent,
  CallSignalSummary,
  CallType,
  ChatConversation,
  ChatFilterTab,
  ChatMessage,
  ChatUser,
  McpToolSummary,
  DatabaseMeta,
  PollMeta,
  ProfilePost,
  RelayCallSignalEnvelope,
  ScheduledMessage,
  StatusBgKey,
  TransportMode,
  TypingState,
  UserStatus,
  WebCategory,
  WebConversationConfig,
} from './types/chat';

function generateClientId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 28);
}

export default function App() {
  const [themeId, setThemeId] = useState<ThemeId>(() => loadStoredThemeId());
  const [config, setConfig] = useState<AppwriteConfig>(() => loadAppwriteConfig());
  const appwriteReady = isAppwriteConfigured(config);
  const [mode, setMode] = useState<TransportMode>(() => (isAppwriteConfigured(loadAppwriteConfig()) ? 'appwrite' : 'local'));
  const appUpdater = useAppUpdater();

  const [booting, setBooting] = useState(true);
  const [connected, setConnected] = useState(false);
  const [currentUser, setCurrentUser] = useState<ChatUser | null>(null);
  const [profiles, setProfiles] = useState<ChatUser[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [chatOriginTab, setChatOriginTab] = useState<NavTab | null>(null);
  const [typingMap, setTypingMap] = useState<Record<string, TypingState[]>>({});

  const [setupOpen, setSetupOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatInitialTab, setNewChatInitialTab] = useState<
    'direct' | 'group' | 'rss' | 'bot' | 'space' | 'web' | undefined
  >(undefined);
  const [sidebarFilter, setSidebarFilter] = useState<ChatFilterTab>('all');
  const [showSpacesHomeMobile, setShowSpacesHomeMobile] = useState(false);
  const [showWebHomeMobile, setShowWebHomeMobile] = useState(false);
  const [webReturnConvId, setWebReturnConvId] = useState<string | null>(null);
  const [spaces, setSpaces] = useState<SpaceRecord[]>([]);
  const [hydratingSpaceId, setHydratingSpaceId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [followedThreadIds, setFollowedThreadIds] = useState<string[]>([]);
  const [threadSortModes, setThreadSortModes] = useState<Record<string, ChatSortMode>>({});
  const [threadOrders, setThreadOrders] = useState<Record<string, string[]>>({});
  const [profilePosts, setProfilePosts] = useState<ProfilePost[]>([]);
  const [activePostModalId, setActivePostModalId] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [statusComposerOpen, setStatusComposerOpen] = useState(false);
  const [statusViewerAuthorId, setStatusViewerAuthorId] = useState<string | null>(null);
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>([]);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [databaseModalOpen, setDatabaseModalOpen] = useState(false);
  const [sidePeekMessageId, setSidePeekMessageId] = useState<string | null>(null);
  const [sidePeekWikiPageId, setSidePeekWikiPageId] = useState<string | null>(null);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [wikiStore, setWikiStore] = useState<WikiStoreState>(() => ({
    customPages: [],
    parentByPageId: {},
    promotedMessageIds: [],
  }));
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [calendarEventModal, setCalendarEventModal] = useState<{
    open: boolean;
    initialDate?: string;
    editingEvent: CalendarEvent | null;
  }>({ open: false, editingEvent: null });
  const [workspaceHubOpen, setWorkspaceHubOpen] = useState(false);
  const [threadsSubTabOverride, setThreadsSubTabOverride] = useState<'threads' | 'calendar' | null>(null);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleInitialText, setScheduleInitialText] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfileEntry[]>(() => loadSavedProfiles(mode));
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const [authPrefill, setAuthPrefill] = useState<{ email?: string; phone?: string; name?: string } | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs()
  );
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getNotificationPermission());
  const [notifPromptDismissed, setNotifPromptDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gvone_notif_prompt_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [alertItems, setAlertItems] = useState<MessageAlertItem[]>([]);
  const [keepChatsMap, setKeepChatsMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('relay_keep_chats_v1');
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // Ignore
    }
    return {};
  });
  const [snapModal, setSnapModal] = useState<{
    open: boolean;
    mode: 'view' | 'send';
    conversationId: string | null;
    snapMessageId: string | null;
    isReplay: boolean;
    autoStartCamera?: boolean;
    showRecipientPicker?: boolean;
  }>({
    open: false,
    mode: 'send',
    conversationId: null,
    snapMessageId: null,
    isReplay: false,
    autoStartCamera: false,
    showRecipientPicker: false,
  });

  const [syncingRssIds, setSyncingRssIds] = useState<string[]>([]);
  const [isRefreshingApp, setIsRefreshingApp] = useState(false);
  const [isReloadingChat, setIsReloadingChat] = useState(false);
  const [botThinkingIds, setBotThinkingIds] = useState<string[]>([]);
  const [botKeyVersion, setBotKeyVersion] = useState(0);
  const [infoInitialTab, setInfoInitialTab] = useState<'grid' | 'settings' | undefined>(undefined);
  const [mcpToolsByConv, setMcpToolsByConv] = useState<Record<string, McpToolSummary[]>>({});
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('relay_sidebar_width'));
      if (Number.isFinite(saved) && saved >= 280 && saved <= 480) return saved;
    } catch {
      // Ignore
    }
    return 356;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const [queuedCount, setQueuedCount] = useState(0);
  const scopeKey = useMemo(
    () => buildOfflineScopeKey(mode, config.projectId),
    [mode, config.projectId]
  );

  const adapterRef = useRef<ChatAdapter | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const currentUserRef = useRef<ChatUser | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const followedThreadIdsRef = useRef<string[]>([]);
  const prevViewedConvRef = useRef<string | null>(null);
  const lastRssSyncRef = useRef<Map<string, number>>(new Map());
  const syncingRssRef = useRef<Set<string>>(new Set());
  const activeTabRef = useRef<NavTab>('home');
  const conversationsRef = useRef<ChatConversation[]>([]);
  const profilesRef = useRef<ChatUser[]>([]);
  const notificationPrefsRef = useRef<NotificationPrefs>(notificationPrefs);
  const hasBootedRef = useRef(false);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const isNativeAppActiveRef = useRef(true);
  const outboxRef = useRef<QueuedTextMessage[]>([]);
  const flushingOutboxRef = useRef(false);
  const liveSessionVerifiedRef = useRef(false);
  const scopeKeyRef = useRef(scopeKey);
  const spacesRef = useRef<SpaceRecord[]>([]);
  const reconciledSpaceRevsRef = useRef<Map<string, string>>(new Map());
  const handleTriggerBotReplyRef = useRef<((conv: ChatConversation, text: string) => Promise<void>) | null>(null);

  spacesRef.current = spaces;

  activeConvRef.current = activeConversationId;
  activeTabRef.current = activeTab;
  currentUserRef.current = currentUser;
  messagesRef.current = messages;
  conversationsRef.current = conversations;
  profilesRef.current = profiles;
  followedThreadIdsRef.current = followedThreadIds;
  notificationPrefsRef.current = notificationPrefs;
  scopeKeyRef.current = scopeKey;

  const startSidebarResize = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsResizingSidebar(true);
      const startX = e.clientX;
      const startWidth = sidebarWidth;
      const onMove = (ev: MouseEvent) => {
        const next = Math.min(480, Math.max(280, startWidth + (ev.clientX - startX)));
        setSidebarWidth(next);
      };
      const onUp = (ev: MouseEvent) => {
        const finalWidth = Math.min(480, Math.max(280, startWidth + (ev.clientX - startX)));
        setIsResizingSidebar(false);
        try {
          localStorage.setItem('relay_sidebar_width', String(finalWidth));
        } catch {
          // Ignore
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [sidebarWidth]
  );

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Sync selected theme onto <html>
  useEffect(() => {
    applyThemeToDocument(themeId);
    saveStoredThemeId(themeId);
  }, [themeId]);

  useEffect(() => {
    setSavedProfiles(loadSavedProfiles(mode));
  }, [mode]);

  useEffect(() => {
    saveNotificationPrefs(notificationPrefs);
  }, [notificationPrefs]);

  // Keep this mobile/desktop device subscribed for real background Web Push & Android FCM alerts
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId) {
      setPushSubscribed(false);
      return;
    }
    const handleFcmToken = (ev: Event) => {
      const token = (ev as CustomEvent<{ token?: string }>).detail?.token;
      if (notificationPrefs.enabled && notificationPrefs.desktop && notificationPermission === 'granted') {
        syncFcmTokenWithServer(userId, token)
          .then((ok) => {
            if (ok) setPushSubscribed(true);
          })
          .catch(() => {});
      }
    };
    const attemptFcmSync = () => {
      if (notificationPrefs.enabled && notificationPrefs.desktop && notificationPermission === 'granted') {
        if (isCapacitorNative()) {
          syncFcmTokenWithServer(userId)
            .then((ok) => setPushSubscribed(ok))
            .catch(() => setPushSubscribed(false));
        } else {
          syncPushSubscription(userId)
            .then((ok) => setPushSubscribed(ok))
            .catch(() => setPushSubscribed(false));
        }
      } else if (!notificationPrefs.enabled || !notificationPrefs.desktop) {
        setPushSubscribed(false);
        if (isCapacitorNative()) {
          unregisterFcmTokenWithServer(userId).catch(() => {});
        } else {
          unsubscribePushDevice(userId).catch(() => {});
        }
      }
    };
    const handleOnlineRetry = () => {
      if (notificationPrefs.enabled && notificationPrefs.desktop && notificationPermission === 'granted') {
        attemptFcmSync();
      }
    };
    if (isCapacitorNative()) {
      window.addEventListener('gvone:fcm-token', handleFcmToken);
    }
    window.addEventListener('online', handleOnlineRetry);
    const cleanupResumeSync = isCapacitorNative() ? registerNativeAppResumeListener(handleOnlineRetry) : () => {};
    attemptFcmSync();
    return () => {
      window.removeEventListener('online', handleOnlineRetry);
      cleanupResumeSync();
      if (isCapacitorNative()) {
        window.removeEventListener('gvone:fcm-token', handleFcmToken);
      }
    };
  }, [currentUser?.id, notificationPrefs.enabled, notificationPrefs.desktop, notificationPermission]);

  // Unlock Web Audio cleanly on first user interaction so incoming chat chimes work
  useEffect(() => {
    const handleUnlock = () => {
      unlockNotificationAudio();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Refresh permission state on boot and when returning to the app (including Android App Info settings)
  useEffect(() => {
    let active = true;
    const syncPerm = () => {
      refreshNotificationPermission()
        .then((perm) => {
          if (active) setNotificationPermission(perm);
        })
        .catch(() => {
          if (active) setNotificationPermission(getNotificationPermission());
        });
    };
    syncPerm();
    document.addEventListener('visibilitychange', syncPerm);
    window.addEventListener('focus', syncPerm);
    const cleanupResume = registerNativeAppResumeListener(syncPerm);
    const cleanupAppState = registerNativeAppStateListener((isActive) => {
      isNativeAppActiveRef.current = isActive;
      setNativeBackgroundNotifierForeground(isActive);
      if (isActive) syncPerm();
    });
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', syncPerm);
      window.removeEventListener('focus', syncPerm);
      cleanupResume();
      cleanupAppState();
    };
  }, []);

  // Automatically request Android 13+ notification permission once after sign-in inside the APK
  useEffect(() => {
    if (!currentUser || !isCapacitorNative()) return;
    if (notificationPermission !== 'default') return;
    try {
      if (localStorage.getItem('gvone_native_perm_asked') === '1') return;
      localStorage.setItem('gvone_native_perm_asked', '1');
    } catch {
      return;
    }
    requestNotificationPermission()
      .then((res) => {
        setNotificationPermission(res);
      })
      .catch(() => {});
  }, [currentUser?.id, notificationPermission]);

  // Keep native Android background message alert service synced (no Firebase/FCM required)
  const mutedConvIdsKey = useMemo(() => {
    if (!currentUser) return '';
    return conversations
      .filter((c) => isConversationMuted(c, currentUser.id))
      .map((c) => c.id)
      .sort()
      .join(',');
  }, [conversations, currentUser]);

  useEffect(() => {
    if (!isCapacitorNative()) return;
    if (!currentUser || mode !== 'appwrite' || !isAppwriteConfigured(config)) {
      return;
    }
    syncNativeBackgroundNotifier({
      endpoint: config.endpoint,
      projectId: config.projectId,
      databaseId: config.databaseId,
      conversationsCollectionId: config.conversationsCollectionId,
      messagesCollectionId: config.messagesCollectionId,
      profilesCollectionId: config.profilesCollectionId,
      userId: currentUser.id,
      prefs: notificationPrefs,
      mutedIds: mutedConvIdsKey ? mutedConvIdsKey.split(',') : [],
      seenMessageIds: Array.from(seenMessageIdsRef.current).slice(-250),
      permissionGranted: notificationPermission === 'granted',
    });
  }, [
    currentUser?.id,
    mode,
    config,
    notificationPrefs,
    notificationPermission,
    mutedConvIdsKey,
  ]);

  // Route taps on native background-service Android notifications directly to that chat
  useEffect(() => {
    if (!isCapacitorNative()) return;
    const openFromNative = (convId: string) => {
      if (!convId) return;
      setChatOriginTab(null);
      setActiveConversationId(convId);
      setInfoOpen(false);
      setThreadsOpen(false);
      setActiveTab('chat');
    };
    const applyCallAction = (payload: {
      callId?: string;
      action?: 'answer' | 'decline' | 'open';
      conversationId?: string;
    }) => {
      if (payload.conversationId) {
        openFromNative(payload.conversationId);
      }
      if (payload.action === 'answer' || payload.action === 'decline' || payload.action === 'open') {
        externalCallActionRef.current?.(payload.action, payload.callId || undefined);
      }
    };
    const pending = consumeNativePendingConversationId();
    if (pending) openFromNative(pending);
    const pendingCall = consumeNativePendingCallAction();
    if (pendingCall) applyCallAction(pendingCall);
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ conversationId?: string }>).detail;
      if (detail?.conversationId) openFromNative(detail.conversationId);
    };
    const callHandler = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          callId?: string;
          action?: 'answer' | 'decline' | 'open';
          conversationId?: string;
        }>
      ).detail;
      if (detail?.action) applyCallAction(detail);
    };
    window.addEventListener('gvone:open-conversation', handler);
    window.addEventListener('gvone:call-action', callHandler);
    const cleanupResume = registerNativeAppResumeListener(() => {
      const next = consumeNativePendingConversationId();
      if (next) openFromNative(next);
      const nextCall = consumeNativePendingCallAction();
      if (nextCall) applyCallAction(nextCall);
    });
    return () => {
      window.removeEventListener('gvone:open-conversation', handler);
      window.removeEventListener('gvone:call-action', callHandler);
      cleanupResume();
    };
  }, []);

  const externalCallActionRef = useRef<
    ((action: 'answer' | 'decline' | 'open', callId?: string) => void) | null
  >(null);
  const startCallByConvIdRef = useRef<
    ((conversationId: string, callType: CallType) => void) | null
  >(null);
  const relayCallSignalRef = useRef<((signal: RelayCallSignalEnvelope) => void) | null>(null);

  const enqueueOfflineText = useCallback((item: QueuedTextMessage) => {
    const existing = outboxRef.current.filter((x) => x.id !== item.id);
    const next = [...existing, item];
    outboxRef.current = next;
    setQueuedCount(next.length);
    saveOfflineOutbox(scopeKeyRef.current, next).catch(() => {});
  }, []);

  const flushOutbox = useCallback(async () => {
    if (flushingOutboxRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const adapter = adapterRef.current;
    const me = currentUserRef.current;
    if (!adapter || !me || outboxRef.current.length === 0) return;

    flushingOutboxRef.current = true;
    let sentCount = 0;
    try {
      // If we booted from offline cache, re-establish live session before sending queued items
      if (!liveSessionVerifiedRef.current) {
        try {
          const restored = await adapter.restoreSession();
          if (restored) {
            liveSessionVerifiedRef.current = true;
          } else {
            // Server confirmed session invalid; stop flushing
            return;
          }
        } catch {
          return;
        }
      }

      const queue = [...outboxRef.current].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const item of queue) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        if (!adapterRef.current || !currentUserRef.current) break;
        try {
          const confirmed = await adapterRef.current.sendMessage({
            id: item.id,
            conversationId: item.conversationId,
            text: item.text,
            type: 'text',
            attachment: item.attachment,
            replyToId: item.replyToId,
            replyPreview: item.replyPreview,
            replySenderName: item.replySenderName,
            deleteAfterViewing: item.deleteAfterViewing,
          });
          outboxRef.current = outboxRef.current.filter((q) => q.id !== item.id);
          setQueuedCount(outboxRef.current.length);
          saveOfflineOutbox(scopeKeyRef.current, outboxRef.current).catch(() => {});
          setMessages((prev) => {
            if (prev.some((m) => m.id === item.id)) {
              return prev.map((m) =>
                m.id === item.id ? { ...confirmed, pending: false, queued: false, failed: false } : m
              );
            }
            return [...prev, { ...confirmed, pending: false, queued: false, failed: false }];
          });
          sentCount += 1;

          const convObj = conversationsRef.current.find((c) => c.id === item.conversationId);
          if (
            mode === 'appwrite' &&
            convObj &&
            !isBotConversation(convObj) &&
            !isRssConversation(convObj) &&
            !isSpaceConversation(convObj) &&
            !isWebConversation(convObj)
          ) {
            const recipients = convObj.participantIds.filter(
              (pid) => pid !== me.id && !(Array.isArray(convObj.mutedBy) && convObj.mutedBy.includes(pid))
            );
            if (recipients.length > 0) {
              const isGroup = convObj.type === 'group';
              notifyRecipientsViaServerPush({
                senderId: me.id,
                recipientIds: recipients,
                conversationId: convObj.id,
                messageId: confirmed.id,
                title: isGroup ? `${convObj.title || 'Group'} · ${me.name}` : me.name,
                body: item.text.slice(0, 180) || 'New message',
                icon: (isGroup ? convObj.avatarUrl : me.avatarUrl) || './pwa-192x192.png',
              });
            }
          }
          if (convObj && isBotConversation(convObj)) {
            handleTriggerBotReplyRef.current?.(convObj, item.text).catch(() => {});
          }
        } catch (err) {
          if (isOfflineOrNetworkError(err)) {
            // Stop and retry later when network stabilizes
            break;
          }
          // Permanent error: remove from queue and mark message as failed
          outboxRef.current = outboxRef.current.filter((q) => q.id !== item.id);
          setQueuedCount(outboxRef.current.length);
          saveOfflineOutbox(scopeKeyRef.current, outboxRef.current).catch(() => {});
          setMessages((prev) =>
            prev.map((m) =>
              m.id === item.id ? { ...m, pending: false, queued: false, failed: true } : m
            )
          );
        }
      }

      if (sentCount > 0) {
        showToast(
          sentCount === 1
            ? 'Sent 1 queued message.'
            : `Sent ${sentCount} queued messages.`
        );
      }
    } finally {
      flushingOutboxRef.current = false;
    }
  }, [mode, showToast]);

  const sendInlineReplyToConversation = useCallback(
    async (conversationId: string, replyText: string) => {
      const text = replyText.trim();
      const me = currentUserRef.current;
      const adapter = adapterRef.current;
      if (!text || !me || !adapter || !conversationId) return;
      const convObj = conversationsRef.current.find((c) => c.id === conversationId) || null;
      const clientId = generateClientId();
      const shouldDeleteAfterViewing =
        convObj && isBotConversation(convObj) ? false : !keepChatsMap[conversationId];
      const optimistic: ChatMessage = {
        id: clientId,
        conversationId,
        senderId: me.id,
        senderName: me.name,
        text,
        type: 'text',
        reactions: {},
        readBy: [me.id],
        starredBy: [],
        edited: false,
        deleted: false,
        deleteAfterViewing: shouldDeleteAfterViewing,
        createdAt: new Date().toISOString(),
        pending: true,
        queued: typeof navigator !== 'undefined' && navigator.onLine === false,
      };
      setMessages((prev) => [...prev, optimistic]);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueOfflineText({
          id: clientId,
          conversationId,
          senderId: me.id,
          senderName: me.name,
          text,
          deleteAfterViewing: shouldDeleteAfterViewing,
          createdAt: optimistic.createdAt,
        });
        showToast('Reply queued offline.');
        return;
      }
      try {
        const confirmed = await adapter.sendMessage({
          id: clientId,
          conversationId,
          text,
          type: 'text',
          deleteAfterViewing: shouldDeleteAfterViewing,
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.id === clientId ? { ...confirmed, pending: false, queued: false } : m
          )
        );
        if (
          mode === 'appwrite' &&
          convObj &&
          !isBotConversation(convObj) &&
          !isRssConversation(convObj) &&
          !isSpaceConversation(convObj) &&
          !isWebConversation(convObj)
        ) {
          const recipients = convObj.participantIds.filter(
            (pid) => pid !== me.id && !(Array.isArray(convObj.mutedBy) && convObj.mutedBy.includes(pid))
          );
          if (recipients.length > 0) {
            const isGroup = convObj.type === 'group';
            notifyRecipientsViaServerPush({
              senderId: me.id,
              recipientIds: recipients,
              conversationId: convObj.id,
              messageId: confirmed.id,
              title: isGroup ? `${convObj.title || 'Group'} · ${me.name}` : me.name,
              body: text.slice(0, 180) || 'New message',
              icon: (isGroup ? convObj.avatarUrl : me.avatarUrl) || './pwa-192x192.png',
            });
          }
        }
        showToast('Reply sent.');
      } catch (err) {
        if (isOfflineOrNetworkError(err)) {
          enqueueOfflineText({
            id: clientId,
            conversationId,
            senderId: me.id,
            senderName: me.name,
            text,
            deleteAfterViewing: shouldDeleteAfterViewing,
            createdAt: optimistic.createdAt,
          });
          setMessages((prev) =>
            prev.map((m) => (m.id === clientId ? { ...m, pending: true, queued: true } : m))
          );
          showToast('Reply queued offline.');
        } else {
          setMessages((prev) => prev.filter((m) => m.id !== clientId));
          showToast('Could not send reply.');
        }
      }
    },
    [enqueueOfflineText, keepChatsMap, mode, showToast]
  );

  // Initialize native Android notification channels and permission cache once on boot
  useEffect(() => {
    ensureAndroidNotificationChannels()
      .then(() => refreshNotificationPermission())
      .then((perm) => setNotificationPermission(perm))
      .catch(() => {});
  }, []);

  // Automatically flush queued offline messages whenever connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      flushOutbox().catch(() => {});
    };
    window.addEventListener('online', handleOnline);
    const retryTimer = setInterval(() => {
      if (
        outboxRef.current.length > 0 &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        flushOutbox().catch(() => {});
      }
    }, 12000);
    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(retryTimer);
    };
  }, [flushOutbox]);

  // Keep native Android exact-time reminders synced with scheduled messages
  useEffect(() => {
    if (!currentUser) return;
    syncScheduledMessageReminders(
      scheduledMessages,
      (convId) => {
        const conv = conversationsRef.current.find((c) => c.id === convId);
        if (!conv) return 'Scheduled message';
        const map = new Map<string, ChatUser>();
        for (const p of profilesRef.current) map.set(p.id, p);
        map.set(currentUser.id, currentUser);
        return getConversationDisplay(conv, currentUser.id, map).title;
      },
      notificationPrefs
    ).catch(() => {});
  }, [scheduledMessages, currentUser, notificationPrefs]);

  // Route taps and inline actions on native Capacitor Android notifications
  useEffect(() => {
    return registerNativeNotificationListeners({
      onOpenConversation: (conversationId, messageId) => {
        setChatOriginTab(null);
        setActiveConversationId(conversationId);
        setInfoOpen(false);
        setThreadsOpen(false);
        setActiveTab('chat');
        if (messageId) {
          setHighlightedMsgId(messageId);
          setTimeout(() => {
            setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
          }, 1400);
        }
      },
      onReplyMessage: (conversationId, replyText) => {
        sendInlineReplyToConversation(conversationId, replyText).catch(() => {});
      },
      onMarkRead: (conversationId) => {
        clearConversationNotifications(conversationId).catch(() => {});
        adapterRef.current?.markConversationRead(conversationId).catch(() => {});
      },
      onCallAction: (action, conversationId, callId, callType) => {
        if (conversationId) {
          setChatOriginTab(null);
          setActiveConversationId(conversationId);
          setInfoOpen(false);
          setThreadsOpen(false);
          setActiveTab('chat');
        }
        if (action === 'callback' && conversationId) {
          startCallByConvIdRef.current?.(conversationId, callType === 'video' ? 'video' : 'audio');
          return;
        }
        if (action === 'answer' || action === 'decline' || action === 'open') {
          externalCallActionRef.current?.(action, callId);
        }
      },
    });
  }, [sendInlineReplyToConversation]);

  // Route taps, inline Reply, and Mark read from mobile Service Worker notifications
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        action?: string;
        callId?: string;
        callType?: CallType;
        conversationId?: string;
        messageId?: string;
        replyText?: string;
      } | undefined;
      if (!data?.type) return;

      if (data.type === 'GVONE_MARK_READ' && data.conversationId) {
        clearConversationNotifications(data.conversationId).catch(() => {});
        adapterRef.current?.markConversationRead(data.conversationId).catch(() => {});
        return;
      }

      if (data.type === 'GVONE_INLINE_REPLY' && data.conversationId && data.replyText) {
        sendInlineReplyToConversation(data.conversationId, data.replyText).catch(() => {});
        return;
      }

      if (data.type === 'GVONE_CALL_ACTION') {
        if (data.conversationId) {
          setChatOriginTab(null);
          setActiveConversationId(data.conversationId);
          setInfoOpen(false);
          setThreadsOpen(false);
          setActiveTab('chat');
        }
        if (data.action === 'callback' && data.conversationId) {
          startCallByConvIdRef.current?.(
            data.conversationId,
            data.callType === 'video' ? 'video' : 'audio'
          );
          return;
        }
        if (data.action === 'answer' || data.action === 'decline' || data.action === 'open') {
          externalCallActionRef.current?.(data.action, data.callId);
        }
        return;
      }

      if (data.type !== 'GVONE_OPEN_CONVERSATION' || !data.conversationId) return;
      setChatOriginTab(null);
      setActiveConversationId(data.conversationId);
      setInfoOpen(false);
      setThreadsOpen(false);
      setActiveTab('chat');
      if (data.messageId) {
        setHighlightedMsgId(data.messageId);
        setTimeout(() => {
          setHighlightedMsgId((cur) => (cur === data.messageId ? null : cur));
        }, 1400);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [sendInlineReplyToConversation]);

  // Handle opening the app directly from a mobile notification URL (?chat=...&msg=...&reply=...&call=...&callAction=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const chatParam = params.get('chat');
      const msgParam = params.get('msg');
      const replyParam = params.get('reply');
      const callParam = params.get('call');
      const callActionParam = params.get('callAction');
      const callTypeParam = params.get('callType') === 'video' ? 'video' : 'audio';
      let mutated = false;
      if (chatParam) {
        setChatOriginTab(null);
        setActiveConversationId(chatParam);
        setActiveTab('chat');
        if (msgParam) setHighlightedMsgId(msgParam);
        if (replyParam && replyParam.trim()) {
          setTimeout(() => {
            sendInlineReplyToConversation(chatParam, replyParam).catch(() => {});
          }, 500);
        }
        params.delete('chat');
        params.delete('msg');
        params.delete('reply');
        mutated = true;
      }
      if (callActionParam) {
        if (callActionParam === 'callback' && chatParam) {
          setTimeout(() => {
            startCallByConvIdRef.current?.(chatParam, callTypeParam);
          }, 450);
        } else if (callActionParam === 'answer' || callActionParam === 'decline' || callActionParam === 'open') {
          setTimeout(() => {
            externalCallActionRef.current?.(callActionParam, callParam || undefined);
          }, 200);
        }
        params.delete('call');
        params.delete('callAction');
        params.delete('callType');
        mutated = true;
      }
      if (mutated) {
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore
    }
  }, [sendInlineReplyToConversation]);

  const dismissAlert = useCallback((id: string) => {
    setAlertItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushChatAlert = useCallback((alert: MessageAlertItem) => {
    setAlertItems((prev) => {
      const next = [alert, ...prev.filter((item) => item.id !== alert.id)];
      return next.slice(0, 3);
    });
  }, []);

  const handleUpdateNotificationPrefs = useCallback((patch: Partial<NotificationPrefs>) => {
    setNotificationPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleNotificationsQuick = useCallback(() => {
    setNotificationPrefs((prev) => {
      const nextEnabled = !prev.enabled;
      showToast(nextEnabled ? 'Chat message alerts enabled.' : 'Chat message alerts silenced.');
      return { ...prev, enabled: nextEnabled };
    });
  }, [showToast]);

  const handleToggleDesktopNotifications = useCallback(async () => {
    const native = isCapacitorNative();
    const perm = await refreshNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'unsupported') {
      showToast(
        native
          ? 'Android notifications are unavailable on this device.'
          : 'Browser desktop notifications are not supported in this window.'
      );
      return;
    }
    if (notificationPrefsRef.current.desktop && perm === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, desktop: false }));
      showToast(native ? 'Android pop-up alerts turned off.' : 'Browser desktop alerts turned off.');
      return;
    }
    if (perm === 'denied') {
      if (native) {
        openNativeAppSettings();
      }
      showToast(
        native
          ? 'Blocked in Android settings — enable Notifications in App Info.'
          : 'Notifications are blocked in your browser site settings.'
      );
      return;
    }
    if (perm === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, desktop: true }));
      const myId = currentUserRef.current?.id;
      if (myId) {
        const syncFn = native ? syncFcmTokenWithServer : syncPushSubscription;
        syncFn(myId)
          .then((ok) => setPushSubscribed(ok))
          .catch(() => {});
      }
      showToast(native ? 'Android notifications enabled.' : 'Background phone & desktop alerts enabled.');
      return;
    }
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, desktop: true }));
      const myId = currentUserRef.current?.id;
      if (myId) {
        const syncFn = native ? syncFcmTokenWithServer : syncPushSubscription;
        syncFn(myId)
          .then((ok) => setPushSubscribed(ok))
          .catch(() => {});
      }
      showToast(native ? 'Android notifications enabled.' : 'Background phone & desktop alerts enabled.');
    } else {
      setNotificationPrefs((prev) => ({ ...prev, desktop: false }));
      if (native && result === 'denied') {
        openNativeAppSettings();
      }
      showToast(
        native
          ? result === 'denied'
            ? 'Permission blocked — enable Notifications in App Info.'
            : 'Notification permission was not granted — please try again.'
          : 'Permission not granted for desktop alerts.'
      );
    }
  }, [showToast]);

  const handleTestNotification = useCallback(() => {
    unlockNotificationAudio();
    const prefs = notificationPrefsRef.current;
    if (prefs.sound) {
      playMessageAlertSound(true);
    }
    triggerNotificationVibration(prefs.vibration);
    const sampleTitle = 'Gvone Chat';
    const sampleBody = prefs.previews
      ? 'Hey! This is how new chat message alerts will look and sound.'
      : 'New message';
    pushChatAlert({
      id: `test_${Date.now()}`,
      conversationId: activeConvRef.current || '',
      title: sampleTitle,
      senderSeed: 'gvone-test',
      body: sampleBody,
      isTest: true,
      createdAt: Date.now(),
    });
    const myId = currentUserRef.current?.id;
    const native = isCapacitorNative();
    if (prefs.desktop && (native || getNotificationPermission() === 'granted')) {
      if (myId) {
        const syncFn = native ? syncFcmTokenWithServer : syncPushSubscription;
        syncFn(myId)
          .then(async (ok) => {
            setPushSubscribed(ok);
            const pushed = ok ? await sendServerTestPush(myId, sampleBody) : false;
            if (!pushed) {
              await showSystemMessageNotification({
                title: sampleTitle,
                body: sampleBody,
                tag: 'gvone-test-alert',
                prefs,
                forceLoud: true,
              });
            }
          })
          .catch(() => {
            showSystemMessageNotification({
              title: sampleTitle,
              body: sampleBody,
              tag: 'gvone-test-alert',
              prefs,
              forceLoud: true,
            }).catch(() => {});
          });
      } else {
        showSystemMessageNotification({
          title: sampleTitle,
          body: sampleBody,
          tag: 'gvone-test-alert',
          prefs,
          forceLoud: true,
        }).catch(() => {});
      }
    }
  }, [pushChatAlert]);

  const handleEnableSystemNotificationsFromPrompt = useCallback(async () => {
    unlockNotificationAudio();
    const native = isCapacitorNative();
    const result = await requestNotificationPermission();
    setNotificationPermission(result);
    if (result === 'granted') {
      setNotificationPrefs((prev) => ({ ...prev, enabled: true, desktop: true }));
      setNotifPromptDismissed(true);
      try {
        localStorage.setItem('gvone_notif_prompt_dismissed', '1');
      } catch {
        // Ignore
      }
      const myId = currentUserRef.current?.id;
      const subscribed = myId
        ? await (native ? syncFcmTokenWithServer(myId) : syncPushSubscription(myId))
        : false;
      setPushSubscribed(subscribed);
      showToast(
        native
          ? subscribed
            ? 'FCM push notifications enabled (works after closing app).'
            : 'Android notifications enabled.'
          : subscribed
            ? 'Background push alerts enabled (works while screen is off).'
            : 'Pop-up chat notifications enabled.'
      );
      if (subscribed && myId) {
        sendServerTestPush(myId, 'You will now receive alerts even when your phone is locked.').catch(() => {});
      } else {
        showSystemMessageNotification({
          title: 'Gvone Chat',
          body: native
            ? 'Android message and call alerts are now active.'
            : 'You will now get pop-up alerts for new chat messages.',
          tag: 'gvone-enabled-alert',
          forceLoud: true,
        }).catch(() => {});
      }
    } else if (result === 'denied') {
      if (native) {
        openNativeAppSettings();
      }
      showToast(
        native
          ? 'Blocked in Android settings. Open App Info → Notifications to enable.'
          : 'Blocked in browser settings. Enable notifications in site permissions.'
      );
    } else {
      showToast(
        native
          ? 'Android notifications are unavailable on this device.'
          : 'Pop-up notifications are not supported in this browser window.'
      );
    }
  }, [showToast]);

  const handleDismissNotificationPrompt = useCallback(() => {
    setNotifPromptDismissed(true);
    try {
      localStorage.setItem('gvone_notif_prompt_dismissed', '1');
    } catch {
      // Ignore
    }
  }, []);

  // Periodically clear expired typing indicators
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingMap((prev) => {
        let changed = false;
        const next: Record<string, TypingState[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          const filtered = list.filter((item) => item.expiresAt > now);
          if (filtered.length !== list.length) changed = true;
          if (filtered.length > 0) next[cid] = filtered;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Global Cmd/Ctrl+K shortcut to open Global Search
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (!currentUserRef.current) return;
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const applyBootstrap = useCallback(
    (data: {
      user: ChatUser;
      profiles: ChatUser[];
      conversations: ChatConversation[];
      messages: ChatMessage[];
      scheduledMessages?: ScheduledMessage[];
    }) => {
      liveSessionVerifiedRef.current = true;
      const mergedMessages = mergeMessagesWithOutbox(data.messages, outboxRef.current);
      setCurrentUser(data.user);
      setProfiles(data.profiles);
      setConversations(data.conversations);
      setMessages(mergedMessages);
      seenMessageIdsRef.current = new Set(mergedMessages.map((m) => m.id));
      hasBootedRef.current = true;
      if (isCapacitorNative() && mode === 'appwrite' && isAppwriteConfigured(config)) {
        syncNativeBackgroundNotifier({
          endpoint: config.endpoint,
          projectId: config.projectId,
          databaseId: config.databaseId,
          conversationsCollectionId: config.conversationsCollectionId,
          messagesCollectionId: config.messagesCollectionId,
          profilesCollectionId: config.profilesCollectionId,
          userId: data.user.id,
          prefs: notificationPrefsRef.current,
          mutedIds: data.conversations
            .filter((c) => isConversationMuted(c, data.user.id))
            .map((c) => c.id),
          seenMessageIds: mergedMessages.map((m) => m.id).slice(-250),
          permissionGranted: getNotificationPermission() === 'granted',
        });
      }
      if (Array.isArray(data.scheduledMessages)) {
        setScheduledMessages(
          [...data.scheduledMessages].sort((a, b) => a.sendAt.localeCompare(b.sendAt))
        );
      }
      setAuthPrefill(null);
      setSavedProfiles(rememberProfile(data.user, mode));
      const localKey = `relay_followed_threads_${mode}_${data.user.id}`;
      try {
        const cached = JSON.parse(localStorage.getItem(localKey) || '[]');
        if (Array.isArray(cached)) setFollowedThreadIds(cached.map(String).filter(Boolean));
      } catch {
        // Ignore
      }
      adapterRef.current
        ?.getFollowedThreadIds?.()
        .then((ids) => {
          setFollowedThreadIds(ids);
          try {
            localStorage.setItem(localKey, JSON.stringify(ids));
          } catch {
            // Ignore
          }
        })
        .catch(() => {});
      adapterRef.current
        ?.listProfilePosts?.()
        .then((list) => {
          setProfilePosts([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        })
        .catch(() => {});
      adapterRef.current
        ?.listStatuses?.()
        .then((list) => {
          const now = Date.now();
          setStatuses(
            list
              .filter((s) => new Date(s.expiresAt).getTime() > now)
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          );
        })
        .catch(() => {});
    },
    [mode]
  );

  // Persist current workspace snapshot to IndexedDB (with localStorage fallback) whenever data changes
  useEffect(() => {
    if (!currentUser || !hasBootedRef.current) return;
    const timer = setTimeout(() => {
      saveOfflineSnapshot({
        version: 1,
        scopeKey,
        user: currentUser,
        profiles,
        conversations,
        messages,
        profilePosts,
        statuses,
        scheduledMessages,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [
    scopeKey,
    currentUser,
    profiles,
    conversations,
    messages,
    profilePosts,
    statuses,
    scheduledMessages,
  ]);

  const attachAdapter = useCallback(
    (nextMode: TransportMode, nextConfig: AppwriteConfig) => {
      adapterRef.current?.disconnect();
      const nextScopeKey = buildOfflineScopeKey(nextMode, nextConfig.projectId);
      const adapter =
        nextMode === 'appwrite' && isAppwriteConfigured(nextConfig)
          ? createAppwriteAdapter(nextConfig)
          : createLocalWsAdapter();
      adapterRef.current = adapter;
      let cancelled = false;

      const unsubscribe = adapter.subscribe({
        onConnectionChange: (isConn) => {
          setConnected(isConn);
          if (isConn) {
            flushOutbox().catch(() => {});
          }
        },
        onProfileUpsert: (profile) => {
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === profile.id);
            if (!exists) return [...prev, profile];
            return prev.map((p) => (p.id === profile.id ? profile : p));
          });
          if (currentUserRef.current?.id === profile.id) {
            setCurrentUser(profile);
            setSavedProfiles(rememberProfile(profile, mode));
          }
        },
        onConversationUpsert: (conv) => {
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === conv.id);
            if (!exists) return [conv, ...prev];
            return prev.map((c) => (c.id === conv.id ? conv : c));
          });
        },
        onConversationCleared: (convId, updatedConv) => {
          setMessages((prev) => prev.filter((m) => m.conversationId !== convId));
          setConversations((prev) => prev.map((c) => (c.id === convId ? updatedConv : c)));
        },
        onMessageCreate: (msg) => {
          const isNewIncomingId = !seenMessageIdsRef.current.has(msg.id);
          seenMessageIdsRef.current.add(msg.id);
          if (isNewIncomingId && isCapacitorNative()) {
            markNativeMessageSeen(msg.id);
          }
          setMessages((prev) => {
            // Idempotent create guard against optimistic duplicates or reconnect races
            if (prev.some((m) => m.id === msg.id)) {
              return prev.map((m) => (m.id === msg.id ? { ...msg, pending: false } : m));
            }
            return [...prev, msg];
          });
          const activeId = activeConvRef.current;
          const myId = currentUserRef.current?.id;
          const isTabHidden =
            !isNativeAppActiveRef.current ||
            (typeof document !== 'undefined' &&
              (document.hidden || document.visibilityState !== 'visible'));
          if (activeId === msg.conversationId && !isTabHidden && myId && msg.senderId !== myId) {
            adapter.markConversationRead(msg.conversationId).catch(() => {});
          }

          // Trigger real-time chat message alert for new incoming messages
          if (
            isNewIncomingId &&
            hasBootedRef.current &&
            myId &&
            msg.senderId !== myId &&
            !msg.deleted &&
            !syncingRssRef.current.has(msg.conversationId)
          ) {
            const conv = conversationsRef.current.find((c) => c.id === msg.conversationId);
            if (!isConversationMuted(conv, myId)) {
              const isViewingThisChat =
                activeTabRef.current === 'chat' && activeId === msg.conversationId;
              const prefs = notificationPrefsRef.current;

              if (prefs.enabled && (!isViewingThisChat || isTabHidden)) {
                const map = new Map<string, ChatUser>();
                for (const p of profilesRef.current) map.set(p.id, p);
                if (currentUserRef.current) map.set(currentUserRef.current.id, currentUserRef.current);

                const display = conv
                  ? getConversationDisplay(conv, myId, map)
                  : { title: msg.senderName || 'New message', peer: map.get(msg.senderId) };
                const sender = map.get(msg.senderId);
                const body = formatMessageAlertPreview(msg, prefs.previews);
                const isGroup = Boolean(conv && conv.type === 'group');
                const senderName = sender?.name || msg.senderName || 'Someone';

                const inQuietHours = isWithinQuietHours(prefs);

                if (prefs.sound && !inQuietHours) {
                  playMessageAlertSound();
                }
                if (!inQuietHours) {
                  triggerNotificationVibration(prefs.vibration);
                }

                if (!isViewingThisChat && !inQuietHours && prefs.headsUp) {
                  pushChatAlert({
                    id: `msg_${msg.id}`,
                    conversationId: msg.conversationId,
                    messageId: msg.id,
                    title: display.title,
                    senderName: isGroup ? senderName : undefined,
                    senderSeed: isGroup ? msg.senderId : conv?.id || msg.senderId,
                    avatarUrl: isGroup ? sender?.avatarUrl : display.peer?.avatarUrl || conv?.avatarUrl,
                    body,
                    isGroup,
                    createdAt: Date.now(),
                  });
                }

                if (prefs.desktop && (isCapacitorNative() || getNotificationPermission() === 'granted')) {
                  showSystemMessageNotification({
                    title: isGroup ? `${display.title} · ${senderName}` : display.title,
                    body,
                    tag: prefs.groupByConversation
                      ? `gvone_conv_${msg.conversationId}`
                      : `gvone_msg_${msg.id}`,
                    icon: (isGroup ? sender?.avatarUrl : display.peer?.avatarUrl) || './pwa-192x192.png',
                    image: msg.type === 'image' ? msg.attachment?.url : undefined,
                    conversationId: msg.conversationId,
                    messageId: msg.id,
                    prefs,
                    onClick: () => {
                      setChatOriginTab(null);
                      setActiveConversationId(msg.conversationId);
                      setInfoOpen(false);
                      setThreadsOpen(false);
                      setActiveTab('chat');
                    },
                  }).catch(() => {});
                }
              }
            }
          }
        },
        onMessageUpdate: (msg) => {
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
        },
        onMessagesRead: (convId, readerId, messageIds) => {
          const idSet = new Set(messageIds);
          setMessages((prev) =>
            prev.map((m) =>
              m.conversationId === convId && idSet.has(m.id) && !m.readBy.includes(readerId)
                ? { ...m, readBy: [...m.readBy, readerId] }
                : m
            )
          );
        },
        onTypingUpdate: (convId, userId, userName, isTyping) => {
          setTypingMap((prev) => {
            const existing = (prev[convId] || []).filter((t) => t.userId !== userId);
            if (!isTyping) {
              if (existing.length === 0) {
                const copy = { ...prev };
                delete copy[convId];
                return copy;
              }
              return { ...prev, [convId]: existing };
            }
            return {
              ...prev,
              [convId]: [...existing, { userId, userName, expiresAt: Date.now() + 3500 }],
            };
          });
        },
        onProfilePostUpsert: (post) => {
          setProfilePosts((prev) => {
            const exists = prev.some((p) => p.id === post.id);
            const next = exists ? prev.map((p) => (p.id === post.id ? post : p)) : [post, ...prev];
            return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          });
        },
        onProfilePostDelete: (postId) => {
          setProfilePosts((prev) => prev.filter((p) => p.id !== postId));
          setActivePostModalId((cur) => (cur === postId ? null : cur));
        },
        onStatusUpsert: (status) => {
          if (new Date(status.expiresAt).getTime() <= Date.now()) {
            setStatuses((prev) => prev.filter((s) => s.id !== status.id));
            return;
          }
          setStatuses((prev) => {
            const exists = prev.some((s) => s.id === status.id);
            const next = exists ? prev.map((s) => (s.id === status.id ? status : s)) : [...prev, status];
            return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          });
        },
        onStatusDelete: (statusId) => {
          setStatuses((prev) => prev.filter((s) => s.id !== statusId));
        },
        onScheduledUpsert: (item) => {
          setScheduledMessages((prev) => {
            const exists = prev.some((s) => s.id === item.id);
            const next = exists ? prev.map((s) => (s.id === item.id ? item : s)) : [...prev, item];
            return next.sort((a, b) => a.sendAt.localeCompare(b.sendAt));
          });
        },
        onScheduledDelete: (scheduledId) => {
          setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        },
        onCallSignal: (signal) => {
          relayCallSignalRef.current?.(signal);
        },
      });

      setBooting(true);
      liveSessionVerifiedRef.current = false;

      const resetToSignedOut = () => {
        liveSessionVerifiedRef.current = false;
        outboxRef.current = [];
        setQueuedCount(0);
        hasBootedRef.current = false;
        seenMessageIdsRef.current.clear();
        setCurrentUser(null);
        setProfiles([]);
        setConversations([]);
        setMessages([]);
        setProfilePosts([]);
        setActivePostModalId(null);
        setStatuses([]);
        setScheduledMessages([]);
        setStatusViewerAuthorId(null);
        setStatusComposerOpen(false);
        setActiveConversationId(null);
        setChatOriginTab(null);
        setActiveTab('home');
      };

      (async () => {
        let hydratedFromCache = false;
        try {
          const [cachedSnapshot, cachedOutbox] = await Promise.all([
            loadOfflineSnapshot(nextScopeKey),
            loadOfflineOutbox(nextScopeKey),
          ]);
          if (cancelled) return;
          outboxRef.current = cachedOutbox;
          setQueuedCount(cachedOutbox.length);

          if (cachedSnapshot?.user) {
            hydratedFromCache = true;
            const mergedMsgs = mergeMessagesWithOutbox(cachedSnapshot.messages, cachedOutbox);
            const now = Date.now();
            setCurrentUser(cachedSnapshot.user);
            setProfiles(cachedSnapshot.profiles);
            setConversations(cachedSnapshot.conversations);
            setMessages(mergedMsgs);
            setProfilePosts(cachedSnapshot.profilePosts);
            setStatuses(
              cachedSnapshot.statuses.filter((s) => new Date(s.expiresAt).getTime() > now)
            );
            setScheduledMessages(cachedSnapshot.scheduledMessages);
            seenMessageIdsRef.current = new Set(mergedMsgs.map((m) => m.id));
            hasBootedRef.current = true;
            setBooting(false);
          }
        } catch {
          // Ignore cache hydration failures and fall through to server restore
        }

        try {
          const res = await adapter.restoreSession();
          if (cancelled) return;
          if (res) {
            applyBootstrap(res);
            flushOutbox().catch(() => {});
          } else {
            // Server confirmed session is invalid / signed out -> clear offline cache
            await clearOfflineSnapshot(nextScopeKey);
            await clearOfflineMediaCache();
            if (!cancelled) resetToSignedOut();
          }
        } catch {
          // Network/offline error: keep cached snapshot logged in instead of logging the user out!
          if (!cancelled && !hydratedFromCache) {
            resetToSignedOut();
          }
        } finally {
          if (!cancelled) setBooting(false);
        }
      })();

      return () => {
        cancelled = true;
        unsubscribe();
      };
    },
    [applyBootstrap, flushOutbox]
  );

  useEffect(() => {
    const cleanup = attachAdapter(mode, config);
    return () => {
      cleanup();
      adapterRef.current?.disconnect();
    };
  }, [mode, config, attachAdapter]);

  // Mark regular chat messages read when switching active conversation (Snaps stay unread until viewed on profile icon)
  useEffect(() => {
    if (!activeConversationId || !currentUser || !adapterRef.current) return;
    const hasUnread = messages.some(
      (m) =>
        m.conversationId === activeConversationId &&
        !m.attachment?.snap?.isSnap &&
        m.senderId !== currentUser.id &&
        !m.readBy.includes(currentUser.id)
    );
    if (hasUnread) {
      adapterRef.current.markConversationRead(activeConversationId).catch(() => {});
    }
  }, [activeConversationId, currentUser, messages]);

  // Clear delivered OS/tray notifications and Android inbox lines when viewing a chat
  useEffect(() => {
    if (activeTab !== 'chat' || !activeConversationId) return;
    clearConversationNotifications(activeConversationId).catch(() => {});
  }, [activeTab, activeConversationId]);

  const expireViewedInConversation = useCallback((convId: string) => {
    const userId = currentUserRef.current?.id;
    const adapter = adapterRef.current;
    if (!userId || !adapter) return;
    const toExpire = messagesRef.current.filter(
      (m) =>
        m.conversationId === convId &&
        !m.deleted &&
        m.type === 'text' &&
        !m.attachment?.snap?.isSnap &&
        !m.attachment?.rss?.isRss &&
        !m.attachment?.bot?.isBot &&
        !m.attachment?.poll?.isPoll &&
        !m.attachment?.call?.isCall &&
        !m.pinned &&
        m.deleteAfterViewing !== false &&
        !m.starredBy.includes(userId) &&
        !(m.expiredBy || []).includes(userId) &&
        m.senderId !== userId &&
        m.readBy.includes(userId)
    );
    if (toExpire.length === 0) return;
    const ids = toExpire.map((m) => m.id);
    const idSet = new Set(ids);
    setMessages((prev) =>
      prev.map((m) =>
        idSet.has(m.id)
          ? {
              ...m,
              deleted: true,
              text: '',
              expiredBy: Array.from(new Set([...(m.expiredBy || []), userId])),
            }
          : m
      )
    );
    adapter.expireViewedMessages?.(convId, ids).catch(() => {});
  }, []);

  // Expire viewed text messages immediately when leaving a chat or switching tabs
  useEffect(() => {
    const currentlyViewed = activeTab === 'chat' ? activeConversationId : null;
    const prevViewed = prevViewedConvRef.current;
    if (prevViewed && prevViewed !== currentlyViewed) {
      expireViewedInConversation(prevViewed);
    }
    prevViewedConvRef.current = currentlyViewed;
  }, [activeTab, activeConversationId, expireViewedInConversation]);

  // Best-effort expiry when closing or refreshing the browser tab
  useEffect(() => {
    const handleBeforeUnload = () => {
      const convId = prevViewedConvRef.current;
      if (convId) expireViewedInConversation(convId);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [expireViewedInConversation]);

  const profilesMap = useMemo(() => {
    const map = new Map<string, ChatUser>();
    for (const p of profiles) map.set(p.id, p);
    if (currentUser) map.set(currentUser.id, currentUser);
    return map;
  }, [profiles, currentUser]);

  const handleCallFinished = useCallback(async (summary: CallSignalSummary) => {
    const adapter = adapterRef.current;
    const me = currentUserRef.current;
    if (!adapter || !me) return;
    const label = summary.callType === 'video' ? 'Video call' : 'Voice call';
    const text =
      summary.status === 'missed'
        ? `Missed ${label.toLowerCase()}`
        : summary.status === 'declined'
        ? `Declined ${label.toLowerCase()}`
        : summary.status === 'canceled'
        ? `Canceled ${label.toLowerCase()}`
        : label;
    try {
      const saved = await adapter.sendMessage({
        id: `call_${summary.callId.replace(/-/g, '').slice(0, 22)}`,
        conversationId: summary.conversationId,
        text,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: summary.callId,
          name: text,
          mimeType: 'application/json',
          size: 0,
          url: '',
          call: {
            isCall: true,
            callType: summary.callType,
            status: summary.status,
            durationSeconds: summary.durationSeconds,
          },
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]
      );
    } catch {
      // Ignore transient call log persistence failures
    }
  }, []);

  const handleMissedCall = useCallback(
    (missed: MissedCallAlertInfo) => {
      const typeLabel = missed.callType === 'video' ? 'video call' : 'voice call';
      pushChatAlert({
        id: `missed_${missed.callId}`,
        conversationId: missed.conversationId,
        title: `Missed ${typeLabel}`,
        senderName: missed.isGroup ? missed.callerName : undefined,
        senderSeed: missed.callerId || missed.conversationId,
        avatarUrl: missed.avatarUrl,
        body: missed.isGroup
          ? `${missed.callerName} called ${missed.title}`
          : `${missed.callerName} tried to call you`,
        isGroup: missed.isGroup,
        isMissedCall: true,
        callType: missed.callType,
        createdAt: Date.now(),
      });
    },
    [pushChatAlert]
  );

  const sendRelayCallSignal = useCallback(async (signal: RelayCallSignalEnvelope) => {
    const adapter = adapterRef.current;
    if (!adapter?.sendCallSignal) return;
    await adapter.sendCallSignal(signal);
  }, []);

  const rtcCall = useWebRTCCall({
    currentUser,
    profilesMap,
    onNotify: showToast,
    onCallFinished: handleCallFinished,
    onMissedCall: handleMissedCall,
    sendRelaySignal: sendRelayCallSignal,
    alertsEnabled: notificationPrefs.enabled,
    soundEnabled: notificationPrefs.sound,
    desktopEnabled: notificationPrefs.desktop,
  });

  externalCallActionRef.current = rtcCall.handleExternalCallAction;
  relayCallSignalRef.current = rtcCall.handleRelaySignal;

  const handleStartCall = useCallback(
    (conv: ChatConversation | null, callType: CallType) => {
      if (!conv || !currentUser) return;
      if (
        isRssConversation(conv) ||
        isBotConversation(conv) ||
        isSpaceConversation(conv) ||
        isWebConversation(conv)
      )
        return;
      const display = getConversationDisplay(conv, currentUser.id, profilesMap);
      const targets = conv.participantIds
        .filter((pid) => pid !== currentUser.id)
        .map((pid) => {
          const p = profilesMap.get(pid);
          return {
            id: pid,
            name: p?.name || 'Contact',
            avatarUrl: p?.avatarUrl,
          };
        });
      if (targets.length === 0) {
        showToast('No other participants in this chat to call.');
        return;
      }
      rtcCall
        .startCall({
          conversationId: conv.id,
          conversationTitle: display.title,
          isGroup: conv.type === 'group',
          callType,
          targetUsers: targets,
        })
        .catch(() => {});
    },
    [currentUser, profilesMap, rtcCall, showToast]
  );

  startCallByConvIdRef.current = (conversationId: string, callType: CallType) => {
    const conv = conversations.find((c) => c.id === conversationId) || null;
    if (conv) {
      handleStartCall(conv, callType);
    }
  };

  const typingByConversation = useMemo(() => {
    const map = new Map<string, TypingState[]>();
    for (const [cid, list] of Object.entries(typingMap)) map.set(cid, list);
    return map;
  }, [typingMap]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeSpace = useMemo(() => {
    if (!activeConversationId) return null;
    return spaces.find((s) => s.id === activeConversationId) || null;
  }, [spaces, activeConversationId]);

  // Load local-first GVONE Spaces from IndexedDB on boot
  useEffect(() => {
    let active = true;
    listSpacesLocal()
      .then((list) => {
        if (active && list.length > 0) setSpaces(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Reconcile cloud Space conversations into local IndexedDB without overwriting local conflicts
  useEffect(() => {
    if (!currentUser) return;
    const spaceConvs = conversations.filter((c) => isSpaceConversation(c));
    if (spaceConvs.length === 0) return;

    let cancelled = false;
    (async () => {
      let changed = false;
      const nextMap = new Map(spacesRef.current.map((s) => [s.id, s]));

      for (const conv of spaceConvs) {
        const cfg = getSpaceConfig(conv);
        if (!cfg) continue;
        const stamp = `${cfg.revision}:${cfg.cloudFileId || ''}:${cfg.updatedAt || ''}`;
        const local = nextMap.get(conv.id) || null;
        if (local && reconciledSpaceRevsRef.current.get(conv.id) === stamp) {
          continue;
        }
        reconciledSpaceRevsRef.current.set(conv.id, stamp);
        if (!local) setHydratingSpaceId(conv.id);
        try {
          const reconciled = await reconcileCloudSpaceConversation(conv, local, adapterRef.current);
          if (reconciled) {
            nextMap.set(conv.id, reconciled);
            changed = true;
          }
        } finally {
          if (!cancelled) {
            setHydratingSpaceId((cur) => (cur === conv.id ? null : cur));
          }
        }
      }

      if (!cancelled && changed) {
        setSpaces(
          Array.from(nextMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        );
      }
    })().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [conversations, currentUser, mode]);

  // Flush queued Space cloud syncs when connectivity returns
  useEffect(() => {
    if (!connected || mode !== 'appwrite' || !currentUser) return;
    if (spacesRef.current.length === 0) return;
    flushPendingSpaceSyncs(spacesRef.current, adapterRef.current)
      .then((updated) => {
        setSpaces(updated);
      })
      .catch(() => {});
  }, [connected, mode, currentUser]);

  const activeThreadParent = useMemo(() => {
    if (!activeConversation) return null;
    const parentId = getThreadParentId(activeConversation);
    if (!parentId) return null;
    return conversations.find((c) => c.id === parentId) || null;
  }, [activeConversation, conversations]);

  const threadRootConversation = activeThreadParent || activeConversation;

  const childThreads = useMemo(() => {
    if (!threadRootConversation) return [];
    const expectedKey = makeThreadDirectKey(threadRootConversation.id);
    return conversations.filter((c) => c.directKey === expectedKey);
  }, [threadRootConversation, conversations]);

  const { messageCountsByConv, unreadCountsByConv } = useMemo(() => {
    const counts = new Map<string, number>();
    const unread = new Map<string, number>();
    const myId = currentUser?.id;
    for (const m of messages) {
      if (m.deleted || m.attachment?.snap?.isSnap) continue;
      counts.set(m.conversationId, (counts.get(m.conversationId) || 0) + 1);
      if (myId && m.senderId !== myId && !m.readBy.includes(myId)) {
        unread.set(m.conversationId, (unread.get(m.conversationId) || 0) + 1);
      }
    }
    return { messageCountsByConv: counts, unreadCountsByConv: unread };
  }, [messages, currentUser?.id]);

  const followedThreadSet = useMemo(() => new Set(followedThreadIds), [followedThreadIds]);
  const activeFollowingCount = useMemo(() => {
    const existingIds = new Set(conversations.map((c) => c.id));
    return followedThreadIds.filter((id) => existingIds.has(id)).length;
  }, [conversations, followedThreadIds]);

  const handleToggleFollowThread = useCallback(
    (targetId: string) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      const target = conversations.find((c) => c.id === targetId);
      const label = target
        ? isRssConversation(target)
          ? 'RSS feed'
          : getThreadParentId(target)
          ? 'thread'
          : target.type === 'group'
          ? 'group'
          : 'chat'
        : 'thread';
      const localKey = `relay_followed_threads_${mode}_${userId}`;
      const isCurrentlyFollowed = followedThreadIdsRef.current.includes(targetId);
      const next = isCurrentlyFollowed
        ? followedThreadIdsRef.current.filter((id) => id !== targetId)
        : Array.from(new Set([...followedThreadIdsRef.current, targetId]));

      followedThreadIdsRef.current = next;
      setFollowedThreadIds(next);
      try {
        localStorage.setItem(localKey, JSON.stringify(next));
      } catch {
        // Ignore
      }
      showToast(isCurrentlyFollowed ? `Unfollowed ${label}.` : `Following ${label}.`);

      adapterRef.current
        ?.setThreadFollowed?.(targetId, !isCurrentlyFollowed)
        .then((synced) => {
          if (currentUserRef.current?.id !== userId) return;
          followedThreadIdsRef.current = synced;
          setFollowedThreadIds(synced);
          try {
            localStorage.setItem(localKey, JSON.stringify(synced));
          } catch {
            // Ignore
          }
        })
        .catch(() => {});
    },
    [conversations, mode, showToast]
  );

  const activeMessages = useMemo(
    () =>
      activeConversationId
        ? messages
            .filter((m) => m.conversationId === activeConversationId && !m.attachment?.snap?.isSnap)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [messages, activeConversationId]
  );

  const activeScheduledMessages = useMemo(
    () =>
      activeConversationId
        ? scheduledMessages
            .filter((s) => s.conversationId === activeConversationId)
            .sort((a, b) => a.sendAt.localeCompare(b.sendAt))
        : [],
    [scheduledMessages, activeConversationId]
  );

  useEffect(() => {
    if (!currentUser) {
      setCalendarEvents([]);
      setThreadSortModes({});
      setThreadOrders({});
      return;
    }
    setCalendarEvents(loadCalendarEvents(mode, currentUser.id));
    setThreadSortModes(loadThreadSortModes(mode, currentUser.id));
    setThreadOrders(loadThreadOrders(mode, currentUser.id));
  }, [mode, currentUser?.id]);

  const handleChangeThreadSortMode = useCallback(
    (parentConversationId: string, nextMode: ChatSortMode) => {
      if (!currentUser) return;
      setThreadSortModes((prev) => {
        const updated = { ...prev, [parentConversationId]: nextMode };
        saveThreadSortModes(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const handleChangeThreadOrder = useCallback(
    (parentConversationId: string, nextIds: string[]) => {
      if (!currentUser) return;
      setThreadOrders((prev) => {
        const updated = { ...prev, [parentConversationId]: nextIds };
        saveThreadOrders(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const handleResetThreadOrder = useCallback(
    (parentConversationId: string) => {
      if (!currentUser) return;
      setThreadOrders((prev) => {
        const updated = { ...prev };
        delete updated[parentConversationId];
        saveThreadOrders(mode, currentUser.id, updated);
        return updated;
      });
    },
    [mode, currentUser]
  );

  const openTaskCount = useMemo(() => {
    let count = 0;
    for (const m of messages) {
      if (m.deleted) continue;
      if (m.attachment?.database?.isDatabase) {
        count += m.attachment.database.rows.filter((r) => !r.done).length;
      } else if (m.type === 'text' && m.text) {
        count += parseChecklistTasksFromMessage(m).filter((t) => !t.done).length;
      }
    }
    return count;
  }, [messages]);

  // Load workspace-scoped wiki metadata whenever currentUser changes
  useEffect(() => {
    setWikiStore(loadWikiStore(currentUser?.id));
  }, [currentUser?.id]);

  const updateWikiStore = useCallback(
    (updater: (prev: WikiStoreState) => WikiStoreState) => {
      setWikiStore((prev) => {
        const next = updater(prev);
        saveWikiStore(currentUser?.id, next);
        return next;
      });
    },
    [currentUser?.id]
  );

  const wikiIndex = useMemo(
    () => buildWikiIndex(messages, conversations, wikiStore),
    [messages, conversations, wikiStore]
  );

  const sidePeekMessage = useMemo(
    () => (sidePeekMessageId ? messages.find((m) => m.id === sidePeekMessageId) || null : null),
    [messages, sidePeekMessageId]
  );

  const activeSidePeekWikiPage = useMemo(() => {
    if (sidePeekWikiPageId) return wikiIndex.pagesById.get(sidePeekWikiPageId) || null;
    if (sidePeekMessageId) return wikiIndex.pagesById.get(msgPageId(sidePeekMessageId)) || null;
    return null;
  }, [sidePeekWikiPageId, sidePeekMessageId, wikiIndex.pagesById]);

  const sidePeekMembers = useMemo(() => {
    const targetMsg = sidePeekMessage || activeSidePeekWikiPage?.rawMessage || null;
    if (!targetMsg) return [];
    const conv = conversations.find((c) => c.id === targetMsg.conversationId);
    if (!conv) return currentUser ? [currentUser] : [];
    const list: ChatUser[] = [];
    const seen = new Set<string>();
    for (const pid of conv.participantIds) {
      if (seen.has(pid)) continue;
      seen.add(pid);
      const user = profilesMap.get(pid) || (currentUser && currentUser.id === pid ? currentUser : undefined);
      if (user) list.push(user);
    }
    return list;
  }, [sidePeekMessage, activeSidePeekWikiPage, conversations, profilesMap, currentUser]);

  const handleCreateWikiPage = useCallback(
    (title: string, parentId: string | null): WikiPageRecord => {
      const rawId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const now = new Date().toISOString();
      const authorId = currentUser?.id || 'local';
      const authorName = currentUser?.name || 'You';
      const customPage: CustomWikiPage = {
        id: rawId,
        title: title.trim() || 'Untitled page',
        content: `# ${title.trim() || 'Untitled page'}\n\n`,
        parentId,
        conversationId: activeConversationId || undefined,
        authorId,
        authorName,
        createdAt: now,
        updatedAt: now,
      };
      updateWikiStore((prev) => ({
        ...prev,
        customPages: [customPage, ...prev.customPages],
      }));
      const convTitle = activeConversationId
        ? conversations.find((c) => c.id === activeConversationId)?.title
        : undefined;
      return {
        id: wikiPageId(rawId),
        source: 'wiki',
        title: customPage.title,
        content: customPage.content,
        excerpt: buildPageExcerpt(customPage.content),
        parentId,
        conversationId: customPage.conversationId,
        conversationTitle: convTitle,
        authorId,
        authorName,
        createdAt: now,
        updatedAt: now,
        outgoingLinks: parseWikiLinks(customPage.content),
        backlinks: [],
        childrenIds: [],
      };
    },
    [currentUser?.id, currentUser?.name, activeConversationId, conversations, updateWikiStore]
  );

  const handleOpenWikiPage = useCallback((page: WikiPageRecord) => {
    if (page.source === 'message' && page.messageId) {
      setSidePeekWikiPageId(null);
      setSidePeekMessageId(page.messageId);
    } else {
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(page.id);
    }
  }, []);

  const handleOpenWikiLink = useCallback(
    (target: { title: string; id?: string }) => {
      const existing = resolveWikiLink(wikiIndex, target);
      if (existing) {
        handleOpenWikiPage(existing);
        return;
      }
      const created = handleCreateWikiPage(target.title, null);
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(created.id);
      showToast(`Created page "${created.title}".`);
    },
    [wikiIndex, handleOpenWikiPage, handleCreateWikiPage, showToast]
  );

  const handleOpenMessageAsPage = useCallback(
    (msg: ChatMessage) => {
      const canonicalId = msgPageId(msg.id);
      if (!wikiIndex.pagesById.has(canonicalId)) {
        updateWikiStore((prev) =>
          prev.promotedMessageIds.includes(msg.id)
            ? prev
            : { ...prev, promotedMessageIds: [...prev.promotedMessageIds, msg.id] }
        );
      }
      setSidePeekWikiPageId(null);
      setSidePeekMessageId(msg.id);
    },
    [wikiIndex.pagesById, updateWikiStore]
  );

  const handleMoveWikiPage = useCallback(
    (pageId: string, newParentId: string | null) => {
      if (wouldCreateCycle(pageId, newParentId, wikiIndex.pagesById)) {
        showToast('Cannot move a page inside itself or one of its sub-pages.');
        return;
      }
      updateWikiStore((prev) => ({
        ...prev,
        parentByPageId: { ...prev.parentByPageId, [pageId]: newParentId },
        customPages: pageId.startsWith('wiki:')
          ? prev.customPages.map((cp) =>
              wikiPageId(cp.id) === pageId ? { ...cp, parentId: newParentId } : cp
            )
          : prev.customPages,
      }));
    },
    [wikiIndex.pagesById, updateWikiStore, showToast]
  );

  const handleSaveWikiPage = useCallback(
    async (page: WikiPageRecord, nextTitle: string, nextContent: string) => {
      const rawId = stripWikiPrefix(page.id);
      const now = new Date().toISOString();
      updateWikiStore((prev) => ({
        ...prev,
        customPages: prev.customPages.map((cp) =>
          cp.id === rawId
            ? { ...cp, title: nextTitle.trim() || cp.title, content: nextContent, updatedAt: now }
            : cp
        ),
      }));
    },
    [updateWikiStore]
  );

  const handleDeleteWikiPage = useCallback(
    (pageId: string) => {
      const rawId = stripWikiPrefix(pageId);
      updateWikiStore((prev) => {
        const nextParents: Record<string, string | null> = {};
        for (const [k, v] of Object.entries(prev.parentByPageId)) {
          if (k === pageId) continue;
          nextParents[k] = v === pageId ? null : v;
        }
        return {
          ...prev,
          customPages: prev.customPages
            .filter((cp) => cp.id !== rawId)
            .map((cp) => (cp.parentId === pageId ? { ...cp, parentId: null } : cp)),
          parentByPageId: nextParents,
        };
      });
      if (sidePeekWikiPageId === pageId) {
        setSidePeekWikiPageId(null);
      }
    },
    [updateWikiStore, sidePeekWikiPageId]
  );

  const activeHeaderSnapStatus = useMemo<'unopened' | 'replay' | 'sent' | null>(() => {
    if (!activeConversationId || !currentUser) return null;
    let status: 'unopened' | 'replay' | 'sent' | null = null;
    for (const m of messages) {
      if (m.conversationId !== activeConversationId || m.deleted) continue;
      const snap = m.attachment?.snap;
      if (!snap?.isSnap || !m.attachment?.url) continue;
      if (m.senderId === currentUser.id) {
        if (!status) status = 'sent';
        continue;
      }
      const views = snap.views[currentUser.id] || 0;
      const replayed = Boolean(snap.replayedBy?.includes(currentUser.id));
      if (views === 0) return 'unopened';
      if (views === 1 && !replayed) status = 'replay';
    }
    return status;
  }, [messages, activeConversationId, currentUser]);

  const starredMessages = useMemo(() => {
    if (!currentUser) return [];
    return messages
      .filter((m) => !m.attachment?.snap?.isSnap && m.starredBy.includes(currentUser.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [messages, currentUser]);

  const totalUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return messages.filter(
      (m) =>
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id)
    ).length;
  }, [messages, currentUser]);

  const unmutedUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    const mutedIds = new Set(
      conversations
        .filter((c) => c.mutedBy.includes(currentUser.id))
        .map((c) => c.id)
    );
    return messages.filter(
      (m) =>
        m.senderId !== currentUser.id &&
        !m.deleted &&
        !m.attachment?.snap?.isSnap &&
        !m.readBy.includes(currentUser.id) &&
        !mutedIds.has(m.conversationId)
    ).length;
  }, [messages, conversations, currentUser]);

  useEffect(() => {
    updateDocumentTitleUnread(
      notificationPrefs.enabled ? unmutedUnreadCount : 0,
      notificationPrefs.enabled && notificationPrefs.badge
    );
  }, [notificationPrefs.enabled, notificationPrefs.badge, unmutedUnreadCount]);

  const contactsCount = useMemo(
    () => (currentUser ? profiles.filter((p) => p.id !== currentUser.id).length : 0),
    [profiles, currentUser]
  );

  const activePostModal = useMemo(
    () => (activePostModalId ? profilePosts.find((p) => p.id === activePostModalId) || null : null),
    [profilePosts, activePostModalId]
  );

  const activePeerPosts = useMemo(() => {
    if (
      !activeConversation ||
      !currentUser ||
      isRssConversation(activeConversation) ||
      isSpaceConversation(activeConversation) ||
      isWebConversation(activeConversation)
    )
      return [];
    if (activeConversation.type === 'group') {
      const memberSet = new Set(activeConversation.participantIds);
      return profilePosts
        .filter((p) => memberSet.has(p.authorId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const display = getConversationDisplay(activeConversation, currentUser.id, profilesMap);
    if (!display.peer) return [];
    return profilePosts
      .filter((p) => p.authorId === display.peer!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeConversation, currentUser, profilesMap, profilePosts]);

  const statusGroups = useMemo<StatusAuthorGroup[]>(() => {
    if (!currentUser) return [];
    const now = Date.now();
    const byAuthor = new Map<string, UserStatus[]>();
    for (const s of statuses) {
      if (new Date(s.expiresAt).getTime() <= now) continue;
      const list = byAuthor.get(s.authorId) || [];
      list.push(s);
      byAuthor.set(s.authorId, list);
    }
    const groups: StatusAuthorGroup[] = [];
    for (const [authorId, list] of byAuthor.entries()) {
      const sorted = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const user = profilesMap.get(authorId) || (authorId === currentUser.id ? currentUser : undefined);
      groups.push({
        authorId,
        authorName: user?.name || sorted[0].authorName || 'Member',
        avatarUrl: user?.avatarUrl || '',
        statuses: sorted,
      });
    }
    return groups.sort((a, b) => {
      if (a.authorId === currentUser.id) return -1;
      if (b.authorId === currentUser.id) return 1;
      const aUnseen = a.statuses.some((s) => !s.viewedBy.includes(currentUser.id));
      const bUnseen = b.statuses.some((s) => !s.viewedBy.includes(currentUser.id));
      if (aUnseen !== bUnseen) return aUnseen ? -1 : 1;
      const aLatest = a.statuses[a.statuses.length - 1]?.createdAt || '';
      const bLatest = b.statuses[b.statuses.length - 1]?.createdAt || '';
      return bLatest.localeCompare(aLatest);
    });
  }, [statuses, profilesMap, currentUser]);

  const handleRequestPhoneOtp = async (phone: string) => {
    if (!adapterRef.current) throw new Error('Backend not ready.');
    return adapterRef.current.requestPhoneOtp(phone);
  };

  const handleVerifyPhoneOtp = async (tokenId: string, secret: string, name?: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.verifyPhoneOtp(tokenId, secret, name);
    applyBootstrap(res);
  };

  const handleSignInWithPhone = async (phone: string, name?: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signInWithPhone(phone, name);
    applyBootstrap(res);
  };

  const handleSignIn = async (email: string, password: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signIn(email, password);
    applyBootstrap(res);
  };

  const handleSignUp = async (name: string, email: string, password: string) => {
    if (!adapterRef.current) return;
    const res = await adapterRef.current.signUp(name, email, password);
    applyBootstrap(res);
  };

  const handleSignOut = async () => {
    try {
      await adapterRef.current?.signOut();
    } catch {
      // Allow signing out cleanly even while offline
    }
    await Promise.all([
      clearOfflineSnapshot(scopeKeyRef.current),
      clearOfflineMediaCache(),
    ]).catch(() => {});
    liveSessionVerifiedRef.current = false;
    outboxRef.current = [];
    setQueuedCount(0);
    setCurrentUser(null);
    setConversations([]);
    setMessages([]);
    setProfiles([]);
    setActiveConversationId(null);
    setInfoOpen(false);
    setThreadsOpen(false);
    setFollowedThreadIds([]);
    setThreadSortModes({});
    setThreadOrders({});
    setProfilePosts([]);
    setActivePostModalId(null);
    setStatuses([]);
    setScheduledMessages([]);
    setCalendarEvents([]);
    setCalendarEventModal({ open: false, editingEvent: null });
    setWorkspaceHubOpen(false);
    setThreadsSubTabOverride(null);
    setPollModalOpen(false);
    setDatabaseModalOpen(false);
    setSidePeekMessageId(null);
    setScheduleModalOpen(false);
    setGlobalSearchOpen(false);
    setForwardingMessage(null);
    setStatusViewerAuthorId(null);
    setStatusComposerOpen(false);
    setAlertItems([]);
    if (currentUserRef.current?.id && isCapacitorNative()) {
      unregisterFcmTokenWithServer(currentUserRef.current.id).catch(() => {});
    }
    stopNativeBackgroundNotifier();
    hasBootedRef.current = false;
    seenMessageIdsRef.current.clear();
  };

  const handleUpdateProfile = async (name: string, about: string, avatarUrl?: string) => {
    if (!adapterRef.current) return;
    const updated = await adapterRef.current.updateProfile(name, about, avatarUrl);
    setCurrentUser(updated);
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSavedProfiles(rememberProfile(updated, mode));
  };

  const handleUploadAvatar = async (file: File) => {
    if (!adapterRef.current || !currentUserRef.current) {
      throw new Error('Sign in to update your profile photo.');
    }
    const prepared = await prepareAvatarFile(file);
    const uploaded = await adapterRef.current.uploadAttachment(prepared);
    const me = currentUserRef.current;
    await handleUpdateProfile(me.name, me.about, uploaded.url);
    showToast('Profile photo updated.');
  };

  const handleRemoveAvatar = async () => {
    if (!adapterRef.current || !currentUserRef.current) {
      throw new Error('Sign in to update your profile photo.');
    }
    const me = currentUserRef.current;
    await handleUpdateProfile(me.name, me.about, '');
    showToast('Profile photo removed.');
  };

  const handleCreatePost = async (caption: string, file?: File) => {
    if (!adapterRef.current?.createProfilePost) {
      throw new Error('Posting is not available right now.');
    }
    const created = await adapterRef.current.createProfilePost(caption, file);
    setProfilePosts((prev) => {
      const exists = prev.some((p) => p.id === created.id);
      const next = exists ? prev.map((p) => (p.id === created.id ? created : p)) : [created, ...prev];
      return next.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    showToast('Post shared to your profile.');
  };

  const handleCreateStatus = async (input: { caption: string; file?: File; bgColor?: StatusBgKey }) => {
    if (!adapterRef.current?.createStatus) {
      throw new Error('Statuses are not available right now.');
    }
    const created = await adapterRef.current.createStatus(input);
    setStatuses((prev) => {
      const exists = prev.some((s) => s.id === created.id);
      const next = exists ? prev.map((s) => (s.id === created.id ? created : s)) : [...prev, created];
      return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    });
    showToast('Status shared for 24 hours.');
  };

  const handleMarkStatusViewed = useCallback((statusId: string) => {
    const myId = currentUserRef.current?.id;
    if (!myId || !adapterRef.current?.markStatusViewed) return;
    setStatuses((prev) =>
      prev.map((s) =>
        s.id === statusId && !s.viewedBy.includes(myId)
          ? { ...s, viewedBy: [...s.viewedBy, myId] }
          : s
      )
    );
    adapterRef.current
      .markStatusViewed(statusId)
      .then((updated) => {
        if (updated) {
          setStatuses((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleLikeStatus = useCallback((statusId: string) => {
    const myId = currentUserRef.current?.id;
    if (!myId || !adapterRef.current?.toggleLikeStatus) return;
    setStatuses((prev) =>
      prev.map((s) => {
        if (s.id !== statusId) return s;
        const liked = s.likes.includes(myId);
        return {
          ...s,
          likes: liked ? s.likes.filter((id) => id !== myId) : [...s.likes, myId],
        };
      })
    );
    adapterRef.current
      .toggleLikeStatus(statusId)
      .then((updated) => {
        if (updated) {
          setStatuses((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        }
      })
      .catch(() => {});
  }, []);

  const handleDeleteStatus = useCallback(
    async (statusId: string) => {
      if (!adapterRef.current?.deleteStatus) return;
      await adapterRef.current.deleteStatus(statusId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      showToast('Status deleted.');
    },
    [showToast]
  );

  const handleReplyToStatus = useCallback(
    async (authorId: string, status: UserStatus, text: string) => {
      const adapter = adapterRef.current;
      const myUser = currentUserRef.current;
      if (!adapter || !myUser) return;
      const conv = await adapter.ensureDirectConversation(authorId);
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      const clientId = generateClientId();
      const author = profilesMap.get(authorId);
      const snippet = status.caption?.trim()
        ? status.caption.trim().slice(0, 72)
        : status.media?.mimeType?.startsWith('video/')
          ? 'Video status'
          : 'Photo status';
      const confirmed = await adapter.sendMessage({
        id: clientId,
        conversationId: conv.id,
        text,
        type: 'text',
        replyPreview: `Status · ${snippet}`,
        replySenderName: author?.name || status.authorName,
        deleteAfterViewing: false,
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      showToast(`Reply sent to ${(author?.name || status.authorName).split(' ')[0]}.`);
    },
    [profilesMap, showToast]
  );

  const handleToggleLikePost = useCallback(
    (postId: string) => {
      const myId = currentUserRef.current?.id;
      if (!myId || !adapterRef.current?.toggleLikeProfilePost) return;
      const previous = profilePosts.find((p) => p.id === postId);
      setProfilePosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const liked = p.likes.includes(myId);
          return {
            ...p,
            likes: liked ? p.likes.filter((id) => id !== myId) : [...p.likes, myId],
          };
        })
      );
      adapterRef.current
        .toggleLikeProfilePost(postId)
        .then((updated) => {
          if (updated) {
            setProfilePosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          }
        })
        .catch(() => {
          if (previous) {
            setProfilePosts((prev) => prev.map((p) => (p.id === previous.id ? previous : p)));
          }
          showToast('Could not update like.');
        });
    },
    [profilePosts, showToast]
  );

  const handleDeletePost = async (postId: string) => {
    if (!adapterRef.current?.deleteProfilePost) return;
    await adapterRef.current.deleteProfilePost(postId);
    setProfilePosts((prev) => prev.filter((p) => p.id !== postId));
    setActivePostModalId((cur) => (cur === postId ? null : cur));
    showToast('Post deleted.');
  };

  const handleSwitchProfile = async (profile: SavedProfileEntry) => {
    if (!adapterRef.current) return;
    if (profile.mode === 'local' && mode === 'local') {
      setSwitchingProfileId(profile.id);
      try {
        const res = profile.phone
          ? await adapterRef.current.signInWithPhone(profile.phone, profile.name)
          : await adapterRef.current.signUp(profile.name, profile.email, '');
        setActiveConversationId(null);
        setInfoOpen(false);
        setThreadsOpen(false);
        applyBootstrap(res);
        showToast(`Switched to ${res.user.name}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not switch profile.');
      } finally {
        setSwitchingProfileId(null);
      }
      return;
    }

    // Appwrite Cloud mode: sign out cleanly and pre-fill credentials for secure re-auth
    setAuthPrefill({
      email: profile.email || undefined,
      phone: profile.phone || undefined,
      name: profile.name,
    });
    await handleSignOut();
    showToast(`Sign in to continue as ${profile.name}.`);
  };

  const handleAddAccount = async () => {
    setAuthPrefill(null);
    await handleSignOut();
  };

  const handleRemoveSavedProfile = (profileId: string) => {
    setSavedProfiles(removeSavedProfile(profileId, mode));
  };

  const handleStartDirect = async (targetUserId: string) => {
    if (!adapterRef.current) return;
    const conv = await adapterRef.current.ensureDirectConversation(targetUserId);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
    setActiveConversationId(conv.id);
    setInfoOpen(false);
    setThreadsOpen(false);
    setActiveTab('chat');
  };

  const handleCreateGroup = async (title: string, description: string, participantIds: string[]) => {
    if (!adapterRef.current) return;
    const conv = await adapterRef.current.createGroupConversation(title, description, participantIds);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
    setActiveConversationId(conv.id);
    setInfoOpen(false);
    setThreadsOpen(false);
    setActiveTab('chat');
  };

  const handleSyncRssFeed = useCallback(
    async (
      conv: ChatConversation,
      opts?: { silent?: boolean; maxNew?: number; prefetchedItems?: FetchedRssItem[] }
    ) => {
      const adapter = adapterRef.current;
      const feedUrl = getRssFeedUrl(conv);
      if (!adapter || !feedUrl || syncingRssRef.current.has(conv.id)) return;

      syncingRssRef.current.add(conv.id);
      setSyncingRssIds((prev) => (prev.includes(conv.id) ? prev : [...prev, conv.id]));
      lastRssSyncRef.current.set(conv.id, Date.now());

      try {
        const items = opts?.prefetchedItems ?? (await fetchRssFeed(feedUrl)).items;
        const existingKeys = new Set<string>();
        for (const m of messagesRef.current) {
          if (m.conversationId !== conv.id) continue;
          const rss = m.attachment?.rss;
          if (!rss?.isRss) continue;
          if (rss.guid) existingKeys.add(rss.guid);
          if (rss.link) existingKeys.add(rss.link);
        }

        const maxNew = opts?.maxNew ?? 8;
        const unseen = items
          .filter((item) => {
            const key = item.guid || item.link;
            if (!key) return false;
            return !existingKeys.has(item.guid) && !existingKeys.has(item.link);
          })
          .slice(0, maxNew)
          .reverse();

        if (unseen.length === 0) {
          if (!opts?.silent) showToast('RSS feed is already up to date.');
          return;
        }

        let posted = 0;
        let failed = 0;
        let lastPostError = '';
        for (const item of unseen) {
          try {
            const confirmed = await adapter.sendMessage({
              id: generateClientId(),
              conversationId: conv.id,
              text: item.title,
              type: 'text',
              deleteAfterViewing: false,
              attachment: {
                id: (item.guid || item.link || generateClientId()).slice(0, 80),
                name: item.title,
                mimeType: 'application/rss+xml',
                size: 0,
                url: item.link,
                rss: {
                  isRss: true,
                  guid: item.guid,
                  title: item.title,
                  link: item.link,
                  summary: item.summary,
                  sourceName: conv.title || 'RSS Feed',
                  imageUrl: item.imageUrl,
                  pubDate: item.pubDate,
                },
              },
            });
            setMessages((prev) =>
              prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
            );
            posted += 1;
          } catch (postErr) {
            failed += 1;
            if (!lastPostError && postErr instanceof Error && postErr.message) {
              lastPostError = postErr.message;
            }
          }
        }

        if (!opts?.silent) {
          if (posted > 0 && failed === 0) {
            showToast(`Posted ${posted} new ${posted === 1 ? 'article' : 'articles'}.`);
          } else if (posted > 0 && failed > 0) {
            showToast(`Posted ${posted} ${posted === 1 ? 'article' : 'articles'} (${failed} failed).`);
          } else if (posted === 0 && failed > 0) {
            showToast(
              lastPostError
                ? `Fetched articles, but failed to post: ${lastPostError}`
                : 'Fetched RSS articles, but could not post them to this chat.'
            );
          }
        }
      } catch (err) {
        if (!opts?.silent) {
          showToast(err instanceof Error ? err.message : 'Could not fetch RSS feed.');
        }
      } finally {
        syncingRssRef.current.delete(conv.id);
        setSyncingRssIds((prev) => prev.filter((id) => id !== conv.id));
      }
    },
    [showToast]
  );

  const handleCreateRss = async (
    title: string,
    feedUrl: string,
    participantIds: string[],
    prefetchedItems?: FetchedRssItem[]
  ) => {
    if (!adapterRef.current) return;
    const conv = adapterRef.current.createRssConversation
      ? await adapterRef.current.createRssConversation(title, feedUrl, participantIds)
      : await adapterRef.current.createGroupConversation(title, feedUrl, participantIds);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
    setActiveConversationId(conv.id);
    setInfoOpen(false);
    setThreadsOpen(false);
    setActiveTab('chat');
    showToast(`RSS bot "${conv.title}" created.`);
    if (!prefetchedItems || prefetchedItems.length > 0) {
      handleSyncRssFeed(conv, { maxNew: 5, prefetchedItems }).catch(() => {});
    }
  };

  const handleRefreshMcpTools = useCallback(
    async (conv: ChatConversation) => {
      const cfg = getBotConfig(conv);
      if (!cfg || cfg.provider !== 'mcp' || !cfg.endpoint) return;
      try {
        const apiKey = loadBotKey(conv.id) || undefined;
        const res = await fetchMcpTools({ endpoint: cfg.endpoint, apiKey });
        saveCachedMcpTools(conv.id, res.tools);
        setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: res.tools }));
        showToast(`Loaded ${res.tools.length} MCP ${res.tools.length === 1 ? 'tool' : 'tools'}.`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not refresh MCP tools.');
      }
    },
    [showToast]
  );

  const refreshingAppRef = useRef(false);
  const handleRefreshAll = useCallback(async () => {
    const adapter = adapterRef.current;
    if (!adapter || refreshingAppRef.current) return;
    refreshingAppRef.current = true;
    setIsRefreshingApp(true);
    try {
      await flushOutbox().catch(() => {});
      const res = await adapter.restoreSession();
      if (res) {
        applyBootstrap(res);
      }
      await refreshNotificationPermission().catch(() => {});
      const openConv = activeConvRef.current
        ? conversationsRef.current.find((c) => c.id === activeConvRef.current)
        : undefined;
      if (openConv && isRssConversation(openConv)) {
        await handleSyncRssFeed(openConv, { silent: true, maxNew: 8 });
      }
      showToast('Chats refreshed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not refresh chats.');
    } finally {
      refreshingAppRef.current = false;
      setIsRefreshingApp(false);
    }
  }, [applyBootstrap, flushOutbox, handleSyncRssFeed, showToast]);

  const reloadingChatRef = useRef(false);
  const handleReloadActiveChat = useCallback(async () => {
    const adapter = adapterRef.current;
    const convId = activeConvRef.current;
    if (!adapter || !convId || reloadingChatRef.current) return;
    const conv = conversationsRef.current.find((c) => c.id === convId);
    if (!conv) return;

    reloadingChatRef.current = true;
    setIsReloadingChat(true);
    try {
      if (isRssConversation(conv)) {
        await handleSyncRssFeed(conv, { maxNew: 8 });
        return;
      }
      const cfg = isBotConversation(conv) ? getBotConfig(conv) : null;
      if (cfg?.provider === 'mcp') {
        await handleRefreshMcpTools(conv);
      }
      await flushOutbox().catch(() => {});
      const res = await adapter.restoreSession();
      if (res) {
        applyBootstrap(res);
      }
      if (cfg?.provider !== 'mcp') {
        showToast('Conversation refreshed.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reload conversation.');
    } finally {
      reloadingChatRef.current = false;
      setIsReloadingChat(false);
    }
  }, [applyBootstrap, flushOutbox, handleRefreshMcpTools, handleSyncRssFeed, showToast]);

  const handleCreateBot = async (input: CreateBotInput) => {
    const adapter = adapterRef.current;
    if (!adapter) return;
    const configJson = serializeBotConfig(input.config);
    const conv = adapter.createBotConversation
      ? await adapter.createBotConversation(input.config.botName, configJson, input.participantIds)
      : await adapter.createGroupConversation(input.config.botName, configJson, input.participantIds);

    if (input.apiKey) {
      saveBotKey(conv.id, input.apiKey, input.rememberOnDevice);
    }
    if (input.mcpRouterApiKey) {
      saveBotRouterKey(conv.id, input.mcpRouterApiKey, input.rememberOnDevice);
    }
    if (input.mcpTools && input.mcpTools.length > 0) {
      saveCachedMcpTools(conv.id, input.mcpTools);
      setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: input.mcpTools! }));
    }
    setBotKeyVersion((v) => v + 1);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
    setActiveConversationId(conv.id);
    setInfoOpen(false);
    setThreadsOpen(false);
    setActiveTab('chat');
    showToast(`AI Bot "${conv.title}" created.`);

    // Post a concise welcome message from the bot
    const welcomeText =
      input.config.provider === 'mcp'
        ? input.mcpTools && input.mcpTools.length > 0
          ? `Connected with ${input.mcpTools.length} MCP ${
              input.mcpTools.length === 1 ? 'tool' : 'tools'
            }. Tap a tool below the composer or send a message to get started.`
          : 'MCP Server connected. Send /tools to discover available tools.'
        : `Hi! I'm ${input.config.botName} (${input.config.model || 'default'}). Send a message to start chatting.`;
    try {
      const welcome = await adapter.sendMessage({
        id: generateClientId(),
        conversationId: conv.id,
        text: welcomeText,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: input.config.botName,
          mimeType: 'application/json',
          size: 0,
          url: '',
          bot: {
            isBot: true,
            provider: input.config.provider,
            botName: input.config.botName,
            model: input.config.model,
          },
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === welcome.id) ? prev : [...prev, { ...welcome, pending: false }]
      );
    } catch {
      // Non-fatal welcome message
    }
  };

  const openNewSpaceModal = useCallback(() => {
    setNewChatInitialTab('space');
    setNewChatOpen(true);
  }, []);

  const openNewWebModal = useCallback(() => {
    setNewChatInitialTab('web');
    setNewChatOpen(true);
  }, []);

  const webConversations = useMemo(
    () =>
      conversations.filter(
        (c) => isWebConversation(c) && !c.archivedBy.includes(currentUser?.id || '')
      ),
    [conversations, currentUser?.id]
  );

  const handleUpdateWeb = useCallback(
    async (conversationId: string, patch: { title: string; config: WebConversationConfig }) => {
      const configJson = serializeWebConfig(patch.config);
      const hostLabel = getWebHostLabel(patch.config.url);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                title: patch.title,
                description: configJson,
                lastMessageText: hostLabel,
                lastMessageAt: new Date().toISOString(),
              }
            : c
        )
      );
      await adapterRef.current?.updateConversationMeta?.(conversationId, {
        title: patch.title,
        description: configJson,
        lastMessageText: hostLabel,
      });
    },
    []
  );

  const handleCreateWeb = useCallback(
    async (input: CreateWebInput) => {
      const adapter = adapterRef.current;
      const me = currentUserRef.current;
      if (!adapter || !me) throw new Error('Sign in before opening a website.');

      const safeUrl = getSafeWebUrl(input.url);
      if (!safeUrl) throw new Error('Enter a valid http:// or https:// website URL.');

      const hasCustomTitle = Boolean(input.title?.trim());
      const hasCustomDesc = Boolean(input.description?.trim());
      const initialTitle = (input.title?.trim() || getWebHostLabel(safeUrl)).slice(0, 80);
      const initialDesc = (input.description?.trim() || '').slice(0, 240);
      const now = new Date().toISOString();
      const webConfig: WebConversationConfig = {
        kind: 'gvone-web',
        url: safeUrl,
        title: initialTitle,
        description: initialDesc,
        category: input.category || 'custom',
        faviconUrl: getFaviconForUrl(safeUrl) || undefined,
        updatedAt: now,
      };
      const configJson = serializeWebConfig(webConfig);

      const conv = adapter.createWebConversation
        ? await adapter.createWebConversation(initialTitle, configJson, input.participantIds)
        : await adapter.createGroupConversation(initialTitle, configJson, input.participantIds);

      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
      setShowSpacesHomeMobile(false);
      setShowWebHomeMobile(false);
      setActiveConversationId(conv.id);
      setInfoOpen(false);
      setThreadsOpen(false);
      setActiveTab('chat');
      showToast(`Opened "${initialTitle}".`);

      // Enrich title, description, and favicon asynchronously without blocking navigation
      void fetchWebPreview(safeUrl)
        .then((preview) => {
          const latest = conversationsRef.current.find((c) => c.id === conv.id);
          if (!latest || latest.archivedBy.includes(me.id)) return;
          const currentCfg = getWebConfig(latest);
          if (!currentCfg || currentCfg.url !== safeUrl) return;
          const nextTitle = hasCustomTitle
            ? currentCfg.title
            : (preview.title || currentCfg.title || getWebHostLabel(safeUrl)).slice(0, 80);
          const nextDesc = hasCustomDesc
            ? currentCfg.description
            : (preview.description || currentCfg.description || '').slice(0, 240);
          const nextFavicon = preview.faviconUrl || currentCfg.faviconUrl;
          const nextUrl = preview.url && getSafeWebUrl(preview.url) ? preview.url : currentCfg.url;
          if (
            nextTitle === currentCfg.title &&
            nextDesc === currentCfg.description &&
            nextFavicon === currentCfg.faviconUrl &&
            nextUrl === currentCfg.url
          ) {
            return;
          }
          void handleUpdateWeb(conv.id, {
            title: nextTitle,
            config: {
              ...currentCfg,
              url: nextUrl,
              title: nextTitle,
              description: nextDesc,
              faviconUrl: nextFavicon,
              updatedAt: new Date().toISOString(),
            },
          });
        })
        .catch(() => {});
    },
    [handleUpdateWeb, showToast]
  );

  const handleOpenWebUrlFromChat = useCallback(
    (rawUrl: string) => {
      const safeUrl = getSafeWebUrl(rawUrl);
      if (!safeUrl) {
        showToast('Invalid website link.');
        return;
      }
      const me = currentUserRef.current;
      const originatingId = activeConvRef.current;
      const normalizedTarget = safeUrl.replace(/\/$/, '');

      // Reuse any existing non-archived Web conversation for this URL to avoid duplicates
      const existing = conversationsRef.current.find((c) => {
        if (!isWebConversation(c)) return false;
        if (me && c.archivedBy.includes(me.id)) return false;
        const cfg = getWebConfig(c);
        return Boolean(cfg?.url && cfg.url.replace(/\/$/, '') === normalizedTarget);
      });

      if (originatingId && originatingId !== existing?.id) {
        setWebReturnConvId(originatingId);
      }

      if (existing) {
        setShowSpacesHomeMobile(false);
        setShowWebHomeMobile(false);
        setActiveConversationId(existing.id);
        setInfoOpen(false);
        setThreadsOpen(false);
        setActiveTab('chat');
        return;
      }

      void handleCreateWeb({
        url: safeUrl,
        category: 'custom',
        participantIds: [],
      }).catch((err: unknown) => {
        showToast(err instanceof Error ? err.message : 'Could not open website link.');
      });
    },
    [handleCreateWeb, showToast]
  );

  const handleQuickOpenWebUrl = useCallback(
    async (url: string, name?: string, description?: string, category: WebCategory = 'tools') => {
      setWebReturnConvId(null);
      await handleCreateWeb({
        url,
        title: name,
        description,
        category,
        participantIds: [],
      });
    },
    [handleCreateWeb]
  );

  const handleRenameWeb = useCallback(
    async (conversationId: string, newTitle: string) => {
      const trimmed = newTitle.trim().slice(0, 80);
      if (!trimmed) return;
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;
      const existing = getWebConfig(conv) || {
        kind: 'gvone-web' as const,
        url: '',
        title: conv.title,
        description: '',
        category: 'custom' as WebCategory,
        updatedAt: new Date().toISOString(),
      };
      await handleUpdateWeb(conversationId, {
        title: trimmed,
        config: { ...existing, title: trimmed, updatedAt: new Date().toISOString() },
      });
      showToast(`Renamed to "${trimmed}".`);
    },
    [handleUpdateWeb, showToast]
  );

  const handleDeleteWeb = useCallback(
    async (conversationId: string) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId && currentUserRef.current
            ? { ...c, archivedBy: Array.from(new Set([...c.archivedBy, currentUserRef.current.id])) }
            : c
        )
      );
      if (webReturnConvId === conversationId) {
        setWebReturnConvId(null);
      }
      if (activeConvRef.current === conversationId) {
        setActiveConversationId(null);
      }
      adapterRef.current?.toggleConversationPref(conversationId, 'archivedBy', true).catch(() => {});
      showToast('Website removed from your list.');
    },
    [showToast, webReturnConvId]
  );

  const handleSpaceChange = useCallback(
    async (updated: SpaceRecord, options?: { syncCloud?: boolean }) => {
      await saveSpaceLocal(updated);
      setSpaces((prev) => {
        const exists = prev.some((s) => s.id === updated.id);
        const next = exists
          ? prev.map((s) => (s.id === updated.id ? updated : s))
          : [updated, ...prev];
        return next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      });

      if (options?.syncCloud && adapterRef.current) {
        const synced = await syncSpaceToCloud(updated, adapterRef.current);
        setSpaces((prev) =>
          prev
            .map((s) => (s.id === synced.id ? synced : s))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        );
        if (synced.syncState === 'synced') {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === synced.id
                ? {
                    ...c,
                    title: synced.name,
                    description: serializeSpaceConfig(buildConversationConfigFromSpace(synced)),
                    lastMessageText: `Space v${synced.version} synced`,
                    lastMessageAt: synced.updatedAt,
                  }
                : c
            )
          );
          showToast(`Space v${synced.version} synced to Appwrite.`);
        } else if (synced.syncState === 'pending') {
          showToast('Saved locally. Cloud sync queued for when you are back online.');
        } else {
          showToast('Saved locally in this browser.');
        }
      }
    },
    [showToast]
  );

  const createAndStoreSpace = useCallback(
    async (params: {
      spaceId: string;
      name: string;
      description: string;
      category: SpaceRecord['category'];
      files: SpaceRecord['files'];
      provider?: SpaceRecord['provider'];
      model?: string;
      endpoint?: string;
      participantIds: string[];
      prompt?: string;
      note: string;
    }) => {
      const adapter = adapterRef.current;
      const me = currentUserRef.current;
      if (!adapter || !me) throw new Error('Sign in before creating a Space.');

      const check = validateSpaceFiles(params.files, params.spaceId, params.name);
      if (!check.valid || !check.sanitizedManifest) {
        throw new Error(check.errors[0] || 'Space files failed validation.');
      }

      const now = new Date().toISOString();
      const baseConfig = {
        kind: 'gvone-space' as const,
        spaceId: params.spaceId,
        name: check.sanitizedManifest.name,
        description: params.description,
        category: params.category,
        version: '1.0.0',
        revision: 1,
        provider: params.provider,
        model: params.model,
        endpoint: params.endpoint,
        permissions: check.sanitizedManifest.permissions,
        updatedAt: now,
      };
      const configJson = serializeSpaceConfig(baseConfig);

      const conv = adapter.createSpaceConversation
        ? await adapter.createSpaceConversation(
            check.sanitizedManifest.name,
            configJson,
            params.participantIds
          )
        : await adapter.createGroupConversation(
            check.sanitizedManifest.name,
            configJson,
            params.participantIds
          );

      const record: SpaceRecord = {
        id: conv.id,
        spaceId: params.spaceId,
        name: check.sanitizedManifest.name,
        description: params.description,
        category: params.category,
        version: '1.0.0',
        revision: 1,
        cloudRevision: 0,
        syncState: adapter.mode === 'appwrite' ? 'pending' : 'local',
        provider: params.provider,
        model: params.model,
        endpoint: params.endpoint,
        files: {
          ...params.files,
          'manifest.json': JSON.stringify(check.sanitizedManifest, null, 2),
        },
        manifest: check.sanitizedManifest,
        createdBy: me.id,
        createdAt: now,
        updatedAt: now,
      };

      await saveSpaceLocal(record);
      await saveSpaceVersion({
        spaceId: record.spaceId,
        version: '1.0.0',
        revision: 1,
        note: params.note,
        prompt: params.prompt,
        changedFiles: [
          'manifest.json',
          'index.html',
          'style.css',
          'app.js',
          'data-schema.json',
          'metadata.json',
        ],
        files: record.files,
        createdAt: now,
      });

      setSpaces((prev) =>
        [record, ...prev.filter((s) => s.id !== record.id)].sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt)
        )
      );
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
      setShowSpacesHomeMobile(false);
      setActiveConversationId(conv.id);
      setInfoOpen(false);
      setThreadsOpen(false);
      setActiveTab('chat');
      showToast(`Space "${record.name}" created.`);

      // Sync full bundle to Appwrite Storage in background
      if (adapter.mode === 'appwrite') {
        syncSpaceToCloud(record, adapter)
          .then((synced) => {
            setSpaces((prev) => prev.map((s) => (s.id === synced.id ? synced : s)));
            if (synced.syncState === 'synced') {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === synced.id
                    ? {
                        ...c,
                        description: serializeSpaceConfig(
                          buildConversationConfigFromSpace(synced)
                        ),
                      }
                    : c
                )
              );
            }
          })
          .catch(() => {});
      }
    },
    [showToast]
  );

  const handleCreateSpace = useCallback(
    async (input: CreateSpaceInput) => {
      const spaceId = `spc_${generateClientId().slice(0, 14)}`;
      if (input.mode === 'template') {
        const tpl = SPACE_STARTER_TEMPLATES.find((t) => t.id === input.templateId);
        if (!tpl) throw new Error('Selected template was not found.');
        const files = tpl.buildFiles(spaceId, input.name);
        await createAndStoreSpace({
          spaceId,
          name: input.name?.trim() || tpl.name,
          description: tpl.description,
          category: tpl.category,
          files,
          participantIds: input.participantIds,
          note: `Created from ${tpl.name} starter template`,
        });
        return;
      }

      const generated = await generateSpaceWithAi({
        prompt: input.prompt || '',
        spaceId,
        preferredName: input.name,
        provider: input.provider || 'gemini',
        apiKey: input.apiKey,
        model: input.model,
        endpoint: input.endpoint,
      });
      await createAndStoreSpace({
        spaceId,
        name: generated.name,
        description: generated.description,
        category: generated.category,
        files: generated.files,
        provider: input.provider || 'gemini',
        model: generated.model || input.model,
        endpoint: input.endpoint,
        participantIds: input.participantIds,
        prompt: input.prompt,
        note: `AI generated: ${generated.specSummary.slice(0, 120)}`,
      });
    },
    [createAndStoreSpace]
  );

  const handleQuickCreateTemplate = useCallback(
    async (template: SpaceStarterTemplate) => {
      const spaceId = `spc_${generateClientId().slice(0, 14)}`;
      const files = template.buildFiles(spaceId, template.name);
      await createAndStoreSpace({
        spaceId,
        name: template.name,
        description: template.description,
        category: template.category,
        files,
        participantIds: [],
        note: `Created from ${template.name} starter template`,
      });
    },
    [createAndStoreSpace]
  );

  const handleResolveConflictUseCloud = useCallback(
    async (space: SpaceRecord) => {
      const resolved = await applyCloudVersionForConflict(space, adapterRef.current);
      setSpaces((prev) => prev.map((s) => (s.id === resolved.id ? resolved : s)));
      showToast(`Loaded cloud version v${resolved.version}.`);
    },
    [showToast]
  );

  const handleRenameSpace = useCallback(
    async (spaceIdOrId: string, newName: string) => {
      const trimmed = newName.trim().slice(0, 64);
      if (!trimmed) return;
      const target = spacesRef.current.find(
        (s) => s.id === spaceIdOrId || s.spaceId === spaceIdOrId
      );
      if (!target) return;
      const nextManifest = sanitizeManifest(
        { ...target.manifest, name: trimmed },
        target.spaceId,
        trimmed
      );
      const updated: SpaceRecord = {
        ...target,
        name: trimmed,
        revision: target.revision + 1,
        syncState: adapterRef.current?.mode === 'appwrite' ? 'pending' : 'local',
        manifest: nextManifest,
        files: {
          ...target.files,
          'manifest.json': JSON.stringify(nextManifest, null, 2),
        },
        updatedAt: new Date().toISOString(),
      };
      await handleSpaceChange(updated, { syncCloud: true });
      if (adapterRef.current?.updateConversationMeta) {
        adapterRef.current
          .updateConversationMeta(updated.id, {
            title: trimmed,
            description: serializeSpaceConfig(buildConversationConfigFromSpace(updated)),
          })
          .catch(() => {});
      }
      setConversations((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, title: trimmed } : c))
      );
      showToast(`Renamed to "${trimmed}".`);
    },
    [handleSpaceChange, showToast]
  );

  const handleDeleteSpace = useCallback(
    async (spaceIdOrId: string) => {
      const target = spacesRef.current.find(
        (s) => s.id === spaceIdOrId || s.spaceId === spaceIdOrId
      );
      const targetId = target?.id || spaceIdOrId;
      await deleteSpaceLocal(targetId);
      setSpaces((prev) => prev.filter((s) => s.id !== targetId && s.spaceId !== spaceIdOrId));
      setConversations((prev) => prev.filter((c) => c.id !== targetId));
      if (activeConvRef.current === targetId) {
        setActiveConversationId(null);
      }
      adapterRef.current?.toggleConversationPref(targetId, 'archivedBy', true).catch(() => {});
      showToast('Space deleted from this device.');
    },
    [showToast]
  );

  const handleExportSpace = useCallback(
    async (spaceIdOrId: string) => {
      const target = spacesRef.current.find(
        (s) => s.id === spaceIdOrId || s.spaceId === spaceIdOrId
      );
      if (!target) return;
      const payload = await buildSpaceBundlePayload(target);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${target.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'space'}-v${target.version}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported "${target.name}".`);
    },
    [showToast]
  );

  const handleSyncAllSpaces = useCallback(async () => {
    const adapter = adapterRef.current;
    if (!adapter || adapter.mode !== 'appwrite') {
      showToast('Connect Appwrite to sync Spaces to the cloud.');
      return;
    }
    const nextList: SpaceRecord[] = [];
    for (const s of spacesRef.current) {
      if (s.syncState === 'conflict') {
        nextList.push(s);
      } else {
        nextList.push(await syncSpaceToCloud(s, adapter));
      }
    }
    setSpaces(nextList.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    showToast('Spaces sync complete.');
  }, [showToast]);

  const handleTriggerBotReply = useCallback(
    async (conv: ChatConversation, userPrompt: string) => {
      const adapter = adapterRef.current;
      const cfg = getBotConfig(conv);
      if (!adapter || !cfg) return;

      const apiKey = loadBotKey(conv.id);
      const routerKey = loadBotRouterKey(conv.id);

      setBotThinkingIds((prev) => (prev.includes(conv.id) ? prev : [...prev, conv.id]));
      try {
        let toolCall: { name: string; arguments: Record<string, unknown> } | undefined;
        if (cfg.provider === 'mcp') {
          const callMatch = userPrompt.match(/^\/call\s+([^\s]+)(?:\s+([\s\S]+))?$/i);
          if (callMatch) {
            let parsedArgs: Record<string, unknown> = {};
            if (callMatch[2]?.trim()) {
              try {
                const parsed = JSON.parse(callMatch[2].trim());
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  parsedArgs = parsed as Record<string, unknown>;
                }
              } catch {
                throw new Error('Invalid JSON arguments for /call. Example: /call search {"query":"hello"}');
              }
            }
            toolCall = { name: callMatch[1], arguments: parsedArgs };
          }
        }

        const history = messagesRef.current
          .filter((m) => m.conversationId === conv.id && !m.deleted && m.text.trim())
          .slice(-14)
          .map((m) => ({
            role: (m.attachment?.bot?.isBot ? 'assistant' : 'user') as 'user' | 'assistant',
            content: m.text,
          }));
        if (!history.some((h) => h.role === 'user' && h.content === userPrompt)) {
          history.push({ role: 'user', content: userPrompt });
        }

        const res = await sendBotChat({
          provider: cfg.provider,
          apiKey: apiKey || undefined,
          model: cfg.model,
          endpoint: cfg.endpoint,
          systemPrompt: cfg.systemPrompt,
          messages: history,
          toolCall,
          mcpRouterProvider: cfg.mcpRouterProvider,
          mcpRouterApiKey: routerKey || undefined,
          mcpRouterModel: cfg.mcpRouterModel,
        });

        if (res.tools) {
          saveCachedMcpTools(conv.id, res.tools);
          setMcpToolsByConv((prev) => ({ ...prev, [conv.id]: res.tools! }));
        }

        const botReply = await adapter.sendMessage({
          id: generateClientId(),
          conversationId: conv.id,
          text: res.text,
          type: 'text',
          deleteAfterViewing: false,
          attachment: {
            id: generateClientId(),
            name: cfg.botName,
            mimeType: 'application/json',
            size: 0,
            url: '',
            bot: {
              isBot: true,
              provider: cfg.provider,
              botName: cfg.botName,
              model: res.model || cfg.model,
              toolName: res.toolName,
            },
          },
        });
        setMessages((prev) =>
          prev.some((m) => m.id === botReply.id) ? prev : [...prev, { ...botReply, pending: false }]
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Could not reach the bot.';
        try {
          const errorReply = await adapter.sendMessage({
            id: generateClientId(),
            conversationId: conv.id,
            text: errMsg,
            type: 'text',
            deleteAfterViewing: false,
            attachment: {
              id: generateClientId(),
              name: cfg.botName,
              mimeType: 'application/json',
              size: 0,
              url: '',
              bot: {
                isBot: true,
                provider: cfg.provider,
                botName: cfg.botName,
                model: cfg.model,
                isError: true,
              },
            },
          });
          setMessages((prev) =>
            prev.some((m) => m.id === errorReply.id)
              ? prev
              : [...prev, { ...errorReply, pending: false }]
          );
        } catch {
          showToast(errMsg);
        }
      } finally {
        setBotThinkingIds((prev) => prev.filter((id) => id !== conv.id));
      }
    },
    [showToast]
  );
  handleTriggerBotReplyRef.current = handleTriggerBotReply;

  // Auto-sync active RSS feed conversation when opened (cooldown: 3 minutes)
  useEffect(() => {
    if (activeTab !== 'chat' || !activeConversationId || !currentUser) return;
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv || !isRssConversation(conv)) return;
    const last = lastRssSyncRef.current.get(conv.id) || 0;
    if (Date.now() - last > 3 * 60 * 1000) {
      handleSyncRssFeed(conv, { silent: true, maxNew: 6 }).catch(() => {});
    }
  }, [activeTab, activeConversationId, conversations, currentUser, handleSyncRssFeed]);

  const handleCreateThread = async (parentConversationId: string, title: string, starterMessage?: string) => {
    if (!adapterRef.current || !currentUser) return;
    const thread = await adapterRef.current.createThreadConversation(parentConversationId, title, starterMessage);
    setConversations((prev) => (prev.some((c) => c.id === thread.id) ? prev : [thread, ...prev]));
    setActiveConversationId(thread.id);
    setActiveTab('chat');
    if (window.innerWidth < 768) setThreadsOpen(false);
    if (!followedThreadIdsRef.current.includes(thread.id)) {
      const next = [...followedThreadIdsRef.current, thread.id];
      followedThreadIdsRef.current = next;
      setFollowedThreadIds(next);
      try {
        localStorage.setItem(`relay_followed_threads_${mode}_${currentUser.id}`, JSON.stringify(next));
      } catch {
        // Ignore
      }
    }
    adapterRef.current.setThreadFollowed?.(thread.id, true).catch(() => {});

    const firstText = (starterMessage || '').trim();
    if (firstText) {
      const clientId = generateClientId();
      try {
        const confirmed = await adapterRef.current.sendMessage({
          id: clientId,
          conversationId: thread.id,
          text: firstText,
          type: 'text',
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Thread created, but opening message failed.');
      }
    }
    showToast(`Thread "${thread.title}" created.`);
  };

  const handleToggleDeleteAfterViewing = useCallback(() => {
    if (!activeConversationId) return;
    setKeepChatsMap((prev) => {
      const currentlyKeeping = Boolean(prev[activeConversationId]);
      const next = { ...prev, [activeConversationId]: !currentlyKeeping };
      try {
        localStorage.setItem('relay_keep_chats_v1', JSON.stringify(next));
      } catch {
        // Ignore
      }
      showToast(
        currentlyKeeping
          ? 'Delete after viewing turned ON for this chat.'
          : 'Keeping text messages in this chat.'
      );
      return next;
    });
  }, [activeConversationId, showToast]);

  const handleSetDeleteAfterViewing = useCallback(
    (shouldDelete: boolean) => {
      if (!activeConversationId) return;
      const nextKeep = !shouldDelete;
      if (Boolean(keepChatsMap[activeConversationId]) === nextKeep) return;
      setKeepChatsMap((prev) => {
        const next = { ...prev, [activeConversationId]: nextKeep };
        try {
          localStorage.setItem('relay_keep_chats_v1', JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      showToast(
        shouldDelete
          ? 'Delete after viewing turned ON for this chat.'
          : 'Keeping text messages in this chat.'
      );
    },
    [activeConversationId, keepChatsMap, showToast]
  );

  const handleOpenSnapForConversation = useCallback(
    (conv: ChatConversation) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      const snapsFromOthers = messagesRef.current
        .filter(
          (m) =>
            m.conversationId === conv.id &&
            !m.deleted &&
            m.senderId !== userId &&
            m.attachment?.snap?.isSnap &&
            Boolean(m.attachment?.url)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const unopened = snapsFromOthers.find(
        (m) => (m.attachment?.snap?.views[userId] || 0) === 0
      );
      if (unopened) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: unopened.id,
          isReplay: false,
        });
        return;
      }
      const replayable = snapsFromOthers.find(
        (m) =>
          (m.attachment?.snap?.views[userId] || 0) === 1 &&
          !(m.attachment?.snap?.replayedBy || []).includes(userId)
      );
      if (replayable) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: replayable.id,
          isReplay: true,
        });
        return;
      }
      const latestSentSnap = messagesRef.current
        .filter(
          (m) =>
            m.conversationId === conv.id &&
            !m.deleted &&
            m.senderId === userId &&
            m.attachment?.snap?.isSnap &&
            Boolean(m.attachment?.url)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (latestSentSnap) {
        setSnapModal({
          open: true,
          mode: 'view',
          conversationId: conv.id,
          snapMessageId: latestSentSnap.id,
          isReplay: false,
        });
        return;
      }
      setSnapModal({
        open: true,
        mode: 'send',
        conversationId: conv.id,
        snapMessageId: null,
        isReplay: false,
      });
    },
    []
  );

  const handleOpenSnapMessage = useCallback((message: ChatMessage, isReplay: boolean) => {
    setSnapModal({
      open: true,
      mode: 'view',
      conversationId: message.conversationId,
      snapMessageId: message.id,
      isReplay,
    });
  }, []);

  const handleRecordSnapView = useCallback(async (messageId: string, action: 'view' | 'replay') => {
    const updated = await adapterRef.current?.recordSnapView?.(messageId, action);
    if (updated) {
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      return updated;
    }
    return null;
  }, []);

  const handleSendSnap = useCallback(
    async (file: File, mediaKind: 'image' | 'video', caption: string, targetConvIds?: string[]) => {
      const targets =
        targetConvIds && targetConvIds.length > 0
          ? targetConvIds
          : (() => {
              const single = snapModal.conversationId || activeConvRef.current;
              return single ? [single] : [];
            })();
      if (!adapterRef.current || !currentUserRef.current || targets.length === 0) {
        throw new Error('Select a conversation to send your Snap.');
      }
      const uploaded = await adapterRef.current.uploadAttachment(file);
      let sentCount = 0;
      for (const convId of targets) {
        const clientId = generateClientId();
        const confirmed = await adapterRef.current.sendMessage({
          id: clientId,
          conversationId: convId,
          text: caption,
          type: mediaKind === 'video' ? 'file' : 'image',
          attachment: {
            ...uploaded,
            snap: {
              isSnap: true,
              mediaKind,
              maxViews: 1,
              views: {},
              replayedBy: [],
            },
          },
          deleteAfterViewing: false,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
        if (mode === 'appwrite') {
          const me = currentUserRef.current;
          const conv = conversationsRef.current.find((c) => c.id === convId);
          if (
            conv &&
            me &&
            !isBotConversation(conv) &&
            !isRssConversation(conv) &&
            !isSpaceConversation(conv) &&
            !isWebConversation(conv)
          ) {
            const recipients = conv.participantIds.filter(
              (pid) => pid !== me.id && !(Array.isArray(conv.mutedBy) && conv.mutedBy.includes(pid))
            );
            if (recipients.length > 0) {
              const isGroup = conv.type === 'group';
              notifyRecipientsViaServerPush({
                senderId: me.id,
                recipientIds: recipients,
                conversationId: conv.id,
                messageId: confirmed.id,
                title: isGroup ? `${conv.title || 'Group'} · ${me.name}` : me.name,
                body: mediaKind === 'video' ? 'Sent a Snap video' : 'Sent a Snap photo',
                icon: (isGroup ? conv.avatarUrl : me.avatarUrl) || './pwa-192x192.png',
              });
            }
          }
        }
        sentCount += 1;
      }
      showToast(
        sentCount > 1
          ? `Snap sent to ${sentCount} chats — viewable on profile icons.`
          : 'Snap sent — viewable on profile icon.'
      );
    },
    [snapModal.conversationId, mode, showToast]
  );

  const handleSendText = async (
    text: string,
    replyTo?: ChatMessage,
    deleteAfterViewingOverride?: boolean,
    isContentBlock?: boolean
  ) => {
    if (!adapterRef.current || !currentUser || !activeConversationId) return;
    const activeConvObj = conversations.find((c) => c.id === activeConversationId) || null;
    const isBotChat = Boolean(activeConvObj && isBotConversation(activeConvObj));
    const shouldDeleteAfterViewing = isBotChat
      ? false
      : deleteAfterViewingOverride !== undefined
      ? deleteAfterViewingOverride
      : !keepChatsMap[activeConversationId];
    const clientId = generateClientId();
    const contentAttachment = isContentBlock
      ? {
          id: generateClientId(),
          name: 'Content block',
          mimeType: 'text/markdown',
          size: text.length,
          url: '',
          notionBlock: { isContent: true as const, align: 'left' as const },
        }
      : undefined;
    const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    const optimistic: ChatMessage = {
      id: clientId,
      conversationId: activeConversationId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text,
      type: 'text',
      attachment: contentAttachment,
      replyToId: replyTo?.id,
      replyPreview: replyTo
        ? replyTo.text || replyTo.attachment?.name || (replyTo.type === 'audio' ? 'Voice message' : 'Photo')
        : undefined,
      replySenderName: replyTo?.senderName,
      reactions: {},
      readBy: [currentUser.id],
      starredBy: [],
      edited: false,
      deleted: false,
      deleteAfterViewing: shouldDeleteAfterViewing,
      createdAt: new Date().toISOString(),
      pending: true,
      queued: isOfflineNow,
    };

    const queuePayload: QueuedTextMessage = {
      id: clientId,
      conversationId: activeConversationId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text,
      attachment: contentAttachment,
      replyToId: optimistic.replyToId,
      replyPreview: optimistic.replyPreview,
      replySenderName: optimistic.replySenderName,
      deleteAfterViewing: shouldDeleteAfterViewing,
      createdAt: optimistic.createdAt,
    };

    setMessages((prev) => [...prev, optimistic]);
    if (isOfflineNow) {
      enqueueOfflineText(queuePayload);
      showToast('Queued offline — will send automatically when back online.');
      return;
    }

    try {
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text,
        type: 'text',
        attachment: contentAttachment,
        replyToId: optimistic.replyToId,
        replyPreview: optimistic.replyPreview,
        replySenderName: optimistic.replySenderName,
        deleteAfterViewing: shouldDeleteAfterViewing,
      });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === clientId ? { ...confirmed, pending: false, queued: false, failed: false } : m
        )
      );
      if (
        mode === 'appwrite' &&
        activeConvObj &&
        !isBotChat &&
        !isRssConversation(activeConvObj) &&
        !isSpaceConversation(activeConvObj) &&
        !isWebConversation(activeConvObj)
      ) {
        const recipients = activeConvObj.participantIds.filter(
          (pid) => pid !== currentUser.id && !(Array.isArray(activeConvObj.mutedBy) && activeConvObj.mutedBy.includes(pid))
        );
        if (recipients.length > 0) {
          const isGroup = activeConvObj.type === 'group';
          notifyRecipientsViaServerPush({
            senderId: currentUser.id,
            recipientIds: recipients,
            conversationId: activeConvObj.id,
            messageId: confirmed.id,
            title: isGroup ? `${activeConvObj.title || 'Group'} · ${currentUser.name}` : currentUser.name,
            body: text.slice(0, 180) || 'New message',
            icon: (isGroup ? activeConvObj.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
          });
        }
      }
      if (isBotChat && activeConvObj) {
        handleTriggerBotReply(activeConvObj, text).catch(() => {});
      }
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        enqueueOfflineText(queuePayload);
        setMessages((prev) =>
          prev.map((m) => (m.id === clientId ? { ...m, pending: true, queued: true } : m))
        );
        showToast('Connection lost — message queued to send automatically.');
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== clientId));
        showToast(err instanceof Error ? err.message : 'Failed to send message.');
      }
    }
  };

  const handleUploadAndSend = async (
    file: File,
    kind: 'image' | 'file' | 'audio',
    duration?: number,
    replyTo?: ChatMessage
  ) => {
    if (!adapterRef.current || !currentUser || !activeConversationId) return;
    const attachment = await adapterRef.current.uploadAttachment(file, duration);
    const clientId = generateClientId();
    const confirmed = await adapterRef.current.sendMessage({
      id: clientId,
      conversationId: activeConversationId,
      text: '',
      type: kind,
      attachment,
      replyToId: replyTo?.id,
      replyPreview: replyTo
        ? replyTo.text || replyTo.attachment?.name || 'Attachment'
        : undefined,
      replySenderName: replyTo?.senderName,
    });
    setMessages((prev) =>
      prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
    );
    if (mode === 'appwrite') {
      const conv = conversationsRef.current.find((c) => c.id === activeConversationId);
      if (
        conv &&
        !isBotConversation(conv) &&
        !isRssConversation(conv) &&
        !isSpaceConversation(conv) &&
        !isWebConversation(conv)
      ) {
        const recipients = conv.participantIds.filter(
          (pid) => pid !== currentUser.id && !(Array.isArray(conv.mutedBy) && conv.mutedBy.includes(pid))
        );
        if (recipients.length > 0) {
          const isGroup = conv.type === 'group';
          const label =
            kind === 'image' ? 'Sent a photo' : kind === 'audio' ? 'Sent a voice message' : `File: ${file.name}`;
          notifyRecipientsViaServerPush({
            senderId: currentUser.id,
            recipientIds: recipients,
            conversationId: conv.id,
            messageId: confirmed.id,
            title: isGroup ? `${conv.title || 'Group'} · ${currentUser.name}` : currentUser.name,
            body: label,
            icon: (isGroup ? conv.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
            image: kind === 'image' ? attachment.url : undefined,
          });
        }
      }
    }
  };

  const handlePinMessage = useCallback(
    async (message: ChatMessage) => {
      const adapter = adapterRef.current;
      if (!adapter?.togglePinMessage) {
        showToast('Pinning messages is not available right now.');
        return;
      }
      const nextPinned = !message.pinned;
      try {
        await adapter.togglePinMessage(message.id);
        showToast(nextPinned ? 'Message pinned.' : 'Message unpinned.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update pin.');
      }
    },
    [showToast]
  );

  const handleCreatePoll = useCallback(
    async (poll: PollMeta) => {
      if (!adapterRef.current || !currentUser || !activeConversationId) return;
      const clientId = generateClientId();
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text: poll.question,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: poll.question,
          mimeType: 'application/json',
          size: 0,
          url: '',
          poll,
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      if (mode === 'appwrite') {
        const conv = conversationsRef.current.find((c) => c.id === activeConversationId);
        if (
          conv &&
          !isBotConversation(conv) &&
          !isRssConversation(conv) &&
          !isSpaceConversation(conv) &&
          !isWebConversation(conv)
        ) {
          const recipients = conv.participantIds.filter(
            (pid) => pid !== currentUser.id && !(Array.isArray(conv.mutedBy) && conv.mutedBy.includes(pid))
          );
          if (recipients.length > 0) {
            const isGroup = conv.type === 'group';
            notifyRecipientsViaServerPush({
              senderId: currentUser.id,
              recipientIds: recipients,
              conversationId: conv.id,
              messageId: confirmed.id,
              title: isGroup ? `${conv.title || 'Group'} · ${currentUser.name}` : currentUser.name,
              body: `Poll: ${poll.question}`.slice(0, 120),
              icon: (isGroup ? conv.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
            });
          }
        }
      }
      showToast('Poll sent.');
    },
    [currentUser, activeConversationId, mode, showToast]
  );

  const handleVotePoll = useCallback(
    async (messageId: string, optionId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.votePoll) {
        showToast('Voting on polls is not available right now.');
        return;
      }
      try {
        await adapter.votePoll(messageId, optionId);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not record vote.');
      }
    },
    [showToast]
  );

  const handleClosePoll = useCallback(
    async (messageId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.closePoll) {
        showToast('Closing polls is not available right now.');
        return;
      }
      try {
        await adapter.closePoll(messageId);
        showToast('Poll closed.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not close poll.');
      }
    },
    [showToast]
  );

  const handleCreateDatabase = useCallback(
    async (database: DatabaseMeta) => {
      if (!adapterRef.current || !currentUser || !activeConversationId) return;
      const clientId = generateClientId();
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text: database.title,
        type: 'text',
        deleteAfterViewing: false,
        attachment: {
          id: generateClientId(),
          name: database.title,
          mimeType: 'application/json',
          size: 0,
          url: '',
          database,
        },
      });
      setMessages((prev) =>
        prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
      );
      if (mode === 'appwrite') {
        const conv = conversationsRef.current.find((c) => c.id === activeConversationId);
        if (
          conv &&
          !isBotConversation(conv) &&
          !isRssConversation(conv) &&
          !isSpaceConversation(conv) &&
          !isWebConversation(conv)
        ) {
          const recipients = conv.participantIds.filter(
            (pid) => pid !== currentUser.id && !(Array.isArray(conv.mutedBy) && conv.mutedBy.includes(pid))
          );
          if (recipients.length > 0) {
            const isGroup = conv.type === 'group';
            notifyRecipientsViaServerPush({
              senderId: currentUser.id,
              recipientIds: recipients,
              conversationId: conv.id,
              messageId: confirmed.id,
              title: isGroup ? `${conv.title || 'Group'} · ${currentUser.name}` : currentUser.name,
              body: `Database: ${database.title}`.slice(0, 120),
              icon: (isGroup ? conv.avatarUrl : currentUser.avatarUrl) || './pwa-192x192.png',
            });
          }
        }
      }
      showToast('Database added.');
    },
    [currentUser, activeConversationId, mode, showToast]
  );

  const handleSaveCalendarEvent = useCallback(
    (event: CalendarEvent) => {
      if (!currentUser) return;
      setCalendarEvents((prev) => {
        const exists = prev.some((e) => e.id === event.id);
        const next = exists ? prev.map((e) => (e.id === event.id ? event : e)) : [...prev, event];
        next.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
        saveCalendarEvents(mode, currentUser.id, next);
        return next;
      });
      showToast('Calendar event saved.');
    },
    [currentUser, mode, showToast]
  );

  const handleDeleteCalendarEvent = useCallback(
    (eventId: string) => {
      if (!currentUser) return;
      setCalendarEvents((prev) => {
        const next = prev.filter((e) => e.id !== eventId);
        saveCalendarEvents(mode, currentUser.id, next);
        return next;
      });
      showToast('Calendar event deleted.');
    },
    [currentUser, mode, showToast]
  );

  const handleOpenCalendar = useCallback(() => {
    setThreadsSubTabOverride('calendar');
    setActiveTab('thread');
  }, []);

  const handleUpdateDatabase = useCallback(
    async (messageId: string, database: DatabaseMeta) => {
      const adapter = adapterRef.current;
      const prevMsg = messagesRef.current.find((m) => m.id === messageId);
      const prevDb = prevMsg?.attachment?.database;
      const mergedDb = prevDb ? mergeDatabaseChanges(prevDb, database) : database;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.attachment
            ? { ...m, attachment: { ...m.attachment, database: mergedDb } }
            : m
        )
      );
      if (!adapter?.updateDatabase) return;
      try {
        await adapter.updateDatabase(messageId, mergedDb);
      } catch (err) {
        if (prevDb) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId && m.attachment
                ? { ...m, attachment: { ...m.attachment, database: prevDb } }
                : m
            )
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not update database.');
      }
    },
    [showToast]
  );

  const handleToggleDatabaseRowDone = useCallback(
    async (messageId: string, rowId: string, done: boolean) => {
      const msg = messagesRef.current.find((m) => m.id === messageId);
      const db = msg?.attachment?.database;
      if (!db) return;
      const now = new Date().toISOString();
      const myId = currentUserRef.current?.id;
      const nextDb: DatabaseMeta = {
        ...db,
        updatedAt: now,
        rows: db.rows.map((r) =>
          r.id === rowId ? { ...r, done, updatedAt: now, updatedBy: myId } : r
        ),
      };
      await handleUpdateDatabase(messageId, nextDb);
    },
    [handleUpdateDatabase]
  );

  const handleToggleChecklist = useCallback(
    async (messageId: string, nextText: string) => {
      const adapter = adapterRef.current;
      const prevText = messagesRef.current.find((m) => m.id === messageId)?.text;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: nextText, edited: true } : m))
      );
      if (!adapter) return;
      try {
        await adapter.editMessage(messageId, nextText);
      } catch (err) {
        if (prevText !== undefined) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, text: prevText } : m))
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not update checklist.');
      }
    },
    [showToast]
  );

  const handleToggleChecklistLine = useCallback(
    (messageId: string, lineIndex: number, done: boolean) => {
      const msg = messagesRef.current.find((m) => m.id === messageId);
      if (!msg) return;
      const nextText = toggleChecklistLine(msg.text, lineIndex, done);
      if (nextText !== msg.text) {
        handleToggleChecklist(messageId, nextText).catch(() => {});
      }
    },
    [handleToggleChecklist]
  );

  const handleSaveDocText = useCallback(
    async (messageId: string, nextText: string) => {
      const adapter = adapterRef.current;
      const prevText = messagesRef.current.find((m) => m.id === messageId)?.text;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: nextText, edited: true } : m))
      );
      if (!adapter) return;
      try {
        await adapter.editMessage(messageId, nextText);
        showToast('Document saved.');
      } catch (err) {
        if (prevText !== undefined) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, text: prevText } : m))
          );
        }
        showToast(err instanceof Error ? err.message : 'Could not save document.');
        throw err;
      }
    },
    [showToast]
  );

  const handleScheduleMessage = useCallback(
    async (text: string, sendAtIso: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.createScheduledMessage || !activeConversationId) {
        throw new Error('Scheduled messages are available in Gvone local server mode.');
      }
      const created = await adapter.createScheduledMessage({
        conversationId: activeConversationId,
        text,
        sendAt: sendAtIso,
      });
      setScheduledMessages((prev) => {
        const exists = prev.some((s) => s.id === created.id);
        const next = exists ? prev.map((s) => (s.id === created.id ? created : s)) : [...prev, created];
        return next.sort((a, b) => a.sendAt.localeCompare(b.sendAt));
      });
      showToast('Message scheduled.');
    },
    [activeConversationId, showToast]
  );

  const handleCancelScheduled = useCallback(
    async (scheduledId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.cancelScheduledMessage) return;
      try {
        await adapter.cancelScheduledMessage(scheduledId);
        setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        showToast('Scheduled message canceled.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not cancel scheduled message.');
      }
    },
    [showToast]
  );

  const handleSendScheduledNow = useCallback(
    async (scheduledId: string) => {
      const adapter = adapterRef.current;
      if (!adapter?.sendScheduledNow) return;
      try {
        const sent = await adapter.sendScheduledNow(scheduledId);
        setScheduledMessages((prev) => prev.filter((s) => s.id !== scheduledId));
        if (sent) {
          setMessages((prev) =>
            prev.some((m) => m.id === sent.id) ? prev : [...prev, { ...sent, pending: false }]
          );
        }
        showToast('Scheduled message sent.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not send scheduled message.');
      }
    },
    [showToast]
  );

  const handleForwardMessage = useCallback(
    async (sourceMsg: ChatMessage, targets: ForwardTarget[], note: string) => {
      const adapter = adapterRef.current;
      const myUser = currentUserRef.current;
      if (!adapter || !myUser) return;
      if (sourceMsg.deleted || sourceMsg.attachment?.snap?.isSnap) {
        throw new Error('This message cannot be forwarded.');
      }
      const trimmedTargets = targets.slice(0, 5);
      const sourcePoll = sourceMsg.attachment?.poll?.isPoll ? sourceMsg.attachment.poll : null;
      const clonedAttachment = sourceMsg.attachment
        ? {
            ...sourceMsg.attachment,
            id: generateClientId(),
            poll: sourcePoll
              ? {
                  isPoll: true as const,
                  question: sourcePoll.question,
                  allowMultiple: sourcePoll.allowMultiple,
                  closed: false,
                  options: sourcePoll.options.map((opt) => ({
                    id: crypto.randomUUID().slice(0, 12),
                    text: opt.text,
                    votes: [],
                  })),
                }
              : undefined,
            snap: undefined,
          }
        : undefined;

      let sentCount = 0;
      const originName = sourceMsg.forwardedFromName || sourceMsg.senderName;
      for (const target of trimmedTargets) {
        let convId = target.id;
        if (target.kind === 'user') {
          const conv = await adapter.ensureDirectConversation(target.id);
          setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
          convId = conv.id;
        }
        if (note) {
          const noteMsg = await adapter.sendMessage({
            id: generateClientId(),
            conversationId: convId,
            text: note,
            type: 'text',
            deleteAfterViewing: false,
          });
          setMessages((prev) =>
            prev.some((m) => m.id === noteMsg.id) ? prev : [...prev, { ...noteMsg, pending: false }]
          );
        }
        const confirmed = await adapter.sendMessage({
          id: generateClientId(),
          conversationId: convId,
          text: sourcePoll ? sourcePoll.question : sourceMsg.text,
          type: sourceMsg.type,
          attachment: clonedAttachment
            ? { ...clonedAttachment, id: generateClientId() }
            : undefined,
          deleteAfterViewing: false,
          forwarded: true,
          forwardedFromName: originName,
        });
        setMessages((prev) =>
          prev.some((m) => m.id === confirmed.id) ? prev : [...prev, { ...confirmed, pending: false }]
        );
        if (mode === 'appwrite') {
          const conv = conversationsRef.current.find((c) => c.id === convId);
          if (
            conv &&
            !isBotConversation(conv) &&
            !isRssConversation(conv) &&
            !isSpaceConversation(conv) &&
            !isWebConversation(conv)
          ) {
            const recipients = conv.participantIds.filter(
              (pid) => pid !== myUser.id && !(Array.isArray(conv.mutedBy) && conv.mutedBy.includes(pid))
            );
            if (recipients.length > 0) {
              const isGroup = conv.type === 'group';
              const fwdBody = sourcePoll
                ? `Poll: ${sourcePoll.question}`.slice(0, 120)
                : sourceMsg.type === 'image'
                  ? 'Sent a photo'
                  : sourceMsg.type === 'audio'
                    ? 'Sent a voice message'
                    : (sourceMsg.text || sourceMsg.attachment?.name || 'Forwarded message').slice(0, 180);
              notifyRecipientsViaServerPush({
                senderId: myUser.id,
                recipientIds: recipients,
                conversationId: conv.id,
                messageId: confirmed.id,
                title: isGroup ? `${conv.title || 'Group'} · ${myUser.name}` : myUser.name,
                body: fwdBody,
                icon: (isGroup ? conv.avatarUrl : myUser.avatarUrl) || './pwa-192x192.png',
              });
            }
          }
        }
        sentCount += 1;
      }

      showToast(
        sentCount === 1
          ? `Forwarded to ${trimmedTargets[0].label}.`
          : `Forwarded to ${sentCount} chats.`
      );
    },
    [mode, showToast]
  );

  const handleJumpToMessage = useCallback(
    (conversationIdOrMessageId: string, maybeMessageId?: string) => {
      const convId = maybeMessageId ? conversationIdOrMessageId : activeConversationId;
      const msgId = maybeMessageId || conversationIdOrMessageId;
      if (activeTabRef.current !== 'chat') {
        setChatOriginTab(activeTabRef.current);
      }
      setActiveTab('chat');
      if (convId && convId !== activeConversationId) {
        setActiveConversationId(convId);
      }
      setTimeout(() => {
        const el = document.getElementById(`msg-${msgId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedMsgId(msgId);
          setTimeout(() => setHighlightedMsgId((cur) => (cur === msgId ? null : cur)), 1400);
        }
      }, 60);
    },
    [activeConversationId]
  );

  const handleApplyAppwrite = (nextConfig: AppwriteConfig, switchToAppwrite: boolean) => {
    setConfig({ ...nextConfig });
    if (switchToAppwrite) setMode('appwrite');
    showToast('Appwrite configuration saved.');
  };

  const handleBackFromChat = useCallback(() => {
    const origin = chatOriginTab;
    setActiveConversationId(null);
    setThreadsOpen(false);
    setInfoOpen(false);
    setWikiOpen(false);
    setSidePeekMessageId(null);
    setSidePeekWikiPageId(null);
    setInfoInitialTab(undefined);
    setChatOriginTab(null);
    if (origin === 'home' || origin === 'thread' || origin === 'profile') {
      setActiveTab(origin);
    }
  }, [chatOriginTab]);

  // Register Android/browser hardware back button handlers in priority order
  const hasUser = Boolean(currentUser);
  const directHomeChat =
    activeTab === 'chat' && Boolean(activeConversationId) && chatOriginTab === 'home';

  useRegisterBackHandler(
    'tab',
    hasUser && activeTab !== 'home' && !directHomeChat,
    () => {
      setInfoOpen(false);
      setThreadsOpen(false);
      setInfoInitialTab(undefined);
      setChatOriginTab(null);
      setActiveTab('home');
    },
    BACK_PRIORITY.TAB
  );
  useRegisterBackHandler(
    'conversation',
    hasUser && activeTab === 'chat' && Boolean(activeConversationId),
    handleBackFromChat,
    BACK_PRIORITY.CONVERSATION
  );
  useRegisterBackHandler(
    'thread',
    hasUser && activeTab === 'chat' && Boolean(activeThreadParent),
    () => {
      if (activeThreadParent) {
        setActiveConversationId(activeThreadParent.id);
        setInfoOpen(false);
        setInfoInitialTab(undefined);
      }
    },
    BACK_PRIORITY.THREAD
  );
  useRegisterBackHandler(
    'threads-drawer',
    hasUser && threadsOpen,
    () => setThreadsOpen(false),
    BACK_PRIORITY.THREADS_DRAWER
  );
  useRegisterBackHandler(
    'info-drawer',
    hasUser && infoOpen,
    () => {
      setInfoOpen(false);
      setInfoInitialTab(undefined);
    },
    BACK_PRIORITY.INFO_DRAWER
  );
  useRegisterBackHandler(
    'wiki-drawer',
    hasUser && wikiOpen,
    () => setWikiOpen(false),
    BACK_PRIORITY.INFO_DRAWER
  );
  useRegisterBackHandler(
    'side-peek',
    hasUser && Boolean(sidePeekMessageId || sidePeekWikiPageId),
    () => {
      setSidePeekMessageId(null);
      setSidePeekWikiPageId(null);
    },
    BACK_PRIORITY.SIDE_PEEK
  );
  useRegisterBackHandler(
    'setup-modal',
    setupOpen,
    () => setSetupOpen(false),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'new-chat-modal',
    newChatOpen,
    () => setNewChatOpen(false),
    BACK_PRIORITY.NEW_CHAT
  );
  useRegisterBackHandler(
    'poll-modal',
    hasUser && pollModalOpen && Boolean(activeConversationId),
    () => setPollModalOpen(false),
    BACK_PRIORITY.POLL_MODAL
  );
  useRegisterBackHandler(
    'database-modal',
    hasUser && databaseModalOpen && Boolean(activeConversationId),
    () => setDatabaseModalOpen(false),
    BACK_PRIORITY.DATABASE_MODAL
  );
  useRegisterBackHandler(
    'calendar-event-modal',
    hasUser && calendarEventModal.open,
    () => setCalendarEventModal({ open: false, editingEvent: null }),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'workspace-hub-modal',
    hasUser && workspaceHubOpen,
    () => setWorkspaceHubOpen(false),
    BACK_PRIORITY.MODAL
  );
  useRegisterBackHandler(
    'schedule-modal',
    hasUser && scheduleModalOpen && Boolean(activeConversationId),
    () => setScheduleModalOpen(false),
    BACK_PRIORITY.SCHEDULE_MODAL
  );
  useRegisterBackHandler(
    'global-search-modal',
    hasUser && globalSearchOpen,
    () => setGlobalSearchOpen(false),
    BACK_PRIORITY.GLOBAL_SEARCH
  );
  useRegisterBackHandler(
    'forward-modal',
    hasUser && Boolean(forwardingMessage),
    () => setForwardingMessage(null),
    BACK_PRIORITY.FORWARD_MODAL
  );
  useRegisterBackHandler(
    'post-modal',
    hasUser && Boolean(activePostModalId),
    () => setActivePostModalId(null),
    BACK_PRIORITY.POST_MODAL
  );
  useRegisterBackHandler(
    'status-viewer',
    hasUser && Boolean(statusViewerAuthorId),
    () => setStatusViewerAuthorId(null),
    BACK_PRIORITY.STATUS_VIEWER
  );
  useRegisterBackHandler(
    'status-composer',
    hasUser && statusComposerOpen,
    () => setStatusComposerOpen(false),
    BACK_PRIORITY.STATUS_COMPOSER
  );
  useRegisterBackHandler(
    'snap-modal',
    hasUser && snapModal.open,
    () =>
      setSnapModal((prev) => ({
        ...prev,
        open: false,
        autoStartCamera: false,
        showRecipientPicker: false,
      })),
    BACK_PRIORITY.SNAP_MODAL
  );
  useRegisterBackHandler(
    'call-fullscreen',
    rtcCall.phase !== 'idle' && !rtcCall.minimized,
    () => rtcCall.setMinimized(true),
    BACK_PRIORITY.CALL_FULLSCREEN
  );
  useRegisterBackHandler(
    'lightbox',
    Boolean(lightbox),
    () => setLightbox(null),
    BACK_PRIORITY.LIGHTBOX
  );

  useAndroidBackNavigation(!booting);

  if (booting) {
    return (
      <div className="h-dvh w-screen flex flex-col items-center justify-center bg-[var(--bg-canvas)] gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)] dark:text-[var(--accent-primary)]" />
        <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">Loading Gvone...</p>
      </div>
    );
  }

  return (
    <>
      {!currentUser ? (
        <AuthScreen
          mode={mode}
          config={config}
          appwriteReady={appwriteReady}
          themeId={themeId}
          prefill={authPrefill}
          savedProfiles={savedProfiles}
          onSelectSavedProfile={(profile) => {
            if (profile.mode === 'local' && mode === 'local') {
              handleSwitchProfile(profile).catch(() => {});
            } else {
              setAuthPrefill({
                email: profile.email || undefined,
                phone: profile.phone || undefined,
                name: profile.name,
              });
            }
          }}
          onSelectTheme={setThemeId}
          onOpenSetup={() => setSetupOpen(true)}
          onSwitchMode={(m) => setMode(m)}
          onRequestPhoneOtp={handleRequestPhoneOtp}
          onVerifyPhoneOtp={handleVerifyPhoneOtp}
          onSignInWithPhone={handleSignInWithPhone}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      ) : (
        <div className="h-dvh w-screen overflow-hidden relative bg-[var(--bg-canvas)]">
          {activeTab === 'home' && (
            <HomeView
              currentUser={currentUser}
              themeId={themeId}
              conversations={conversations}
              messages={messages}
              profiles={profiles}
              profilesMap={profilesMap}
              posts={profilePosts}
              statuses={statuses}
              onOpenChat={(id) => {
                setChatOriginTab('home');
                setActiveConversationId(id);
                setInfoOpen(false);
                setThreadsOpen(false);
                setActiveTab('chat');
              }}
              onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              onStarMessage={async (msgId) => {
                await adapterRef.current?.toggleStar(msgId);
              }}
              onStartDirect={handleStartDirect}
              onGoToChats={() => setActiveTab('chat')}
              onGoToThreads={() => setActiveTab('thread')}
              onGoToProfile={() => setActiveTab('profile')}
              onOpenNewChat={() => setNewChatOpen(true)}
              onOpenSetup={() => setSetupOpen(true)}
              onSelectTheme={setThemeId}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onCreatePost={handleCreatePost}
              onOpenStatusComposer={() => setStatusComposerOpen(true)}
              onOpenStatusViewer={(authorId) => setStatusViewerAuthorId(authorId)}
              onOpenWorkspaceHub={() => setWorkspaceHubOpen(true)}
              onOpenCalendar={handleOpenCalendar}
              openTaskCount={openTaskCount}
            />
          )}

          {activeTab === 'thread' && (
            <ThreadsView
              currentUserId={currentUser.id}
              conversations={conversations}
              messages={messages}
              scheduledMessages={scheduledMessages}
              calendarEvents={calendarEvents}
              profilesMap={profilesMap}
              followedThreadIds={followedThreadSet}
              subTabOverride={threadsSubTabOverride}
              onSubTabOverrideHandled={() => setThreadsSubTabOverride(null)}
              onToggleFollowThread={handleToggleFollowThread}
              onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              onOpenChat={(id) => {
                setChatOriginTab('thread');
                setActiveConversationId(id);
                setInfoOpen(false);
                setThreadsOpen(false);
                setActiveTab('chat');
              }}
              onPreviewImage={(src, alt) => setLightbox({ src, alt })}
              onOpenNewEvent={(dateKey) =>
                setCalendarEventModal({ open: true, initialDate: dateKey, editingEvent: null })
              }
              onEditEvent={(event) =>
                setCalendarEventModal({ open: true, initialDate: event.date, editingEvent: event })
              }
              onToggleTaskDone={(messageId, rowId, done) => {
                handleToggleDatabaseRowDone(messageId, rowId, done).catch(() => {});
              }}
              onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
              wikiIndex={wikiIndex}
              activeWikiPageId={
                activeSidePeekWikiPage?.id ||
                (sidePeekMessageId ? msgPageId(sidePeekMessageId) : null)
              }
              onOpenWikiPage={handleOpenWikiPage}
              onCreateWikiPage={handleCreateWikiPage}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={currentUser}
              mode={mode}
              projectId={config.projectId}
              themeId={themeId}
              posts={profilePosts}
              followingCount={activeFollowingCount}
              contactsCount={contactsCount}
              savedProfiles={savedProfiles}
              switchingProfileId={switchingProfileId}
              onSelectTheme={setThemeId}
              onUpdateProfile={handleUpdateProfile}
              onUploadAvatar={handleUploadAvatar}
              onRemoveAvatar={handleRemoveAvatar}
              onCreatePost={handleCreatePost}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onSwitchProfile={handleSwitchProfile}
              onAddAccount={handleAddAccount}
              onRemoveSavedProfile={handleRemoveSavedProfile}
              onOpenSetup={() => setSetupOpen(true)}
              notificationPrefs={notificationPrefs}
              notificationPermission={notificationPermission}
              pushSubscribed={pushSubscribed}
              onUpdateNotificationPrefs={handleUpdateNotificationPrefs}
              onToggleDesktopNotifications={handleToggleDesktopNotifications}
              onTestNotification={handleTestNotification}
              onSignOut={handleSignOut}
              updateStatus={appUpdater.status}
              onCheckForUpdates={() => {
                appUpdater.checkForUpdates(true).catch(() => {});
              }}
              onOpenUpdateModal={appUpdater.openModal}
            />
          )}

          {activeTab === 'chat' && (
            <div
              className={`h-full w-full flex bg-[var(--bg-canvas)] ${
                isResizingSidebar ? 'select-none cursor-col-resize' : ''
              }`}
            >
              {/* Resizable Sidebar (hidden on mobile when a chat or Spaces Home is open) */}
              <div
                className={`${
                  activeConversationId || showSpacesHomeMobile || showWebHomeMobile ? 'hidden md:flex' : 'flex'
                } w-full md:w-[var(--sidebar-w)] h-full shrink-0 relative`}
                style={{ '--sidebar-w': `${sidebarWidth}px` } as React.CSSProperties}
              >
                <Sidebar
                  currentUser={currentUser}
                  mode={mode}
                  projectId={config.projectId}
                  connected={connected}
                  themeId={themeId}
                  conversations={conversations}
                  messages={messages}
                  profilesMap={profilesMap}
                  typingByConversation={typingByConversation}
                  activeConversationId={activeConversationId}
                  starredMessages={starredMessages}
                  savedProfiles={savedProfiles}
                  switchingProfileId={switchingProfileId}
                  followedThreadIds={followedThreadSet}
                  threadSortModes={threadSortModes}
                  threadOrders={threadOrders}
                  onToggleFollowThread={handleToggleFollowThread}
                  onSelectConversation={(id) => {
                    setChatOriginTab(null);
                    setWebReturnConvId(null);
                    setShowSpacesHomeMobile(false);
                    setShowWebHomeMobile(false);
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onFilterChange={(nextFilter) => {
                    setSidebarFilter(nextFilter);
                    if (nextFilter !== 'spaces') {
                      setShowSpacesHomeMobile(false);
                    }
                    if (nextFilter !== 'web') {
                      setShowWebHomeMobile(false);
                    }
                  }}
                  onOpenSpacesHome={() => {
                    setSidebarFilter('spaces');
                    setActiveConversationId(null);
                    setInfoOpen(false);
                    setThreadsOpen(false);
                    setShowWebHomeMobile(false);
                    setShowSpacesHomeMobile(true);
                  }}
                  onOpenWebHome={() => {
                    setSidebarFilter('web');
                    setActiveConversationId(null);
                    setInfoOpen(false);
                    setThreadsOpen(false);
                    setShowSpacesHomeMobile(false);
                    setShowWebHomeMobile(true);
                  }}
                  onOpenNewChat={() => {
                    setNewChatInitialTab(undefined);
                    setNewChatOpen(true);
                  }}
                  onSelectTheme={setThemeId}
                  onOpenSetup={() => setSetupOpen(true)}
                  onUpdateProfile={handleUpdateProfile}
                  onUploadAvatar={handleUploadAvatar}
                  onRemoveAvatar={handleRemoveAvatar}
                  onSwitchProfile={handleSwitchProfile}
                  onAddAccount={handleAddAccount}
                  onRemoveSavedProfile={handleRemoveSavedProfile}
                  onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
                  onSnapProfile={handleOpenSnapForConversation}
                  onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
                  notificationsEnabled={notificationPrefs.enabled}
                  onToggleNotifications={handleToggleNotificationsQuick}
                  showNotificationPrompt={
                    notificationPrefs.enabled &&
                    !notifPromptDismissed &&
                    notificationPermission === 'default'
                  }
                  onEnableSystemNotifications={() => {
                    handleEnableSystemNotificationsFromPrompt().catch(() => {});
                  }}
                  onDismissNotificationPrompt={handleDismissNotificationPrompt}
                  onRefresh={handleRefreshAll}
                  isRefreshing={isRefreshingApp}
                  onSignOut={handleSignOut}
                />
                {/* Desktop resize handle */}
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize conversation sidebar"
                  onMouseDown={startSidebarResize}
                  className={`hidden md:block absolute top-0 right-0 bottom-0 w-1 cursor-col-resize z-20 transition-colors ${
                    isResizingSidebar
                      ? 'bg-[var(--accent-primary)]'
                      : 'bg-transparent hover:bg-[var(--accent-primary)]/50'
                  }`}
                />
              </div>

              {/* Main Right Pane: Space Workspace, Web Workspace, Homes, or Chat Thread */}
              <div
                className={`${
                  activeConversationId || showSpacesHomeMobile || showWebHomeMobile ? 'flex' : 'hidden md:flex'
                } flex-1 min-w-0 h-full relative`}
              >
                {activeConversation && isWebConversation(activeConversation) ? (
                  (() => {
                    const returnConv = webReturnConvId
                      ? conversations.find((c) => c.id === webReturnConvId)
                      : undefined;
                    return (
                      <WebWorkspace
                        conversation={activeConversation}
                        onBackMobile={() => {
                          setActiveConversationId(null);
                        }}
                        onBackToChat={
                          returnConv
                            ? () => {
                                setActiveConversationId(returnConv.id);
                                setWebReturnConvId(null);
                              }
                            : undefined
                        }
                        backLabel={
                          returnConv
                            ? getConversationDisplay(returnConv, currentUser.id, profilesMap).title || 'Chat'
                            : undefined
                        }
                        onUpdateWeb={handleUpdateWeb}
                        onDeleteWeb={handleDeleteWeb}
                        onNotify={showToast}
                      />
                    );
                  })()
                ) : activeConversation && isSpaceConversation(activeConversation) ? (
                  activeSpace ? (
                    <SpaceWorkspace
                      key={activeSpace.id}
                      space={activeSpace}
                      themeId={themeId}
                      mode={mode}
                      onBackMobile={() => {
                        setActiveConversationId(null);
                      }}
                      onSpaceChange={handleSpaceChange}
                      onResolveConflictUseCloud={handleResolveConflictUseCloud}
                      onExportSpace={handleExportSpace}
                      onNotify={showToast}
                    />
                  ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] gap-3 px-6 text-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {hydratingSpaceId === activeConversation.id
                            ? 'Loading Space bundle...'
                            : 'Space bundle unavailable offline'}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          Connect to Appwrite or retry to sync this mini-app to this device.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveConversationId(null)}
                        className="mt-1 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        Back to list
                      </button>
                    </div>
                  )
                ) : !activeConversation &&
                  (sidebarFilter === 'spaces' || showSpacesHomeMobile) ? (
                  <div className="h-full w-full flex flex-col min-w-0">
                    {showSpacesHomeMobile && (
                      <div className="md:hidden h-12 px-3 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowSpacesHomeMobile(false)}
                          className="text-xs font-semibold text-[var(--accent-primary)] px-2 py-1 rounded-lg hover:bg-[var(--accent-soft)]"
                        >
                          &larr; Back to list
                        </button>
                      </div>
                    )}
                    <div className="flex-1 min-h-0">
                      <SpacesHome
                        spaces={spaces}
                        mode={mode}
                        onOpenSpace={(spaceId) => {
                          const target = spaces.find(
                            (s) => s.id === spaceId || s.spaceId === spaceId
                          );
                          setShowSpacesHomeMobile(false);
                          setActiveConversationId(target?.id || spaceId);
                        }}
                        onCreateSpace={openNewSpaceModal}
                        onQuickCreateTemplate={handleQuickCreateTemplate}
                        onRenameSpace={handleRenameSpace}
                        onDeleteSpace={handleDeleteSpace}
                        onExportSpace={handleExportSpace}
                        onSyncAll={mode === 'appwrite' ? handleSyncAllSpaces : undefined}
                      />
                    </div>
                  </div>
                ) : !activeConversation &&
                  (sidebarFilter === 'web' || showWebHomeMobile) ? (
                  <div className="h-full w-full flex flex-col min-w-0">
                    {showWebHomeMobile && (
                      <div className="md:hidden h-12 px-3 bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowWebHomeMobile(false)}
                          className="text-xs font-semibold text-[var(--accent-primary)] px-2 py-1 rounded-lg hover:bg-[var(--accent-soft)]"
                        >
                          &larr; Back to list
                        </button>
                      </div>
                    )}
                    <div className="flex-1 min-h-0">
                      <WebHome
                        webConversations={webConversations}
                        onOpenWeb={(conversationId) => {
                          setShowWebHomeMobile(false);
                          setActiveConversationId(conversationId);
                        }}
                        onCreateWebModal={openNewWebModal}
                        onQuickOpenUrl={handleQuickOpenWebUrl}
                        onRenameWeb={handleRenameWeb}
                        onDeleteWeb={handleDeleteWeb}
                        onNotify={showToast}
                      />
                    </div>
                  </div>
                ) : (
                <>
                <ChatThread
                  mode={mode}
                  conversation={activeConversation}
                  parentConversation={activeThreadParent}
                  childThreads={childThreads}
                  threadCount={childThreads.length}
                  threadsOpen={threadsOpen}
                  threadMessageCounts={messageCountsByConv}
                  threadUnreadCounts={unreadCountsByConv}
                  followedThreadIds={followedThreadSet}
                  currentUser={currentUser}
                  profilesMap={profilesMap}
                  messages={activeMessages}
                  typingUsers={activeConversationId ? typingByConversation.get(activeConversationId) || [] : []}
                  highlightedMessageId={highlightedMsgId}
                  onBackMobile={handleBackFromChat}
                  onBackToParent={
                    activeThreadParent
                      ? () => {
                          setActiveConversationId(activeThreadParent.id);
                          setInfoOpen(false);
                        }
                      : undefined
                  }
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onToggleInfo={() => {
                    setThreadsOpen(false);
                    setWikiOpen(false);
                    setInfoOpen((v) => !v);
                  }}
                  onToggleThreads={() => {
                    setInfoOpen(false);
                    setWikiOpen(false);
                    setThreadsOpen((v) => !v);
                  }}
                  onToggleWiki={() => {
                    setInfoOpen(false);
                    setThreadsOpen(false);
                    setWikiOpen((v) => !v);
                  }}
                  wikiOpen={wikiOpen}
                  wikiResolvedTitles={wikiIndex.resolvedTitles}
                  wikiResolvedIds={wikiIndex.resolvedIds}
                  backlinkCountsByMessageId={wikiIndex.backlinkCountsByMessageId}
                  wikiLinkOptions={wikiIndex.autocompleteOptions}
                  onOpenWikiLink={handleOpenWikiLink}
                  onOpenWebUrl={handleOpenWebUrlFromChat}
                  onOpenThread={(threadId) => {
                    setActiveConversationId(threadId);
                    setInfoOpen(false);
                  }}
                  onToggleFollowThread={handleToggleFollowThread}
                  onSendText={handleSendText}
                  onEditMessage={async (messageId, text) => {
                    await adapterRef.current?.editMessage(messageId, text);
                  }}
                  onDeleteMessage={async (messageId) => {
                    await adapterRef.current?.deleteMessage(messageId);
                  }}
                  onReact={async (messageId, emoji) => {
                    await adapterRef.current?.toggleReaction(messageId, emoji);
                  }}
                  onStar={async (messageId) => {
                    await adapterRef.current?.toggleStar(messageId);
                  }}
                  onUploadAndSend={handleUploadAndSend}
                  onTypingChange={(isTyping) => {
                    if (activeConversationId) {
                      adapterRef.current?.sendTyping(activeConversationId, isTyping).catch(() => {});
                    }
                  }}
                  onPreviewImage={(src, alt) => setLightbox({ src, alt })}
                  onJumpToMessage={(msgId) => handleJumpToMessage(msgId)}
                  onNotify={showToast}
                  onOpenSnapProfile={() => {
                    if (activeConversation) handleOpenSnapForConversation(activeConversation);
                  }}
                  headerSnapStatus={activeHeaderSnapStatus}
                  onOpenSnapMessage={handleOpenSnapMessage}
                  onOpenSnapCamera={() => {
                    if (!activeConversationId) return;
                    setSnapModal({
                      open: true,
                      mode: 'send',
                      conversationId: activeConversationId,
                      snapMessageId: null,
                      isReplay: false,
                    });
                  }}
                  deleteAfterViewing={
                    activeConversation &&
                    (isRssConversation(activeConversation) || isBotConversation(activeConversation))
                      ? false
                      : activeConversationId
                        ? !keepChatsMap[activeConversationId]
                        : true
                  }
                  onToggleDeleteAfterViewing={handleToggleDeleteAfterViewing}
                  onSetDeleteAfterViewing={handleSetDeleteAfterViewing}
                  isRssSyncing={Boolean(activeConversationId && syncingRssIds.includes(activeConversationId))}
                  onSyncRssFeed={
                    activeConversation && isRssConversation(activeConversation)
                      ? () => handleSyncRssFeed(activeConversation, { maxNew: 8 })
                      : undefined
                  }
                  isReloading={isReloadingChat}
                  onReloadChat={handleReloadActiveChat}
                  botThinking={Boolean(activeConversationId && botThinkingIds.includes(activeConversationId))}
                  botHasKey={Boolean(
                    activeConversationId && (botKeyVersion >= 0) && loadBotKey(activeConversationId)
                  )}
                  mcpTools={
                    activeConversationId
                      ? mcpToolsByConv[activeConversationId] || loadCachedMcpTools(activeConversationId)
                      : []
                  }
                  onRefreshMcpTools={
                    activeConversation && isBotConversation(activeConversation)
                      ? () => handleRefreshMcpTools(activeConversation)
                      : undefined
                  }
                  onOpenBotSettings={() => {
                    setThreadsOpen(false);
                    setInfoInitialTab('settings');
                    setInfoOpen(true);
                  }}
                  onPinMessage={handlePinMessage}
                  onVotePoll={handleVotePoll}
                  onClosePoll={handleClosePoll}
                  onOpenPollModal={() => setPollModalOpen(true)}
                  onOpenDatabaseModal={() => setDatabaseModalOpen(true)}
                  onUpdateDatabase={handleUpdateDatabase}
                  onToggleChecklist={handleToggleChecklist}
                  onStartCall={(callType) => handleStartCall(activeConversation, callType)}
                  callBusy={rtcCall.phase !== 'idle'}
                  onOpenPage={handleOpenMessageAsPage}
                  onOpenScheduleModal={(draftText) => {
                    if (!adapterRef.current?.createScheduledMessage) {
                      showToast('Scheduled messages are available in Gvone local server mode.');
                      return;
                    }
                    setScheduleInitialText(draftText);
                    setScheduleModalOpen(true);
                  }}
                  scheduledCountInChat={activeScheduledMessages.length}
                  onForwardMessage={(msg) => setForwardingMessage(msg)}
                />

                <ThreadsDrawer
                  open={threadsOpen}
                  parentConversation={threadRootConversation}
                  activeConversationId={activeConversationId}
                  threads={childThreads}
                  messages={messages}
                  currentUserId={currentUser.id}
                  profilesMap={profilesMap}
                  followedThreadIds={followedThreadSet}
                  sortMode={
                    threadRootConversation ? threadSortModes[threadRootConversation.id] || 'timestamp' : 'timestamp'
                  }
                  customOrder={
                    threadRootConversation ? threadOrders[threadRootConversation.id] : undefined
                  }
                  onChangeSortMode={handleChangeThreadSortMode}
                  onChangeOrder={handleChangeThreadOrder}
                  onResetOrder={handleResetThreadOrder}
                  onClose={() => setThreadsOpen(false)}
                  onSelectConversation={(id) => {
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onCreateThread={handleCreateThread}
                  onToggleFollowThread={handleToggleFollowThread}
                />

                <WikiTreeDrawer
                  open={wikiOpen}
                  wikiIndex={wikiIndex}
                  activePageId={activeSidePeekWikiPage?.id || null}
                  onClose={() => setWikiOpen(false)}
                  onOpenPage={handleOpenWikiPage}
                  onCreatePage={handleCreateWikiPage}
                />

                <InfoDrawer
                  open={infoOpen}
                  conversation={activeConversation}
                  parentConversation={activeThreadParent}
                  parentMessageCount={
                    activeThreadParent ? messageCountsByConv.get(activeThreadParent.id) || 0 : 0
                  }
                  currentUserId={currentUser.id}
                  profilesMap={profilesMap}
                  messages={activeMessages}
                  posts={activePeerPosts}
                  childThreads={childThreads}
                  threadMessageCounts={messageCountsByConv}
                  isFollowed={Boolean(activeConversation && followedThreadSet.has(activeConversation.id))}
                  onToggleFollow={
                    activeConversation
                      ? () => handleToggleFollowThread(activeConversation.id)
                      : undefined
                  }
                  onOpenPost={(post) => setActivePostModalId(post.id)}
                  onOpenThread={(threadId) => {
                    setActiveConversationId(threadId);
                    setInfoOpen(false);
                  }}
                  onOpenConversation={(convId, openInfo) => {
                    setActiveConversationId(convId);
                    setInfoOpen(Boolean(openInfo));
                  }}
                  onStartDirect={(userId) => {
                    setInfoOpen(false);
                    handleStartDirect(userId).catch(() => {});
                  }}
                  onJumpToMessage={(msgId) => {
                    setInfoOpen(false);
                    handleJumpToMessage(msgId);
                  }}
                  onClose={() => {
                    setInfoOpen(false);
                    setInfoInitialTab(undefined);
                  }}
                  initialTab={infoInitialTab}
                  botApiKeyValue={
                    activeConversationId && botKeyVersion >= 0 ? loadBotKey(activeConversationId) : ''
                  }
                  botKeyRemembered={
                    activeConversationId && botKeyVersion >= 0
                      ? isBotKeyRemembered(activeConversationId)
                      : false
                  }
                  onSaveBotKey={(key, remember) => {
                    if (!activeConversationId) return;
                    const cleaned = key
                      .trim()
                      .replace(/^["'`]+|["'`]+$/g, '')
                      .replace(/^Bearer\s+/i, '')
                      .trim();
                    saveBotKey(activeConversationId, cleaned, remember);
                    setBotKeyVersion((v) => v + 1);
                    showToast(cleaned ? 'Bot API key saved on this device.' : 'Bot API key cleared.');
                  }}
                  onRemoveBotKey={() => {
                    if (!activeConversationId) return;
                    removeBotKey(activeConversationId);
                    setBotKeyVersion((v) => v + 1);
                    showToast('Bot API key removed from this device.');
                  }}
                  mcpTools={
                    activeConversationId
                      ? mcpToolsByConv[activeConversationId] || loadCachedMcpTools(activeConversationId)
                      : []
                  }
                  onRefreshMcpTools={
                    activeConversation && isBotConversation(activeConversation)
                      ? () => {
                          handleRefreshMcpTools(activeConversation).catch(() => {});
                        }
                      : undefined
                  }
                  onTogglePref={(field, active) => {
                    if (activeConversationId) {
                      adapterRef.current?.toggleConversationPref(activeConversationId, field, active).catch(() => {});
                    }
                  }}
                  onClearChat={() => {
                    if (activeConversationId) {
                      adapterRef.current?.clearConversation(activeConversationId).catch(() => {});
                      showToast('Conversation cleared.');
                    }
                  }}
                  onPreviewImage={(src, alt) => setLightbox({ src, alt })}
                  onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
                />
                </>
                )}
              </div>
            </div>
          )}

          {/* Minimalist floating pill bottom navigation bar */}
          <FloatingBottomNav
            activeTab={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setChatOriginTab(null);
              setInfoOpen(false);
              setThreadsOpen(false);
            }}
            onOpenCamera={() => {
              const nonRssActive =
                activeConversation &&
                !isRssConversation(activeConversation) &&
                !isSpaceConversation(activeConversation) &&
                !isWebConversation(activeConversation)
                  ? activeConversation.id
                  : null;
              setSnapModal({
                open: true,
                mode: 'send',
                conversationId: nonRssActive,
                snapMessageId: null,
                isReplay: false,
                autoStartCamera: true,
                showRecipientPicker: true,
              });
            }}
            unreadCount={totalUnreadCount}
            className={
              activeTab === 'chat' && (activeConversationId || showSpacesHomeMobile || showWebHomeMobile)
                ? 'hidden md:flex'
                : 'flex'
            }
          />
        </div>
      )}

      <AppwriteSetupModal
        open={setupOpen}
        config={config}
        activeMode={mode}
        onClose={() => setSetupOpen(false)}
        onApply={handleApplyAppwrite}
        onUseLocal={() => {
          setMode('local');
          showToast('Switched to Local WebSocket room.');
        }}
      />

      <NewChatModal
        open={newChatOpen}
        currentUserId={currentUser?.id || ''}
        profiles={profiles}
        initialTab={newChatInitialTab}
        onClose={() => {
          setNewChatOpen(false);
          setNewChatInitialTab(undefined);
        }}
        onStartDirect={handleStartDirect}
        onCreateGroup={handleCreateGroup}
        onCreateRss={handleCreateRss}
        onCreateBot={handleCreateBot}
        onCreateSpace={handleCreateSpace}
        onCreateWeb={handleCreateWeb}
      />

      <LightboxModal
        src={lightbox?.src || null}
        alt={lightbox?.alt || ''}
        onClose={() => setLightbox(null)}
      />

      <PostModal
        post={activePostModal}
        author={activePostModal ? profilesMap.get(activePostModal.authorId) : undefined}
        currentUserId={currentUser?.id || ''}
        onClose={() => setActivePostModalId(null)}
        onToggleLike={handleToggleLikePost}
        onDelete={handleDeletePost}
      />

      <StatusComposerModal
        open={statusComposerOpen && Boolean(currentUser)}
        onClose={() => setStatusComposerOpen(false)}
        onCreateStatus={handleCreateStatus}
      />

      <StatusViewerModal
        groups={statusGroups}
        initialAuthorId={currentUser ? statusViewerAuthorId : null}
        currentUserId={currentUser?.id || ''}
        profilesMap={profilesMap}
        onClose={() => setStatusViewerAuthorId(null)}
        onMarkViewed={handleMarkStatusViewed}
        onToggleLike={handleToggleLikeStatus}
        onDeleteStatus={handleDeleteStatus}
        onReplyToStatus={handleReplyToStatus}
        onAddStatus={() => setStatusComposerOpen(true)}
      />

      <PollComposerModal
        open={pollModalOpen && Boolean(currentUser && activeConversationId)}
        onClose={() => setPollModalOpen(false)}
        onCreatePoll={handleCreatePoll}
      />

      <DatabaseComposerModal
        open={databaseModalOpen && Boolean(currentUser && activeConversationId)}
        onClose={() => setDatabaseModalOpen(false)}
        onCreateDatabase={handleCreateDatabase}
      />

      <NotionSidePeekDrawer
        message={sidePeekMessage}
        wikiPage={activeSidePeekWikiPage}
        wikiIndex={wikiIndex}
        currentUserId={currentUser?.id}
        members={sidePeekMembers}
        canEditDoc={Boolean(sidePeekMessage && currentUser && sidePeekMessage.senderId === currentUser.id)}
        onClose={() => {
          setSidePeekMessageId(null);
          setSidePeekWikiPageId(null);
        }}
        onUpdateDatabase={(messageId, nextDb) => {
          handleUpdateDatabase(messageId, nextDb).catch(() => {});
        }}
        onToggleChecklist={(messageId, nextText) => {
          handleToggleChecklist(messageId, nextText).catch(() => {});
        }}
        onSaveDocText={handleSaveDocText}
        onSaveWikiPage={handleSaveWikiPage}
        onDeleteWikiPage={handleDeleteWikiPage}
        onOpenWikiPage={handleOpenWikiPage}
        onNavigateWikiLink={handleOpenWikiLink}
        onCreateSubPage={(title, parentId) => handleCreateWikiPage(title, parentId)}
        onMovePage={handleMoveWikiPage}
        onJumpToMessage={(convId, msgId) => {
          setSidePeekMessageId(null);
          setSidePeekWikiPageId(null);
          handleJumpToMessage(convId, msgId);
        }}
      />

      <CalendarEventModal
        open={calendarEventModal.open && Boolean(currentUser)}
        initialDate={calendarEventModal.initialDate}
        editingEvent={calendarEventModal.editingEvent}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        profilesMap={profilesMap}
        onClose={() => setCalendarEventModal({ open: false, editingEvent: null })}
        onSave={handleSaveCalendarEvent}
        onDelete={handleDeleteCalendarEvent}
      />

      <WorkspaceHubModal
        open={workspaceHubOpen && Boolean(currentUser)}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        messages={messages}
        profilesMap={profilesMap}
        onClose={() => setWorkspaceHubOpen(false)}
        onToggleDatabaseRow={(messageId, rowId, done) => {
          handleToggleDatabaseRowDone(messageId, rowId, done).catch(() => {});
        }}
        onToggleChecklistLine={handleToggleChecklistLine}
        onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
        onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
        onOpenCalendar={handleOpenCalendar}
      />

      <ScheduleMessageModal
        open={scheduleModalOpen && Boolean(currentUser && activeConversationId)}
        initialText={scheduleInitialText}
        scheduledMessages={activeScheduledMessages}
        onClose={() => setScheduleModalOpen(false)}
        onSchedule={handleScheduleMessage}
        onCancelScheduled={handleCancelScheduled}
        onSendNow={handleSendScheduledNow}
      />

      <GlobalSearchModal
        open={globalSearchOpen && Boolean(currentUser)}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        messages={messages}
        calendarEvents={calendarEvents}
        profilesMap={profilesMap}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectConversation={(convId) => {
          setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
          setActiveConversationId(convId);
          setInfoOpen(false);
          setThreadsOpen(false);
          setActiveTab('chat');
        }}
        onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
        onOpenPageMessage={(msgId) => setSidePeekMessageId(msgId)}
        onOpenCalendar={handleOpenCalendar}
        onOpenNewEvent={() => setCalendarEventModal({ open: true, editingEvent: null })}
        onEditEvent={(ev) =>
          setCalendarEventModal({ open: true, initialDate: ev.date, editingEvent: ev })
        }
        onOpenWorkspaceHub={() => setWorkspaceHubOpen(true)}
        onOpenNewDatabase={activeConversationId ? () => setDatabaseModalOpen(true) : undefined}
      />

      <ForwardMessageModal
        message={currentUser ? forwardingMessage : null}
        currentUserId={currentUser?.id || ''}
        conversations={conversations}
        profiles={profiles}
        profilesMap={profilesMap}
        onClose={() => setForwardingMessage(null)}
        onForward={handleForwardMessage}
      />

      {(() => {
        const snapConv = snapModal.conversationId
          ? conversations.find((c) => c.id === snapModal.conversationId) || null
          : null;
        const snapDisplay =
          snapConv && currentUser
            ? getConversationDisplay(snapConv, currentUser.id, profilesMap)
            : null;
        const snapMsg = snapModal.snapMessageId
          ? messages.find((m) => m.id === snapModal.snapMessageId) || null
          : null;
        const recipientOptions =
          snapModal.showRecipientPicker && currentUser
            ? conversations
                .filter(
                  (c) =>
                    !isRssConversation(c) &&
                    !isSpaceConversation(c) &&
                    !isWebConversation(c) &&
                    !getThreadParentId(c)
                )
                .map((c) => {
                  const d = getConversationDisplay(c, currentUser.id, profilesMap);
                  return {
                    id: c.id,
                    title: d.title,
                    peer: d.peer,
                    isGroup: c.type === 'group',
                  };
                })
            : undefined;
        return (
          <SnapModal
            open={snapModal.open && Boolean(currentUser)}
            mode={snapModal.mode}
            conversationTitle={snapDisplay?.title || 'Friend'}
            peerUser={snapDisplay?.peer}
            currentUserId={currentUser?.id || ''}
            snapMessage={snapMsg}
            isReplayView={snapModal.isReplay}
            autoStartCamera={Boolean(snapModal.autoStartCamera)}
            recipientOptions={recipientOptions}
            initialSelectedConvIds={
              snapModal.showRecipientPicker && snapModal.conversationId
                ? [snapModal.conversationId]
                : undefined
            }
            onClose={() =>
              setSnapModal((prev) => ({
                ...prev,
                open: false,
                autoStartCamera: false,
                showRecipientPicker: false,
              }))
            }
            onSendSnap={handleSendSnap}
            onRecordView={handleRecordSnapView}
            onSwitchToSend={() =>
              setSnapModal((prev) => ({
                ...prev,
                mode: 'send',
                snapMessageId: null,
                isReplay: false,
              }))
            }
            onSwitchToReplay={(msg) =>
              setSnapModal({
                open: true,
                mode: 'view',
                conversationId: msg.conversationId,
                snapMessageId: msg.id,
                isReplay: true,
                autoStartCamera: false,
                showRecipientPicker: false,
              })
            }
          />
        );
      })()}

      {toast && (
        <div
          role="status"
          className="toast-enter fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#0D1117]/95 dark:bg-[var(--bg-elevated)]/95 backdrop-blur-md text-[#F0F6FC] text-xs font-medium shadow-[0_8px_24px_rgba(0,0,0,0.35)] border border-white/10"
        >
          {toast}
        </div>
      )}

      <NotificationAlertStack
        alerts={alertItems}
        onDismiss={dismissAlert}
        onCallBack={(alert) => {
          dismissAlert(alert.id);
          if (alert.conversationId) {
            const conv = conversations.find((c) => c.id === alert.conversationId) || null;
            if (conv) {
              setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
              setActiveConversationId(conv.id);
              setInfoOpen(false);
              setThreadsOpen(false);
              setActiveTab('chat');
              handleStartCall(conv, alert.callType === 'video' ? 'video' : 'audio');
            }
          }
        }}
        onOpenAlert={(alert) => {
          dismissAlert(alert.id);
          if (alert.isTest) return;
          if (alert.conversationId) {
            if (alert.messageId) {
              handleJumpToMessage(alert.conversationId, alert.messageId);
            } else {
              setChatOriginTab(activeTabRef.current !== 'chat' ? activeTabRef.current : null);
              setActiveConversationId(alert.conversationId);
              setInfoOpen(false);
              setThreadsOpen(false);
              setActiveTab('chat');
            }
          }
        }}
      />

      <CallModal
        phase={rtcCall.phase}
        callInfo={rtcCall.callInfo}
        currentUser={currentUser}
        localStream={rtcCall.localStream}
        remotePeers={rtcCall.remotePeers}
        audioMuted={rtcCall.audioMuted}
        videoEnabled={rtcCall.videoEnabled}
        screenSharing={rtcCall.screenSharing}
        facingMode={rtcCall.facingMode}
        minimized={rtcCall.minimized}
        elapsedSeconds={rtcCall.elapsedSeconds}
        callStatusText={rtcCall.callStatusText}
        onSetMinimized={rtcCall.setMinimized}
        onAccept={() => {
          rtcCall.acceptCall().catch(() => {});
        }}
        onDecline={rtcCall.declineCall}
        onEnd={rtcCall.endCall}
        onToggleMute={rtcCall.toggleMute}
        onToggleCamera={() => {
          rtcCall.toggleCamera().catch(() => {});
        }}
        onFlipCamera={() => {
          rtcCall.flipCamera().catch(() => {});
        }}
        onToggleScreenShare={() => {
          rtcCall.toggleScreenShare().catch(() => {});
        }}
      />

      <OfflineIndicator queuedCount={queuedCount} />

      <UpdateNotificationBanner
        visible={appUpdater.bannerVisible}
        status={appUpdater.status}
        onOpen={appUpdater.openModal}
        onDismiss={appUpdater.dismissForLater}
      />

      <UpdateModal
        open={appUpdater.modalOpen}
        status={appUpdater.status}
        onClose={appUpdater.closeModal}
        onLater={appUpdater.dismissForLater}
        onCheckAgain={() => {
          appUpdater.checkForUpdates(true).catch(() => {});
        }}
        onDownload={appUpdater.downloadUpdate}
        onInstall={appUpdater.installUpdate}
      />
    </>
  );
}
