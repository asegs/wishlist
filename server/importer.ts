// One-off import of a list from mywishlist.online. Its list pages embed every item as JSON
// (`var wishlist_products = {...}`), with name, price, currency and photo. The shop link is behind
// a redirect page (/x/<shop>/<id>), which we follow to get the real product URL.
//
// Reservations aren't carried over: imported items start unreserved, so family can reserve them
// again here. Whether something was reserved there isn't stored either, to keep lists spoiler-free.
import * as cheerio from 'cheerio';
import * as db from './db.ts';
import { itemKey } from './rollover.ts';
import { formatPrice } from './scrape.ts';

const SITE = 'mywishlist.online';
const UA = 'Mozilla/5.0 (compatible; wishlist-import)';

export class ImportError extends Error {}

export interface ImportedFrom { site: string; listUrl: string; listTitle: string; itemId: number; at: string }

interface SourceItem { id: number; title: string; notes: string | null; price: string | null; imageUrl: string | null; redirect: string | null }

/** The list's URL if it's a mywishlist.online list link, e.g. https://mywishlist.online/w/ikhayc/some-name */
export function parseListUrl(input: string): URL | null {
  try {
    const u = new URL(input.trim());
    const ok = (u.protocol === 'https:' || u.protocol === 'http:')
      && u.hostname.replace(/^www\./, '') === SITE && /^\/w\/[\w-]+(\/[^/]*)?\/?$/.test(u.pathname);
    return ok ? new URL(`https://${SITE}${u.pathname}`) : null;
  } catch { return null; }
}

async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Read the list title and items from a list page. */
export function parseListPage(html: string): { title: string | null; items: SourceItem[] } {
  const $ = cheerio.load(html);
  const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content')?.trim() || null;
  const json = /var wishlist_products\s*=\s*(\{.*?\});\s*$/m.exec(html)?.[1];
  if (!json) return { title, items: [] };
  const products: Record<string, any> = JSON.parse(json);
  const items = Object.values(products).map((p): SourceItem => {
    const amount = typeof p.price === 'string' || typeof p.price === 'number' ? String(p.price).trim() : '';
    return {
      id: Number(p.id),
      title: String(p.title ?? '').trim().slice(0, 300) || 'Untitled',
      notes: typeof p.description === 'string' && p.description.trim() ? p.description.trim().slice(0, 2000) : null,
      price: amount && Number(amount) > 0 ? formatPrice(amount, p.currency || undefined) : null,
      imageUrl: httpUrl(p.image?.url),
      redirect: httpUrl(p.redirect_url),
    };
  });
  return { title, items };
}

/** Where a /x/... redirect page sends you: a meta refresh (or location.href) to the shop. */
async function resolveRedirect(redirect: string): Promise<string | null> {
  const html = await get(redirect);
  const target = /http-equiv="refresh"\s+content="\d+;\s*url=([^"]+)"/i.exec(html)?.[1]
    ?? /location\.href\s*=\s*'([^']+)'/.exec(html)?.[1];
  return target ? cleanShopUrl(cheerio.load(`<p>${target}</p>`)('p').text()) : null;
}

const TRACKING = /^(tag|linkcode|ascsubtag|creative|creativeasin|camp|ref|ref_|utm_\w+)$/i;

/** Unwrap affiliate redirectors (…?url=https%3A%2F%2Fshop…) and drop tracking parameters. */
export function cleanShopUrl(input: string): string | null {
  let u: URL;
  try { u = new URL(input); } catch { return null; }
  for (let i = 0; i < 3; i++) {
    const inner = ['url', 'u', 'murl', 'dest'].map(k => httpUrl(u.searchParams.get(k))).find(Boolean);
    if (!inner) break;
    u = new URL(inner);
  }
  for (const key of [...u.searchParams.keys()]) if (TRACKING.test(key)) u.searchParams.delete(key);
  return httpUrl(u.href);
}

function httpUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
}

/** Run fn over items, a few at a time, so we're polite to the source site. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await fn(next);
  }));
}

/** Fetch a list from mywishlist.online. Throws ImportError with a reason the user can act on. */
export async function fetchSourceList(input: string) {
  const url = parseListUrl(input);
  if (!url) throw new ImportError('badUrl');
  let page;
  try { page = parseListPage(await get(url.href)); } catch { throw new ImportError('failed'); }
  if (!page.items.length) throw new ImportError('empty');

  const links = new Map<number, string | null>();
  await eachLimited(page.items, 4, async item => {
    links.set(item.id, item.redirect ? await resolveRedirect(item.redirect).catch(() => null) : null);
  });
  return { url: url.href, title: page.title, items: page.items.map(i => ({ ...i, url: links.get(i.id) ?? null })) };
}

/**
 * Add the source items to a list, skipping any already there (same name, or same product link).
 * Returns the created items and how many were skipped.
 */
export function addImported(listId: number, source: Awaited<ReturnType<typeof fetchSourceList>>) {
  const existing = db.itemsForList(listId);
  const seen = new Set([...existing.map(itemKey), ...existing.map(i => `title:${i.title.trim().toLowerCase()}`)]);
  const at = new Date().toISOString();
  const added: db.Item[] = [];
  let skipped = 0;
  for (const s of source.items) {
    const keys = [itemKey(s), `title:${s.title.trim().toLowerCase()}`];
    if (keys.some(k => seen.has(k))) { skipped++; continue; }
    keys.forEach(k => seen.add(k));
    const item = db.createItem(listId, { url: s.url, title: s.title, price: s.price, image_url: s.imageUrl, notes: s.notes });
    const importedFrom: ImportedFrom = { site: SITE, listUrl: source.url, listTitle: source.title ?? '', itemId: s.id, at };
    db.setFetchStatusAndInfo(item.id, s.price && s.imageUrl ? 'done' : 'incomplete', { importedFrom });
    added.push(db.getItem(item.id)!);
  }
  return { added, skipped };
}
