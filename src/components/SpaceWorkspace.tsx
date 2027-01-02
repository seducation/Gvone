import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardPaste,
  Cloud,
  Code2,
  Database,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Layers,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatSidebarTimestamp, GEMINI_MODEL_OPTIONS, OPENAI_MODEL_OPTIONS } from '../lib/appwriteConfig';
import { cleanApiKey, readClipboardText } from '../lib/clipboard';
import { editSpaceWithAi, loadSpaceAiKey, saveSpaceAiKey } from '../lib/spaces/generator';
import { buildSandboxedSpaceSrcDoc, readActiveThemePalette } from '../lib/spaces/runtime';
import {
  bumpPatchVersion,
  isValidBridgeKey,
  MAX_DATA_VALUE_BYTES,
  validateSpaceFiles,
} from '../lib/spaces/security';
import {
  clearSpaceData,
  getSpaceDataItem,
  listSpaceData,
  listSpaceVersions,
  removeSpaceDataItem,
  saveSpaceLocal,
  saveSpaceVersion,
  setSpaceDataItem,
} from '../lib/spaces/storage';
import {
  SPACE_FILE_NAMES,
  type SpaceFileName,
  type SpaceFiles,
  type SpaceProvider,
  type SpaceRecord,
  type SpaceVersionSnapshot,
} from '../lib/spaces/types';
import type { ThemeId } from '../lib/themes';

type WorkspaceView = 'app' | 'code' | 'versions' | 'data';

