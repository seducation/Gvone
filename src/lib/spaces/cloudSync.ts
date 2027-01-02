import type { ChatAdapter } from '../chatAdapter';
import { serializeSpaceConfig, getSpaceConfig } from '../appwriteConfig';
import type { ChatConversation } from '../../types/chat';
import { validateSpaceFiles, sanitizeManifest } from './security';
import {
  enqueueSpaceSync,
  listSpaceData,
  listSpaceSyncQueue,
  listSpaceVersions,
  removeSpaceSyncQueueItem,
  replaceSpaceDataFromCloud,
  saveSpaceLocal,
  saveSpaceVersion,
} from './storage';
import type {
  SpaceBundlePayload,
  SpaceConversationConfig,
  SpaceRecord,
} from './types';

export async function buildSpaceBundlePayload(space: SpaceRecord): Promise<SpaceBundlePayload> {
  const [appData, versions] = await Promise.all([
    listSpaceData(space.spaceId),
    listSpaceVersions(space.spaceId),
  ]);
  return {
    format: 'gvone-space-bundle-v1',
    spaceId: space.spaceId,
    name: space.name,
    description: space.description,
    category: space.category,
    version: space.version,
    revision: space.revision,
    updatedAt: space.updatedAt,
    files: space.files,
    appData: appData.map((d) => ({
      key: d.key,
      value: d.value,
      revision: d.revision,
      updatedAt: d.updatedAt,
    })),
    versions: versions.slice(0, 20).map((v) => ({
      id: v.id,
      version: v.version,
      revision: v.revision,
      note: v.note,
      prompt: v.prompt,
      changedFiles: v.changedFiles,
      files: v.files,
      createdAt: v.createdAt,
    })),
  };
}

export function buildConversationConfigFromSpace(space: SpaceRecord): SpaceConversationConfig {
  return {
    kind: 'gvone-space',
    spaceId: space.spaceId,
    name: space.name,
    description: space.description,
    category: space.category,
    version: space.version,
    revision: space.revision,
    cloudFileId: space.cloudFileId,
    cloudBundleUrl: space.cloudBundleUrl,
    provider: space.provider,
    model: space.model,
    endpoint: space.endpoint,
    permissions: space.manifest.permissions,
    updatedAt: space.updatedAt,
  };
}

export async function syncSpaceToCloud(
  space: SpaceRecord,
  adapter: ChatAdapter | null
): Promise<SpaceRecord> {
  if (!adapter || adapter.mode !== 'appwrite' || !adapter.uploadSpaceBundle) {
    const localOnly: SpaceRecord = {
      ...space,
      syncState: 'local',
    };
    await saveSpaceLocal(localOnly);
    return localOnly;
  }

  try {
    const bundle = await buildSpaceBundlePayload(space);
    const jsonBlob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
    const file = new File([jsonBlob], `gvone-space-${space.spaceId}-r${space.revision}.json`, {
      type: 'application/json',
    });

    const uploaded = await adapter.uploadSpaceBundle(file);
    const synced: SpaceRecord = {
      ...space,
      cloudFileId: uploaded.id,
      cloudBundleUrl: uploaded.url,
      cloudRevision: space.revision,
      syncState: 'synced',
      lastSyncedAt: new Date().toISOString(),
      conflict: null,
    };

    await saveSpaceLocal(synced);

    if (adapter.updateConversationMeta) {
      await adapter.updateConversationMeta(space.id, {
        title: synced.name,
        description: serializeSpaceConfig(buildConversationConfigFromSpace(synced)),
        lastMessageText: `Space v${synced.version} synced`,
      });
    }

    await removeSpaceSyncQueueItem(`sync_${space.spaceId}_upload_bundle`);
    return synced;
  } catch {
    await enqueueSpaceSync(space.spaceId, space.revision, 'upload_bundle');
    const pending: SpaceRecord = {
      ...space,
      syncState: 'pending',
    };
    await saveSpaceLocal(pending);
    return pending;
  }
}

