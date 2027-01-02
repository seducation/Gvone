export type SpacePermission = 'storage';

export type SpaceProvider = 'gemini' | 'openai';

export type SpaceSyncState = 'local' | 'pending' | 'synced' | 'conflict' | 'error';

export type SpaceCategory = 'notes' | 'productivity' | 'finance' | 'study' | 'utility' | 'custom';

export interface SpaceManifest {
  id: string;
  name: string;
  version: string;
  entry: 'index.html';
  permissions: SpacePermission[];
  storage: {
    type: 'indexeddb';
  };
  runtime: 'gvone-spaces';
  category?: SpaceCategory;
  description?: string;
}

export interface SpaceMetadataFile {
  title: string;
  description: string;
  category: SpaceCategory;
  author: string;
  prompt?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SpaceFiles {
  'manifest.json': string;
  'index.html': string;
  'style.css': string;
  'app.js': string;
  'data-schema.json': string;
  'metadata.json': string;
}

export type SpaceFileName = keyof SpaceFiles;

export const SPACE_FILE_NAMES: SpaceFileName[] = [
  'manifest.json',
  'index.html',
  'style.css',
  'app.js',
  'data-schema.json',
  'metadata.json',
];

export interface SpaceVersionSnapshot {
  id: string;
  spaceId: string;
  version: string;
  revision: number;
  note: string;
  prompt?: string;
  changedFiles: SpaceFileName[];
  files: SpaceFiles;
  createdAt: string;
}

export interface SpaceDataRecord {
  namespaceKey: string; // `${spaceId}::${key}`
  spaceId: string;
  key: string;
  value: unknown;
  revision: number;
  updatedAt: string;
}

export interface SpaceConflictInfo {
  detectedAt: string;
  localRevision: number;
  cloudRevision: number;
  cloudVersion: string;
  cloudFileId?: string;
  cloudUrl?: string;
  reason: string;
}

export interface SpaceRecord {
  id: string; // Matches conversation.id when synced via conversation
  spaceId: string; // Stable manifest ID
  name: string;
  description: string;
  category: SpaceCategory;
  version: string;
  revision: number;
  cloudRevision: number;
  cloudFileId?: string;
  cloudBundleUrl?: string;
  syncState: SpaceSyncState;
  lastSyncedAt?: string;
  conflict?: SpaceConflictInfo | null;
  provider?: SpaceProvider;
  model?: string;
  endpoint?: string;
  files: SpaceFiles;
  manifest: SpaceManifest;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceConversationConfig {
  kind: 'gvone-space';
  spaceId: string;
  name: string;
  description: string;
  category: SpaceCategory;
  version: string;
  revision: number;
  cloudFileId?: string;
  cloudBundleUrl?: string;
  provider?: SpaceProvider;
  model?: string;
  endpoint?: string;
  permissions: SpacePermission[];
  updatedAt: string;
}

export interface SpaceSyncQueueItem {
  id: string;
  spaceId: string;
  action: 'upload_bundle' | 'delete_bundle';
  revision: number;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface SpaceValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedManifest?: SpaceManifest;
}

export interface SpaceGenerationResult {
  name: string;
  description: string;
  category: SpaceCategory;
  specSummary: string;
  files: SpaceFiles;
  model?: string;
}

export interface SpaceEditResult {
  summary: string;
  versionNote: string;
  changedFiles: SpaceFileName[];
  patches: Partial<SpaceFiles>;
  model?: string;
}

export interface SpaceBundlePayload {
  format: 'gvone-space-bundle-v1';
  spaceId: string;
  name: string;
  description: string;
  category: SpaceCategory;
  version: string;
  revision: number;
  updatedAt: string;
  files: SpaceFiles;
  appData: Array<{ key: string; value: unknown; revision: number; updatedAt: string }>;
  versions: Array<{
    id: string;
    version: string;
    revision: number;
    note: string;
    prompt?: string;
    changedFiles: SpaceFileName[];
    files: SpaceFiles;
    createdAt: string;
  }>;
}