interface SpaceWorkspaceProps {
  space: SpaceRecord;
  themeId: ThemeId;
  mode: 'appwrite' | 'local';
  onBackMobile?: () => void;
  onSpaceChange: (updated: SpaceRecord, options?: { syncCloud?: boolean }) => Promise<void>;
  onResolveConflictUseCloud: (space: SpaceRecord) => Promise<void>;
  onExportSpace: (spaceId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

interface EditorHistoryEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  changedFiles?: SpaceFileName[];
  isError?: boolean;
  createdAt: string;
}

export function SpaceWorkspace({
  space,
  themeId,
  mode,
  onBackMobile,
  onSpaceChange,
  onResolveConflictUseCloud,
  onExportSpace,
  onNotify,
}: SpaceWorkspaceProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [view, setView] = useState<WorkspaceView>('app');
  const [editorOpen, setEditorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [versions, setVersions] = useState<SpaceVersionSnapshot[]>([]);
  const [dataKeys, setDataKeys] = useState<Array<{ key: string; sizeBytes: number; updatedAt: string }>>([]);
  const [selectedFile, setSelectedFile] = useState<SpaceFileName>('app.js');
  const [codeDraft, setCodeDraft] = useState<string>(space.files['app.js']);
  const [codeDirty, setCodeDirty] = useState(false);
  const [savingCode, setSavingCode] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState(false);

  // AI Editor panel state
  const [prompt, setPrompt] = useState('');
  const [editing, setEditing] = useState(false);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [provider, setProvider] = useState<SpaceProvider>(space.provider || 'gemini');
  const [model, setModel] = useState<string>(
    space.model || (space.provider === 'openai' ? 'gpt-4o-mini' : 'gemini-4-neon')
  );
  const [endpoint, setEndpoint] = useState<string>(space.endpoint || '');
  const [apiKeyDraft, setApiKeyDraft] = useState<string>(() => loadSpaceAiKey());
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeyFocused, setApiKeyFocused] = useState(false);
  const [apiKeyHint, setApiKeyHint] = useState<string | null>(null);
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const apiKeyDraftRef = useRef(apiKeyDraft);
  apiKeyDraftRef.current = apiKeyDraft;

  const setApiKeyDraftValue = useCallback((next: string) => {
    apiKeyDraftRef.current = next;
    setApiKeyDraft(next);
    if (apiKeyInputRef.current && apiKeyInputRef.current.value !== next) {
      apiKeyInputRef.current.value = next;
    }
  }, []);
  const [history, setHistory] = useState<EditorHistoryEntry[]>([
    {
      id: 'intro',
      role: 'assistant',
      text: `Ready to edit "${space.name}" (v${space.version}). Describe a feature or layout tweak and I will apply a file-level patch while keeping your saved data.`,
      createdAt: new Date().toISOString(),
    },
  ]);

  const sessionTokenRef = useRef<string>('');
  if (!sessionTokenRef.current) {
    sessionTokenRef.current = crypto.randomUUID().replace(/-/g, '');
  }

  // Regenerate token on each runtime reload
  const sessionToken = useMemo(() => {
    const next = crypto.randomUUID().replace(/-/g, '');
    sessionTokenRef.current = next;
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space.id, space.revision, reloadNonce]);

  const srcDoc = useMemo(() => {
    const theme = readActiveThemePalette();
    return buildSandboxedSpaceSrcDoc({
      files: space.files,
      manifest: space.manifest,
      sessionToken,
      theme,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space.id, space.files, space.manifest, sessionToken]);

  const refreshVersionsAndData = useCallback(async () => {
    const [vers, records] = await Promise.all([
      listSpaceVersions(space.spaceId),
      listSpaceData(space.spaceId),
    ]);
    setVersions(vers);
    setDataKeys(
      records.map((r) => ({
        key: r.key,
        sizeBytes: new Blob([JSON.stringify(r.value)]).size,
        updatedAt: r.updatedAt,
      }))
    );
  }, [space.spaceId]);

  useEffect(() => {
    setCodeDraft(space.files[selectedFile]);
    setCodeDirty(false);
  }, [selectedFile, space.id, space.revision]);

  useEffect(() => {
    setRuntimeError(null);
    void refreshVersionsAndData();
  }, [space.id, space.revision, refreshVersionsAndData]);

  // Keep Space AI key input synced with device storage when the panel opens
  useEffect(() => {
    if (!showKeyConfig) return;
    setApiKeyDraftValue(loadSpaceAiKey());
    setApiKeyHint(null);
    setShowApiKey(false);
  }, [showKeyConfig, space.id, setApiKeyDraftValue]);

  // Native DOM listeners + lightweight 150ms watcher bypass React's valueTracker so
  // Android keyboard clipboard-strip pastes always update state before Save is clicked.
  useEffect(() => {
    if (!editorOpen || !showKeyConfig) return;
    const el = apiKeyInputRef.current;
    if (!el) return;
    const sync = () => {
      const live = el.value;
      if (live !== apiKeyDraftRef.current) {
        apiKeyDraftRef.current = live;
        setApiKeyDraft(live);
        setApiKeyHint(null);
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
    const pollId = window.setInterval(sync, 150);
    return () => {
      el.removeEventListener('input', sync);
      el.removeEventListener('change', sync);
      el.removeEventListener('compositionend', sync);
      el.removeEventListener('textInput', sync);
      el.removeEventListener('paste', onPaste);
      window.clearInterval(pollId);
    };
  }, [editorOpen, showKeyConfig, space.id]);

  // Push live theme changes into the running sandboxed iframe without losing app state
  useEffect(() => {
    const frame = iframeRef.current;
    if (!frame?.contentWindow) return;
    const theme = readActiveThemePalette();
    frame.contentWindow.postMessage(
      {
        channel: 'gvone-space-bridge-reply',
        token: sessionTokenRef.current,
        type: 'theme',
        theme,
      },
      '*'
    );
  }, [themeId]);

  // Restricted postMessage bridge for sandboxed runtime
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      const msg = event.data;
      if (
        !msg ||
        typeof msg !== 'object' ||
        msg.channel !== 'gvone-space-bridge' ||
        msg.token !== sessionTokenRef.current
      ) {
        return;
      }

      const reply = (ok: boolean, result?: unknown, error?: string) => {
        frame.contentWindow?.postMessage(
          {
            channel: 'gvone-space-bridge-reply',
            token: sessionTokenRef.current,
            requestId: msg.requestId,
            ok,
            result,
            error,
          },
          '*'
        );
      };

      const action = String(msg.action || '');
      const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};

      if (action === 'ui:toast') {
        const text = typeof payload.message === 'string' ? payload.message.trim().slice(0, 140) : '';
        if (text) onNotify(text);
        return;
      }

      if (action === 'runtime:error') {
        const errText = typeof payload.message === 'string' ? payload.message.slice(0, 220) : 'Runtime error';
        setRuntimeError(errText);
        return;
      }

      // Storage permissions gate
      if (!space.manifest.permissions.includes('storage')) {
        reply(false, undefined, 'Storage permission denied by manifest.');
        return;
      }

      try {
        if (action === 'storage:get') {
          if (!isValidBridgeKey(payload.key)) {
            reply(false, undefined, 'Invalid storage key.');
            return;
          }
          const value = await getSpaceDataItem(space.spaceId, payload.key);
          reply(true, value);
          return;
        }
        if (action === 'storage:set') {
          if (!isValidBridgeKey(payload.key)) {
            reply(false, undefined, 'Invalid storage key.');
            return;
          }
          const serialized = JSON.stringify(payload.value ?? null);
          if (new Blob([serialized]).size > MAX_DATA_VALUE_BYTES) {
            reply(false, undefined, 'Value exceeds per-key storage limit.');
            return;
          }
          await setSpaceDataItem(space.spaceId, payload.key, payload.value);
          reply(true, true);
          void refreshVersionsAndData();
          return;
        }
        if (action === 'storage:remove') {
          if (!isValidBridgeKey(payload.key)) {
            reply(false, undefined, 'Invalid storage key.');
            return;
          }
          await removeSpaceDataItem(space.spaceId, payload.key);
          reply(true, true);
          void refreshVersionsAndData();
          return;
        }
        if (action === 'storage:list') {
          const all = await listSpaceData(space.spaceId);
          reply(
            true,
            all.map((r) => r.key)
          );
          return;
        }
        if (action === 'storage:clear') {
          await clearSpaceData(space.spaceId);
          reply(true, true);
          void refreshVersionsAndData();
          return;
        }
        reply(false, undefined, 'Unsupported bridge action.');
      } catch (err) {
        reply(false, undefined, err instanceof Error ? err.message : 'Storage operation failed.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [space.spaceId, space.manifest.permissions, onNotify, refreshVersionsAndData]);

  const applyUpdatedFiles = async (input: {
    files: SpaceFiles;
    note: string;
    prompt?: string;
    changedFiles: SpaceFileName[];
    model?: string;
  }) => {
    const check = validateSpaceFiles(input.files, space.spaceId, space.name);
    if (!check.valid || !check.sanitizedManifest) {
      throw new Error(check.errors[0] || 'Validation failed.');
    }
    const nextVersion = bumpPatchVersion(space.version);
    const nextRevision = space.revision + 1;
    const now = new Date().toISOString();
    const manifest = { ...check.sanitizedManifest, version: nextVersion };
    const nextFiles: SpaceFiles = {
      ...input.files,
      'manifest.json': JSON.stringify(manifest, null, 2),
    };

    await saveSpaceVersion({
      spaceId: space.spaceId,
      version: nextVersion,
      revision: nextRevision,
      note: input.note,
      prompt: input.prompt,
      changedFiles: input.changedFiles,
      files: nextFiles,
      createdAt: now,
    });

    const updated: SpaceRecord = {
      ...space,
      version: nextVersion,
      revision: nextRevision,
      provider,
      model: input.model || model,
      endpoint: endpoint.trim() || undefined,
      files: nextFiles,
      manifest,
      syncState: mode === 'appwrite' ? 'pending' : 'local',
      updatedAt: now,
    };

    await saveSpaceLocal(updated);
    await onSpaceChange(updated, { syncCloud: mode === 'appwrite' });
    setRuntimeError(null);
    await refreshVersionsAndData();
  };

  const handleAiEditSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const instruction = prompt.trim();
    if (!instruction || editing) return;

    setHistory((prev) => [
      ...prev,
      {
        id: `u_${Date.now()}`,
        role: 'user',
        text: instruction,
        createdAt: new Date().toISOString(),
      },
    ]);
    setPrompt('');
    setEditing(true);

    try {
      const result = await editSpaceWithAi({
        instruction,
        currentFiles: space.files,
        dataKeys: dataKeys.map((d) => d.key),
        provider,
        apiKey: cleanApiKey(apiKeyInputRef.current?.value ?? apiKeyDraft) || undefined,
        model: model.trim() || undefined,
        endpoint: endpoint.trim() || undefined,
      });

      const mergedFiles: SpaceFiles = { ...space.files };
      for (const fileName of result.changedFiles) {
        if (result.patches[fileName] !== undefined) {
          mergedFiles[fileName] = result.patches[fileName]!;
        }
      }

      await applyUpdatedFiles({
        files: mergedFiles,
        note: result.versionNote,
        prompt: instruction,
        changedFiles: result.changedFiles,
        model: result.model,
      });

      setHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: result.summary,
          changedFiles: result.changedFiles,
          createdAt: new Date().toISOString(),
        },
      ]);
      onNotify(`Updated ${space.name} (${result.changedFiles.join(', ')})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not update Space.';
      setHistory((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          text: message,
          isError: true,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (/api key/i.test(message)) {
        setShowKeyConfig(true);
      }
    } finally {
      setEditing(false);
    }
  };

  const handleSaveManualCode = async () => {
    setSavingCode(true);
    try {
      const nextFiles: SpaceFiles = { ...space.files, [selectedFile]: codeDraft };
      await applyUpdatedFiles({
        files: nextFiles,
        note: `Edited ${selectedFile}`,
        changedFiles: [selectedFile],
      });
      setCodeDirty(false);
      onNotify(`Saved ${selectedFile}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save file.');
    } finally {
      setSavingCode(false);
    }
  };

  const handleRestoreVersion = async (snapshot: SpaceVersionSnapshot) => {
    try {
      await applyUpdatedFiles({
        files: snapshot.files,
        note: `Restored v${snapshot.version}`,
        changedFiles: SPACE_FILE_NAMES,
      });
      setView('app');
      onNotify(`Restored v${snapshot.version}. Data preserved.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restore version.');
    }
  };

  const handleManualSync = async () => {
    setSyncingCloud(true);
    try {
      await onSpaceChange(space, { syncCloud: true });
      onNotify(mode === 'appwrite' ? 'Space synced to Appwrite.' : 'Saved locally in IndexedDB.');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleClearData = async () => {
    await clearSpaceData(space.spaceId);
    await refreshVersionsAndData();
    setReloadNonce((n) => n + 1);
    onNotify('Cleared saved data for this Space.');
  };

  return (
    <div className="flex-1 min-w-0 h-full flex flex-col bg-[var(--bg-canvas)]">
      {/* Compact Top Header */}
      <header className="h-[56px] px-3 sm:px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] shrink-0"
              aria-label="Back to list"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <span className="h-8 w-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
            <Layers className="h-4 w-4" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-[var(--text-primary)] truncate leading-tight">
              {space.name}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] leading-tight">
              <span className="font-mono tabular-nums">v{space.version}</span>
              <span aria-hidden="true">·</span>
              <span>
                {space.syncState === 'synced'
                  ? 'Synced'
                  : space.syncState === 'conflict'
                    ? 'Conflict'
                    : space.syncState === 'pending'
                      ? 'Pending sync'
                      : 'Offline local'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden sm:flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] mr-1">
            {(
              [
                { id: 'app', label: 'App', Icon: Play },
                { id: 'code', label: 'Code', Icon: Code2 },
                { id: 'versions', label: 'Versions', Icon: History },
                { id: 'data', label: 'Data', Icon: Database },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  view === id
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title="Reload Space runtime"
            aria-label="Reload Space"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>

          {mode === 'appwrite' && (
            <button
              type="button"
              onClick={() => void handleManualSync()}
              disabled={syncingCloud}
              title="Sync to Appwrite"
              aria-label="Sync to Appwrite"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
            >
              <Cloud className={`h-4 w-4 ${syncingCloud ? 'animate-pulse' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={() => setEditorOpen((v) => !v)}
            className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              editorOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
            }`}
          >
            {editorOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">AI Editor</span>
          </button>
        </div>
      </header>

      {/* Mobile View Switcher */}
      <div className="sm:hidden px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
        {(
          [
            { id: 'app', label: 'App' },
            { id: 'code', label: 'Code' },
            { id: 'versions', label: 'Versions' },
            { id: 'data', label: 'Data' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              view === tab.id
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sync Conflict Banner */}
      {space.syncState === 'conflict' && space.conflict && (
        <div className="px-4 py-2.5 bg-amber-500/12 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{space.conflict.reason}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={resolvingConflict}
              onClick={async () => {
                setResolvingConflict(true);
                try {
                  await onSpaceChange(
                    { ...space, syncState: 'pending', conflict: null },
                    { syncCloud: true }
                  );
                  onNotify('Kept local version and synced to cloud.');
                } finally {
                  setResolvingConflict(false);
                }
              }}
              className="h-7 px-2.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-primary)] text-xs font-medium"
            >
              Keep Local
            </button>
            <button
              type="button"
              disabled={resolvingConflict}
              onClick={async () => {
                setResolvingConflict(true);
                try {
                  await onResolveConflictUseCloud(space);
                  onNotify('Pulled latest cloud version.');
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Could not load cloud version.');
                } finally {
                  setResolvingConflict(false);
                }
              }}
              className="h-7 px-2.5 rounded-md bg-amber-500 text-black text-xs font-semibold"
            >
              Use Cloud
            </button>
          </div>
        </div>
      )}

      {/* Runtime Error Notice */}
      {runtimeError && view === 'app' && (
        <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/25 flex items-center justify-between gap-2 text-xs text-red-500 shrink-0">
          <span className="truncate">Runtime error: {runtimeError}</span>
          <button
            type="button"
            onClick={() => {
              setEditorOpen(true);
              setPrompt(`Fix this runtime error: ${runtimeError}`);
            }}
            className="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-400 font-medium whitespace-nowrap shrink-0"
          >
            Ask AI to fix
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Left / Primary Content Viewport */}
        <div className="flex-1 min-w-0 h-full flex flex-col">
          {/* Live Sandboxed Mini-App */}
          <iframe
            ref={iframeRef}
            key={`${space.id}_${space.revision}_${reloadNonce}`}
            title={`GVONE Space: ${space.name}`}
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className={`w-full h-full border-0 bg-[var(--bg-canvas)] ${
              view === 'app' ? 'block' : 'hidden'
            }`}
          />

          {/* Code Inspector & Manual Editor */}
          {view === 'code' && (
            <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
                <div className="flex items-center gap-1">
                  {SPACE_FILE_NAMES.map((fileName) => (
                    <button
                      key={fileName}
                      type="button"
                      onClick={() => {
                        setSelectedFile(fileName);
                        setCodeDraft(space.files[fileName]);
                        setCodeDirty(false);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono whitespace-nowrap shrink-0 ${
                        selectedFile === fileName
                          ? 'bg-[var(--bg-elevated)] text-[var(--accent-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {fileName}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!codeDirty || savingCode}
                  onClick={() => void handleSaveManualCode()}
                  className="h-8 px-3 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {savingCode ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  <span>Save</span>
                </button>
              </div>
              <textarea
                value={codeDraft}
                onChange={(e) => {
                  setCodeDraft(e.target.value);
                  setCodeDirty(e.target.value !== space.files[selectedFile]);
                }}
                spellCheck={false}
                className="flex-1 w-full p-4 bg-[var(--bg-canvas)] text-[var(--text-primary)] font-mono text-xs leading-relaxed outline-none resize-none relay-scroll"
              />
            </div>
          )}

          {/* Version History */}
          {view === 'versions' && (
            <div className="flex-1 overflow-y-auto relay-scroll p-4 sm:p-6">
              <div className="max-w-2xl mx-auto space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Version history
                  </h2>
                  <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                    {versions.length} snapshot{versions.length === 1 ? '' : 's'}
                  </span>
                </div>
                {versions.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    No snapshots recorded yet. Edit this Space to create your first checkpoint.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                    {versions.map((ver, idx) => {
                      const isCurrent = ver.revision === space.revision || idx === 0;
                      return (
                        <div
                          key={ver.id}
                          className="p-4 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-sm">
                              <span className="font-mono font-semibold text-[var(--text-primary)]">
                                v{ver.version}
                              </span>
                              <span className="text-[var(--text-muted)]">·</span>
                              <span className="text-[var(--text-primary)] truncate">
                                {ver.note}
                              </span>
                              {isCurrent && (
                                <span className="text-xs text-[var(--accent-secondary)] font-medium">
                                  Current
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[var(--text-muted)]">
                              <span>{ver.changedFiles.join(', ')}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="tabular-nums">{formatSidebarTimestamp(ver.createdAt)}</span>
                            </div>
                          </div>
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={() => void handleRestoreVersion(ver)}
                              className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5 shrink-0"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restore</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Data Namespace & Security Inspector */}
          {view === 'data' && (
            <div className="flex-1 overflow-y-auto relay-scroll p-4 sm:p-6">
              <div className="max-w-2xl mx-auto space-y-6">
                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--accent-secondary)]" />
                    <span>Sandbox & permissions</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[var(--text-muted)] block">Runtime isolation</span>
                      <span className="text-[var(--text-primary)] font-mono">
                        iframe sandbox=&quot;allow-scripts&quot;
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Granted permissions</span>
                      <span className="text-[var(--text-primary)] font-mono">
                        {space.manifest.permissions.join(', ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Storage namespace</span>
                      <span className="text-[var(--text-primary)] font-mono">
                        {space.spaceId}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">External network</span>
                      <span className="text-[var(--text-primary)]">Blocked by CSP</span>
                    </div>
                  </div>
                </section>

                <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Saved Space data
                    </h2>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void onExportSpace(space.id)}
                        className="h-8 px-3 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Export JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleClearData()}
                        className="h-8 px-3 rounded-lg border border-red-500/35 text-red-500 hover:bg-red-500/10 text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Clear data</span>
                      </button>
                    </div>
                  </div>
                  {dataKeys.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      No data keys saved yet for this Space.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {dataKeys.map((entry) => (
                        <div
                          key={entry.key}
                          className="py-2.5 flex items-center justify-between text-xs gap-3"
                        >
                          <span className="font-mono text-[var(--text-primary)] truncate">
                            {entry.key}
                          </span>
                          <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                            {(entry.sizeBytes / 1024).toFixed(1)} KB · {formatSidebarTimestamp(entry.updatedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>

        {/* Collapsible AI Editor Side Panel */}
        {editorOpen && (
          <aside className="absolute lg:static inset-y-0 right-0 z-20 w-full max-w-[340px] h-full border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col shadow-xl lg:shadow-none">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Edit with GVONE AI
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  File-level patches · Keeps your data
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowKeyConfig((v) => !v)}
                  title="AI provider & key settings"
                  aria-label="Configure AI key"
                  className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                    showKeyConfig
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <KeyRound className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="lg:hidden h-8 w-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  aria-label="Close AI Editor"
                >
                  <PanelRightClose className="h-4 w-4" />
                </button>
              </div>
            </div>

            {showKeyConfig && (
              <div className="p-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] space-y-2.5 shrink-0">
                <div className="grid grid-cols-2 gap-1.5">
                  {(['gemini', 'openai'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setProvider(p);
                        setModel(p === 'openai' ? 'gpt-4o-mini' : 'gemini-4-neon');
                      }}
                      className={`h-8 rounded-md text-xs font-medium transition-colors ${
                        provider === p
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {p === 'gemini' ? 'Gemini' : 'OpenAI / Router'}
                    </button>
                  ))}
                </div>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full h-8 px-2 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none"
                >
                  {(provider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                {provider === 'openai' && (
                  <input
                    type="url"
                    value={endpoint}
                    onChange={(e) => setEndpoint(e.target.value)}
                    placeholder="Base URL (optional, Omniroute compatible)"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] outline-none font-mono"
                  />
                )}
                <div className="space-y-1.5">
                  <div
                    className={`flex items-center gap-1 rounded-md bg-[var(--bg-surface)] border px-2 py-0.5 transition-all ${
                      apiKeyDraft.trim()
                        ? 'border-[#10B981]/60 ring-1 ring-[#10B981]/20'
                        : 'border-[var(--border-subtle)] focus-within:border-[var(--accent-primary)] focus-within:ring-1 focus-within:ring-[var(--accent-primary)]/20'
                    }`}
                  >
                    <input
                      ref={apiKeyInputRef}
                      type="text"
                      enterKeyHint="done"
                      defaultValue={apiKeyDraft}
                      onFocus={() => setApiKeyFocused(true)}
                      onBlur={() => setApiKeyFocused(false)}
                      placeholder={provider === 'gemini' ? 'Gemini API key (optional on web)' : 'API key'}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className={`flex-1 min-w-0 h-7 bg-transparent px-0.5 text-xs text-[var(--text-primary)] outline-none font-mono ${
                        !showApiKey && apiKeyDraft.trim() && !apiKeyFocused ? 'mask-secret' : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setApiKeyHint(null);
                        const text = await readClipboardText();
                        if (text && text.trim()) {
                          setApiKeyDraftValue(cleanApiKey(text));
                          return;
                        }
                        apiKeyInputRef.current?.focus();
                        setApiKeyHint(
                          text === ''
                            ? 'Clipboard is empty.'
                            : 'Long-press inside the highlighted field and tap Paste.'
                        );
                      }}
                      aria-label="Paste API key"
                      className="h-6 px-1.5 rounded bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.12] dark:hover:bg-white/[0.16] text-[10.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1 shrink-0 active:scale-95 transition-all"
                    >
                      <ClipboardPaste className="h-3 w-3" />
                      <span>Paste</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowApiKey((v) => !v)}
                      aria-label={showApiKey ? 'Hide key' : 'Show key'}
                      className="h-6 w-6 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                    >
                      {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {apiKeyHint && (
                    <p className="text-[10.5px] text-amber-600 dark:text-amber-400">{apiKeyHint}</p>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] text-[var(--text-muted)] truncate">
                      {apiKeyDraft.trim()
                        ? `Key ready (••••${apiKeyDraft.trim().slice(-4)})`
                        : 'Saved only on this device'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {loadSpaceAiKey() && (
                        <button
                          type="button"
                          onClick={() => {
                            saveSpaceAiKey('', true);
                            setApiKeyDraftValue('');
                            setApiKeyHint(null);
                            onNotify('Space AI key removed from this device.');
                          }}
                          className="h-7 px-2 rounded-md text-[11px] font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const live = cleanApiKey(apiKeyInputRef.current?.value ?? apiKeyDraft);
                          saveSpaceAiKey(live, true);
                          setApiKeyDraftValue(live);
                          setApiKeyHint(null);
                          setShowKeyConfig(false);
                          onNotify(
                            live ? 'Space AI key saved on this device.' : 'Space AI key cleared.'
                          );
                        }}
                        className="h-7 px-2.5 rounded-md bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto relay-scroll p-3.5 space-y-3">
              {history.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl px-3 py-2.5 text-xs leading-relaxed ${
                    item.role === 'user'
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] ml-6'
                      : item.isError
                        ? 'bg-red-500/10 border border-red-500/25 text-red-500'
                        : 'bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] mr-2'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{item.text}</p>
                  {item.changedFiles && item.changedFiles.length > 0 && (
                    <p className="mt-1.5 pt-1.5 border-t border-[var(--border-subtle)] font-mono text-[10.5px] text-[var(--accent-secondary)]">
                      Patched: {item.changedFiles.join(', ')}
                    </p>
                  )}
                </div>
              ))}
              {editing && (
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] px-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                  <span>Generating file-level patch...</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleAiEditSubmit(e)}
              className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0 space-y-2"
            >
              <div className="flex items-end gap-2">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleAiEditSubmit();
                    }
                  }}
                  rows={2}
                  placeholder="Add a calendar view, export CSV, change layout..."
                  className="flex-1 min-w-0 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent-primary)]/60 resize-none"
                />
                <button
                  type="submit"
                  disabled={editing || !prompt.trim()}
                  aria-label="Apply AI edit"
                  className="h-9 w-9 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] flex items-center justify-center shrink-0 hover:opacity-90 disabled:opacity-40"
                >
                  {editing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
