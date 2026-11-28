// "Roll over": copy the unreserved items from an owner's other lists into one list.
// Seeing what's left over hints at what was reserved, so the UI warns before calling this.
import * as db from './db.ts';

/** Two items are "the same" if they link to the same page (ignoring tracking parameters and
 *  #fragments), or, without links, have the same name. */
export function itemKey(item: Pick<db.Item, 'url' | 'title'>): string {
  if (item.url) {
    try {
      const u = new URL(item.url);
      return `url:${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase();
    } catch { /* fall through to the title */ }
  }
  return `title:${item.title.trim().toLowerCase()}`;
}

/** Unreserved items in `sourceListId` that aren't already in the target. */
function rollable(sourceListId: number, existing: Set<string>) {
  const reserved = new Set(db.reservationsForList(sourceListId).map(r => r.item_id));
  return db.itemsForList(sourceListId).filter(i => !reserved.has(i.id) && !existing.has(itemKey(i)));
}

/** The owner's other lists that have something to roll over, newest first, with counts. */
export function candidates(ownerId: string, targetListId: number) {
  const existing = new Set(db.itemsForList(targetListId).map(itemKey));
  return db.listsForOwner(ownerId)
    .filter(l => l.id !== targetListId)
    .map(l => ({ id: l.id, title: l.title, created_at: l.created_at, count: rollable(l.id, existing).length }))
    .filter(l => l.count > 0);
}

/** Copy unreserved, not-yet-present items from the given lists into the target. Returns the copies. */
export function rollOver(ownerId: string, targetListId: number, sourceListIds: number[]): db.Item[] {
  const owned = new Set(db.listsForOwner(ownerId).map(l => l.id));
  const seen = new Set(db.itemsForList(targetListId).map(itemKey));
  const created: db.Item[] = [];
  for (const sourceId of sourceListIds) {
    if (sourceId === targetListId || !owned.has(sourceId)) continue;
    for (const item of rollable(sourceId, seen)) {
      seen.add(itemKey(item)); // also skips the same item appearing in two old lists
      created.push(db.createItem(targetListId, {
        url: item.url, title: item.title, image_url: item.image_url, price: item.price, notes: item.notes,
      }));
    }
  }
  return created;
}
