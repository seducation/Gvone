export type UpdateState =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'downloading'
  | 'verifying'
  | 'ready_to_install'
  | 'permission_required'
  | 'installing'
  | 'error';

export interface UpdateStatus {
  supported: boolean;
  nativeBridge: boolean;
  configured: boolean;
  state: UpdateState;
  updateAvailable: boolean;
  currentVersion: string;
  currentVersionCode: number;
  latestVersion: string;
  latestVersionCode: number;
  releaseNotes: string;
  forceUpdate: boolean;
  sha256: string;
  sha256Verified: boolean;
  progress: number;
  bytesDownloaded: number;
  totalBytes: number;
  canInstallPackages: boolean;
  downloadedFileExists: boolean;
  lastCheckedAt: number;
  error: string;
  errorCode: string;
  repository: string;
  manifestUrl: string;
  downloadUrl: string;
}

/**
 * Restricted JavaScript bridge injected by Android MainActivity as window.GvoneUpdate.
 */
interface NativeGvoneUpdateBridge {
  checkForUpdates: () => string;
  downloadUpdate: () => string;
  getUpdateStatus: () => string;
  installUpdate: () => string;
}

declare global {
  interface Window {
    GvoneUpdate?: NativeGvoneUpdateBridge;
  }
}

const DISMISSED_VERSION_KEY = 'gvone_update_dismissed_vcode';
const WEB_LAST_CHECKED_KEY = 'gvone_update_web_last_checked';
const VALID_STATES = new Set<UpdateState>([
  'idle',
  'checking',
  'up_to_date',
  'update_available',
  'downloading',
  'verifying',
  'ready_to_install',
  'permission_required',
  'installing',
  'error',
]);
const SHA256_HEX_RE = /^[0-9a-fA-F]{64}$/;
const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const TRUSTED_GITHUB_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'raw.githubusercontent.com',
]);

