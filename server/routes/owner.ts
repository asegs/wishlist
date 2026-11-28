// API for managing lists. Owners never see reservations, except on lists they've chosen to
// "reveal and complete", which is permanent.
//
// Two ways in:
//   - logged in as the list's owner: everything
//   - an "owner" share link code in the X-Edit-Code header: add/edit/remove items on that one
//     list only. Renaming/deleting the list and managing links always need a login.
import { Router, type Request, type Response } from 'express';
import * as db from '../db.ts';
import { lookupInBackground, placeholderTitle } from '../jobs.ts';
import { apiAuth, currentUser, field, notFound, urlField } from './util.ts';
import { t } from '../copy.ts';
import * as notify from '../notify.ts';
import * as rollover from '../rollover.ts';
import { addImported, fetchSourceList, findSource, ImportError } from '../importer.ts';

export const ownerRoutes = Router();

/** The list, if the logged-in user owns it. */
function ownList(id: unknown, res: Response) {
  const list = db.getList(Number(id));
  return list && list.owner_id === currentUser(res)?.id ? list : undefined;
}

/** The list, if the user owns it or sent a valid owner-link code for this exact list. */
function editableList(id: unknown, req: Request, res: Response) {
  const list = db.getList(Number(id));
  if (!list) return undefined;
  if (list.owner_id === currentUser(res)?.id) return list;
  const link = db.getLinkByCode(String(req.get('X-Edit-Code') ?? ''));
  return link?.kind === 'owner' && link.list_id === list.id ? list : undefined;
}
function editableItem(id: string, req: Request, res: Response) {
  const item = db.getItem(Number(id));
  return item && editableList(item.list_id, req, res) ? item : undefined;
}

ownerRoutes.get('/lists', apiAuth, (_req, res) => {
  res.json(db.listsForOwner(currentUser(res)!.id));
});

ownerRoutes.post('/lists', apiAuth, (req, res) => {
  const title = field(req, 'title', 120);
  if (!title) return res.status(400).json({ error: t('errors.listNeedsName') });
  res.status(201).json(db.createList(currentUser(res)!.id, title, field(req, 'description', 500)));
});

ownerRoutes.get('/lists/:id', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  res.json({ list, items: db.itemsForList(list.id), links: db.listLinks(list.id), reservations: revealedReservations(list) });
});

/** Who reserved what, but only once the owner has revealed the list. Never emails or tokens. */
export function revealedReservations(list: db.List) {
  return list.revealed_at ? db.reservationsForList(list.id).map(r => ({ item_id: r.item_id, name: r.name })) : null;
}

/** Reveal and complete: permanently shows the owner who reserved what. Login only. */
ownerRoutes.post('/lists/:id/reveal', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  db.revealList(list.id);
  const updated = db.getList(list.id)!;
  res.json({ list: updated, reservations: revealedReservations(updated) });
});

ownerRoutes.patch('/lists/:id', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  db.updateList(list.id, field(req, 'title', 120) ?? list.title, field(req, 'description', 500));
  res.json(db.getList(list.id));
});

ownerRoutes.delete('/lists/:id', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  // Tell anyone with a reservation (and an email) before the rows disappear. The owner is
  // never told whether anything was reserved.
  const titles = new Map(db.itemsForList(list.id).map(i => [i.id, i.title]));
  for (const r of db.reservationsForList(list.id)) void notify.listDeleted(r, titles.get(r.item_id) ?? '', list);
  db.deleteList(list.id);
  res.status(204).end();
});

// ---- roll over: copy unreserved items from the owner's other lists ----

ownerRoutes.get('/lists/:id/rollover', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  res.json(rollover.candidates(currentUser(res)!.id, list.id));
});

ownerRoutes.post('/lists/:id/rollover', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  const ids = Array.isArray(req.body?.items) ? req.body.items.map(Number).filter(Number.isInteger) : [];
  res.status(201).json(rollover.rollOver(currentUser(res)!.id, list.id, ids));
});

// ---- import: a one-off copy of a list from another wishlist site ----

/** Whether a link is from a site we can import from, so the form can say so as you type. */
ownerRoutes.post('/import/check', apiAuth, (req, res) => {
  res.json({ supported: !!findSource(String(req.body?.url ?? '')) });
});

/** Body: { url, listId? }. Adds to listId if given (skipping items already there), else makes a
 *  new list named after the source. */
ownerRoutes.post('/import', apiAuth, async (req, res) => {
  const owner = currentUser(res)!;
  const target = req.body?.listId != null ? ownList(req.body.listId, res) : undefined;
  if (req.body?.listId != null && !target) return notFound(res);
  let source;
  try { source = await fetchSourceList(String(req.body?.url ?? '')); } catch (err) {
    const reason = err instanceof ImportError ? err.reason : 'failed';
    if (!(err instanceof ImportError)) console.error('[import]', err);
    return res.status(400).json({ error: t(`import.errors.${reason}`), reason });
  }
  const list = target ?? db.createList(owner.id, (source.title ?? t('import.untitled')).slice(0, 120), null);
  const { added, skipped } = addImported(list.id, source);
  res.status(201).json({ list, added, skipped });
});

// ---- share links: each list has exactly one of each kind, made with the list ----

/** Swap in a new code for one of the list's links, e.g. if the private link was shared by mistake. */
ownerRoutes.post('/lists/:id/links/:kind/reset', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  const kind = req.params.kind;
  if (kind !== 'family' && kind !== 'owner') return res.status(400).json({ error: t('errors.badLinkKind') });
  res.json(db.resetLink(list.id, kind));
});

// ---- items ----

ownerRoutes.post('/lists/:id/items', (req, res) => {
  const list = editableList(req.params.id, req, res);
  if (!list) return notFound(res);
  const url = urlField(req, 'url');
  const title = field(req, 'title', 300);
  if (!url && !title) return res.status(400).json({ error: t('errors.itemNeedsLinkOrName') });

  // Save straight away with what we know; the details are looked up in the background.
  const autoTitle = url ? placeholderTitle(url) : undefined;
  const item = db.createItem(list.id, {
    url,
    title: title ?? autoTitle ?? 'Untitled',
    price: field(req, 'price', 50),
    image_url: urlField(req, 'image_url'),
    notes: field(req, 'notes'),
  });
  if (url) lookupInBackground({ itemId: item.id, mode: 'add', placeholderTitle: title ? undefined : autoTitle });
  res.status(201).json(db.getItem(item.id));
});

ownerRoutes.get('/items/:id', (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  res.json(item);
});

ownerRoutes.patch('/items/:id', (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  db.updateItem(item.id, {
    url: urlField(req, 'url'),
    title: field(req, 'title', 300) ?? item.title,
    price: field(req, 'price', 50),
    image_url: urlField(req, 'image_url'),
    notes: field(req, 'notes'),
  });
  res.json(db.getItem(item.id));
});

ownerRoutes.post('/items/:id/refresh', (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  if (item.url) lookupInBackground({ itemId: item.id, mode: 'refresh' });
  res.json(db.getItem(item.id));
});

ownerRoutes.delete('/items/:id', (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  const reservation = db.reservationForItem(item.id);
  if (reservation) void notify.itemRemoved(reservation, item, db.getList(item.list_id)!);
  db.deleteItem(item.id);
  res.status(204).end();
});
