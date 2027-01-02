import type {
  SpaceDataRecord,
  SpaceFiles,
  SpaceFileName,
  SpaceRecord,
  SpaceSyncQueueItem,
  SpaceVersionSnapshot,
} from './types';

const DB_NAME = 'gvone_spaces_v1';
const DB_VERSION = 1;
const STORE_SPACES = 'spaces';
const STORE_VERSIONS = 'versions';
const STORE_DATA = 'appData';
const STORE_QUEUE = 'syncQueue';

const LS_PREFIX = 'gvone_spaces_ls_v1:';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SPACES)) {
          db.createObjectStore(STORE_SPACES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_VERSIONS)) {
          const vStore = db.createObjectStore(STORE_VERSIONS, { keyPath: 'id' });
          vStore.createIndex('bySpaceId', 'spaceId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_DATA)) {
          const dStore = db.createObjectStore(STORE_DATA, { keyPath: 'namespaceKey' });
          dStore.createIndex('bySpaceId', 'spaceId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function lsRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function lsWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

function makeNamespaceKey(spaceId: string, key: string): string {
  return `${spaceId}::${key}`;
}

export async function listSpacesLocal(): Promise<SpaceRecord[]> {
  const db = await openDb();
  if (!db) {
    return lsRead<SpaceRecord[]>('spaces', []).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SPACES, 'readonly');
      const req = tx.objectStore(STORE_SPACES).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SpaceRecord[]) : [];
        resolve(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getSpaceLocal(id: string): Promise<SpaceRecord | null> {
  if (!id) return null;
  const db = await openDb();
  if (!db) {
    return lsRead<SpaceRecord[]>('spaces', []).find((s) => s.id === id) || null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SPACES, 'readonly');
      const req = tx.objectStore(STORE_SPACES).get(id);
      req.onsuccess = () => resolve((req.result as SpaceRecord) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveSpaceLocal(space: SpaceRecord): Promise<void> {
  const db = await openDb();
  if (!db) {
    const all = lsRead<SpaceRecord[]>('spaces', []).filter((s) => s.id !== space.id);
    all.unshift(space);
    lsWrite('spaces', all);
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SPACES, 'readwrite');
      tx.objectStore(STORE_SPACES).put(space);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteSpaceLocal(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    lsWrite(
      'spaces',
      lsRead<SpaceRecord[]>('spaces', []).filter((s) => s.id !== id)
    );
    lsWrite(
      'versions',
      lsRead<SpaceVersionSnapshot[]>('versions', []).filter((v) => v.spaceId !== id)
    );
    lsWrite(
      'data',
      lsRead<SpaceDataRecord[]>('data', []).filter((d) => d.spaceId !== id)
    );
    lsWrite(
      'queue',
      lsRead<SpaceSyncQueueItem[]>('queue', []).filter((q) => q.spaceId !== id)
    );
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_SPACES, STORE_VERSIONS, STORE_DATA, STORE_QUEUE], 'readwrite');
      tx.objectStore(STORE_SPACES).delete(id);

      const vIndex = tx.objectStore(STORE_VERSIONS).index('bySpaceId');
      const vReq = vIndex.getAllKeys(id);
      vReq.onsuccess = () => {
        for (const k of vReq.result || []) tx.objectStore(STORE_VERSIONS).delete(k);
      };

      const dIndex = tx.objectStore(STORE_DATA).index('bySpaceId');
      const dReq = dIndex.getAllKeys(id);
      dReq.onsuccess = () => {
        for (const k of dReq.result || []) tx.objectStore(STORE_DATA).delete(k);
      };

      const qReq = tx.objectStore(STORE_QUEUE).getAll();
      qReq.onsuccess = () => {
        for (const item of (qReq.result as SpaceSyncQueueItem[]) || []) {
          if (item.spaceId === id) tx.objectStore(STORE_QUEUE).delete(item.id);
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveSpaceVersion(input: {
  id?: string;
  spaceId: string;
  version: string;
  revision: number;
  note: string;
  prompt?: string;
  changedFiles: SpaceFileName[];
  files: SpaceFiles;
  createdAt?: string;
}): Promise<SpaceVersionSnapshot> {
  const snapshot: SpaceVersionSnapshot = {
    id: input.id || `ver_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    spaceId: input.spaceId,
    version: input.version,
    revision: input.revision,
    note: input.note,
    prompt: input.prompt,
    changedFiles: input.changedFiles,
    files: { ...input.files },
    createdAt: input.createdAt || new Date().toISOString(),
  };

  const db = await openDb();
  if (!db) {
    const all = lsRead<SpaceVersionSnapshot[]>('versions', []).filter((v) => v.id !== snapshot.id);
    all.unshift(snapshot);
    lsWrite('versions', all.slice(0, 120));
    return snapshot;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_VERSIONS, 'readwrite');
      tx.objectStore(STORE_VERSIONS).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });

  return snapshot;
}

export async function listSpaceVersions(spaceId: string): Promise<SpaceVersionSnapshot[]> {
  const db = await openDb();
  if (!db) {
    return lsRead<SpaceVersionSnapshot[]>('versions', [])
      .filter((v) => v.spaceId === spaceId)
      .sort((a, b) => b.revision - a.revision || b.createdAt.localeCompare(a.createdAt));
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_VERSIONS, 'readonly');
      const req = tx.objectStore(STORE_VERSIONS).index('bySpaceId').getAll(spaceId);
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SpaceVersionSnapshot[]) : [];
        resolve(
          list.sort((a, b) => b.revision - a.revision || b.createdAt.localeCompare(a.createdAt))
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// Per-Space strictly namespaced key-value storage API for the sandboxed runtime
export async function getSpaceDataItem(spaceId: string, key: string): Promise<unknown> {
  const namespaceKey = makeNamespaceKey(spaceId, key);
  const db = await openDb();
  if (!db) {
    const row = lsRead<SpaceDataRecord[]>('data', []).find((d) => d.namespaceKey === namespaceKey);
    return row ? row.value : null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readonly');
      const req = tx.objectStore(STORE_DATA).get(namespaceKey);
      req.onsuccess = () => {
        const row = req.result as SpaceDataRecord | undefined;
        resolve(row ? row.value : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setSpaceDataItem(
  spaceId: string,
  key: string,
  value: unknown
): Promise<SpaceDataRecord> {
  const namespaceKey = makeNamespaceKey(spaceId, key);
  const existing = await getSpaceDataRecord(spaceId, key);
  const record: SpaceDataRecord = {
    namespaceKey,
    spaceId,
    key,
    value,
    revision: (existing?.revision || 0) + 1,
    updatedAt: new Date().toISOString(),
  };

  const db = await openDb();
  if (!db) {
    const all = lsRead<SpaceDataRecord[]>('data', []).filter((d) => d.namespaceKey !== namespaceKey);
    all.push(record);
    lsWrite('data', all);
    return record;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readwrite');
      tx.objectStore(STORE_DATA).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  return record;
}

async function getSpaceDataRecord(spaceId: string, key: string): Promise<SpaceDataRecord | null> {
  const namespaceKey = makeNamespaceKey(spaceId, key);
  const db = await openDb();
  if (!db) {
    return lsRead<SpaceDataRecord[]>('data', []).find((d) => d.namespaceKey === namespaceKey) || null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readonly');
      const req = tx.objectStore(STORE_DATA).get(namespaceKey);
      req.onsuccess = () => resolve((req.result as SpaceDataRecord) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function removeSpaceDataItem(spaceId: string, key: string): Promise<void> {
  const namespaceKey = makeNamespaceKey(spaceId, key);
  const db = await openDb();
  if (!db) {
    lsWrite(
      'data',
      lsRead<SpaceDataRecord[]>('data', []).filter((d) => d.namespaceKey !== namespaceKey)
    );
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readwrite');
      tx.objectStore(STORE_DATA).delete(namespaceKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listSpaceData(spaceId: string): Promise<SpaceDataRecord[]> {
  const db = await openDb();
  if (!db) {
    return lsRead<SpaceDataRecord[]>('data', []).filter((d) => d.spaceId === spaceId);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readonly');
      const req = tx.objectStore(STORE_DATA).index('bySpaceId').getAll(spaceId);
      req.onsuccess = () => resolve((req.result as SpaceDataRecord[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearSpaceData(spaceId: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    lsWrite(
      'data',
      lsRead<SpaceDataRecord[]>('data', []).filter((d) => d.spaceId !== spaceId)
    );
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_DATA, 'readwrite');
      const idx = tx.objectStore(STORE_DATA).index('bySpaceId');
      const req = idx.getAllKeys(spaceId);
      req.onsuccess = () => {
        for (const key of req.result || []) {
          tx.objectStore(STORE_DATA).delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function replaceSpaceDataFromCloud(
  spaceId: string,
  items: Array<{ key: string; value: unknown; revision: number; updatedAt: string }>
): Promise<void> {
  await clearSpaceData(spaceId);
  for (const item of items) {
    const record: SpaceDataRecord = {
      namespaceKey: makeNamespaceKey(spaceId, item.key),
      spaceId,
      key: item.key,
      value: item.value,
      revision: Math.max(1, Number(item.revision) || 1),
      updatedAt: item.updatedAt || new Date().toISOString(),
    };
    const db = await openDb();
    if (!db) {
      const all = lsRead<SpaceDataRecord[]>('data', []).filter(
        (d) => d.namespaceKey !== record.namespaceKey
      );
      all.push(record);
      lsWrite('data', all);
      continue;
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_DATA, 'readwrite');
        tx.objectStore(STORE_DATA).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export async function enqueueSpaceSync(
  spaceId: string,
  revision: number,
  action: SpaceSyncQueueItem['action'] = 'upload_bundle'
): Promise<void> {
  const item: SpaceSyncQueueItem = {
    id: `sync_${spaceId}_${action}`,
    spaceId,
    action,
    revision,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  const db = await openDb();
  if (!db) {
    const all = lsRead<SpaceSyncQueueItem[]>('queue', []).filter((q) => q.id !== item.id);
    all.push(item);
    lsWrite('queue', all);
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listSpaceSyncQueue(): Promise<SpaceSyncQueueItem[]> {
  const db = await openDb();
  if (!db) return lsRead<SpaceSyncQueueItem[]>('queue', []);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as SpaceSyncQueueItem[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function removeSpaceSyncQueueItem(id: string): Promise<void> {
  const db = await openDb();
  if (!db) {
    lsWrite(
      'queue',
      lsRead<SpaceSyncQueueItem[]>('queue', []).filter((q) => q.id !== id)
    );
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
