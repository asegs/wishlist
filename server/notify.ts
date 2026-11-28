// Every email the app sends. Text comes from copy/en.json (email.*).
//   - reserved:     someone reserved an item and gave their email
//   - itemRemoved:  an item they reserved was deleted
//   - listDeleted:  the list holding their reservation was deleted
// Sending never throws and never tells the list owner anything (no spoilers).
import { config } from './config.ts';
import { t } from './copy.ts';
import type { Item, List, Reservation } from './db.ts';
import { escapeHtml, sendEmail } from './email.ts';

type Vars = Record<string, string>;
const escaped = (vars: Vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, escapeHtml(v)]));

export function reserved(r: Reservation, item: Item, list: List) {
  if (!r.email) return;
  const manageUrl = `${config.baseUrl}/r/${r.token}`;
  const vars = { name: r.name, item: item.title, list: list.title };
  const esc = escaped(vars);
  return sendEmail({
    to: r.email,
    subject: t('email.reservation.subject', vars),
    text: `${t('email.reservation.greeting', vars)}\n\n${t('email.reservation.body', vars)}\n\n${t('email.reservation.cancelPrompt')} ${manageUrl}\n`,
    html: `<p>${t('email.reservation.greeting', esc)}</p><p>${t('email.reservation.body', esc)}</p>`
      + `<p>${escapeHtml(t('email.reservation.cancelPrompt'))} <a href="${manageUrl}">${escapeHtml(t('email.reservation.cancelLink'))}</a></p>`,
  });
}

function cancelled(kind: 'itemRemoved' | 'listDeleted', r: Reservation, itemTitle: string, list: List) {
  if (!r.email) return;
  const vars = { name: r.name, item: itemTitle, list: list.title };
  const esc = escaped(vars);
  return sendEmail({
    to: r.email,
    subject: t(`email.${kind}.subject`, vars),
    text: `${t(`email.${kind}.greeting`, vars)}\n\n${t(`email.${kind}.body`, vars)}\n`,
    html: `<p>${t(`email.${kind}.greeting`, esc)}</p><p>${t(`email.${kind}.body`, esc)}</p>`,
  });
}

export const itemRemoved = (r: Reservation, item: Item, list: List) => cancelled('itemRemoved', r, item.title, list);
export const listDeleted = (r: Reservation, itemTitle: string, list: List) => cancelled('listDeleted', r, itemTitle, list);
