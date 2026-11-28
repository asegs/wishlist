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

/** The owner's other lists that have something to roll over, newest first, with their items. */
export function candidates(ownerId: string, targetListId: number) {
  const existing = new Set(db.itemsForList(targetListId).map(itemKey));
  return db.listsForOwner(ownerId)
    .filter(l => l.id !== targetListId)
    .map(l => ({
      id: l.id, title: l.title, created_at: l.created_at,
      items: rollable(l.id, existing).map(i => ({ id: i.id, title: i.title, price: i.price, image_url: i.image_url })),
    }))
    .filter(l => l.items.length > 0);
}

/**
 * Copy the chosen items into the target. Each must be on another of the owner's lists, unreserved,
 * and not already in the target; anything else is skipped. Returns the copies.
 */
export function rollOver(ownerId: string, targetListId: number, itemIds: number[]): db.Item[] {
  const wanted = new Set(itemIds);
  const seen = new Set(db.itemsForList(targetListId).map(itemKey));
  const created: db.Item[] = [];
  for (const list of db.listsForOwner(ownerId)) {
    if (list.id === targetListId) continue;
    for (const item of rollable(list.id, seen)) {
      if (!wanted.has(item.id)) continue;
      seen.add(itemKey(item)); // also skips the same item picked from two old lists
      created.push(db.createItem(targetListId, {
        url: item.url, title: item.title, image_url: item.image_url, price: item.price, notes: item.notes,
      }));
    }
  }
  return created;
}
