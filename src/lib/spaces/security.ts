import {
  SPACE_FILE_NAMES,
  type SpaceCategory,
  type SpaceFileName,
  type SpaceFiles,
  type SpaceManifest,
  type SpacePermission,
  type SpaceValidationResult,
} from './types';

export const ALLOWED_SPACE_PERMISSIONS: ReadonlySet<SpacePermission> = new Set<SpacePermission>([
  'storage',
]);

export const MAX_SINGLE_FILE_BYTES = 160 * 1024;
export const MAX_TOTAL_SPACE_BYTES = 512 * 1024;
export const MAX_DATA_KEY_LENGTH = 128;
export const MAX_DATA_VALUE_BYTES = 256 * 1024;

const VALID_CATEGORIES = new Set<SpaceCategory>([
  'notes',
  'productivity',
  'finance',
  'study',
  'utility',
  'custom',
]);

const DISALLOWED_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /<script[^>]+src\s*=\s*["']?https?:\/\//i,
    message: 'External script tags are blocked inside Spaces for security.',
  },
  {
    pattern: /\b(window\.parent|window\.top|parent\.document|top\.location|window\.opener)\b/i,
    message: 'Generated apps cannot access parent or top-level window objects.',
  },
  {
    pattern: /\b(AndroidBridge|GvoneUpdate|window\.Capacitor|Capacitor\.Plugins)\b/i,
    message: 'Generated apps cannot access native Android or Capacitor bridges.',
  },
  {
    pattern: /\bdocument\.cookie\b/i,
    message: 'Generated apps cannot access cookies.',
  },
  {
    pattern: /\b(sk-[a-zA-Z0-9_-]{20,}|AIza[a-zA-Z0-9_-]{28,})\b/,
    message: 'API keys or secret tokens cannot be embedded in Space source code.',
  },
  {
    pattern: /\b(indexedDB\.open|window\.indexedDB)\b/i,
    message: 'Use window.gvone.storage instead of direct indexedDB access.',
  },
  {
    pattern: /<iframe[\s>]/i,
    message: 'Nested iframes are not allowed inside Spaces.',
  },
  {
    pattern: /<object[\s>]|<embed[\s>]/i,
    message: 'Plugin embed/object tags are not allowed inside Spaces.',
  },
  {
    pattern: /\bhttp-equiv\s*=\s*["']?refresh/i,
    message: 'Meta refresh redirects are blocked inside Spaces.',
  },
  {
    pattern: /\bfetch\s*\(\s*["']https?:\/\//i,
    message: 'Direct external network requests are disabled by default inside Spaces.',
  },
];

const WARNING_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /\b(localStorage|sessionStorage)\b/,
    message: 'App references localStorage/sessionStorage; use window.gvone.storage for isolated cloud-synced persistence.',
  },
  {
    pattern: /\beval\s*\(|new\s+Function\s*\(/,
    message: 'Dynamic code evaluation detected; review the code before sharing.',
  },
];

export function buildSpaceCsp(): string {
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "font-src data:",
    "connect-src 'none'",
    "media-src data: blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

export function sanitizeManifest(raw: unknown, fallbackId: string, fallbackName: string): SpaceManifest {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawPerms = Array.isArray(input.permissions) ? input.permissions : ['storage'];
  const permissions: SpacePermission[] = [];
  for (const perm of rawPerms) {
    if (typeof perm === 'string' && ALLOWED_SPACE_PERMISSIONS.has(perm as SpacePermission)) {
      if (!permissions.includes(perm as SpacePermission)) {
        permissions.push(perm as SpacePermission);
      }
    }
  }
  if (permissions.length === 0) permissions.push('storage');

  const rawCategory = typeof input.category === 'string' ? input.category.trim().toLowerCase() : 'custom';
  const category: SpaceCategory = VALID_CATEGORIES.has(rawCategory as SpaceCategory)
    ? (rawCategory as SpaceCategory)
    : 'custom';

  const rawVersion = typeof input.version === 'string' ? input.version.trim() : '1.0.0';
  const version = /^\d+\.\d+(?:\.\d+)?$/.test(rawVersion) ? rawVersion : '1.0.0';

  const rawId = typeof input.id === 'string' ? input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  const name = (typeof input.name === 'string' ? input.name.trim() : fallbackName).slice(0, 64) || 'Untitled Space';
  const description = typeof input.description === 'string' ? input.description.trim().slice(0, 220) : undefined;

  return {
    id: rawId || fallbackId,
    name,
    version,
    entry: 'index.html',
    permissions,
    storage: { type: 'indexeddb' },
    runtime: 'gvone-spaces',
    category,
    ...(description ? { description } : {}),
  };
}

export function validateSpaceFiles(
  files: SpaceFiles,
  fallbackId = 'space_local',
  fallbackName = 'Untitled Space'
): SpaceValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalBytes = 0;

  for (const fileName of SPACE_FILE_NAMES) {
    const content = files[fileName];
    if (typeof content !== 'string') {
      errors.push(`Missing required file: ${fileName}`);
      continue;
    }
    const byteLen = new Blob([content]).size;
    if (byteLen > MAX_SINGLE_FILE_BYTES) {
      errors.push(`${fileName} exceeds the ${Math.round(MAX_SINGLE_FILE_BYTES / 1024)} KB size limit.`);
    }
    totalBytes += byteLen;
  }

  if (totalBytes > MAX_TOTAL_SPACE_BYTES) {
    errors.push(`Total Space size exceeds ${Math.round(MAX_TOTAL_SPACE_BYTES / 1024)} KB.`);
  }

  let sanitizedManifest: SpaceManifest | undefined;
  try {
    const parsedManifest = JSON.parse(files['manifest.json']);
    if (parsedManifest?.entry && parsedManifest.entry !== 'index.html') {
      warnings.push('Manifest entry was normalized to index.html.');
    }
    if (Array.isArray(parsedManifest?.permissions)) {
      const denied = parsedManifest.permissions.filter(
        (p: unknown) => typeof p !== 'string' || !ALLOWED_SPACE_PERMISSIONS.has(p as SpacePermission)
      );
      if (denied.length > 0) {
        warnings.push(`Blocked unsupported permissions: ${denied.join(', ')}.`);
      }
    }
    sanitizedManifest = sanitizeManifest(parsedManifest, fallbackId, fallbackName);
  } catch {
    errors.push('manifest.json is not valid JSON.');
  }

  try {
    JSON.parse(files['data-schema.json']);
  } catch {
    errors.push('data-schema.json is not valid JSON.');
  }

  try {
    JSON.parse(files['metadata.json']);
  } catch {
    errors.push('metadata.json is not valid JSON.');
  }

  if (!files['index.html'].trim()) {
    errors.push('index.html cannot be empty.');
  }

  const combinedSource = `${files['index.html']}\n${files['style.css']}\n${files['app.js']}`;
  for (const rule of DISALLOWED_PATTERNS) {
    if (rule.pattern.test(combinedSource)) {
      errors.push(rule.message);
    }
  }
  for (const rule of WARNING_PATTERNS) {
    if (rule.pattern.test(combinedSource)) {
      warnings.push(rule.message);
    }
  }

  // Strip external stylesheet links silently via warning check
  if (/<link[^>]+href\s*=\s*["']?https?:\/\//i.test(files['index.html'])) {
    warnings.push('External stylesheet links are blocked by the Space security policy.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    sanitizedManifest,
  };
}

export function bumpPatchVersion(version: string): string {
  const parts = version.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return `${parts[0]}.${parts[1] + 1}.0`;
  }
  return '1.0.1';
}

export function isValidBridgeKey(key: unknown): key is string {
  return (
    typeof key === 'string' &&
    key.length > 0 &&
    key.length <= MAX_DATA_KEY_LENGTH &&
    /^[a-zA-Z0-9_.:/-]+$/.test(key)
  );
}

export function isAllowedSpacePatchFile(name: string): name is SpaceFileName {
  return (SPACE_FILE_NAMES as string[]).includes(name);
}
