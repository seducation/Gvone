import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkWebUpdateManifest,
  createInitialUpdateStatus,
  dismissUpdateVersionCode,
  getDismissedUpdateVersionCode,
  hasNativeUpdateBridge,
  normalizeUpdateStatus,
  readNativeUpdateStatus,
  triggerNativeCheckForUpdates,
  triggerNativeDownloadUpdate,
  triggerNativeInstallUpdate,
  type UpdateStatus,
} from '../lib/updater';

export interface AppUpdaterController {
  status: UpdateStatus;
  modalOpen: boolean;
  bannerVisible: boolean;
  openModal: () => void;
  closeModal: () => void;
  dismissForLater: () => void;
  checkForUpdates: (openOnResult?: boolean) => Promise<void>;
  downloadUpdate: () => void;
  installUpdate: () => void;
}

export function useAppUpdater(): AppUpdaterController {
  const [status, setStatus] = useState<UpdateStatus>(() => {
    return readNativeUpdateStatus() || createInitialUpdateStatus();
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [dismissedVCode, setDismissedVCode] = useState<number>(() => getDismissedUpdateVersionCode());
  const statusRef = useRef(status);
  statusRef.current = status;
  const manualCheckRef = useRef(false);
  const openOnResultRef = useRef(false);

  const applyIncomingStatus = useCallback((next: UpdateStatus) => {
    const prev = statusRef.current;
    setStatus(next);

    if (next.forceUpdate && next.updateAvailable) {
      setModalOpen(true);
    }

    // If user triggered a manual check with openOnResult, open modal when check resolves
    if (
      openOnResultRef.current &&
      prev.state === 'checking' &&
      next.state !== 'checking'
    ) {
      openOnResultRef.current = false;
      manualCheckRef.current = false;
      if (next.updateAvailable || next.state === 'error' || next.state === 'up_to_date') {
        setModalOpen(true);
      }
    }
  }, []);

  // Subscribe to native UpdateManager push events (`gvone:update-status`)
  useEffect(() => {
    const handleNativeEvent = (event: Event) => {
      const custom = event as CustomEvent<unknown>;
      if (!custom?.detail) return;
      const next = normalizeUpdateStatus(custom.detail, true);
      applyIncomingStatus(next);
    };

    window.addEventListener('gvone:update-status', handleNativeEvent as EventListener);

    // Sync immediately on mount in case native auto-check already completed
    const initialNative = readNativeUpdateStatus();
    if (initialNative) {
      applyIncomingStatus(initialNative);
    }

    return () => {
      window.removeEventListener('gvone:update-status', handleNativeEvent as EventListener);
    };
  }, [applyIncomingStatus]);

  // Automatic launch check for non-native runtimes when a manifest URL is configured
  useEffect(() => {
    if (hasNativeUpdateBridge()) return;
    if (!statusRef.current.configured) return;

    const timer = setTimeout(() => {
      setStatus((prev) => ({ ...prev, state: 'checking', error: '', errorCode: '' }));
      checkWebUpdateManifest(statusRef.current)
        .then((next) => {
          applyIncomingStatus(next);
        })
        .catch(() => {});
    }, 2400);

    return () => clearTimeout(timer);
  }, [applyIncomingStatus]);

  // Light polling safety net while native DownloadManager or SHA-256 verification is active
  useEffect(() => {
    if (!hasNativeUpdateBridge()) return;
    if (status.state !== 'downloading' && status.state !== 'verifying') return;

    const timer = setInterval(() => {
      const fresh = readNativeUpdateStatus();
      if (fresh) {
        applyIncomingStatus(fresh);
      }
    }, 900);

    return () => clearInterval(timer);
  }, [status.state, applyIncomingStatus]);

  const checkForUpdates = useCallback(
    async (openOnResult = false) => {
      manualCheckRef.current = true;
      openOnResultRef.current = openOnResult;
      if (openOnResult) setModalOpen(true);

      if (hasNativeUpdateBridge()) {
        const next = triggerNativeCheckForUpdates();
        if (next) {
          applyIncomingStatus(next);
        }
        return;
      }

      setStatus((prev) => ({
        ...prev,
        state: 'checking',
        error: '',
        errorCode: '',
      }));
      const result = await checkWebUpdateManifest(statusRef.current);
      applyIncomingStatus(result);
    },
    [applyIncomingStatus]
  );

  const downloadUpdate = useCallback(() => {
    setModalOpen(true);
    if (hasNativeUpdateBridge()) {
      const next = triggerNativeDownloadUpdate();
      if (next) {
        applyIncomingStatus(next);
      }
    }
  }, [applyIncomingStatus]);

  const installUpdate = useCallback(() => {
    setModalOpen(true);
    if (hasNativeUpdateBridge()) {
      const next = triggerNativeInstallUpdate();
      if (next) {
        applyIncomingStatus(next);
      }
    }
  }, [applyIncomingStatus]);

  const closeModal = useCallback(() => {
    if (statusRef.current.forceUpdate && statusRef.current.updateAvailable) {
      return;
    }
    setModalOpen(false);
  }, []);

  const dismissForLater = useCallback(() => {
    if (statusRef.current.forceUpdate && statusRef.current.updateAvailable) {
      return;
    }
    if (statusRef.current.latestVersionCode > 0) {
      dismissUpdateVersionCode(statusRef.current.latestVersionCode);
      setDismissedVCode(statusRef.current.latestVersionCode);
    }
    setModalOpen(false);
  }, []);

  const bannerVisible =
    !modalOpen &&
    status.updateAvailable &&
    !status.forceUpdate &&
    status.latestVersionCode > dismissedVCode &&
    (status.state === 'update_available' ||
      status.state === 'downloading' ||
      status.state === 'verifying' ||
      status.state === 'ready_to_install' ||
      status.state === 'permission_required');

  return {
    status,
    modalOpen,
    bannerVisible,
    openModal: () => setModalOpen(true),
    closeModal,
    dismissForLater,
    checkForUpdates,
    downloadUpdate,
    installUpdate,
  };
}
