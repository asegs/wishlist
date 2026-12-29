// Saved tab: other people's lists a logged-in user keeps, so they don't have to keep track of links.
// Only family links are ever saved (a pasted private link is saved as its list's family link).
// The tab also shows every list of the people the user follows (worked out here, nothing is copied).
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

const nameOf = (userId: string) => { const u = db.getUser(userId); return u ? db.displayName(u) : null; };

const entry = (s: db.SavedList) => ({
  code: s.code, title: s.title, slug: s.slug, revealed_at: s.revealed_at,
  item_count: s.item_count, added_at: s.saved_at, ownerName: nameOf(s.owner_id),
});

/** Saved lists plus followed people's lists, once each, newest first. */
function savedTab(userId: string) {
  const byList = new Map<number, ReturnType<typeof entry> & { saved: boolean; followed: boolean }>();
  for (const s of db.savedLists(userId)) byList.set(s.list_id, { ...entry(s), saved: true, followed: false });
  for (const l of db.followedLists(userId)) {
    const seen = byList.get(l.id);
    if (seen) { seen.followed = true; continue; }
    byList.set(l.id, {
      code: db.listLinks(l.id).family.code, title: l.title, slug: l.slug, revealed_at: l.revealed_at,
      item_count: l.item_count, added_at: l.created_at, ownerName: nameOf(l.owner_id), saved: false, followed: true,
    });
  }
  return [...byList].sort(([idA, a], [idB, b]) => b.added_at.localeCompare(a.added_at) || idB - idA).map(([, e]) => e);
}

savedRoutes.get('/saved', apiAuth, (_req, res) => {
  const user = currentUser(res)!;
  res.json({
    lists: savedTab(user.id),
    following: db.following(user.id).map(f => ({ id: f.id, name: nameOf(f.followee_id), list_count: db.listCount(f.followee_id) })),
  });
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

// ---- following ----

/** Follow (or stop following) the owner of the list behind a family link. */
function followTarget(req: { params: { code?: string } }, res: Response) {
  const link = db.getLinkByCode(String(req.params.code).toLowerCase());
  const list = link?.kind === 'family' ? db.getList(link.list_id) : undefined;
  if (!list) { notFound(res); return undefined; }
  if (list.owner_id === currentUser(res)!.id) { res.status(400).json({ error: t('errors.followYourself') }); return undefined; }
  return list.owner_id;
}
savedRoutes.post('/shared/:code/follow', apiAuth, (req, res) => {
  const owner = followTarget(req, res);
  if (!owner) return;
  db.follow(currentUser(res)!.id, owner);
  res.status(204).end();
});
savedRoutes.delete('/shared/:code/follow', apiAuth, (req, res) => {
  const owner = followTarget(req, res);
  if (!owner) return;
  db.unfollow(currentUser(res)!.id, owner);
  res.status(204).end();
});

/** Stop following someone, from the Saved tab. */
savedRoutes.delete('/following/:id', apiAuth, (req, res) => {
  const f = db.getFollow(Number(req.params.id));
  if (!f || f.follower_id !== currentUser(res)!.id) return notFound(res);
  db.deleteFollow(f.id);
  res.status(204).end();
});

/** People following you (My lists page), so you can see who gets your new lists and remove them. */
savedRoutes.get('/followers', apiAuth, (_req, res) => {
  res.json(db.followers(currentUser(res)!.id).map(f => ({ id: f.id, name: nameOf(f.follower_id) })));
});
savedRoutes.delete('/followers/:id', apiAuth, (req, res) => {
  const f = db.getFollow(Number(req.params.id));
  if (!f || f.followee_id !== currentUser(res)!.id) return notFound(res);
  db.deleteFollow(f.id);
  res.status(204).end();
});
