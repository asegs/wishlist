// One-off import of a wishlist from another site, into a new or existing list. The site isn't
// named in the UI: you paste a link, and it either matches one of SOURCES or is "unsupported".
// To support another site, add an ImportSource (see importers/mywishlist.ts) to SOURCES.
//
// Reservations aren't carried over: imported items start unreserved, so family can reserve them
// again here. Whether something was reserved there isn't stored either, to keep lists spoiler-free.
import * as db from './db.ts';
import { token } from './db.ts';
import { itemKey } from './rollover.ts';
import type { ImportSource } from './importers/util.ts';
import { mywishlist } from './importers/mywishlist.ts';

const SOURCES: ImportSource[] = [mywishlist];

/** Why an import failed, as a copy key under import.errors. */
export class ImportError extends Error {
  reason: 'unsupported' | 'failed' | 'empty' | 'expired';
  constructor(reason: ImportError['reason']) { super(reason); this.reason = reason; }
}

export interface ImportedFrom { site: string; listUrl: string; listTitle: string; itemId: string | number; at: string }

/** The source that handles this link, and the list's canonical URL, or null if none does. */
export function findSource(input: string): { source: ImportSource; url: URL } | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  for (const source of SOURCES) {
    const url = source.match(u);
    if (url) return { source, url };
  }
  return null;
}

/** Fetch a list from a supported site. Throws ImportError with a reason the user can act on. */
export async function fetchSourceList(input: string) {
  const found = findSource(input);
  if (!found) throw new ImportError('unsupported');
  let page;
  try { page = await found.source.fetchList(found.url); } catch (err) {
    console.error(`[import] ${found.url.href}:`, err);
    throw new ImportError('failed');
  }
  if (!page.items.length) throw new ImportError('empty');
  return { site: found.source.name, url: found.url.href, ...page };
}

type Source = Awaited<ReturnType<typeof fetchSourceList>>;

const titleKey = (title: string) => `title:${title.trim().toLowerCase()}`;
/** What's already on a list, to skip duplicates: same product link, or same name. */
function existingKeys(listId: number | null): Set<string> {
  const items = listId == null ? [] : db.itemsForList(listId);
  return new Set([...items.map(itemKey), ...items.map(i => titleKey(i.title))]);
}

// ---- previews: fetch once, let the user tick items, then import from what we fetched ----

interface Preview { ownerId: string; listId: number | null; source: Source; expires: number }
const previews = new Map<string, Preview>();
const PREVIEW_TTL = 30 * 60_000;

/**
 * Fetch a list and keep it for a while, returning a token and the items that aren't already on
 * the target list (null: a new list). The import then uses the token, without fetching again.
 */
export async function preview(ownerId: string, listId: number | null, input: string) {
  const source = await fetchSourceList(input);
  const now = Date.now();
  for (const [key, p] of previews) if (p.expires < now) previews.delete(key);
  const id = token();
  previews.set(id, { ownerId, listId, source, expires: now + PREVIEW_TTL });

  const seen = existingKeys(listId);
  const items = source.items.filter(s => {
    const keys = [itemKey(s), titleKey(s.title)];
    if (keys.some(k => seen.has(k))) return false;
    keys.forEach(k => seen.add(k)); // also hides repeats within the source list
    return true;
  });
  return {
    token: id,
    title: source.title,
    skipped: source.items.length - items.length,
    items: items.map(s => ({ id: String(s.id), title: s.title, price: s.price, image_url: s.imageUrl })),
  };
}

/** The preview behind a token, if it's this owner's and hasn't expired. */
export function takePreview(ownerId: string, id: string): Preview {
  const p = previews.get(id);
  if (!p || p.ownerId !== ownerId || p.expires < Date.now()) throw new ImportError('expired');
  previews.delete(id);
  return p;
}

/**
 * Add the chosen source items (by source id) to a list, skipping any already there.
 * Returns the created items and how many were skipped.
 */
export function addImported(listId: number, source: Source, itemIds: string[]) {
  const wanted = new Set(itemIds);
  const seen = existingKeys(listId);
  const at = new Date().toISOString();
  const added: db.Item[] = [];
  let skipped = 0;
  for (const s of source.items.filter(i => wanted.has(String(i.id)))) {
    const keys = [itemKey(s), titleKey(s.title)];
    if (keys.some(k => seen.has(k))) { skipped++; continue; }
    keys.forEach(k => seen.add(k));
    const item = db.createItem(listId, { url: s.url, title: s.title, price: s.price, image_url: s.imageUrl, notes: s.notes });
    const importedFrom: ImportedFrom = { site: source.site, listUrl: source.url, listTitle: source.title ?? '', itemId: s.id, at };
    db.setFetchStatusAndInfo(item.id, s.price && s.imageUrl ? 'done' : 'incomplete', { importedFrom });
    added.push(db.getItem(item.id)!);
  }
  return { added, skipped };
}
