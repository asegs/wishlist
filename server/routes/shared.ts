// API behind share links: no account needed to view or reserve.
import { Router, type Request, type Response } from 'express';
import * as db from '../db.ts';
import { config } from '../config.ts';
import { sendEmail, escapeHtml } from '../email.ts';
import { currentUser, field, notFound } from './util.ts';
import { t } from '../copy.ts';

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

/** Resolve a share link code to its list, and whether reservations must be hidden. */
function resolve(req: Request, res: Response) {
  const link = db.getLinkByCode(String(req.params.code));
  const list = link && db.getList(link.list_id);
  if (!link || !list) return undefined;
  if (link.kind === 'owner') rememberNoSpoil(req, res, list.id);
  const hidden = link.kind === 'owner'
    || currentUser(res)?.id === list.owner_id
    || noSpoilLists(req).includes(String(list.id));
  return { link, list, hidden };
}

sharedRoutes.get('/shared/:code', (req, res) => {
  const found = resolve(req, res);
  if (!found) return notFound(res);
  const { link, list, hidden } = found;
  const vid = visitorId(req, res);
  const canEdit = link.kind === 'owner' || currentUser(res)?.id === list.owner_id;
  res.json({
    list: { id: list.id, title: list.title, description: list.description, slug: list.slug },
    canEdit,
    // Never an email address: family links can be passed around.
    ownerName: (() => { const o = db.getUser(list.owner_id); return o ? db.displayName(o) : null; })(),
    hidden,
    items: db.itemsForList(list.id).map(i => (canEdit ? i : { ...i, fetch_info: null })),
    // When hidden, reservations are never even queried.
    reservations: hidden ? null : db.reservationsForList(list.id).map(r => ({
      item_id: r.item_id, name: r.name, mine: r.visitor_id === vid,
    })),
    defaultName: (() => { const u = currentUser(res); return (u && db.displayName(u)) ?? ''; })(),
  });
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
  if (found.hidden) return res.status(403).json({ error: t('errors.cantReserveHere') });
  const name = field(req, 'name', 80);
  if (!name) return res.status(400).json({ error: t('errors.enterYourName') });
  const email = field(req, 'email', 200);
  const reservation = db.reserveItem(found.item.id, name, email, visitorId(req, res));
  if (!reservation) return res.status(409).json({ error: t('errors.alreadyReserved') });

  if (email) {
    const manageUrl = `${config.baseUrl}/r/${reservation.token}`;
    const vars = { name, item: found.item.title, list: found.list.title };
    const esc = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, escapeHtml(v)]));
    await sendEmail({
      to: email,
      subject: t('email.reservation.subject', vars),
      text: `${t('email.reservation.greeting', vars)}\n\n${t('email.reservation.body', vars)}\n\n${t('email.reservation.cancelPrompt')} ${manageUrl}\n`,
      html: `<p>${t('email.reservation.greeting', esc)}</p><p>${t('email.reservation.body', esc)}</p>`
        + `<p>${escapeHtml(t('email.reservation.cancelPrompt'))} <a href="${manageUrl}">${escapeHtml(t('email.reservation.cancelLink'))}</a></p>`,
    });
  }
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
  res.json({ name: r.name, item, listTitle: list.title });
});

sharedRoutes.delete('/reservations/:token', (req, res) => {
  db.releaseByToken(req.params.token);
  res.status(204).end();
});
