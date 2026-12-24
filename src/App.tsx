import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AppwriteSetupModal } from './components/AppwriteSetupModal';
import { AuthScreen } from './components/AuthScreen';
import { ChatThread } from './components/ChatThread';
import { FloatingBottomNav, type NavTab } from './components/FloatingBottomNav';
import { HomeView } from './components/HomeView';
import { InfoDrawer } from './components/InfoDrawer';
import { LightboxModal } from './components/LightboxModal';
import { NewChatModal } from './components/NewChatModal';
import { PostModal } from './components/PostModal';
import { ProfileView } from './components/ProfileView';
import { Sidebar } from './components/Sidebar';
import { SnapModal } from './components/SnapModal';
import { ThreadsDrawer } from './components/ThreadsDrawer';
import { ThreadsView } from './components/ThreadsView';
import { createAppwriteAdapter } from './lib/appwriteAdapter';
import {
  getConversationDisplay,
  getThreadParentId,
  isAppwriteConfigured,
  loadAppwriteConfig,
  loadStoredTheme,
  makeThreadDirectKey,
  saveStoredTheme,
} from './lib/appwriteConfig';
import type { ChatAdapter } from './lib/chatAdapter';
import { createLocalWsAdapter } from './lib/localWsAdapter';
import {
  loadSavedProfiles,
  rememberProfile,
  removeSavedProfile,
  type SavedProfileEntry,
} from './lib/savedProfiles';
import type {
  AppwriteConfig,
  ChatConversation,
  ChatMessage,
  ChatUser,
  ProfilePost,
  TransportMode,
  TypingState,
} from './types/chat';

