// Background product lookups. Adding a link returns at once; this fills in the details as they
// arrive, so slow shops (30-90s) don't block anyone. The UI polls items whose fetch_status is
// 'pending'.
import * as db from './db.ts';
import { CORE_FIELDS, directLookup, lookupWith, missingFields, planLookup, type Product, type Step } from './lookup.ts';
import { titleFromUrl } from './scrape.ts';
import { expandShortLink, isShortLink } from './shortlinks.ts';
import type { ImportedFrom } from './importer.ts';

/** The title an item gets before its details arrive. */
export const placeholderTitle = (url: string) => titleFromUrl(url) ?? new URL(url).hostname;

interface Job {
  itemId: number;
  /** refresh: replace existing values. add: only fill fields still empty or auto-filled. */
  mode: 'add' | 'refresh';
  /** The auto-generated title (from the URL); replaced by a real name when one is found. */
  placeholderTitle?: string;
}

/** Stored on the item as fetch_info, shown in the editor's "lookup details" popup. */
export interface FetchInfo {
  mode: Job['mode'];
  startedAt: string;
  finishedAt?: string;
  totalMs?: number;
  /** In the order they answered. */
  steps: Step[];
  /** The providers that were raced, and the providers.json site rule that picked them. */
  plan?: { providers: string[]; rule?: string };
  /** An Amazon short link that was swapped for the link it points to (url), before the lookup. */
  expanded?: { from: string; to?: string; error?: string };
  /** Providers the rule lists that have no API key. */
  unconfigured?: string[];
  /** Older lookups (backup after primary): fields the backup filled in. */
  backupFilled?: string[];
  /** Older lookups: why the backup didn't run. */
  backupSkipped?: string;
  /** Set when the item was rolled over from another list; kept through later refreshes. */
  copiedFrom?: CopiedFrom;
  /** Set when the item was imported from another wishlist site; kept through later refreshes. */
  importedFrom?: ImportedFrom;
}
export interface CopiedFrom { listId: number; listTitle: string; itemId: number; at: string }

/** The item's current lookup record, if it has a readable one. */
export function readFetchInfo(item: Pick<db.Item, 'fetch_info'>): Partial<FetchInfo> | null {
  if (!item.fetch_info) return null;
  try { return JSON.parse(item.fetch_info); } catch { return null; }
}

const running = new Set<number>();

export function lookupInBackground(job: Job) {
  if (running.has(job.itemId)) return;
  running.add(job.itemId);
  db.setFetchStatus(job.itemId, 'pending');
  run(job)
    .catch(err => console.error(`[jobs] item ${job.itemId}:`, err))
    .finally(() => running.delete(job.itemId));
}

async function run(job: Job) {
  let url = db.getItem(job.itemId)?.url;
  if (!url) return db.setFetchStatus(job.itemId, null);

  const started = Date.now();
  const previous = readFetchInfo(db.getItem(job.itemId) ?? { fetch_info: null });
  const info: FetchInfo = { mode: job.mode, startedAt: new Date(started).toISOString(), steps: [] };
  // A refresh doesn't erase where the item came from.
  if (previous?.copiedFrom) info.copiedFrom = previous.copiedFrom;
  if (previous?.importedFrom) info.importedFrom = previous.importedFrom;
  const save = () => db.setFetchInfo(job.itemId, info);

  // a.co/amzn.to: store and look up the real Amazon link. If that fails, look up the short one.
  if (isShortLink(url)) {
    try {
      const to = await expandShortLink(url);
      info.expanded = to ? { from: url, to } : { from: url, error: 'no redirect' };
      if (to) { db.setItemUrl(job.itemId, to); url = to; }
    } catch (err) {
      info.expanded = { from: url, error: err instanceof Error ? err.message : String(err) };
    }
  }

  const plan = planLookup(url);
  info.plan = { providers: plan.providers, rule: plan.rule };
  if (plan.unconfigured.length) info.unconfigured = plan.unconfigured;

  if (!plan.providers.length) {
    const direct = await directLookup(url);
    info.steps.push(direct.step);
    apply(job, direct.product);
  } else {
    // Race them: each answer fills what's still missing, in the order they arrive. Once
    // everything is found, the others are stopped.
    const stop = new AbortController();
    let found: Product = {};
    await Promise.all(plan.providers.map(provider => lookupWith(provider, url, stop.signal).then(({ product, step }) => {
      const used = CORE_FIELDS.filter(f => !found[f] && product[f]);
      if (!step.stopped) step.used = used;
      const extra: Product = Object.fromEntries(used.map(f => [f, product[f]]));
      found = { ...found, ...extra };
      info.steps.push(step);
      apply(job, extra);
      save();
      if (!missingFields(found).length) stop.abort();
    })));
  }
  info.finishedAt = new Date().toISOString();
  info.totalMs = Date.now() - started;
  save();
  finish(job.itemId);
}

/** Write found values onto the item without clobbering anything the user typed. */
function apply(job: Job, found: Product) {
  const item = db.getItem(job.itemId);
  if (!item) return; // deleted while we were looking
  const replace = job.mode === 'refresh';
  db.updateItem(item.id, {
    ...item,
    title: found.title && (replace || item.title === job.placeholderTitle) ? found.title : item.title,
    price: found.price && (replace || !item.price) ? found.price : item.price,
    image_url: found.imageUrl && (replace || !item.image_url) ? found.imageUrl : item.image_url,
  });
}

function finish(itemId: number) {
  const item = db.getItem(itemId);
  if (!item) return;
  db.setFetchStatus(itemId, item.price && item.image_url ? 'done' : 'incomplete');
}

/** After a restart, pick up lookups that were interrupted. */
export function resumePendingLookups() {
  for (const item of db.pendingItems()) {
    lookupInBackground({ itemId: item.id, mode: 'add', placeholderTitle: item.url ? placeholderTitle(item.url) : undefined });
  }
}
