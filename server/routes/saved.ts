// Saved tab: other people's lists a logged-in user keeps, so they don't have to keep track of links.
// Only family links are ever saved (a pasted private link is saved as its list's family link).
import { Router, type Response } from 'express';
import * as db from '../db.ts';
import { apiAuth, currentUser, notFound } from './util.ts';
import { t } from '../copy.ts';

export const savedRoutes = Router();

/** The code in whatever was pasted: "abcd", "/abcd/Slug", or a full link with or without https://. */
export function codeFrom(input: string): string | null {
  let path = input.trim();
  try { path = new URL(path).pathname; } catch {
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?\//.test(path)) path = path.slice(path.indexOf('/')); // host/abcd/Slug
  }
  const first = path.split(/[/?#]/).filter(Boolean)[0];
  return first ? first.toLowerCase() : null;
}

const entry = (s: db.SavedList) => {
  const owner = db.getUser(s.owner_id);
  return {
    code: s.code, title: s.title, slug: s.slug, revealed_at: s.revealed_at,
    item_count: s.item_count, saved_at: s.saved_at, ownerName: owner ? db.displayName(owner) : null,
  };
};

savedRoutes.get('/saved', apiAuth, (_req, res) => {
  res.json(db.savedLists(currentUser(res)!.id).map(entry));
});

/** Body: { link } — a link or a code. */
savedRoutes.post('/saved', apiAuth, (req, res) => {
  const user = currentUser(res)!;
  const code = codeFrom(String(req.body?.link ?? ''));
  const link = code ? db.getLinkByCode(code) : undefined;
  const list = link && db.getList(link.list_id);
  if (!link || !list) return res.status(404).json({ error: t('errors.notAWishlistLink') });
  if (list.owner_id === user.id) return res.status(400).json({ error: t('errors.yourOwnList'), reason: 'own' });
  const family = link.kind === 'family' ? link : db.listLinks(list.id).family;
  const added = db.saveList(user.id, family.id);
  const saved = db.savedLists(user.id).find(s => s.code === family.code)!;
  res.status(added ? 201 : 200).json({ ...entry(saved), added });
});

savedRoutes.delete('/saved/:code', apiAuth, (req, res: Response) => {
  const link = db.getLinkByCode(String(req.params.code).toLowerCase());
  if (!link) return notFound(res);
  db.unsaveList(currentUser(res)!.id, link.id);
  res.status(204).end();
});
