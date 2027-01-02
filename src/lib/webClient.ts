import { getSafeWebUrl, getWebHostLabel } from './appwriteConfig';

export interface WebPreviewLink {
  label: string;
  url: string;
}

export interface WebPagePreview {
  ok: boolean;
  url: string;
  title: string;
  description: string;
  faviconUrl?: string;
  embeddable: boolean;
  blockReason?: string;
  readerText?: string;
  links?: WebPreviewLink[];
}

export function getFaviconForUrl(rawUrl: string): string {
  const safe = getSafeWebUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    return `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(parsed.hostname)}`;
  } catch {
    return '';
  }
}

export async function fetchWebPreview(rawUrl: string): Promise<WebPagePreview> {
  const safeUrl = getSafeWebUrl(rawUrl);
  if (!safeUrl) {
    return {
      ok: false,
      url: rawUrl,
      title: 'Invalid URL',
      description: '',
      embeddable: false,
      blockReason: 'Enter a valid http:// or https:// website URL.',
    };
  }

  const hostFallback = getWebHostLabel(safeUrl);
  const faviconFallback = getFaviconForUrl(safeUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch('./api/web/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: safeUrl }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        url: safeUrl,
        title: hostFallback,
        description: '',
        faviconUrl: faviconFallback || undefined,
        embeddable: true,
      };
    }
    const data = (await res.json()) as Partial<WebPagePreview>;
    return {
      ok: Boolean(data.ok),
      url: getSafeWebUrl(data.url || safeUrl) || safeUrl,
      title: (data.title || hostFallback).slice(0, 120),
      description: (data.description || '').slice(0, 320),
      faviconUrl: data.faviconUrl || faviconFallback || undefined,
      embeddable: data.embeddable !== false,
      blockReason: data.blockReason,
      readerText: data.readerText,
      links: Array.isArray(data.links) ? data.links : undefined,
    };
  } catch {
    return {
      ok: false,
      url: safeUrl,
      title: hostFallback,
      description: '',
      faviconUrl: faviconFallback || undefined,
      embeddable: true,
    };
  } finally {
    window.clearTimeout(timer);
  }
}
