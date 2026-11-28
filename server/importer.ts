// One-off import of a wishlist from another site, into a new or existing list. The site isn't
// named in the UI: you paste a link, and it either matches one of SOURCES or is "unsupported".
// To support another site, add an ImportSource (see importers/mywishlist.ts) to SOURCES.
//
// Reservations aren't carried over: imported items start unreserved, so family can reserve them
// again here. Whether something was reserved there isn't stored either, to keep lists spoiler-free.
import * as db from './db.ts';
import { itemKey } from './rollover.ts';
import type { ImportSource } from './importers/util.ts';
import { mywishlist } from './importers/mywishlist.ts';

const SOURCES: ImportSource[] = [mywishlist];

/** Why an import failed, as a copy key under import.errors. */
export class ImportError extends Error {
  reason: 'unsupported' | 'failed' | 'empty';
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

/**
 * Add the source items to a list, skipping any already there (same name, or same product link).
 * Returns the created items and how many were skipped.
 */
export function addImported(listId: number, source: Awaited<ReturnType<typeof fetchSourceList>>) {
  const existing = db.itemsForList(listId);
  const titleKey = (title: string) => `title:${title.trim().toLowerCase()}`;
  const seen = new Set([...existing.map(itemKey), ...existing.map(i => titleKey(i.title))]);
  const at = new Date().toISOString();
  const added: db.Item[] = [];
  let skipped = 0;
  for (const s of source.items) {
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
