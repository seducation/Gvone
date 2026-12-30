import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { BACK_PRIORITY, useRegisterBackHandler } from '../hooks/useAndroidBackNavigation';
import { formatBytes, formatLastChecked, type UpdateStatus } from '../lib/updater';

interface UpdateModalProps {
  open: boolean;
  status: UpdateStatus;
  onClose: () => void;
  onLater: () => void;
  onCheckAgain: () => void;
  onDownload: () => void;
  onInstall: () => void;
}

function renderReleaseNotes(rawNotes: string) {
  const lines = rawNotes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return (
      <p className="text-[13px] text-[var(--text-secondary)]">
        Performance improvements, stability fixes, and security enhancements.
      </p>
    );
  }

  return (
    <ul className="space-y-1.5">
      {lines.map((line, idx) => {
        const cleaned = line.replace(/^[-*•]\s+/, '');
        const isBullet = /^[-*•]\s+/.test(line);
        return (
          <li
            key={idx}
            className="flex items-start gap-2 text-[13px] leading-relaxed text-[var(--text-primary)]/90"
          >
            {isBullet && (
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-primary)]" />
            )}
            <span>{cleaned}</span>
          </li>
        );
      })}
    </ul>
  );
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  status,
  onClose,
  onLater,
  onCheckAgain,
  onDownload,
  onInstall,
}) => {
  const isForced = status.forceUpdate && status.updateAvailable;

  useRegisterBackHandler(
    'gvone-update-modal',
    open,
    () => {
      if (!isForced) onClose();
    },
    isForced ? BACK_PRIORITY.LIGHTBOX + 10 : BACK_PRIORITY.MODAL + 10
  );

  if (!open) return null;

  const isChecking = status.state === 'checking';
  const isDownloading = status.state === 'downloading';
  const isVerifying = status.state === 'verifying';
  const isReadyToInstall = status.state === 'ready_to_install';
  const isPermissionRequired = status.state === 'permission_required';
  const isInstalling = status.state === 'installing';
  const isUpToDate = status.state === 'up_to_date';
  const isError = status.state === 'error';
  const isSignatureMismatch =
    isError &&
    (status.errorCode === 'SIGNATURE_MISMATCH' ||
      /signing certificate does not match/i.test(status.error));
  const hasUpdate = status.updateAvailable;

  const title = isChecking
    ? 'Checking for updates'
    : isDownloading
      ? 'Downloading update'
      : isVerifying
        ? 'Verifying APK integrity'
        : isPermissionRequired
          ? 'Install permission needed'
          : isReadyToInstall
            ? 'Ready to install'
            : isInstalling
              ? 'Opening installer'
              : isUpToDate
                ? 'Gvone is up to date'
                : isError
                  ? 'Update check failed'
                  : isForced
                    ? 'Required update available'
                    : hasUpdate
                      ? 'Update available'
                      : 'App updates';

  const subtitle = isChecking
    ? 'Contacting GitHub Releases...'
    : isDownloading
      ? 'Securely downloading the latest APK package'
      : isVerifying
        ? 'Validating SHA-256 checksum & signing certificate'
        : isPermissionRequired
          ? 'Allow Gvone to install updates in Android Settings'
          : isReadyToInstall
            ? 'Verified and ready for Android Package Installer'
            : isInstalling
              ? 'Complete the update prompt shown by Android'
              : isUpToDate
                ? `Last checked ${formatLastChecked(status.lastCheckedAt)}`
                : isForced
                  ? 'Please install this version to continue using Gvone'
                  : hasUpdate
                    ? 'A newer version of Gvone is ready to install'
                    : 'Manage Gvone app updates via GitHub Releases';

  const progressText =
    status.totalBytes > 0
      ? `${formatBytes(status.bytesDownloaded)} / ${formatBytes(status.totalBytes)}`
      : status.bytesDownloaded > 0
        ? formatBytes(status.bytesDownloaded)
        : 'Preparing download...';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gvone-update-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isForced) onClose();
      }}
    >
      <div className="modal-enter w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[0_24px_64px_rgba(0,0,0,0.45)] overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-5 pb-4 flex items-start gap-3.5 border-b border-[var(--border-subtle)]">
          <div className="relative h-12 w-12 shrink-0 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
            <img
              src="./pwa-192x192.png"
              alt="Gvone"
              className="h-9 w-9 rounded-xl object-cover"
            />
            {isUpToDate && (
              <span className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-[var(--bg-surface)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2
                id="gvone-update-title"
                className="text-[16px] font-semibold text-[var(--text-primary)] leading-snug"
              >
                {title}
              </h2>
              {isForced && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-500 text-[10px] font-semibold uppercase tracking-wide">
                  Required
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {!isForced && (
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 -mr-1 -mt-0.5 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              aria-label="Close update dialog"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 max-h-[62vh] overflow-y-auto relay-scroll">
          {/* Version comparison */}
          <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Current version
              </div>
              <div className="text-sm font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">
                v{status.currentVersion}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
                Build {status.currentVersionCode}
              </div>
            </div>

            <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />

            <div className="min-w-0 text-right">
              <div className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Latest version
              </div>
              <div
                className={`text-sm font-semibold tabular-nums mt-0.5 ${
                  hasUpdate ? 'text-[var(--accent-primary)]' : 'text-[var(--text-primary)]'
                }`}
              >
                {status.latestVersion ? `v${status.latestVersion}` : '—'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-mono tabular-nums">
                {status.latestVersionCode > 0 ? `Build ${status.latestVersionCode}` : 'Not checked'}
              </div>
            </div>
          </div>

          {/* Checking spinner */}
          {isChecking && (
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 flex items-center gap-3">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[var(--accent-primary)]" />
              <div className="text-xs text-[var(--text-secondary)]">
                Fetching the latest <code className="font-mono text-[var(--text-primary)]">version.json</code> manifest from GitHub Releases...
              </div>
            </div>
          )}

          {/* Download progress */}
          {isDownloading && (
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)] inline-flex items-center gap-2">
                  <Download className="h-3.5 w-3.5 text-[var(--accent-primary)] animate-pulse" />
                  Downloading APK...
                </span>
                <span className="font-semibold tabular-nums text-[var(--accent-primary)]">
                  {status.progress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(status.progress, status.bytesDownloaded > 0 ? 4 : 2)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
                <span>{progressText}</span>
                {status.error ? (
                  <span className="text-amber-500">{status.error}</span>
                ) : (
                  <span>SHA-256 check next</span>
                )}
              </div>
            </div>
          )}

          {/* Verifying SHA-256 */}
          {isVerifying && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/25 p-4 flex items-center gap-3">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[var(--accent-primary)]" />
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Verifying APK security...
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)]">
                  Checking SHA-256 digest, package ID, versionCode, and signing certificate.
                </div>
              </div>
            </div>
          )}

          {/* Verified ready to install */}
          {(isReadyToInstall || isInstalling) && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-500 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {isInstalling ? 'Package Installer launched' : 'APK verified & ready to install'}
                </div>
                <div className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                  {isInstalling
                    ? 'Confirm the update inside Android’s system installer prompt to finish updating Gvone.'
                    : 'SHA-256 checksum, application ID, and signing key match this device.'}
                </div>
              </div>
            </div>
          )}

          {/* Install unknown apps permission guide */}
          {isPermissionRequired && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 flex items-start gap-3">
              <Smartphone className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Enable &ldquo;Install unknown apps&rdquo;
                </div>
                <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
                  Android requires permission before Gvone can open the system installer for this verified APK. Tap <strong>Allow &amp; Install</strong>, toggle permission on, then return here.
                </p>
              </div>
            </div>
          )}

          {/* Up to date */}
          {isUpToDate && !hasUpdate && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-3.5 flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
              <div className="text-xs text-[var(--text-primary)]">
                You are running the latest version of Gvone (v{status.currentVersion}).
              </div>
            </div>
          )}

          {/* Error state */}
          {isError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3.5 flex items-start gap-2.5">
              <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-red-500 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-red-500">Could not complete update</div>
                <p className="text-[11.5px] text-[var(--text-primary)]/85 leading-relaxed break-words">
                  {status.error || 'An unexpected error occurred while contacting GitHub Releases.'}
                </p>
                {isSignatureMismatch && (
                  <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed pt-1">
                    Android does not allow in-place updates between APKs signed with different keys. Uninstall this copy of Gvone once, then install the latest release APK below. Future updates signed with the same keystore will install normally.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Release notes */}
          {hasUpdate && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  What&apos;s new
                </h3>
                {status.sha256 && (
                  <span
                    className="inline-flex items-center gap-1 text-[10.5px] font-mono text-[var(--text-muted)]"
                    title={`SHA-256: ${status.sha256}`}
                  >
                    <ShieldCheck className="h-3 w-3 text-emerald-500" />
                    SHA-256 {status.sha256.slice(0, 8)}…
                  </span>
                )}
              </div>
              <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5">
                {renderReleaseNotes(status.releaseNotes)}
              </div>
            </div>
          )}

          {/* Browser notice when native Android bridge is not present */}
          {hasUpdate && !status.nativeBridge && (
            <p className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed">
              In-app SHA-256 verification and Package Installer launch run inside the Gvone Android app. You can download the release APK directly below.
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40 flex items-center justify-end gap-2.5">
          {!isForced && (
            <button
              type="button"
              onClick={hasUpdate ? onLater : onClose}
              className="h-10 px-4 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] text-xs font-medium transition-colors"
            >
              {hasUpdate && !isUpToDate ? 'Later' : 'Close'}
            </button>
          )}

          {isChecking || isVerifying ? (
            <button
              type="button"
              disabled
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-2 opacity-60 cursor-not-allowed"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{isChecking ? 'Checking...' : 'Verifying...'}</span>
            </button>
          ) : isDownloading ? (
            <button
              type="button"
              disabled
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold inline-flex items-center gap-2 opacity-75 cursor-not-allowed tabular-nums"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Downloading {status.progress}%</span>
            </button>
          ) : isReadyToInstall || isInstalling ? (
            <button
              type="button"
              onClick={onInstall}
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{isInstalling ? 'Open Installer Again' : 'Install Update'}</span>
            </button>
          ) : isPermissionRequired ? (
            <button
              type="button"
              onClick={onInstall}
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <Smartphone className="h-4 w-4" />
              <span>Allow &amp; Install</span>
            </button>
          ) : isSignatureMismatch && status.downloadUrl ? (
            <a
              href={status.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Download APK</span>
            </a>
          ) : hasUpdate && status.nativeBridge ? (
            <button
              type="button"
              onClick={onDownload}
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <Download className="h-4 w-4" />
              <span>Update Now</span>
            </button>
          ) : hasUpdate && status.downloadUrl ? (
            <a
              href={status.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Download APK</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onCheckAgain}
              className="h-10 px-5 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-xs font-semibold hover:opacity-90 transition-opacity inline-flex items-center gap-2"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isError ? 'Retry' : 'Check for updates'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface UpdateNotificationBannerProps {
  visible: boolean;
  status: UpdateStatus;
  onOpen: () => void;
  onDismiss: () => void;
}

export const UpdateNotificationBanner: React.FC<UpdateNotificationBannerProps> = ({
  visible,
  status,
  onOpen,
  onDismiss,
}) => {
  if (!visible) return null;

  const isDownloading = status.state === 'downloading';
  const isReady = status.state === 'ready_to_install' || status.state === 'permission_required';
  const isVerifying = status.state === 'verifying';

  return (
    <div
      role="status"
      aria-live="polite"
      className="alert-enter fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-1.5rem)] max-w-md rounded-2xl bg-[var(--bg-surface)]/95 backdrop-blur-md border border-[var(--border-subtle)] shadow-[0_12px_36px_rgba(0,0,0,0.35)] px-3.5 py-2.5 flex items-center gap-3"
    >
      <div className="h-9 w-9 shrink-0 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
        {isDownloading || isVerifying ? (
          <Loader2 className="h-4.5 w-4.5 animate-spin" />
        ) : isReady ? (
          <ShieldCheck className="h-4.5 w-4.5 text-emerald-500" />
        ) : (
          <Download className="h-4.5 w-4.5" />
        )}
      </div>

      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 text-left"
      >
        <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
          {isDownloading
            ? `Downloading update · ${status.progress}%`
            : isVerifying
              ? 'Verifying update integrity...'
              : isReady
                ? `Update ready · v${status.latestVersion}`
                : `Update available · v${status.latestVersion}`}
        </div>
        <div className="text-[11px] text-[var(--text-secondary)] truncate">
          {isDownloading
            ? `${formatBytes(status.bytesDownloaded)} downloaded`
            : isReady
              ? 'Tap to install verified Gvone APK'
              : `Tap to view release notes & update`}
        </div>
      </button>

      <button
        type="button"
        onClick={onOpen}
        className="h-8 px-3 rounded-full bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] text-[11.5px] font-semibold shrink-0 hover:opacity-90 transition-opacity"
      >
        {isReady ? 'Install' : isDownloading ? 'View' : 'Update'}
      </button>

      {!isDownloading && !isVerifying && (
        <button
          type="button"
          onClick={onDismiss}
          className="h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          aria-label="Remind me later"
          title="Later"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
