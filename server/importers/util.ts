// Shared pieces for list importers (see ../importer.ts for how they're used).

/** One item read from another site's list. */
export interface SourceItem {
  /** The item's id on the source site (kept in the lookup details). */
  id: string | number;
  title: string;
  notes: string | null;
  price: string | null;
  imageUrl: string | null;
  url: string | null;
}

/** A third-party wishlist site we can import from. */
export interface ImportSource {
  /** Shown in an imported item's lookup details. */
  name: string;
  /** The list's canonical URL if this source handles the link, else null. */
  match(url: URL): URL | null;
  /** Read the list. Throws if the page can't be fetched or read. */
  fetchList(url: URL): Promise<{ title: string | null; items: SourceItem[] }>;
}

const UA = 'Mozilla/5.0 (compatible; wishlist-import)';

export async function get(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export function httpUrl(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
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

/** Run fn over items, a few at a time, so we're polite to the source site. */
export async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) await fn(next);
  }));
}