export function getBundledVersion(): string {
  try {
    return typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

export function getBundledVersionCode(): number {
  try {
    return typeof __APP_VERSION_CODE__ === 'number' && __APP_VERSION_CODE__ > 0 ? __APP_VERSION_CODE__ : 1;
  } catch {
    return 1;
  }
}

export function getConfiguredUpdateRepo(): string {
  const raw = String(import.meta.env.VITE_UPDATE_REPO || '').trim();
  if (!raw) return '';
  if (raw.startsWith('https://github.com/')) {
    const rest = raw.slice('https://github.com/'.length).replace(/\.git$/i, '');
    const parts = rest.split('/').filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
  }
  return raw.replace(/^\/+|\/+$/g, '');
}

export function getConfiguredManifestUrl(): string {
  const explicit = String(import.meta.env.VITE_UPDATE_MANIFEST_URL || '').trim();
  if (explicit) return explicit;
  const repo = getConfiguredUpdateRepo();
  if (REPO_SLUG_RE.test(repo)) {
    return `https://github.com/${repo}/releases/latest/download/version.json`;
  }
  return '';
}

export function getNativeUpdateBridge(): NativeGvoneUpdateBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.GvoneUpdate;
  if (
    bridge &&
    typeof bridge.checkForUpdates === 'function' &&
    typeof bridge.downloadUpdate === 'function' &&
    typeof bridge.getUpdateStatus === 'function' &&
    typeof bridge.installUpdate === 'function'
  ) {
    return bridge;
  }
  return null;
}

export function hasNativeUpdateBridge(): boolean {
  return getNativeUpdateBridge() !== null;
}

export function createInitialUpdateStatus(): UpdateStatus {
  const manifestUrl = getConfiguredManifestUrl();
  const repo = getConfiguredUpdateRepo();
  let lastCheckedAt = 0;
  try {
    const stored = Number(localStorage.getItem(WEB_LAST_CHECKED_KEY) || 0);
    if (Number.isFinite(stored) && stored > 0) lastCheckedAt = stored;
  } catch {
    // Ignore storage errors
  }
  return {
    supported: hasNativeUpdateBridge(),
    nativeBridge: hasNativeUpdateBridge(),
    configured: Boolean(manifestUrl),
    state: 'idle',
    updateAvailable: false,
    currentVersion: getBundledVersion(),
    currentVersionCode: getBundledVersionCode(),
    latestVersion: '',
    latestVersionCode: 0,
    releaseNotes: '',
    forceUpdate: false,
    sha256: '',
    sha256Verified: false,
    progress: 0,
    bytesDownloaded: 0,
    totalBytes: 0,
    canInstallPackages: false,
    downloadedFileExists: false,
    lastCheckedAt,
    error: '',
    errorCode: '',
    repository: repo,
    manifestUrl,
    downloadUrl: '',
  };
}

export function normalizeUpdateStatus(raw: unknown, nativeBridge: boolean): UpdateStatus {
  const base = createInitialUpdateStatus();
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawState = String(obj.state || 'idle') as UpdateState;
  const state: UpdateState = VALID_STATES.has(rawState) ? rawState : 'idle';
  const currentVersionCode =
    typeof obj.currentVersionCode === 'number' && Number.isFinite(obj.currentVersionCode)
      ? obj.currentVersionCode
      : base.currentVersionCode;
  const latestVersionCode =
    typeof obj.latestVersionCode === 'number' && Number.isFinite(obj.latestVersionCode)
      ? obj.latestVersionCode
      : 0;
  const progressRaw = typeof obj.progress === 'number' && Number.isFinite(obj.progress) ? obj.progress : 0;

  return {
    supported: nativeBridge ? Boolean(obj.supported ?? true) : false,
    nativeBridge,
    configured: Boolean(obj.configured ?? Boolean(obj.manifestUrl || base.manifestUrl)),
    state,
    updateAvailable: Boolean(obj.updateAvailable ?? latestVersionCode > currentVersionCode),
    currentVersion: String(obj.currentVersion || base.currentVersion),
    currentVersionCode,
    latestVersion: String(obj.latestVersion || ''),
    latestVersionCode,
    releaseNotes: String(obj.releaseNotes || ''),
    forceUpdate: Boolean(obj.forceUpdate),
    sha256: String(obj.sha256 || '').toLowerCase(),
    sha256Verified: Boolean(obj.sha256Verified),
    progress: Math.max(0, Math.min(100, Math.round(progressRaw))),
    bytesDownloaded: typeof obj.bytesDownloaded === 'number' ? Math.max(0, obj.bytesDownloaded) : 0,
    totalBytes: typeof obj.totalBytes === 'number' ? Math.max(0, obj.totalBytes) : 0,
    canInstallPackages: Boolean(obj.canInstallPackages),
    downloadedFileExists: Boolean(obj.downloadedFileExists),
    lastCheckedAt: typeof obj.lastCheckedAt === 'number' ? obj.lastCheckedAt : 0,
    error: String(obj.error || ''),
    errorCode: String(obj.errorCode || ''),
    repository: String(obj.repository || base.repository),
    manifestUrl: String(obj.manifestUrl || base.manifestUrl),
    downloadUrl: isSafeHttpsReleaseUrl(String(obj.downloadUrl || ''), String(obj.manifestUrl || base.manifestUrl))
      ? String(obj.downloadUrl || '')
      : '',
  };
}

export function isSafeHttpsReleaseUrl(urlStr: string, manifestUrl = ''): boolean {
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (TRUSTED_GITHUB_HOSTS.has(host) || host.endsWith('.githubusercontent.com')) {
      return true;
    }
    if (manifestUrl) {
      const mUrl = new URL(manifestUrl);
      if (mUrl.hostname.toLowerCase() === host) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function parseBridgeJson(raw: string): UpdateStatus | null {
  try {
    const parsed = JSON.parse(raw);
    return normalizeUpdateStatus(parsed, true);
  } catch {
    return null;
  }
}

export function readNativeUpdateStatus(): UpdateStatus | null {
  const bridge = getNativeUpdateBridge();
  if (!bridge) return null;
  try {
    return parseBridgeJson(bridge.getUpdateStatus());
  } catch {
    return null;
  }
}

export function triggerNativeCheckForUpdates(): UpdateStatus | null {
  const bridge = getNativeUpdateBridge();
  if (!bridge) return null;
  try {
    return parseBridgeJson(bridge.checkForUpdates());
  } catch {
    return null;
  }
}

export function triggerNativeDownloadUpdate(): UpdateStatus | null {
  const bridge = getNativeUpdateBridge();
  if (!bridge) return null;
  try {
    return parseBridgeJson(bridge.downloadUpdate());
  } catch {
    return null;
  }
}

export function triggerNativeInstallUpdate(): UpdateStatus | null {
  const bridge = getNativeUpdateBridge();
  if (!bridge) return null;
  try {
    return parseBridgeJson(bridge.installUpdate());
  } catch {
    return null;
  }
}

/**
 * Web/PWA fallback manifest check against the configured GitHub Releases version.json.
 * Never fakes APK SHA-256 verification or silent native installation.
 */
export async function checkWebUpdateManifest(current: UpdateStatus): Promise<UpdateStatus> {
  const manifestUrl = current.manifestUrl || getConfiguredManifestUrl();
  if (!manifestUrl) {
    return {
      ...current,
      configured: false,
      state: 'error',
      errorCode: 'NOT_CONFIGURED',
      error: 'GitHub update repository is not configured (set VITE_UPDATE_REPO or VITE_UPDATE_MANIFEST_URL).',
    };
  }
  if (!isSafeHttpsReleaseUrl(manifestUrl, manifestUrl)) {
    return {
      ...current,
      state: 'error',
      errorCode: 'INVALID_MANIFEST_URL',
      error: 'Configured update manifest URL must use HTTPS.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(manifestUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(
        res.status === 404
          ? 'No version.json release manifest found on GitHub Releases yet.'
          : `Update server returned HTTP ${res.status}.`
      );
    }
    const json = (await res.json()) as Record<string, unknown>;
    const version = String(json.version || '').trim();
    const versionCode = Number(json.versionCode);
    const downloadUrl = String(json.downloadUrl || '').trim();
    const sha256 = String(json.sha256 || '').trim().toLowerCase();
    const forceUpdate = Boolean(json.forceUpdate);
    const releaseNotes = String(json.releaseNotes || '').trim();

    if (!version || !Number.isFinite(versionCode) || versionCode <= 0) {
      throw new Error('Release manifest is missing a valid version or versionCode.');
    }

    const now = Date.now();
    try {
      localStorage.setItem(WEB_LAST_CHECKED_KEY, String(now));
    } catch {
      // Ignore
    }

    const updateAvailable = versionCode > current.currentVersionCode;
    if (updateAvailable) {
      if (!isSafeHttpsReleaseUrl(downloadUrl, manifestUrl)) {
        throw new Error('Release downloadUrl is missing or not a trusted HTTPS GitHub URL.');
      }
      if (!SHA256_HEX_RE.test(sha256)) {
        throw new Error('Release manifest is missing a valid 64-character SHA-256 checksum.');
      }
    }

    return {
      ...current,
      configured: true,
      state: updateAvailable ? 'update_available' : 'up_to_date',
      updateAvailable,
      latestVersion: version,
      latestVersionCode: versionCode,
      downloadUrl: updateAvailable ? downloadUrl : '',
      sha256,
      sha256Verified: false,
      forceUpdate: updateAvailable ? forceUpdate : false,
      releaseNotes,
      lastCheckedAt: now,
      error: '',
      errorCode: '',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const message = isAbort
      ? 'Update check timed out. Please try again.'
      : err instanceof TypeError
        ? 'Could not reach GitHub Releases from the browser (network or CORS restriction). Use the GVONE Android app for native checks.'
        : err instanceof Error
          ? err.message
          : 'Could not check for updates.';
    return {
      ...current,
      state: 'error',
      errorCode: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getDismissedUpdateVersionCode(): number {
  try {
    const val = Number(localStorage.getItem(DISMISSED_VERSION_KEY) || 0);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export function dismissUpdateVersionCode(versionCode: number): void {
  try {
    if (versionCode > 0) {
      localStorage.setItem(DISMISSED_VERSION_KEY, String(versionCode));
    }
  } catch {
    // Ignore
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatLastChecked(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return 'Never';
  try {
    const diffMs = Date.now() - timestamp;
    if (diffMs < 60_000) return 'Just now';
    if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
    if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Recently';
  }
}
