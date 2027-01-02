import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  ClipboardPaste,
  Eye,
  EyeOff,
  Globe,
  Layers,
  Loader2,
  Rss,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  GEMINI_MODEL_OPTIONS,
  getSafeWebUrl,
  OPENAI_MODEL_OPTIONS,
  RSS_PRESETS,
  WEB_STARTER_PRESETS,
} from '../lib/appwriteConfig';
import { fetchMcpTools } from '../lib/botClient';
import { cleanApiKey, normalizeFeedUrl, readClipboardText } from '../lib/clipboard';
import { fetchRssFeed } from '../lib/rssClient';
import { loadSpaceAiKey, saveSpaceAiKey } from '../lib/spaces/generator';
import { SPACE_STARTER_TEMPLATES, type SpaceStarterTemplate } from '../lib/spaces/templates';
import type { SpaceProvider } from '../lib/spaces/types';
import type { BotConversationConfig, BotProvider, ChatUser, McpToolSummary, WebCategory } from '../types/chat';
import { Avatar } from './Avatar';

export interface CreateBotInput {
  config: BotConversationConfig;
  apiKey: string;
  rememberOnDevice: boolean;
  participantIds: string[];
  mcpTools?: McpToolSummary[];
  mcpRouterApiKey?: string;
}

export interface CreateSpaceInput {
  mode: 'ai' | 'template';
  name?: string;
  prompt?: string;
  provider?: SpaceProvider;
  model?: string;
  endpoint?: string;
  apiKey?: string;
  rememberOnDevice?: boolean;
  templateId?: string;
  participantIds: string[];
}

export interface CreateWebInput {
  url: string;
  title?: string;
  description?: string;
  category: WebCategory;
  participantIds: string[];
}

interface NewChatModalProps {
  open: boolean;
  currentUserId: string;
  profiles: ChatUser[];
  initialTab?: 'direct' | 'group' | 'rss' | 'bot' | 'space' | 'web';
  onClose: () => void;
  onStartDirect: (userId: string) => Promise<void>;
  onCreateGroup: (title: string, description: string, participantIds: string[]) => Promise<void>;
  onCreateRss?: (title: string, feedUrl: string, participantIds: string[], prefetchedItems?: { guid: string; title: string; link: string; summary: string; imageUrl?: string; pubDate?: string }[]) => Promise<void>;
  onCreateBot?: (input: CreateBotInput) => Promise<void>;
  onCreateSpace?: (input: CreateSpaceInput) => Promise<void>;
  onCreateWeb?: (input: CreateWebInput) => Promise<void>;
}

const SPACE_PROMPT_EXAMPLES = [
  'Create a personal notes app with folders, tags, and search.',
  'Build a daily habit tracker with streaks and weekly progress.',
  'Create an expense tracker with categories and monthly totals.',
  'Build a study flashcard deck with flip animations and quiz score.',
];

