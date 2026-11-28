import type { List } from './api';
import { t } from './copy';

const CHRISTMASY = /christmas|xmas|x-mas|holiday|noel|navidad|weihnacht/i;
const BIRTHDAY = /birthday|b-?day|bday/i;

/**
 * Suggested name for a new list: "Christmas <year>" from two months before Christmas until
 * Christmas Day, unless there's already a Christmas list for this year; otherwise
 * "Birthday <year>", using next year from December 11 (this year is nearly over).
 * Returns null when there's already a birthday list for that year: nothing left to suggest.
 */
export function suggestListName(lists: Pick<List, 'title' | 'created_at'>[], now = new Date()): string | null {
  const year = now.getFullYear();
  const christmas = new Date(year, 11, 25, 23, 59);
  const seasonStart = new Date(year, 9, 25); // two months before
  const inSeason = now >= seasonStart && now <= christmas;

  const hasChristmasList = lists.some(l => {
    if (!CHRISTMASY.test(l.title)) return false;
    const yearInTitle = l.title.match(/\b(19|20)\d{2}\b/)?.[0];
    if (yearInTitle) return Number(yearInTitle) === year;
    // No year in the name: count it if it was made this season.
    const created = new Date(l.created_at.replace(' ', 'T') + 'Z');
    return created >= seasonStart && created <= christmas;
  });

  if (inSeason && !hasChristmasList) return t('lists.suggest.christmas', { year });
  const birthdayYear = now >= new Date(year, 11, 11) ? year + 1 : year;
  const hasBirthdayList = lists.some(l => {
    if (!BIRTHDAY.test(l.title)) return false;
    const yearInTitle = l.title.match(/\b(19|20)\d{2}\b/)?.[0];
    if (yearInTitle) return Number(yearInTitle) === birthdayYear;
    // No year in the name: count it if it was made in the last ~10 months.
    const created = new Date(l.created_at.replace(' ', 'T') + 'Z');
    return now.getTime() - created.getTime() < 300 * 24 * 3600 * 1000;
  });
  return hasBirthdayList ? null : t('lists.suggest.birthday', { year: birthdayYear });
}
