// Background product lookups. Adding a link returns at once; this fills in the details as they
// arrive, so slow shops (30-90s) don't block anyone. The UI polls items whose fetch_status is
// 'pending'.
import * as db from './db.ts';
import { backupLookup, missingFields, primaryLookup, type Product } from './lookup.ts';
import { titleFromUrl } from './scrape.ts';

/** The title an item gets before its details arrive. */
export const placeholderTitle = (url: string) => titleFromUrl(url) ?? new URL(url).hostname;

interface Job {
  itemId: number;
  /** refresh: replace existing values. add: only fill fields still empty or auto-filled. */
  mode: 'add' | 'refresh';
  /** The auto-generated title (from the URL); replaced by a real name when one is found. */
  placeholderTitle?: string;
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
  const url = db.getItem(job.itemId)?.url;
  if (!url) return db.setFetchStatus(job.itemId, null);

  const found = await primaryLookup(url);
  apply(job, found);

  // Missing the name, price or photo? Ask the backup provider for just those.
  const missing = missingFields(found);
  if (missing.length) {
    const backup = await backupLookup(url);
    apply(job, Object.fromEntries(missing.filter(f => backup[f]).map(f => [f, backup[f]])));
  }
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
