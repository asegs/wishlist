// API behind share links: no account needed to view or reserve.
import { Router, type Request, type Response } from 'express';
import * as db from '../db.ts';
import * as notify from '../notify.ts';
import { currentUser, field, notFound } from './util.ts';
import { t } from '../copy.ts';
import { affiliateOn, affiliateUrl } from '../affiliate.ts';
import { looksLike, rememberDevice } from '../familiar.ts';

export const sharedRoutes = Router();

const COOKIE = { httpOnly: true, sameSite: 'lax', maxAge: 400 * 24 * 3600 * 1000 } as const;

/** Anonymous per-browser id, so people can undo their own reservations. */
function visitorId(req: Request, res: Response): string {
  let id = req.cookies.vid;
  if (typeof id !== 'string' || id.length < 16) {
    id = db.token();
    res.cookie('vid', id, { ...COOKIE, secure: req.secure });
  }
  return id;
}

/** Lists this browser has opened via an owner link: reservations stay hidden on family links too. */
const noSpoilLists = (req: Request) => String(req.cookies.nospoil ?? '').split('.').filter(Boolean);
function rememberNoSpoil(req: Request, res: Response, listId: number) {
  const ids = new Set(noSpoilLists(req)).add(String(listId));
  res.cookie('nospoil', [...ids].join('.'), { ...COOKIE, secure: req.secure });
}
/** Lists where this browser answered "I'm not the owner" to "you look familiar". */
const notOwnerLists = (req: Request) => String(req.cookies.notowner ?? '').split('.').filter(Boolean);
function rememberNotOwner(req: Request, res: Response, listId: number) {
  const ids = new Set(notOwnerLists(req)).add(String(listId));
  res.cookie('notowner', [...ids].join('.'), { ...COOKIE, secure: req.secure });
}

/** Resolve a share link code to its list, and whether reservations must be hidden. */
function resolve(req: Request, res: Response) {
  const link = db.getLinkByCode(String(req.params.code));
  const list = link && db.getList(link.list_id);
  if (!link || !list) return undefined;
  if (link.kind === 'owner') {
    rememberNoSpoil(req, res, list.id);
    rememberDevice(req, list.owner_id); // the private link is the owner's, logged in or not
  }
  // Revealed lists show reservations to everyone, the owner included.
  const hidden = !list.revealed_at && (link.kind === 'owner'
    || currentUser(res)?.id === list.owner_id
    || noSpoilLists(req).includes(String(list.id)));
  return { link, list, hidden };
}

sharedRoutes.get('/shared/:code', (req, res) => {
  const found = resolve(req, res);
  if (!found) return notFound(res);
  const { link, list } = found;
  const vid = visitorId(req, res);
  const isOwner = currentUser(res)?.id === list.owner_id;
  // Logged out on a family link, from a device the owner has used: ask before showing reservations.
  // Not if this browser already said no, or has reserved something here (the owner can't).
  const familiar = link.kind === 'family' && !found.hidden && !list.revealed_at && !currentUser(res)
    && !notOwnerLists(req).includes(String(list.id))
    && looksLike(req, list.owner_id)
    && !db.reservationsForList(list.id).some(r => r.visitor_id === vid);
  const hidden = found.hidden || familiar;
  const canEdit = link.kind === 'owner' || isOwner;
  res.json({
    // The logged-in owner gets the full editor, even on the family link (see SharedList.svelte).
    isOwner,
    list: { id: list.id, title: list.title, description: list.description, slug: list.slug, revealed_at: list.revealed_at },
    canEdit,
    // On the private link: the family link, for its Share button (copy that, not this address).
    familyCode: link.kind === 'owner' ? db.listLinks(list.id).family.code : null,
    // Never an email address: family links can be passed around.
    ownerName: (() => { const o = db.getUser(list.owner_id); return o ? db.displayName(o) : null; })(),
    hidden,
    /** Looks like the owner, logged out: the page asks "is this your list?" (reservations held back). */
    familiar,
    // Family see shop links through the affiliate redirect; editors see them as stored.
    items: db.itemsForList(list.id).map(i => (canEdit ? i : { ...i, url: affiliateUrl(i.url), fetch_info: null })),
    /** Shop links may earn a commission: the family view says so. */
    affiliate: !canEdit && affiliateOn(),
    // When hidden, reservations are never even queried.
    reservations: hidden ? null : db.reservationsForList(list.id).map(r => ({
      item_id: r.item_id, name: r.name, mine: r.visitor_id === vid,
    })),
    // Family links, logged in, not your own list: whether it's in your Saved tab (null: no Save button).
    saved: link.kind === 'family' && currentUser(res) && !isOwner ? db.isSaved(currentUser(res)!.id, link.id) : null,
    // Same conditions: whether you follow the owner (null: no Follow button).
    following: link.kind === 'family' && currentUser(res) && !isOwner ? db.isFollowing(currentUser(res)!.id, list.owner_id) : null,
    defaultName: (() => { const u = currentUser(res); return (u && db.displayName(u)) ?? ''; })(),
  });
});

// Answers to "you look familiar". Mine: hide reservations in this browser, like the private link does.
sharedRoutes.post('/shared/:code/familiar', (req, res) => {
  const found = resolve(req, res);
  if (!found) return notFound(res);
  if (req.body?.mine === true) rememberNoSpoil(req, res, found.list.id);
  else rememberNotOwner(req, res, found.list.id);
  res.status(204).end();
});

function sharedItem(req: Request, res: Response) {
  const found = resolve(req, res);
  const item = found && db.getItem(Number(req.params.itemId));
  if (!found || !item || item.list_id !== found.list.id) return undefined;
  return { ...found, item };
}

sharedRoutes.post('/shared/:code/items/:itemId/reservation', async (req, res) => {
  const found = sharedItem(req, res);
  if (!found) return notFound(res);
  // Spoiler-free links can't reserve, and neither can the owner (even on a revealed list).
  if (found.hidden || found.link.kind === 'owner' || currentUser(res)?.id === found.list.owner_id) return res.status(403).json({ error: t('errors.cantReserveHere') });
  const name = field(req, 'name', 80);
  if (!name) return res.status(400).json({ error: t('errors.enterYourName') });
  const email = field(req, 'email', 200);
  const reservation = db.reserveItem(found.item.id, name, email, visitorId(req, res));
  if (!reservation) return res.status(409).json({ error: t('errors.alreadyReserved') });

  await notify.reserved(reservation, found.item, found.list);
  res.status(201).json({ ok: true });
});

sharedRoutes.delete('/shared/:code/items/:itemId/reservation', (req, res) => {
  const found = sharedItem(req, res);
  if (!found) return notFound(res);
  db.releaseByVisitor(found.item.id, visitorId(req, res));
  res.status(204).end();
});

// ---- emailed "manage your reservation" links ----

sharedRoutes.get('/reservations/:token', (req, res) => {
  const r = db.getReservationByToken(req.params.token);
  const item = r && db.getItem(r.item_id);
  const list = item && db.getList(item.list_id);
  if (!r || !item || !list) return notFound(res);
  res.json({ name: r.name, item: { ...item, url: affiliateUrl(item.url), fetch_info: null }, listTitle: list.title, affiliate: affiliateOn() });
});

sharedRoutes.delete('/reservations/:token', (req, res) => {
  db.releaseByToken(req.params.token);
  res.status(204).end();
});