function generateClientId(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 28);
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadStoredTheme());
  const [config, setConfig] = useState<AppwriteConfig>(() => loadAppwriteConfig());
  const appwriteReady = isAppwriteConfigured(config);
  const [mode, setMode] = useState<TransportMode>(() => (isAppwriteConfigured(loadAppwriteConfig()) ? 'appwrite' : 'local'));

  const [booting, setBooting] = useState(true);
  const [connected, setConnected] = useState(false);
  const [currentUser, setCurrentUser] = useState<ChatUser | null>(null);
  const [profiles, setProfiles] = useState<ChatUser[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [typingMap, setTypingMap] = useState<Record<string, TypingState[]>>({});

  const [setupOpen, setSetupOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [followedThreadIds, setFollowedThreadIds] = useState<string[]>([]);
  const [profilePosts, setProfilePosts] = useState<ProfilePost[]>([]);
  const [activePostModalId, setActivePostModalId] = useState<string | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfileEntry[]>(() => loadSavedProfiles(mode));
  const [switchingProfileId, setSwitchingProfileId] = useState<string | null>(null);
  const [authPrefill, setAuthPrefill] = useState<{ email?: string; phone?: string; name?: string } | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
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
  }>({
    open: false,
    mode: 'send',
    conversationId: null,
    snapMessageId: null,
    isReplay: false,
  });

  const adapterRef = useRef<ChatAdapter | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const currentUserRef = useRef<ChatUser | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const prevViewedConvRef = useRef<string | null>(null);

  activeConvRef.current = activeConversationId;
  currentUserRef.current = currentUser;
  messagesRef.current = messages;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Sync dark class onto <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveStoredTheme(theme);
  }, [theme]);

  useEffect(() => {
    setSavedProfiles(loadSavedProfiles(mode));
  }, [mode]);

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

  const applyBootstrap = useCallback(
    (data: { user: ChatUser; profiles: ChatUser[]; conversations: ChatConversation[]; messages: ChatMessage[] }) => {
      setCurrentUser(data.user);
      setProfiles(data.profiles);
      setConversations(data.conversations);
      setMessages(data.messages);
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
    },
    [mode]
  );

  const attachAdapter = useCallback(
    (nextMode: TransportMode, nextConfig: AppwriteConfig) => {
      adapterRef.current?.disconnect();
      const adapter =
        nextMode === 'appwrite' && isAppwriteConfigured(nextConfig)
          ? createAppwriteAdapter(nextConfig)
          : createLocalWsAdapter();
      adapterRef.current = adapter;

      const unsubscribe = adapter.subscribe({
        onConnectionChange: (isConn) => setConnected(isConn),
        onProfileUpsert: (profile) => {
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === profile.id);
            if (!exists) return [...prev, profile];
            return prev.map((p) => (p.id === profile.id ? profile : p));
          });
          if (currentUserRef.current?.id === profile.id) {
            setCurrentUser(profile);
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
          setMessages((prev) => {
            // Idempotent create guard against optimistic duplicates or reconnect races
            if (prev.some((m) => m.id === msg.id)) {
              return prev.map((m) => (m.id === msg.id ? { ...msg, pending: false } : m));
            }
            return [...prev, msg];
          });
          const activeId = activeConvRef.current;
          const myId = currentUserRef.current?.id;
          if (activeId === msg.conversationId && myId && msg.senderId !== myId) {
            adapter.markConversationRead(msg.conversationId).catch(() => {});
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
      });

      setBooting(true);
      adapter
        .restoreSession()
        .then((res) => {
          if (res) {
            applyBootstrap(res);
          } else {
            setCurrentUser(null);
            setProfiles([]);
            setConversations([]);
            setMessages([]);
            setProfilePosts([]);
            setActivePostModalId(null);
            setActiveConversationId(null);
          }
        })
        .catch(() => {
          setCurrentUser(null);
        })
        .finally(() => setBooting(false));

      return unsubscribe;
    },
    [applyBootstrap]
  );

  useEffect(() => {
    const cleanup = attachAdapter(mode, config);
    return () => {
      cleanup();
      adapterRef.current?.disconnect();
    };
  }, [mode, config, attachAdapter]);

  // Mark messages read when switching active conversation
  useEffect(() => {
    if (!activeConversationId || !currentUser || !adapterRef.current) return;
    const hasUnread = messages.some(
      (m) =>
        m.conversationId === activeConversationId &&
        m.senderId !== currentUser.id &&
        !m.readBy.includes(currentUser.id)
    );
    if (hasUnread) {
      adapterRef.current.markConversationRead(activeConversationId).catch(() => {});
    }
  }, [activeConversationId, currentUser, messages]);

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

  const typingByConversation = useMemo(() => {
    const map = new Map<string, TypingState[]>();
    for (const [cid, list] of Object.entries(typingMap)) map.set(cid, list);
    return map;
  }, [typingMap]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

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
      if (m.deleted) continue;
      counts.set(m.conversationId, (counts.get(m.conversationId) || 0) + 1);
      if (myId && m.senderId !== myId && !m.readBy.includes(myId)) {
        unread.set(m.conversationId, (unread.get(m.conversationId) || 0) + 1);
      }
    }
    return { messageCountsByConv: counts, unreadCountsByConv: unread };
  }, [messages, currentUser?.id]);

  const followedThreadSet = useMemo(() => new Set(followedThreadIds), [followedThreadIds]);

  const handleToggleFollowThread = useCallback(
    (targetId: string) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      const target = conversations.find((c) => c.id === targetId);
      const label = target
        ? getThreadParentId(target)
          ? 'thread'
          : target.type === 'group'
          ? 'group'
          : 'chat'
        : 'thread';
      const localKey = `relay_followed_threads_${mode}_${userId}`;
      setFollowedThreadIds((prev) => {
        const isCurrentlyFollowed = prev.includes(targetId);
        const next = isCurrentlyFollowed ? prev.filter((id) => id !== targetId) : [...prev, targetId];
        try {
          localStorage.setItem(localKey, JSON.stringify(next));
        } catch {
          // Ignore
        }
        adapterRef.current?.setThreadFollowed?.(targetId, !isCurrentlyFollowed).catch(() => {});
        showToast(isCurrentlyFollowed ? `Unfollowed ${label}.` : `Following ${label}.`);
        return next;
      });
    },
    [conversations, mode, showToast]
  );

  const activeMessages = useMemo(
    () =>
      activeConversationId
        ? messages
            .filter((m) => m.conversationId === activeConversationId)
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : [],
    [messages, activeConversationId]
  );

  const starredMessages = useMemo(() => {
    if (!currentUser) return [];
    return messages
      .filter((m) => m.starredBy.includes(currentUser.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [messages, currentUser]);

  const totalUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    return messages.filter(
      (m) => m.senderId !== currentUser.id && !m.deleted && !m.readBy.includes(currentUser.id)
    ).length;
  }, [messages, currentUser]);

  const contactsCount = useMemo(
    () => (currentUser ? profiles.filter((p) => p.id !== currentUser.id).length : 0),
    [profiles, currentUser]
  );

  const activePostModal = useMemo(
    () => (activePostModalId ? profilePosts.find((p) => p.id === activePostModalId) || null : null),
    [profilePosts, activePostModalId]
  );

  const activePeerPosts = useMemo(() => {
    if (!activeConversation || !currentUser || activeConversation.type !== 'direct') return [];
    const display = getConversationDisplay(activeConversation, currentUser.id, profilesMap);
    if (!display.peer) return [];
    return profilePosts
      .filter((p) => p.authorId === display.peer!.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [activeConversation, currentUser, profilesMap, profilePosts]);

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
    await adapterRef.current?.signOut();
    setCurrentUser(null);
    setConversations([]);
    setMessages([]);
    setProfiles([]);
    setActiveConversationId(null);
    setInfoOpen(false);
    setThreadsOpen(false);
    setFollowedThreadIds([]);
    setProfilePosts([]);
    setActivePostModalId(null);
  };

  const handleUpdateProfile = async (name: string, about: string) => {
    if (!adapterRef.current) return;
    const updated = await adapterRef.current.updateProfile(name, about);
    setCurrentUser(updated);
    setProfiles((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setSavedProfiles(rememberProfile(updated, mode));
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
    setActiveConversationId(conv.id);
    setActiveTab('chat');
  };

  const handleCreateGroup = async (title: string, description: string, participantIds: string[]) => {
    if (!adapterRef.current) return;
    const conv = await adapterRef.current.createGroupConversation(title, description, participantIds);
    setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
    setActiveConversationId(conv.id);
    setActiveTab('chat');
  };

  const handleCreateThread = async (parentConversationId: string, title: string, starterMessage?: string) => {
    if (!adapterRef.current || !currentUser) return;
    const thread = await adapterRef.current.createThreadConversation(parentConversationId, title, starterMessage);
    setConversations((prev) => (prev.some((c) => c.id === thread.id) ? prev : [thread, ...prev]));
    setActiveConversationId(thread.id);
    setActiveTab('chat');
    if (window.innerWidth < 768) setThreadsOpen(false);
    setFollowedThreadIds((prev) => {
      if (prev.includes(thread.id)) return prev;
      const next = [...prev, thread.id];
      try {
        localStorage.setItem(`relay_followed_threads_${mode}_${currentUser.id}`, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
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

  const handleOpenSnapForConversation = useCallback(
    (conv: ChatConversation) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      if (conv.id !== activeConvRef.current) {
        setActiveConversationId(conv.id);
        setInfoOpen(false);
      }
      setActiveTab('chat');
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
    async (file: File, mediaKind: 'image' | 'video', caption: string) => {
      const targetConvId = snapModal.conversationId || activeConvRef.current;
      if (!adapterRef.current || !currentUserRef.current || !targetConvId) {
        throw new Error('No conversation selected.');
      }
      const uploaded = await adapterRef.current.uploadAttachment(file);
      const clientId = generateClientId();
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: targetConvId,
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
      showToast('Snap sent.');
    },
    [snapModal.conversationId, showToast]
  );

  const handleSendText = async (text: string, replyTo?: ChatMessage) => {
    if (!adapterRef.current || !currentUser || !activeConversationId) return;
    const shouldDeleteAfterViewing = !keepChatsMap[activeConversationId];
    const clientId = generateClientId();
    const optimistic: ChatMessage = {
      id: clientId,
      conversationId: activeConversationId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      text,
      type: 'text',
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
    };

    setMessages((prev) => [...prev, optimistic]);
    try {
      const confirmed = await adapterRef.current.sendMessage({
        id: clientId,
        conversationId: activeConversationId,
        text,
        type: 'text',
        replyToId: optimistic.replyToId,
        replyPreview: optimistic.replyPreview,
        replySenderName: optimistic.replySenderName,
        deleteAfterViewing: shouldDeleteAfterViewing,
      });
      setMessages((prev) => prev.map((m) => (m.id === clientId ? { ...confirmed, pending: false } : m)));
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== clientId));
      showToast(err instanceof Error ? err.message : 'Failed to send message.');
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
  };

  const handleJumpToMessage = useCallback(
    (conversationIdOrMessageId: string, maybeMessageId?: string) => {
      const convId = maybeMessageId ? conversationIdOrMessageId : activeConversationId;
      const msgId = maybeMessageId || conversationIdOrMessageId;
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

  if (booting) {
    return (
      <div className="h-dvh w-screen flex flex-col items-center justify-center bg-[#F0F2F5] dark:bg-[#0B141A] gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-[#008069] dark:text-[#00A884]" />
        <p className="text-xs text-[#667781] dark:text-[#8696A0]">Loading Relay...</p>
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
          theme={theme}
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
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenSetup={() => setSetupOpen(true)}
          onSwitchMode={(m) => setMode(m)}
          onRequestPhoneOtp={handleRequestPhoneOtp}
          onVerifyPhoneOtp={handleVerifyPhoneOtp}
          onSignInWithPhone={handleSignInWithPhone}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      ) : (
        <div className="h-dvh w-screen overflow-hidden relative bg-[#FAFAFB] dark:bg-[#0B141A]">
          {activeTab === 'home' && (
            <HomeView
              currentUser={currentUser}
              theme={theme}
              conversations={conversations}
              messages={messages}
              profiles={profiles}
              profilesMap={profilesMap}
              posts={profilePosts}
              onOpenChat={(id) => {
                setActiveConversationId(id);
                setInfoOpen(false);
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
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onCreatePost={handleCreatePost}
            />
          )}

          {activeTab === 'thread' && (
            <ThreadsView
              currentUserId={currentUser.id}
              conversations={conversations}
              messages={messages}
              profilesMap={profilesMap}
              followedThreadIds={followedThreadSet}
              onToggleFollowThread={handleToggleFollowThread}
              onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
              onOpenChat={(id) => {
                setActiveConversationId(id);
                setInfoOpen(false);
                setActiveTab('chat');
              }}
              onPreviewImage={(src, alt) => setLightbox({ src, alt })}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={currentUser}
              mode={mode}
              projectId={config.projectId}
              theme={theme}
              posts={profilePosts}
              followingCount={followedThreadIds.length}
              contactsCount={contactsCount}
              savedProfiles={savedProfiles}
              switchingProfileId={switchingProfileId}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onUpdateProfile={handleUpdateProfile}
              onCreatePost={handleCreatePost}
              onOpenPost={(post) => setActivePostModalId(post.id)}
              onToggleLikePost={handleToggleLikePost}
              onSwitchProfile={handleSwitchProfile}
              onAddAccount={handleAddAccount}
              onRemoveSavedProfile={handleRemoveSavedProfile}
              onOpenSetup={() => setSetupOpen(true)}
              onSignOut={handleSignOut}
            />
          )}

          {activeTab === 'chat' && (
            <div className={`h-full w-full flex bg-[#F0F2F5] dark:bg-[#0B141A] ${activeConversationId ? 'md:pb-24' : 'pb-24'}`}>
              {/* Sidebar (hidden on mobile when a chat is open) */}
              <div className={`${activeConversationId ? 'hidden md:flex' : 'flex'} w-full md:w-auto h-full shrink-0`}>
                <Sidebar
                  currentUser={currentUser}
                  mode={mode}
                  projectId={config.projectId}
                  connected={connected}
                  theme={theme}
                  conversations={conversations}
                  messages={messages}
                  profilesMap={profilesMap}
                  typingByConversation={typingByConversation}
                  activeConversationId={activeConversationId}
                  starredMessages={starredMessages}
                  savedProfiles={savedProfiles}
                  switchingProfileId={switchingProfileId}
                  onSelectConversation={(id) => {
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onOpenNewChat={() => setNewChatOpen(true)}
                  onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  onOpenSetup={() => setSetupOpen(true)}
                  onUpdateProfile={handleUpdateProfile}
                  onSwitchProfile={handleSwitchProfile}
                  onAddAccount={handleAddAccount}
                  onRemoveSavedProfile={handleRemoveSavedProfile}
                  onJumpToMessage={(convId, msgId) => handleJumpToMessage(convId, msgId)}
                  onSnapProfile={handleOpenSnapForConversation}
                  onSignOut={handleSignOut}
                />
              </div>

              {/* Chat Thread + Optional Info / Threads Drawer */}
              <div className={`${activeConversationId ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 h-full relative`}>
                <ChatThread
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
                  onBackMobile={() => {
                    setActiveConversationId(null);
                    setThreadsOpen(false);
                    setInfoOpen(false);
                  }}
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
                    setInfoOpen((v) => !v);
                  }}
                  onToggleThreads={() => {
                    setInfoOpen(false);
                    setThreadsOpen((v) => !v);
                  }}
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
                  deleteAfterViewing={activeConversationId ? !keepChatsMap[activeConversationId] : true}
                  onToggleDeleteAfterViewing={handleToggleDeleteAfterViewing}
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
                  onClose={() => setThreadsOpen(false)}
                  onSelectConversation={(id) => {
                    setActiveConversationId(id);
                    setInfoOpen(false);
                  }}
                  onCreateThread={handleCreateThread}
                  onToggleFollowThread={handleToggleFollowThread}
                />

                <InfoDrawer
                  open={infoOpen}
                  conversation={activeConversation}
                  currentUserId={currentUser.id}
                  profilesMap={profilesMap}
                  messages={activeMessages}
                  posts={activePeerPosts}
                  isFollowed={Boolean(activeConversation && followedThreadSet.has(activeConversation.id))}
                  onToggleFollow={
                    activeConversation
                      ? () => handleToggleFollowThread(activeConversation.id)
                      : undefined
                  }
                  onOpenPost={(post) => setActivePostModalId(post.id)}
                  onClose={() => setInfoOpen(false)}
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
                />
              </div>
            </div>
          )}

          {/* Minimalist floating pill bottom navigation bar */}
          <FloatingBottomNav
            activeTab={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setInfoOpen(false);
              setThreadsOpen(false);
            }}
            unreadCount={totalUnreadCount}
            className={activeTab === 'chat' && activeConversationId ? 'hidden md:flex' : 'flex'}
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
        onClose={() => setNewChatOpen(false)}
        onStartDirect={handleStartDirect}
        onCreateGroup={handleCreateGroup}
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
        return (
          <SnapModal
            open={snapModal.open && Boolean(currentUser)}
            mode={snapModal.mode}
            conversationTitle={snapDisplay?.title || 'Friend'}
            peerUser={snapDisplay?.peer}
            currentUserId={currentUser?.id || ''}
            snapMessage={snapMsg}
            isReplayView={snapModal.isReplay}
            onClose={() => setSnapModal((prev) => ({ ...prev, open: false }))}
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
              })
            }
          />
        );
      })()}

      {toast && (
        <div
          role="status"
          className="panel-enter fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#111B21] dark:bg-[#233138] text-white text-xs font-medium shadow-xl border border-white/10"
        >
          {toast}
        </div>
      )}
    </>
  );
}
