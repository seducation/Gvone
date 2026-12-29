import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { formatLastChecked, type UpdateStatus } from '../lib/updater';

interface UpdateSettingsCardProps {
  status: UpdateStatus;
  onCheckForUpdates: () => void;
  onOpenUpdateModal: () => void;
}

export const UpdateSettingsCard: React.FC<UpdateSettingsCardProps> = ({
  status,
  onCheckForUpdates,
  onOpenUpdateModal,
}) => {
  const isChecking = status.state === 'checking';
  const isDownloading = status.state === 'downloading';
  const isVerifying = status.state === 'verifying';
  const isReady = status.state === 'ready_to_install' || status.state === 'permission_required';
  const hasUpdate = status.updateAvailable;
  const isUpToDate = status.state === 'up_to_date' && !hasUpdate;
  const isError = status.state === 'error';

  const statusLine = isChecking
    ? 'Checking GitHub Releases for updates...'
    : isDownloading
      ? `Downloading v${status.latestVersion} (${status.progress}%)`
      : isVerifying
        ? 'Verifying APK SHA-256 checksum...'
        : isReady
          ? `v${status.latestVersion} verified & ready to install`
          : hasUpdate
            ? `v${status.latestVersion} is available (Build ${status.latestVersionCode})`
            : isUpToDate
              ? `Up to date · Last checked ${formatLastChecked(status.lastCheckedAt)}`
              : isError
                ? status.error || 'Could not check for updates'
                : status.lastCheckedAt > 0
                  ? `Last checked ${formatLastChecked(status.lastCheckedAt)}`
                  : 'Checks GitHub Releases automatically on launch';

  return (
    <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-primary)]">
          <Download className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>App updates</span>
        </div>
        <span className="text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
          v{status.currentVersion} ({status.currentVersionCode})
        </span>
      </div>

      <div className="px-5 py-4 flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-start gap-2.5">
          {isChecking || isDownloading || isVerifying ? (
            <Loader2 className="h-4 w-4 mt-0.5 shrink-0 animate-spin text-[var(--accent-primary)]" />
          ) : isReady ? (
            <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0 text-emerald-500" />
          ) : hasUpdate ? (
            <Download className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent-primary)]" />
          ) : isUpToDate ? (
            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-500" />
          ) : isError ? (
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-red-500" />
          ) : (
            <RefreshCw className="h-4 w-4 mt-0.5 shrink-0 text-[var(--text-muted)]" />
          )}

          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              {hasUpdate
                ? isReady
                  ? 'Update ready to install'
                  : 'Update available'
                : isUpToDate
                  ? 'You’re up to date'
                  : isError
                    ? 'Update check failed'
                    : 'GitHub Releases updater'}
            </div>
            <div className="text-[11.5px] text-[var(--text-secondary)] leading-relaxed break-words">
              {statusLine}
            </div>
            {status.repository && (
              <div className="text-[10.5px] font-mono text-[var(--text-muted)] mt-1 truncate">
                Source: {status.repository}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={isChecking}
          onClick={hasUpdate || isDownloading || isVerifying || isReady ? onOpenUpdateModal : onCheckForUpdates}
          className={`h-8 px-3.5 rounded-full text-[11.5px] font-medium shrink-0 inline-flex items-center gap-1.5 transition-all disabled:opacity-50 ${
            hasUpdate || isReady
              ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:opacity-90'
              : 'bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
          }`}
        >
          {isChecking ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Checking</span>
            </>
          ) : hasUpdate || isDownloading || isVerifying || isReady ? (
            <span>{isReady ? 'Install' : isDownloading ? `${status.progress}%` : 'View'}</span>
          ) : (
            <>
              <RefreshCw className="h-3 w-3" />
              <span>Check</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};
