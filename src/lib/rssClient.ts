import { canUseNativeHttp, nativeHttpRequest } from './capacitorHttp';
import { isCapacitorNative } from './notifications';

export interface FetchedRssItem {
  guid: string;
  title: string;
  link: string;
  summary: string;
  imageUrl?: string;
  pubDate?: string;
}

export interface FetchedRssFeed {
  feedTitle: string;
  feedUrl: string;
  items: FetchedRssItem[];
}

function decodeEntitiesAndStripHtml(raw: string): string {
  const cleaned = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(cleaned, 'text/html');
      return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
    } catch {
      // Fallback below
    }
  }
  return cleaned
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function getChildText(parent: Element, localNames: string[]): string {
  for (const wanted of localNames) {
    const lowerWanted = wanted.toLowerCase();
    for (let i = 0; i < parent.children.length; i++) {
      const child = parent.children[i];
      const tag = (child.localName || child.tagName || '').toLowerCase();
      const fullTag = (child.tagName || '').toLowerCase();
      if (tag === lowerWanted || fullTag === lowerWanted) {
        return (child.textContent || '').trim();
      }
    }
  }
  return '';
}

function extractImageFromElement(entry: Element, rawHtml: string): string | undefined {
  const candidates = entry.getElementsByTagName('*');
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'media:content' || tag === 'media:thumbnail') {
      const url = el.getAttribute('url') || '';
      if (/^https?:\/\//i.test(url)) return url;
    }
    if (tag === 'enclosure') {
      const type = (el.getAttribute('type') || '').toLowerCase();
      const url = el.getAttribute('url') || '';
      if (type.startsWith('image/') && /^https?:\/\//i.test(url)) return url;
    }
  }
  const match = rawHtml.match(/<img[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i);
  return match?.[1];
}

function parseRssXmlClient(xml: string, fallbackUrl: string): FetchedRssFeed {
  if (!/<(?:rss|feed|rdf:RDF|channel)[\s>]/i.test(xml)) {
    throw new Error('That URL does not look like a valid RSS or Atom feed.');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    // Fallback regex parsing for slightly malformed real-world feeds
    const titleMatch = xml.split(/<(?:item|entry)[\s>]/i)[0]?.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const feedTitle = titleMatch ? decodeEntitiesAndStripHtml(titleMatch[1]).slice(0, 100) : fallbackUrl;
    const blocks = xml.match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) || [];
    const items: FetchedRssItem[] = [];
    for (const block of blocks.slice(0, 20)) {
      const t = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
      const l =
        block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ||
        block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ||
        '';
      const d =
        block.match(/<(?:description|summary|content:encoded|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content:encoded|content)>/i)?.[1] ||
        '';
      const g =
        block.match(/<(?:guid|id)[^>]*>([\s\S]*?)<\/(?:guid|id)>/i)?.[1] || l || t;
      const p =
        block.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i)?.[1] ||
        undefined;
      const title = decodeEntitiesAndStripHtml(t);
      const summary = decodeEntitiesAndStripHtml(d).slice(0, 280);
      const link = decodeEntitiesAndStripHtml(l).trim();
      const img = d.match(/<img[^>]*\bsrc=["'](https?:\/\/[^"']+)["']/i)?.[1];
      if (!title && !summary) continue;
      items.push({
        guid: decodeEntitiesAndStripHtml(g).slice(0, 240) || link || title,
        title: (title || 'Untitled article').slice(0, 220),
        link: /^https?:\/\//i.test(link) ? link : fallbackUrl,
        summary,
        imageUrl: img,
        pubDate: p ? decodeEntitiesAndStripHtml(p) : undefined,
      });
    }
    return { feedTitle: feedTitle || fallbackUrl, feedUrl: fallbackUrl, items };
  }

  const rootTag = (doc.documentElement?.localName || doc.documentElement?.tagName || '').toLowerCase();
  const isAtom = rootTag === 'feed';
  const channelOrFeed = isAtom
    ? doc.documentElement
    : doc.getElementsByTagName('channel')[0] || doc.documentElement;
  const rawFeedTitle = channelOrFeed ? getChildText(channelOrFeed, ['title']) : '';
  const feedTitle = (decodeEntitiesAndStripHtml(rawFeedTitle) || fallbackUrl).slice(0, 100);

  const items: FetchedRssItem[] = [];
  const entries = isAtom
    ? Array.from(doc.getElementsByTagName('entry'))
    : Array.from(doc.getElementsByTagName('item'));

  for (const entry of entries.slice(0, 20)) {
    const title = decodeEntitiesAndStripHtml(getChildText(entry, ['title']));
    let link = '';
    if (isAtom) {
      const links = Array.from(entry.getElementsByTagName('link'));
      const alt = links.find((l) => (l.getAttribute('rel') || 'alternate').toLowerCase() === 'alternate');
      link = (alt?.getAttribute('href') || links[0]?.getAttribute('href') || '').trim();
    } else {
      link = getChildText(entry, ['link']).trim();
    }
    const rawBody = getChildText(entry, isAtom ? ['summary', 'content'] : ['description', 'content:encoded', 'encoded']);
    const summary = decodeEntitiesAndStripHtml(rawBody).slice(0, 280);
    const pubDate =
      decodeEntitiesAndStripHtml(getChildText(entry, isAtom ? ['published', 'updated'] : ['pubDate', 'dc:date', 'date'])) ||
      undefined;
    const guid =
      decodeEntitiesAndStripHtml(getChildText(entry, isAtom ? ['id'] : ['guid'])) || link || title;
    const imageUrl = extractImageFromElement(entry, rawBody);
    if (!title && !summary) continue;
    items.push({
      guid: guid.slice(0, 240),
      title: (title || 'Untitled article').slice(0, 220),
      link: /^https?:\/\//i.test(link) ? link : fallbackUrl,
      summary,
      imageUrl,
      pubDate,
    });
  }

  return { feedTitle, feedUrl: fallbackUrl, items };
}

export async function fetchRssFeed(rawUrl: string): Promise<FetchedRssFeed> {
  const url = rawUrl.trim();
  if (!/^https?:\/\/.+/i.test(url)) {
    throw new Error('Enter a valid http:// or https:// RSS feed URL.');
  }

  // Inside the Android APK there is no local /api/rss/fetch server — fetch natively via CapacitorHttp (no CORS)
  if (isCapacitorNative()) {
    if (!canUseNativeHttp()) {
      throw new Error('Native HTTP is unavailable in this APK build.');
    }
    let response;
    try {
      response = await nativeHttpRequest({
        url,
        method: 'GET',
        responseType: 'text',
        connectTimeout: 15000,
        readTimeout: 15000,
        headers: {
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
          'User-Agent': 'GvoneRSSBot/1.0',
        },
      });
    } catch {
      throw new Error('Could not reach that RSS feed URL. Check your connection.');
    }
    if (!response.ok) {
      throw new Error(
        response.status > 0
          ? `RSS server returned HTTP ${response.status}.`
          : 'Could not reach that RSS feed URL.'
      );
    }
    const xml = response.text.slice(0, 2 * 1024 * 1024);
    return parseRssXmlClient(xml, url);
  }

  const res = await fetch('./api/rss/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Could not fetch RSS feed (HTTP ${res.status}).`
    );
  }
  if (!data || !Array.isArray(data.items)) {
    throw new Error('RSS backend returned an unexpected response.');
  }

  return {
    feedTitle: String(data.feedTitle || 'RSS Feed'),
    feedUrl: String(data.feedUrl || url),
    items: data.items,
  };
}