export async function reconcileCloudSpaceConversation(
  conv: ChatConversation,
  local: SpaceRecord | null,
  adapter: ChatAdapter | null
): Promise<SpaceRecord | null> {
  const cfg = getSpaceConfig(conv);
  if (!cfg) return local;

  // No local copy yet -> download from Appwrite Storage bundle if available
  if (!local) {
    if (cfg.cloudBundleUrl && adapter?.downloadSpaceBundle) {
      try {
        const bundle = (await adapter.downloadSpaceBundle(
          cfg.cloudFileId || '',
          cfg.cloudBundleUrl
        )) as SpaceBundlePayload | null;
        if (bundle && bundle.format === 'gvone-space-bundle-v1' && bundle.files) {
          const check = validateSpaceFiles(bundle.files, cfg.spaceId, cfg.name);
          if (check.valid && check.sanitizedManifest) {
            const hydrated: SpaceRecord = {
              id: conv.id,
              spaceId: cfg.spaceId,
              name: bundle.name || cfg.name,
              description: bundle.description || cfg.description,
              category: bundle.category || cfg.category,
              version: bundle.version || cfg.version,
              revision: Math.max(1, bundle.revision || cfg.revision),
              cloudRevision: Math.max(1, bundle.revision || cfg.revision),
              cloudFileId: cfg.cloudFileId,
              cloudBundleUrl: cfg.cloudBundleUrl,
              syncState: 'synced',
              lastSyncedAt: new Date().toISOString(),
              conflict: null,
              provider: cfg.provider,
              model: cfg.model,
              endpoint: cfg.endpoint,
              files: bundle.files,
              manifest: check.sanitizedManifest,
              createdBy: conv.createdBy,
              createdAt: conv.createdAt,
              updatedAt: bundle.updatedAt || cfg.updatedAt || conv.createdAt,
            };
            await saveSpaceLocal(hydrated);
            if (Array.isArray(bundle.appData)) {
              await replaceSpaceDataFromCloud(cfg.spaceId, bundle.appData);
            }
            if (Array.isArray(bundle.versions)) {
              for (const v of bundle.versions) {
                await saveSpaceVersion({ ...v, spaceId: cfg.spaceId });
              }
            }
            return hydrated;
          }
        }
      } catch {
        // Offline or unreadable bundle
      }
    }
    return null;
  }

  // Detect revision conflict rather than silently overwriting local edits
  const cloudRev = Number(cfg.revision) || 0;
  if (cloudRev > local.cloudRevision && local.revision > local.cloudRevision && cfg.cloudBundleUrl) {
    const conflicted: SpaceRecord = {
      ...local,
      syncState: 'conflict',
      conflict: {
        detectedAt: new Date().toISOString(),
        localRevision: local.revision,
        cloudRevision: cloudRev,
        cloudVersion: cfg.version,
        cloudFileId: cfg.cloudFileId,
        cloudUrl: cfg.cloudBundleUrl,
        reason: `Local changes (r${local.revision}) differ from cloud version v${cfg.version} (r${cloudRev}).`,
      },
    };
    await saveSpaceLocal(conflicted);
    return conflicted;
  }

  // Cloud is strictly newer and local has no unsynced edits -> pull safely
  if (
    cloudRev > local.revision &&
    local.revision <= local.cloudRevision &&
    cfg.cloudBundleUrl &&
    adapter?.downloadSpaceBundle
  ) {
    try {
      const bundle = (await adapter.downloadSpaceBundle(
        cfg.cloudFileId || '',
        cfg.cloudBundleUrl
      )) as SpaceBundlePayload | null;
      if (bundle && bundle.format === 'gvone-space-bundle-v1' && bundle.files) {
        const check = validateSpaceFiles(bundle.files, cfg.spaceId, cfg.name);
        if (check.valid && check.sanitizedManifest) {
          const updated: SpaceRecord = {
            ...local,
            name: bundle.name || cfg.name,
            description: bundle.description || cfg.description,
            category: bundle.category || cfg.category,
            version: bundle.version || cfg.version,
            revision: cloudRev,
            cloudRevision: cloudRev,
            cloudFileId: cfg.cloudFileId,
            cloudBundleUrl: cfg.cloudBundleUrl,
            syncState: 'synced',
            lastSyncedAt: new Date().toISOString(),
            conflict: null,
            files: bundle.files,
            manifest: sanitizeManifest(check.sanitizedManifest, cfg.spaceId, cfg.name),
            updatedAt: bundle.updatedAt || cfg.updatedAt,
          };
          await saveSpaceLocal(updated);
          if (Array.isArray(bundle.appData)) {
            await replaceSpaceDataFromCloud(cfg.spaceId, bundle.appData);
          }
          return updated;
        }
      }
    } catch {
      // Keep local copy
    }
  }

  return local;
}

export async function applyCloudVersionForConflict(
  local: SpaceRecord,
  adapter: ChatAdapter | null
): Promise<SpaceRecord> {
  if (!local.conflict?.cloudUrl || !adapter?.downloadSpaceBundle) {
    throw new Error('Cloud bundle is not available right now.');
  }
  const bundle = (await adapter.downloadSpaceBundle(
    local.conflict.cloudFileId || '',
    local.conflict.cloudUrl
  )) as SpaceBundlePayload | null;
  if (!bundle || bundle.format !== 'gvone-space-bundle-v1' || !bundle.files) {
    throw new Error('Could not read the cloud Space bundle.');
  }
  const check = validateSpaceFiles(bundle.files, local.spaceId, local.name);
  if (!check.valid || !check.sanitizedManifest) {
    throw new Error('Cloud Space bundle failed security validation.');
  }
  const resolved: SpaceRecord = {
    ...local,
    name: bundle.name || local.name,
    description: bundle.description || local.description,
    version: bundle.version || local.conflict.cloudVersion,
    revision: local.conflict.cloudRevision,
    cloudRevision: local.conflict.cloudRevision,
    cloudFileId: local.conflict.cloudFileId,
    cloudBundleUrl: local.conflict.cloudUrl,
    syncState: 'synced',
    lastSyncedAt: new Date().toISOString(),
    conflict: null,
    files: bundle.files,
    manifest: check.sanitizedManifest,
    updatedAt: bundle.updatedAt || new Date().toISOString(),
  };
  await saveSpaceLocal(resolved);
  if (Array.isArray(bundle.appData)) {
    await replaceSpaceDataFromCloud(local.spaceId, bundle.appData);
  }
  await removeSpaceSyncQueueItem(`sync_${local.spaceId}_upload_bundle`);
  return resolved;
}

export async function flushPendingSpaceSyncs(
  spaces: SpaceRecord[],
  adapter: ChatAdapter | null
): Promise<SpaceRecord[]> {
  if (!adapter || adapter.mode !== 'appwrite') return spaces;
  const queue = await listSpaceSyncQueue();
  if (queue.length === 0) return spaces;
  const pendingIds = new Set(queue.map((q) => q.spaceId));
  const next: SpaceRecord[] = [];
  for (const s of spaces) {
    if (pendingIds.has(s.spaceId) && s.syncState !== 'conflict') {
      next.push(await syncSpaceToCloud(s, adapter));
    } else {
      next.push(s);
    }
  }
  return next;
}
