// API for managing lists. Nothing in this file reads reservations: owners never see them.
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
  res.json({ list, items: db.itemsForList(list.id), links: db.linksForList(list.id) });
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

// ---- share links: only created when the owner explicitly asks ----

ownerRoutes.post('/lists/:id/links', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  const kind = req.body?.kind;
  if (kind !== 'family' && kind !== 'owner') return res.status(400).json({ error: t('errors.badLinkKind') });
  res.status(201).json(db.createLink(list.id, kind));
});

ownerRoutes.delete('/links/:id', apiAuth, (req, res) => {
  const link = db.getLink(Number(req.params.id));
  if (!link || !ownList(link.list_id, res)) return notFound(res);
  db.deleteLink(link.id);
  res.status(204).end();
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
