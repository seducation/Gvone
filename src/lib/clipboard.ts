interface CapacitorClipboardPlugin {
  read?: () => Promise<{ value?: string; type?: string }>;
}

interface CapacitorClipboardGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: {
    Clipboard?: CapacitorClipboardPlugin;
  };
}

export function normalizeFeedUrl(raw: string): string {
  const cleaned = raw.trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^feed:\/\//i.test(cleaned)) {
    return `https://${cleaned.slice(7)}`;
  }
  if (/^https?:\/\//i.test(cleaned)) return cleaned;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?|:)/i.test(cleaned)) {
    return `https://${cleaned}`;
  }
  return cleaned;
}

export function cleanApiKey(raw: string): string {
  return raw
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

/**
 * Reads plain text from the clipboard using Capacitor's native Clipboard plugin
 * inside the Android APK first (since WebView blocks navigator.clipboard), then
 * falling back to the standard Web Clipboard API.
 */
export async function readClipboardText(): Promise<string | null> {
  if (typeof window !== 'undefined') {
    const cap = (window as unknown as { Capacitor?: CapacitorClipboardGlobal }).Capacitor;
    if (cap?.isNativePlatform?.() && typeof cap.Plugins?.Clipboard?.read === 'function') {
      try {
        const res = await cap.Plugins.Clipboard.read();
        if (typeof res?.value === 'string') {
          return res.value;
        }
      } catch {
        // Fall through to navigator.clipboard
      }
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function') {
    try {
      const text = await navigator.clipboard.readText();
      return typeof text === 'string' ? text : null;
    } catch {
      return null;
    }
  }

  return null;
}