export function NewChatModal({
  open,
  currentUserId,
  profiles,
  initialTab,
  onClose,
  onStartDirect,
  onCreateGroup,
  onCreateRss,
  onCreateBot,
  onCreateSpace,
  onCreateWeb,
}: NewChatModalProps) {
  const [tab, setTab] = useState<'direct' | 'group' | 'rss' | 'bot' | 'space' | 'web'>('direct');
  const [query, setQuery] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [rssUrl, setRssUrl] = useState('');
  const [rssTitle, setRssTitle] = useState('');

  // Web Creator state
  const [webUrl, setWebUrl] = useState('');
  const [webTitle, setWebTitle] = useState('');
  const [webDesc, setWebDesc] = useState('');
  const [webCategory, setWebCategory] = useState<WebCategory>('tools');

  // Space Creator state
  const [spaceMode, setSpaceMode] = useState<'ai' | 'template'>('ai');
  const [spaceName, setSpaceName] = useState('');
  const [spacePrompt, setSpacePrompt] = useState('');
  const [spaceProvider, setSpaceProvider] = useState<SpaceProvider>('gemini');
  const [spaceModel, setSpaceModel] = useState('gemini-helium');
  const [spaceEndpoint, setSpaceEndpoint] = useState('');
  const [spaceApiKey, setSpaceApiKey] = useState(() => loadSpaceAiKey());
  const [showSpaceKey, setShowSpaceKey] = useState(false);
  const [rememberSpaceKey, setRememberSpaceKey] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(SPACE_STARTER_TEMPLATES[0]?.id || '');

  // AI Bot state
  const [botProvider, setBotProvider] = useState<BotProvider>('gemini');
  const [botName, setBotName] = useState('');
  const [botApiKey, setBotApiKey] = useState('');
  const [showBotKey, setShowBotKey] = useState(false);
  const [rememberBotKey, setRememberBotKey] = useState(true);
  const [botModel, setBotModel] = useState('gemini-helium');
  const [customModel, setCustomModel] = useState('');
  const [botEndpoint, setBotEndpoint] = useState('');
  const [botSystemPrompt, setBotSystemPrompt] = useState('');
  const [mcpTools, setMcpTools] = useState<McpToolSummary[]>([]);
  const [testingMcp, setTestingMcp] = useState(false);
  const [mcpTestMsg, setMcpTestMsg] = useState<string | null>(null);
  const [showAdvancedBot, setShowAdvancedBot] = useState(false);
  const [mcpRouterProvider, setMcpRouterProvider] = useState<'' | 'gemini' | 'openai'>('');
  const [mcpRouterApiKey, setMcpRouterApiKey] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rssFetchFailedUrl, setRssFetchFailedUrl] = useState<string | null>(null);
  const [botKeyFocused, setBotKeyFocused] = useState(false);
  const [spaceKeyFocused, setSpaceKeyFocused] = useState(false);
  const pointerDownOnBackdropRef = useRef(false);
  const rssInputRef = useRef<HTMLInputElement>(null);
  const webInputRef = useRef<HTMLInputElement>(null);
  const mcpInputRef = useRef<HTMLInputElement>(null);
  const botKeyInputRef = useRef<HTMLInputElement>(null);
  const spaceKeyInputRef = useRef<HTMLInputElement>(null);
  const rssUrlRef = useRef(rssUrl);
  const webUrlRef = useRef(webUrl);
  const botEndpointRef = useRef(botEndpoint);
  const botApiKeyRef = useRef(botApiKey);
  const spaceApiKeyRef = useRef(spaceApiKey);
  rssUrlRef.current = rssUrl;
  webUrlRef.current = webUrl;
  botEndpointRef.current = botEndpoint;
  botApiKeyRef.current = botApiKey;
  spaceApiKeyRef.current = spaceApiKey;

  const setRssValue = (next: string) => {
    rssUrlRef.current = next;
    setRssUrl(next);
    if (rssInputRef.current && rssInputRef.current.value !== next) {
      rssInputRef.current.value = next;
    }
  };

  const setWebValue = (next: string) => {
    webUrlRef.current = next;
    setWebUrl(next);
    if (webInputRef.current && webInputRef.current.value !== next) {
      webInputRef.current.value = next;
    }
  };

  const setEndpointValue = (next: string) => {
    botEndpointRef.current = next;
    setBotEndpoint(next);
    if (mcpInputRef.current && mcpInputRef.current.value !== next) {
      mcpInputRef.current.value = next;
    }
  };

  const setBotKeyValue = (next: string) => {
    botApiKeyRef.current = next;
    setBotApiKey(next);
    if (botKeyInputRef.current && botKeyInputRef.current.value !== next) {
      botKeyInputRef.current.value = next;
    }
  };

  const setSpaceKeyValue = (next: string) => {
    spaceApiKeyRef.current = next;
    setSpaceApiKey(next);
    if (spaceKeyInputRef.current && spaceKeyInputRef.current.value !== next) {
      spaceKeyInputRef.current.value = next;
    }
  };

  // Native DOM listeners + lightweight 150ms watcher bypass React's valueTracker so
  // Android keyboard clipboard-strip pastes (Gboard / Samsung Keyboard) always update state.
  useEffect(() => {
    if (!open || (tab !== 'rss' && tab !== 'bot' && tab !== 'web' && tab !== 'space')) return;

    const cleanups: (() => void)[] = [];
    const bindInput = (
      el: HTMLInputElement | null,
      valRef: { current: string },
      onSync: (next: string) => void
    ) => {
      if (!el) return;
      const sync = () => {
        const live = el.value;
        if (live !== valRef.current) {
          valRef.current = live;
          onSync(live);
        }
      };
      const onPaste = () => {
        window.requestAnimationFrame(sync);
        window.setTimeout(sync, 0);
        window.setTimeout(sync, 80);
        window.setTimeout(sync, 200);
      };
      el.addEventListener('input', sync);
      el.addEventListener('change', sync);
      el.addEventListener('compositionend', sync);
      el.addEventListener('textInput', sync);
      el.addEventListener('paste', onPaste);
      sync();
      cleanups.push(() => {
        el.removeEventListener('input', sync);
        el.removeEventListener('change', sync);
        el.removeEventListener('compositionend', sync);
        el.removeEventListener('textInput', sync);
        el.removeEventListener('paste', onPaste);
      });
    };

    if (tab === 'rss') {
      bindInput(rssInputRef.current, rssUrlRef, (live) => {
        setRssUrl(live);
        setRssFetchFailedUrl(null);
        setError(null);
      });
    } else if (tab === 'web') {
      bindInput(webInputRef.current, webUrlRef, (live) => {
        setWebUrl(live);
        setError(null);
      });
    } else if (tab === 'bot') {
      if (botProvider === 'mcp') {
        bindInput(mcpInputRef.current, botEndpointRef, (live) => {
          setBotEndpoint(live);
          setMcpTestMsg(null);
          setError(null);
        });
      }
      bindInput(botKeyInputRef.current, botApiKeyRef, (live) => {
        setBotApiKey(live);
        setError(null);
      });
    } else if (tab === 'space' && spaceMode === 'ai') {
      bindInput(spaceKeyInputRef.current, spaceApiKeyRef, (live) => {
        setSpaceApiKey(live);
        setError(null);
      });
    }

    const pollId = window.setInterval(() => {
      if (tab === 'rss' && rssInputRef.current && rssInputRef.current.value !== rssUrlRef.current) {
        const live = rssInputRef.current.value;
        rssUrlRef.current = live;
        setRssUrl(live);
        setRssFetchFailedUrl(null);
        setError(null);
      }
      if (tab === 'web' && webInputRef.current && webInputRef.current.value !== webUrlRef.current) {
        const live = webInputRef.current.value;
        webUrlRef.current = live;
        setWebUrl(live);
        setError(null);
      }
      if (tab === 'bot') {
        if (mcpInputRef.current && mcpInputRef.current.value !== botEndpointRef.current) {
          const live = mcpInputRef.current.value;
          botEndpointRef.current = live;
          setBotEndpoint(live);
          setMcpTestMsg(null);
          setError(null);
        }
        if (botKeyInputRef.current && botKeyInputRef.current.value !== botApiKeyRef.current) {
          const live = botKeyInputRef.current.value;
          botApiKeyRef.current = live;
          setBotApiKey(live);
          setError(null);
        }
      }
      if (
        tab === 'space' &&
        spaceMode === 'ai' &&
        spaceKeyInputRef.current &&
        spaceKeyInputRef.current.value !== spaceApiKeyRef.current
      ) {
        const live = spaceKeyInputRef.current.value;
        spaceApiKeyRef.current = live;
        setSpaceApiKey(live);
        setError(null);
      }
    }, 150);

    return () => {
      cleanups.forEach((fn) => fn());
      window.clearInterval(pollId);
    };
  }, [open, tab, botProvider, spaceMode]);

  useEffect(() => {
    if (open && initialTab) {
      setTab(initialTab);
      setError(null);
    }
    if (open) {
      setSpaceKeyValue(loadSpaceAiKey());
    }
  }, [open, initialTab]);

  if (!open) return null;

  const readClipboardInto = async (
    onValue: (text: string) => void,
    inputRef: { current: HTMLInputElement | null }
  ) => {
    setError(null);
    const text = await readClipboardText();
    if (text && text.trim()) {
      onValue(text);
      return;
    }
    inputRef.current?.focus();
    if (text === '') {
      setError('Clipboard is empty.');
    } else {
      setError('Long-press inside the highlighted field and tap Paste.');
    }
  };

  const others = profiles.filter((p) => p.id !== currentUserId);
  const q = query.trim().toLowerCase();
  const filtered = q
    ? others.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          (p.phone || '').toLowerCase().includes(q)
      )
    : others;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDirect = async (targetId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await onStartDirect(targetId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGroupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!groupTitle.trim()) {
      setError('Enter a group name.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateGroup(groupTitle.trim(), groupDesc.trim(), selectedIds);
      setGroupTitle('');
      setGroupDesc('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
    }
  };

  const createRssWithUrl = async (normalizedUrl: string, skipFetch: boolean) => {
    if (!onCreateRss) return;
    setError(null);
    if (!/^https?:\/\/.+/i.test(normalizedUrl)) {
      setError('Enter a valid RSS feed URL (for example https://hnrss.org/frontpage).');
      return;
    }
    setSubmitting(true);
    try {
      if (skipFetch) {
        let fallbackName = rssTitle.trim();
        if (!fallbackName) {
          try {
            fallbackName = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
          } catch {
            fallbackName = 'RSS Feed';
          }
        }
        await onCreateRss(fallbackName, normalizedUrl, selectedIds, []);
      } else {
        let feed;
        try {
          feed = await fetchRssFeed(normalizedUrl);
        } catch (fetchErr) {
          setRssFetchFailedUrl(normalizedUrl);
          setError(
            fetchErr instanceof Error
              ? `${fetchErr.message} You can still tap "Create anyway" and reload later.`
              : 'Could not reach that RSS feed right now. You can tap "Create anyway" and reload later.'
          );
          return;
        }
        const finalTitle = rssTitle.trim() || feed.feedTitle || 'RSS Feed';
        await onCreateRss(finalTitle, feed.feedUrl, selectedIds, feed.items);
      }
      setRssValue('');
      setRssTitle('');
      setRssFetchFailedUrl(null);
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create RSS feed chat.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRssSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const rawUrl = rssInputRef.current?.value || rssUrl;
    const normalizedUrl = normalizeFeedUrl(rawUrl);
    if (normalizedUrl !== rssUrl) setRssValue(normalizedUrl);
    if (!normalizedUrl) {
      setError('Enter or paste an RSS feed URL.');
      rssInputRef.current?.focus();
      return;
    }
    await createRssWithUrl(normalizedUrl, false);
  };

  const handleSelectBotProvider = (next: BotProvider) => {
    setBotProvider(next);
    setError(null);
    setMcpTestMsg(null);
    setCustomModel('');
    if (next === 'gemini') setBotModel('gemini-helium');
    else if (next === 'openai') setBotModel('gpt-4o-mini');
    else setBotModel('');
  };

  const handleTestMcp = async () => {
    const liveEndpoint = mcpInputRef.current?.value || botEndpoint;
    const trimmed = normalizeFeedUrl(liveEndpoint);
    if (trimmed !== botEndpoint) setEndpointValue(trimmed);
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setError('Enter a valid http:// or https:// MCP server URL.');
      return;
    }
    setError(null);
    setMcpTestMsg(null);
    setTestingMcp(true);
    try {
      const res = await fetchMcpTools({
        endpoint: trimmed,
        apiKey: cleanApiKey(botKeyInputRef.current?.value || botApiKey) || undefined,
      });
      setMcpTools(res.tools);
      if (!botName.trim() && res.serverName) setBotName(res.serverName);
      setMcpTestMsg(
        `Connected${res.serverName ? ` to ${res.serverName}` : ''} · ${res.tools.length} ${
          res.tools.length === 1 ? 'tool' : 'tools'
        } loaded`
      );
    } catch (err) {
      setMcpTools([]);
      setError(err instanceof Error ? err.message : 'Could not reach MCP server.');
    } finally {
      setTestingMcp(false);
    }
  };

  const handleBotSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!onCreateBot) return;
    setError(null);
    const liveKey = botKeyInputRef.current?.value || botApiKey;
    const liveEndpoint = mcpInputRef.current?.value || botEndpoint;
    const trimmedKey = cleanApiKey(liveKey);
    const trimmedEndpoint = normalizeFeedUrl(liveEndpoint);
    if (trimmedKey !== botApiKey) setBotKeyValue(trimmedKey);
    if (trimmedEndpoint !== botEndpoint) setEndpointValue(trimmedEndpoint);
    const trimmedRouterKey = cleanApiKey(mcpRouterApiKey);
    if (botProvider === 'gemini' && !trimmedKey) {
      setError('Enter or paste your Gemini API key.');
      botKeyInputRef.current?.focus();
      return;
    }
    if (botProvider === 'openai' && !trimmedKey) {
      setError('Enter or paste your OpenAI / ChatGPT API key.');
      botKeyInputRef.current?.focus();
      return;
    }
    if (botProvider === 'mcp' && !/^https?:\/\/.+/i.test(trimmedEndpoint)) {
      setError('Enter a valid http:// or https:// MCP server URL.');
      mcpInputRef.current?.focus();
      return;
    }
    if (botProvider === 'openai' && trimmedEndpoint && !/^https?:\/\/.+/i.test(trimmedEndpoint)) {
      setError('Base URL must start with http:// or https://.');
      return;
    }

    const defaultName =
      botProvider === 'gemini'
        ? 'Gemini Bot'
        : botProvider === 'openai'
          ? 'ChatGPT Bot'
          : 'MCP Bot';
    const resolvedModel =
      botProvider === 'mcp'
        ? undefined
        : customModel.trim() || botModel.trim() || (botProvider === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini');

    setSubmitting(true);
    try {
      await onCreateBot({
        config: {
          provider: botProvider,
          botName: botName.trim() || defaultName,
          model: resolvedModel,
          endpoint: trimmedEndpoint || undefined,
          systemPrompt: botSystemPrompt.trim() || undefined,
          mcpRouterProvider:
            botProvider === 'mcp' && mcpRouterProvider && trimmedRouterKey
              ? mcpRouterProvider
              : undefined,
          mcpRouterModel:
            botProvider === 'mcp' && mcpRouterProvider && trimmedRouterKey
              ? mcpRouterProvider === 'openai'
                ? 'gpt-4o-mini'
                : 'gemini-helium'
              : undefined,
        },
        apiKey: trimmedKey,
        rememberOnDevice: rememberBotKey,
        participantIds: selectedIds,
        mcpTools: botProvider === 'mcp' ? mcpTools : undefined,
        mcpRouterApiKey:
          botProvider === 'mcp' && mcpRouterProvider && trimmedRouterKey
            ? trimmedRouterKey
            : undefined,
      });
      setBotName('');
      setBotKeyValue('');
      setEndpointValue('');
      setBotSystemPrompt('');
      setCustomModel('');
      setMcpTools([]);
      setMcpTestMsg(null);
      setMcpRouterProvider('');
      setMcpRouterApiKey('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create AI Bot.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSpaceSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!onCreateSpace) return;
    setError(null);

    if (spaceMode === 'template') {
      const tpl: SpaceStarterTemplate | undefined = SPACE_STARTER_TEMPLATES.find(
        (t) => t.id === selectedTemplateId
      );
      if (!tpl) {
        setError('Pick a starter template.');
        return;
      }
      setSubmitting(true);
      try {
        await onCreateSpace({
          mode: 'template',
          name: spaceName.trim() || tpl.name,
          templateId: tpl.id,
          participantIds: selectedIds,
        });
        setSpaceName('');
        setSpacePrompt('');
        setSelectedIds([]);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not create Space.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmedPrompt = spacePrompt.trim();
    if (!trimmedPrompt) {
      setError('Describe the mini-app you want GVONE AI to build.');
      return;
    }
    const liveKey = spaceKeyInputRef.current?.value ?? spaceApiKey;
    const cleanedKey = cleanApiKey(liveKey);
    if (cleanedKey !== spaceApiKey) setSpaceKeyValue(cleanedKey);
    const trimmedEndpoint = normalizeFeedUrl(spaceEndpoint);
    if (spaceProvider === 'openai' && trimmedEndpoint && !/^https?:\/\/.+/i.test(trimmedEndpoint)) {
      setError('Custom base URL must start with http:// or https://.');
      return;
    }
    if (spaceProvider === 'openai' && !cleanedKey) {
      setError('Enter your OpenAI / Omniroute API key (saved only on this device).');
      return;
    }

    saveSpaceAiKey(cleanedKey, rememberSpaceKey);
    setSubmitting(true);
    try {
      await onCreateSpace({
        mode: 'ai',
        name: spaceName.trim() || undefined,
        prompt: trimmedPrompt,
        provider: spaceProvider,
        model: spaceModel || (spaceProvider === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini'),
        endpoint: spaceProvider === 'openai' && trimmedEndpoint ? trimmedEndpoint : undefined,
        apiKey: cleanedKey || undefined,
        rememberOnDevice: rememberSpaceKey,
        participantIds: selectedIds,
      });
      setSpaceName('');
      setSpacePrompt('');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate Space.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWebSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!onCreateWeb) return;
    setError(null);
    const rawUrl = (webInputRef.current?.value || webUrl).trim();
    const safeUrl = getSafeWebUrl(rawUrl);
    if (!safeUrl) {
      setError('Enter or paste a valid website URL (for example wikipedia.org or https://example.com).');
      webInputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await onCreateWeb({
        url: safeUrl,
        title: webTitle.trim() || undefined,
        description: webDesc.trim() || undefined,
        category: webCategory,
        participantIds: selectedIds,
      });
      setWebValue('');
      setWebTitle('');
      setWebDesc('');
      setWebCategory('tools');
      setSelectedIds([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create website.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/65 backdrop-blur-[2px] px-3 sm:px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:py-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Start new chat"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pointerDownOnBackdropRef.current && e.target === e.currentTarget) {
          onClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
    >
      <div
        className="modal-enter w-full max-w-lg max-h-[calc(100dvh-1.5rem)] sm:max-h-[86dvh] flex flex-col rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] dark:border-white/[0.08] shadow-2xl overflow-hidden my-0 sm:my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
          <h2 className="font-display font-semibold text-base text-[var(--text-primary)] dark:text-[var(--text-primary)]">
            New conversation
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] flex items-center gap-5 overflow-x-auto relay-scroll shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab('direct');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'direct'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
            }`}
          >
            Direct
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('group');
              setError(null);
            }}
            className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === 'group'
                ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
            }`}
          >
            Group
          </button>
          {onCreateRss && (
            <button
              type="button"
              onClick={() => {
                setTab('rss');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'rss'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Rss className="h-3.5 w-3.5" />
              RSS Feed
            </button>
          )}
          {onCreateBot && (
            <button
              type="button"
              onClick={() => {
                setTab('bot');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'bot'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              AI Bot
            </button>
          )}
          {onCreateSpace && (
            <button
              type="button"
              onClick={() => {
                setTab('space');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'space'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Space
            </button>
          )}
          {onCreateWeb && (
            <button
              type="button"
              onClick={() => {
                setTab('web');
                setError(null);
              }}
              className={`pb-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === 'web'
                  ? 'border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)]'
                  : 'border-transparent text-[var(--text-muted)] dark:text-[var(--text-secondary)]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Web
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mx-5 mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/25 flex items-start gap-2 text-xs text-red-600 dark:text-red-400 shrink-0"
          >
            <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <span className="leading-snug break-words flex-1">{error}</span>
          </div>
        )}

        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto relay-scroll">
        {tab === 'group' && (
          <form id="new-chat-group-form" onSubmit={handleGroupSubmit} className="p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Users className="h-5 w-5" />
              </div>
              <input
                type="text"
                required
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Group name"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
            />
          </form>
        )}

        {tab === 'rss' && onCreateRss && (
          <form id="new-chat-rss-form" onSubmit={handleRssSubmit} noValidate className="p-4 sm:p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Rss className="h-5 w-5" />
              </div>
              <div
                className={`flex items-center gap-1.5 flex-1 min-w-0 rounded-lg bg-[var(--bg-elevated)] border px-2 py-1 transition-all ${
                  rssUrl.trim()
                    ? 'border-amber-500/60 ring-2 ring-amber-500/15'
                    : 'border-[var(--border-subtle)] focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/20'
                }`}
              >
                <input
                  ref={rssInputRef}
                  type="text"
                  inputMode="url"
                  enterKeyHint="go"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  defaultValue={rssUrl}
                  placeholder="https://example.com/rss.xml"
                  className="flex-1 min-w-0 bg-transparent px-1 py-1 text-sm text-[var(--text-primary)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    void readClipboardInto(
                      (text) => {
                        setRssValue(normalizeFeedUrl(text));
                        setRssFetchFailedUrl(null);
                      },
                      rssInputRef
                    );
                  }}
                  className="h-7 px-2 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 active:scale-95 transition-all"
                  aria-label="Paste RSS URL"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  <span>Paste</span>
                </button>
              </div>
            </div>
            <input
              type="text"
              value={rssTitle}
              onChange={(e) => setRssTitle(e.target.value)}
              placeholder="Optional feed name (auto-detected from RSS)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            />
            <div className="flex flex-wrap gap-1.5">
              {RSS_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => {
                    setRssValue(preset.url);
                    setRssTitle(preset.name);
                    setRssFetchFailedUrl(null);
                    setError(null);
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </form>
        )}

        {tab === 'bot' && onCreateBot && (
          <form
            id="new-chat-bot-form"
            onSubmit={handleBotSubmit}
            noValidate
            className="p-4 sm:p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 shrink-0"
          >
            {/* Provider Selector */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
              {(
                [
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'openai', label: 'ChatGPT' },
                  { id: 'mcp', label: 'MCP' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectBotProvider(opt.id)}
                  className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                    botProvider === opt.id
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-sm ring-1 ring-[var(--accent-primary)]/25'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Bot className="h-5 w-5" />
              </div>
              <input
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder={
                  botProvider === 'gemini'
                    ? 'Bot name (e.g. Gemini Assistant)'
                    : botProvider === 'openai'
                      ? 'Bot name (e.g. ChatGPT Helper)'
                      : 'Bot name (e.g. MCP Tools)'
                }
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40 dark:focus:ring-[var(--accent-primary)]/40"
              />
            </div>

            {/* MCP Endpoint URL + Test */}
            {botProvider === 'mcp' && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`flex items-center gap-1.5 flex-1 min-w-0 rounded-lg bg-[var(--bg-elevated)] border px-2 py-1 transition-all ${
                      botEndpoint.trim()
                        ? 'border-[#10B981]/60 ring-2 ring-[#10B981]/15'
                        : 'border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20'
                    }`}
                  >
                    <input
                      ref={mcpInputRef}
                      type="text"
                      inputMode="url"
                      enterKeyHint="go"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      defaultValue={botEndpoint}
                      placeholder="https://your-mcp-server.example.com/mcp"
                      className="flex-1 min-w-0 bg-transparent px-1 py-1 text-xs text-[var(--text-primary)] outline-none font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void readClipboardInto(
                          (text) => {
                            setEndpointValue(normalizeFeedUrl(text));
                            setMcpTestMsg(null);
                          },
                          mcpInputRef
                        );
                      }}
                      className="h-6 px-2 rounded bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[10.5px] font-medium text-[var(--text-primary)] shrink-0 active:scale-95 transition-all"
                      aria-label="Paste MCP URL"
                    >
                      Paste
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleTestMcp}
                    disabled={testingMcp || !botEndpoint.trim()}
                    className={`h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-all ${
                      testingMcp || !botEndpoint.trim()
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)] cursor-not-allowed'
                        : 'bg-[#1F2937] dark:bg-white/[0.12] hover:bg-[#374151] dark:hover:bg-white/[0.18] text-white'
                    }`}
                  >
                    {testingMcp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wrench className="h-3.5 w-3.5" />}
                    Test
                  </button>
                </div>
                {mcpTestMsg && (
                  <p className="text-[11px] text-[#059669] dark:text-[#10B981] font-medium">{mcpTestMsg}</p>
                )}
                {mcpTools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {mcpTools.slice(0, 8).map((tool) => (
                      <span
                        key={tool.name}
                        className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] text-[10.5px] font-mono"
                      >
                        {tool.name}
                      </span>
                    ))}
                    {mcpTools.length > 8 && (
                      <span className="text-[10.5px] text-[var(--text-muted)] dark:text-[var(--text-secondary)] self-center">
                        +{mcpTools.length - 8} more
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* API Key / Token */}
            <div className="space-y-1.5">
              <div
                className={`flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border px-2 py-1 transition-all ${
                  botApiKey.trim()
                    ? 'border-[#10B981]/60 ring-2 ring-[#10B981]/15'
                    : 'border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20'
                }`}
              >
                <input
                  ref={botKeyInputRef}
                  type="text"
                  enterKeyHint="go"
                  defaultValue={botApiKey}
                  onFocus={() => setBotKeyFocused(true)}
                  onBlur={() => setBotKeyFocused(false)}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={
                    botProvider === 'gemini'
                      ? 'Gemini API key'
                      : botProvider === 'openai'
                        ? 'OpenAI / ChatGPT API key (sk-...)'
                        : 'Optional Bearer token / API key'
                  }
                  className={`flex-1 min-w-0 bg-transparent px-1 py-1 text-xs text-[var(--text-primary)] outline-none font-mono ${
                    !showBotKey && botApiKey.trim() && !botKeyFocused ? 'mask-secret' : ''
                  }`}
                />
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void readClipboardInto(
                        (text) => {
                          setBotKeyValue(cleanApiKey(text));
                        },
                        botKeyInputRef
                      );
                    }}
                    className="h-7 px-2 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 active:scale-95 transition-all"
                    aria-label="Paste API key"
                  >
                    <ClipboardPaste className="h-3 w-3" />
                    <span>Paste</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBotKey((v) => !v)}
                    aria-label={showBotKey ? 'Hide key' : 'Show key'}
                    className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                  >
                    {showBotKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] dark:text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
                  {botApiKey.trim()
                    ? `Key ready (••••${botApiKey.trim().slice(-4)})`
                    : 'Device-only key, never saved in chat DB'}
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={rememberBotKey}
                    onChange={(e) => setRememberBotKey(e.target.checked)}
                    className="rounded accent-[#0284C7] dark:accent-[#00F2FE]"
                  />
                  <span>Remember</span>
                </label>
              </div>
            </div>

            {/* Model Picker (Gemini & OpenAI) */}
            {botProvider !== 'mcp' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={botModel}
                  onChange={(e) => {
                    setBotModel(e.target.value);
                    setCustomModel('');
                  }}
                  className="px-2.5 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none"
                >
                  {(botProvider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="Or custom model ID"
                  className="px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none font-mono"
                />
              </div>
            )}

            {/* Advanced Options Toggle */}
            <button
              type="button"
              onClick={() => setShowAdvancedBot((v) => !v)}
              className="text-[11px] font-medium text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:underline"
            >
              {showAdvancedBot ? 'Hide advanced options' : 'Advanced options (system prompt, custom URL)'}
            </button>

            {showAdvancedBot && (
              <div className="space-y-2.5 pt-1">
                {botProvider === 'openai' && (
                  <input
                    type="url"
                    value={botEndpoint}
                    onChange={(e) => setBotEndpoint(e.target.value)}
                    placeholder="Custom base URL (default https://api.openai.com/v1)"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none font-mono"
                  />
                )}
                {botProvider === 'mcp' && (
                  <div className="space-y-1.5 rounded-xl bg-[var(--bg-elevated)]/70 dark:bg-[var(--bg-canvas)]/70 p-2.5 border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
                    <p className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)]">
                      Optional AI router to automatically pick &amp; run MCP tools from plain chat:
                    </p>
                    <div className="grid grid-cols-[110px_1fr] gap-2">
                      <select
                        value={mcpRouterProvider}
                        onChange={(e) => setMcpRouterProvider(e.target.value as '' | 'gemini' | 'openai')}
                        className="px-2 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none"
                      >
                        <option value="">None</option>
                        <option value="gemini">Gemini</option>
                        <option value="openai">OpenAI</option>
                      </select>
                      <input
                        type="password"
                        value={mcpRouterApiKey}
                        onChange={(e) => setMcpRouterApiKey(e.target.value)}
                        disabled={!mcpRouterProvider}
                        placeholder="Router model API key"
                        autoComplete="off"
                        className="px-2.5 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none disabled:opacity-40 font-mono"
                      />
                    </div>
                  </div>
                )}
                <textarea
                  value={botSystemPrompt}
                  onChange={(e) => setBotSystemPrompt(e.target.value)}
                  rows={2}
                  placeholder="Optional system prompt (persona, tone, or instructions)"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] outline-none resize-none"
                />
              </div>
            )}

          </form>
        )}

        {tab === 'space' && onCreateSpace && (
          <form
            id="new-chat-space-form"
            onSubmit={handleSpaceSubmit}
            noValidate
            className="p-4 sm:p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 shrink-0"
          >
            {/* Mode Switch: AI Prompt vs Starter Template */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-elevated)] dark:bg-[var(--bg-canvas)] border border-[var(--border-subtle)]/70 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  setSpaceMode('ai');
                  setError(null);
                }}
                className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                  spaceMode === 'ai'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-sm ring-1 ring-[var(--accent-primary)]/25'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI Prompt
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpaceMode('template');
                  setError(null);
                }}
                className={`h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                  spaceMode === 'template'
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-sm ring-1 ring-[var(--accent-primary)]/25'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Starter Template
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Layers className="h-5 w-5" />
              </div>
              <input
                type="text"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="Optional app name (e.g. Daily Planner)"
                className="flex-1 px-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] outline-none focus:ring-1 focus:ring-[var(--accent-primary)]/40"
              />
            </div>

            {spaceMode === 'ai' ? (
              <div className="space-y-3">
                <textarea
                  value={spacePrompt}
                  onChange={(e) => {
                    setSpacePrompt(e.target.value);
                    setError(null);
                  }}
                  rows={3}
                  placeholder="Describe the mini-app you want GVONE AI to generate..."
                  className="w-full px-3 py-2.5 text-xs rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/15 resize-none leading-relaxed"
                />

                <div className="flex flex-wrap gap-1.5">
                  {SPACE_PROMPT_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setSpacePrompt(example);
                        setError(null);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] transition-colors text-left"
                    >
                      {example.length > 36 ? `${example.slice(0, 36)}…` : example}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={spaceProvider}
                    onChange={(e) => {
                      const next = e.target.value as SpaceProvider;
                      setSpaceProvider(next);
                      setSpaceModel(next === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini');
                      setError(null);
                    }}
                    className="px-2.5 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] outline-none"
                  >
                    <option value="gemini">Gemini</option>
                    <option value="openai">OpenAI / Omniroute</option>
                  </select>
                  <select
                    value={spaceModel}
                    onChange={(e) => setSpaceModel(e.target.value)}
                    className="px-2.5 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] outline-none"
                  >
                    {(spaceProvider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {spaceProvider === 'openai' && (
                  <input
                    type="url"
                    value={spaceEndpoint}
                    onChange={(e) => setSpaceEndpoint(e.target.value)}
                    placeholder="Optional base URL (e.g. https://api.openai.com/v1)"
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] text-[var(--text-primary)] outline-none font-mono"
                  />
                )}

                <div className="space-y-1.5">
                  <div
                    className={`flex items-center gap-1.5 rounded-lg bg-[var(--bg-elevated)] border px-2 py-1 transition-all ${
                      spaceApiKey.trim()
                        ? 'border-[#10B981]/60 ring-2 ring-[#10B981]/15'
                        : 'border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/15'
                    }`}
                  >
                    <input
                      ref={spaceKeyInputRef}
                      type="text"
                      enterKeyHint="go"
                      defaultValue={spaceApiKey}
                      onFocus={() => setSpaceKeyFocused(true)}
                      onBlur={() => setSpaceKeyFocused(false)}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={
                        spaceProvider === 'gemini'
                          ? 'Optional Gemini API key (uses server key if configured)'
                          : 'OpenAI / Omniroute API key (sk-...)'
                      }
                      className={`flex-1 min-w-0 bg-transparent px-1 py-1 text-xs text-[var(--text-primary)] outline-none font-mono ${
                        !showSpaceKey && spaceApiKey.trim() && !spaceKeyFocused ? 'mask-secret' : ''
                      }`}
                    />
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void readClipboardInto(
                            (text) => {
                              setSpaceKeyValue(cleanApiKey(text));
                            },
                            spaceKeyInputRef
                          );
                        }}
                        className="h-7 px-2 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 active:scale-95 transition-all"
                        aria-label="Paste API key"
                      >
                        <ClipboardPaste className="h-3 w-3" />
                        <span>Paste</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSpaceKey((v) => !v)}
                        aria-label={showSpaceKey ? 'Hide key' : 'Show key'}
                        className="h-7 w-7 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                      >
                        {showSpaceKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
                      {spaceApiKey.trim()
                        ? `Key ready (••••${spaceApiKey.trim().slice(-4)})`
                        : 'Device-only key, never stored in Appwrite or generated apps'}
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={rememberSpaceKey}
                        onChange={(e) => setRememberSpaceKey(e.target.checked)}
                        className="rounded accent-[#0284C7] dark:accent-[#00F2FE]"
                      />
                      <span>Remember</span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {SPACE_STARTER_TEMPLATES.map((tpl) => {
                  const selected = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setSelectedTemplateId(tpl.id);
                        setError(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/55 ring-1 ring-[var(--accent-primary)]/25'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 hover:border-[var(--accent-primary)]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {tpl.name}
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />}
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-snug">
                        {tpl.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </form>
        )}

        {tab === 'web' && onCreateWeb && (
          <form
            id="new-chat-web-form"
            onSubmit={handleWebSubmit}
            noValidate
            className="p-4 sm:p-5 border-b border-[var(--border-subtle)] dark:border-white/[0.08] space-y-3 shrink-0"
          >
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                <Globe className="h-5 w-5" />
              </div>
              <div
                className={`flex items-center gap-1.5 flex-1 min-w-0 rounded-lg bg-[var(--bg-elevated)] border px-2 py-1 transition-all ${
                  webUrl.trim()
                    ? 'border-[var(--accent-primary)]/60 ring-2 ring-[var(--accent-primary)]/15'
                    : 'border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/20'
                }`}
              >
                <input
                  ref={webInputRef}
                  type="text"
                  inputMode="url"
                  enterKeyHint="go"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  defaultValue={webUrl}
                  placeholder="https://example.com"
                  className="flex-1 min-w-0 bg-transparent px-1 py-1 text-sm text-[var(--text-primary)] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    void readClipboardText().then((text) => {
                      if (text && text.trim()) {
                        setWebValue(text.trim());
                        setError(null);
                      } else {
                        webInputRef.current?.focus();
                        setError(text === '' ? 'Clipboard is empty.' : 'Long-press the URL field and tap Paste.');
                      }
                    });
                  }}
                  className="h-7 px-2 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[11px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 active:scale-95 transition-all"
                  aria-label="Paste website URL"
                >
                  <ClipboardPaste className="h-3 w-3" />
                  <span>Paste</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-2">
              <input
                type="text"
                value={webTitle}
                onChange={(e) => setWebTitle(e.target.value)}
                placeholder="Optional name (auto-detected from site)"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              />
              <select
                value={webCategory}
                onChange={(e) => setWebCategory(e.target.value as WebCategory)}
                className="px-2.5 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none"
              >
                <option value="tools">Tools</option>
                <option value="docs">Docs</option>
                <option value="news">News</option>
                <option value="media">Media</option>
                <option value="social">Social</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <input
              type="text"
              value={webDesc}
              onChange={(e) => setWebDesc(e.target.value)}
              placeholder="Optional description or group note"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
            />

            <div className="flex flex-wrap gap-1.5">
              {WEB_STARTER_PRESETS.slice(0, 4).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setWebValue(preset.url);
                    setWebTitle(preset.name);
                    setWebDesc(preset.description);
                    setWebCategory(preset.category);
                    setError(null);
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] transition-colors"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </form>
        )}

        <div className="px-5 py-3 border-b border-[var(--border-subtle)] dark:border-white/[0.08] shrink-0">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] dark:text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'direct'
                  ? 'Search by name, mobile number, or email'
                  : 'Invite members (optional)'
              }
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[var(--bg-elevated)] dark:bg-[var(--bg-elevated)] text-[var(--text-primary)] dark:text-[var(--text-primary)] placeholder-[#6E7781] dark:placeholder-[#6E7681] outline-none"
            />
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] dark:divide-white/[0.06] shrink-0">
          {filtered.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)]">
                {others.length === 0 ? 'No other users yet' : 'No matching contacts'}
              </p>
              <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] leading-relaxed">
                {others.length === 0
                  ? 'Open this app in another browser tab or sign up a second account to start messaging in real time.'
                  : 'Try searching a different name or email address.'}
              </p>
              {tab === 'direct' && (
                <button
                  type="button"
                  onClick={() => handleDirect(currentUserId)}
                  className="mt-3 px-3.5 py-2 text-xs font-medium rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] dark:text-[var(--accent-primary)] hover:opacity-90 transition-colors"
                >
                  Message yourself (Saved Notes)
                </button>
              )}
            </div>
          ) : (
            filtered.map((person) => {
              const selected = selectedIds.includes(person.id);
              return (
                <button
                  key={person.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => (tab === 'direct' ? handleDirect(person.id) : toggleMember(person.id))}
                  className="w-full px-5 py-3 flex items-center gap-3.5 hover:bg-[var(--bg-elevated)] dark:hover:bg-[var(--bg-elevated)] transition-colors text-left"
                >
                  <Avatar
                    name={person.name}
                    seed={person.id}
                    src={person.avatarUrl}
                    size="md"
                    isOnline={person.isOnline}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-[var(--text-primary)] dark:text-[var(--text-primary)] truncate">
                      {person.name}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] truncate">
                      {person.phone || person.email || person.about}
                    </div>
                  </div>
                  {tab !== 'direct' && (
                    <div
                      className={`h-5 w-5 rounded-full flex items-center justify-center border transition-colors ${
                        selected
                          ? 'bg-[var(--accent-primary)] dark:bg-[var(--accent-primary)] border-[var(--accent-primary)] dark:border-[var(--accent-primary)] text-white dark:text-[var(--accent-primary-ink)]'
                          : 'border-[#AEB6BC] dark:border-[#4B5A63]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
        </div>

        {tab === 'group' && (
          <div className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {selectedIds.length} member{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <button
              type="submit"
              form="new-chat-group-form"
              disabled={submitting}
              className={`px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                !groupTitle.trim()
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                  : 'bg-[var(--accent-primary)] hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] shadow-sm ring-2 ring-[var(--accent-primary)]/30'
              } disabled:opacity-60`}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : groupTitle.trim() ? (
                <Check className="h-3.5 w-3.5" />
              ) : null}
              <span>Create group</span>
            </button>
          </div>
        )}

        {tab === 'rss' && onCreateRss && (
          <div className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {selectedIds.length === 0
                ? 'Solo RSS bot chat'
                : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
            </span>
            <div className="flex items-center gap-2">
              {rssFetchFailedUrl && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    void createRssWithUrl(rssFetchFailedUrl, true);
                  }}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 disabled:opacity-50"
                >
                  Create anyway
                </button>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  void handleRssSubmit();
                }}
                className={`px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                  !rssUrl.trim()
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                    : 'bg-amber-600 hover:bg-amber-700 text-white shadow-sm ring-2 ring-amber-500/35'
                } disabled:opacity-60`}
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : rssUrl.trim() ? (
                  <Check className="h-3.5 w-3.5" />
                ) : null}
                <span>{submitting ? 'Fetching...' : 'Create RSS feed'}</span>
              </button>
            </div>
          </div>
        )}

        {tab === 'bot' && onCreateBot && (
          <div className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {selectedIds.length === 0
                ? 'Solo AI bot chat'
                : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                void handleBotSubmit();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                (botProvider === 'mcp' ? !botEndpoint.trim() : !botApiKey.trim())
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                  : 'bg-[var(--accent-primary)] hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] shadow-sm ring-2 ring-[var(--accent-primary)]/35'
              } disabled:opacity-60`}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (botProvider === 'mcp' ? botEndpoint.trim() : botApiKey.trim()) ? (
                <Check className="h-3.5 w-3.5" />
              ) : null}
              <span>{submitting ? 'Creating...' : 'Create AI bot'}</span>
            </button>
          </div>
        )}

        {tab === 'space' && onCreateSpace && (
          <div className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {spaceMode === 'template'
                ? 'Instant offline starter'
                : selectedIds.length === 0
                  ? 'Solo mini-app space'
                  : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                void handleSpaceSubmit();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                spaceMode === 'ai' && !spacePrompt.trim()
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                  : 'bg-[var(--accent-primary)] hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] shadow-sm ring-2 ring-[var(--accent-primary)]/35'
              } disabled:opacity-60`}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : spaceMode === 'template' ? (
                <Layers className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {submitting
                  ? spaceMode === 'ai'
                    ? 'Generating...'
                    : 'Creating...'
                  : spaceMode === 'ai'
                    ? 'Generate Space'
                    : 'Create Space'}
              </span>
            </button>
          </div>
        )}

        {tab === 'web' && onCreateWeb && (
          <div className="shrink-0 px-5 py-3 border-t border-[var(--border-subtle)] dark:border-white/[0.08] bg-[var(--bg-surface)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)] dark:text-[var(--text-secondary)] tabular-nums">
              {selectedIds.length === 0
                ? 'Solo website workspace'
                : `${selectedIds.length} member${selectedIds.length === 1 ? '' : 's'} invited`}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                void handleWebSubmit();
              }}
              className={`px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-all ${
                !webUrl.trim()
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                  : 'bg-[var(--accent-primary)] hover:opacity-90 text-white dark:text-[var(--accent-primary-ink)] shadow-sm ring-2 ring-[var(--accent-primary)]/35'
              } disabled:opacity-60`}
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              <span>{submitting ? 'Opening...' : 'Open & Create'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
