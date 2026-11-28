// Every email the app sends. Text comes from copy/en.json (email.*).
//   - reserved:     someone reserved an item and gave their email
//   - itemRemoved:  an item they reserved was deleted
//   - listDeleted:  the list holding their reservation was deleted
// Sending never throws and never tells the list owner anything (no spoilers).
import { config } from './config.ts';
import { t } from './copy.ts';
import { displayName, getUser, type Item, type List, type Reservation } from './db.ts';
import { escapeHtml, sendEmail } from './email.ts';

type Vars = Record<string, string>;
const escaped = (vars: Vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, escapeHtml(v)]));

/** Text for each email, saying whose list it is when the owner has set a name (never their email). */
function emailText(kind: 'reservation' | 'itemRemoved' | 'listDeleted', vars: Vars, list: List) {
  const owner = (() => { const u = getUser(list.owner_id); return u ? displayName(u) : null; })();
  const all = owner ? { ...vars, owner } : vars;
  const esc = escaped(all);
  const subjectKey = owner ? `email.${kind}.subject` as const : `email.${kind}.subjectNoOwner` as const;
  const bodyKey = owner ? `email.${kind}.body` as const : `email.${kind}.bodyNoOwner` as const;
  return {
    subject: t(subjectKey, all),
    greeting: t(`email.${kind}.greeting`, all), greetingHtml: t(`email.${kind}.greeting`, esc),
    body: t(bodyKey, all), bodyHtml: t(bodyKey, esc),
  };
}

export function reserved(r: Reservation, item: Item, list: List) {
  if (!r.email) return;
  const manageUrl = `${config.baseUrl}/r/${r.token}`;
  const m = emailText('reservation', { name: r.name, item: item.title, list: list.title }, list);
  return sendEmail({
    to: r.email,
    subject: m.subject,
    text: `${m.greeting}\n\n${m.body}\n\n${t('email.reservation.cancelPrompt')} ${manageUrl}\n`,
    html: `<p>${m.greetingHtml}</p><p>${m.bodyHtml}</p>`
      + `<p>${escapeHtml(t('email.reservation.cancelPrompt'))} <a href="${manageUrl}">${escapeHtml(t('email.reservation.cancelLink'))}</a></p>`,
  });
}

function cancelled(kind: 'itemRemoved' | 'listDeleted', r: Reservation, itemTitle: string, list: List) {
  if (!r.email) return;
  const m = emailText(kind, { name: r.name, item: itemTitle, list: list.title }, list);
  return sendEmail({
    to: r.email,
    subject: m.subject,
    text: `${m.greeting}\n\n${m.body}\n`,
    html: `<p>${m.greetingHtml}</p><p>${m.bodyHtml}</p>`,
  });
}

export const itemRemoved = (r: Reservation, item: Item, list: List) => cancelled('itemRemoved', r, item.title, list);
export const listDeleted = (r: Reservation, itemTitle: string, list: List) => cancelled('listDeleted', r, itemTitle, list);
