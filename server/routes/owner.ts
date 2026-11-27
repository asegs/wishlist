// API for managing lists. Nothing in this file reads reservations: owners never see them.
//
// Two ways in:
//   - logged in as the list's owner: everything
//   - an "owner" share link code in the X-Edit-Code header: add/edit/remove items on that one
//     list only. Renaming/deleting the list and managing links always need a login.
import { Router, type Request, type Response } from 'express';
import * as db from '../db.ts';
import { scrape, type Scraped } from '../scrape.ts';
import { apiAuth, currentUser, field, notFound, urlField } from './util.ts';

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
  if (!title) return res.status(400).json({ error: 'Give the list a name' });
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
  db.deleteList(list.id);
  res.status(204).end();
});

// ---- share links: only created when the owner explicitly asks ----

ownerRoutes.post('/lists/:id/links', apiAuth, (req, res) => {
  const list = ownList(req.params.id, res);
  if (!list) return notFound(res);
  const kind = req.body?.kind;
  if (kind !== 'family' && kind !== 'owner') return res.status(400).json({ error: 'kind must be family or owner' });
  res.status(201).json(db.createLink(list.id, kind));
});

ownerRoutes.delete('/links/:id', apiAuth, (req, res) => {
  const link = db.getLink(Number(req.params.id));
  if (!link || !ownList(link.list_id, res)) return notFound(res);
  db.deleteLink(link.id);
  res.status(204).end();
});

// ---- items ----

async function tryScrape(url: string | null): Promise<Scraped> {
  if (!url) return {};
  try { return await scrape(url); } catch (err) { console.warn(`[scrape] ${url}: ${err}`); return {}; }
}

/** Scrape the link (if any); anything filled in by the user wins over scraped values. */
async function itemFromBody(req: Request): Promise<db.ItemFields> {
  const url = urlField(req, 'url');
  const scraped = await tryScrape(url);
  return {
    url,
    title: field(req, 'title', 300) ?? scraped.title?.slice(0, 300) ?? (url ? new URL(url).hostname : 'Untitled'),
    price: field(req, 'price', 50) ?? scraped.price ?? null,
    image_url: urlField(req, 'image_url') ?? scraped.imageUrl ?? null,
    notes: field(req, 'notes'),
  };
}

ownerRoutes.post('/lists/:id/items', async (req, res) => {
  const list = editableList(req.params.id, req, res);
  if (!list) return notFound(res);
  if (!urlField(req, 'url') && !field(req, 'title')) return res.status(400).json({ error: 'Add a link or a name' });
  res.status(201).json(db.createItem(list.id, await itemFromBody(req)));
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

ownerRoutes.post('/items/:id/refresh', async (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  const s = await tryScrape(item.url);
  db.updateItem(item.id, {
    ...item,
    title: s.title?.slice(0, 300) ?? item.title,
    price: s.price ?? item.price,
    image_url: s.imageUrl ?? item.image_url,
  });
  res.json(db.getItem(item.id));
});

ownerRoutes.delete('/items/:id', (req, res) => {
  const item = editableItem(req.params.id, req, res);
  if (!item) return notFound(res);
  db.deleteItem(item.id);
  res.status(204).end();
});
