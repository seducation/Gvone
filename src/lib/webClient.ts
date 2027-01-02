import { getSafeWebUrl, getWebHostLabel } from './appwriteConfig';

export interface WebPagePreview {
  url: string;
  title: string;
  description: string;
  faviconUrl?: string;
  embeddable: boolean;
  blockReason?: string;
  readerText?: string;
  links?: Array<{ label: string; url: string }>;
  contentType?: string;
}

export async function fetchWebPreview(rawUrl: string): Promise<WebPagePreview> {
  const safeUrl = getSafeWebUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Enter a valid http:// or https:// website URL.');
  }

  const fallback: WebPagePreview = {
    url: safeUrl,
    title: getWebHostLabel(safeUrl),
    description: '',
    embeddable: true,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('/api/web/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: safeUrl }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as
      | (WebPagePreview & { ok?: boolean; error?: string })
      | null;
    if (!res.ok || !data) {
      return fallback;
    }
    return {
      url: data.url && getSafeWebUrl(data.url) ? data.url : safeUrl,
      title: (typeof data.title === 'string' && data.title.trim()) || fallback.title,
      description: typeof data.description === 'string' ? data.description.trim() : '',
      faviconUrl:
        typeof data.faviconUrl === 'string' && /^https?:\/\//i.test(data.faviconUrl)
          ? data.faviconUrl
          : undefined,
      embeddable: typeof data.embeddable === 'boolean' ? data.embeddable : true,
      blockReason: typeof data.blockReason === 'string' ? data.blockReason : undefined,
      readerText: typeof data.readerText === 'string' ? data.readerText : undefined,
      links: Array.isArray(data.links) ? data.links : undefined,
      contentType: typeof data.contentType === 'string' ? data.contentType : undefined,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

export function getFaviconForUrl(url: string): string | null {
  const safe = getSafeWebUrl(url);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(parsed.hostname)}`;
  } catch {
    return null;
  }
}
