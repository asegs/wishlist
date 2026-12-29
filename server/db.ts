import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { config } from './config.ts';

export interface User {
  id: string; email: string | null;
  /** From Auth0; for email/password sign-ups this is often the email address. */
  name: string | null;
  /** Set by the user in the app; what family see. */
  display_name?: string | null;
}
export interface List {
  id: number; owner_id: string; slug: string; title: string;
  description: string | null; created_at: string;
  /** Set once the owner chooses "Reveal and complete": from then on they see reservations. */
  revealed_at: string | null;
}
/** family: can see reservations and reserve. owner: never shows reservations, can edit items. */
export type LinkKind = 'family' | 'owner';
export interface ShareLink { id: number; list_id: number; kind: LinkKind; code: string; created_at: string }
export interface Item {
  id: number; list_id: number; url: string | null; title: string;
  image_url: string | null; price: string | null; notes: string | null; created_at: string;
  /** pending: lookup running; done: found name, price and photo; incomplete: some are missing. */
  fetch_status: FetchStatus | null;
  /** JSON: what the last lookup did (providers, timings, notes). See jobs.ts FetchInfo. */
  fetch_info: string | null;
}
export type FetchStatus = 'pending' | 'done' | 'incomplete';
export interface Reservation {
  id: number; item_id: number; name: string; email: string | null;
  visitor_id: string; token: string; created_at: string;
}
export type ItemFields = Pick<Item, 'url' | 'title' | 'image_url' | 'price' | 'notes'>;

mkdirSync(dirname(config.databasePath), { recursive: true });
export const db = new DatabaseSync(config.databasePath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Schema migrations: append new entries, never edit old ones.
// The index of the last applied migration is kept in SQLite's user_version.
const migrations = [
  `
  CREATE TABLE users (
    id         TEXT PRIMARY KEY,            -- Auth0 "sub"
    email      TEXT,
    name       TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE lists (
    id          INTEGER PRIMARY KEY,
    owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slug        TEXT NOT NULL,              -- "Christmas-2026"; cosmetic, lookups use share_links.code
    title       TEXT NOT NULL,
    description TEXT,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  -- Links only exist once the owner explicitly generates one. Deleting a row revokes it.
  CREATE TABLE share_links (
    id         INTEGER PRIMARY KEY,
    list_id    INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL CHECK (kind IN ('family', 'owner')),
    code       TEXT NOT NULL UNIQUE,        -- "abcd" in /abcd/Christmas-2026
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE items (
    id         INTEGER PRIMARY KEY,
    list_id    INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
    url        TEXT,
    title      TEXT NOT NULL,
    image_url  TEXT,
    price      TEXT,                        -- display string, e.g. "£24.99"
    notes      TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX items_list_id ON items(list_id);
  CREATE TABLE reservations (
    id         INTEGER PRIMARY KEY,
    item_id    INTEGER NOT NULL UNIQUE REFERENCES items(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    email      TEXT,
    visitor_id TEXT NOT NULL,               -- anonymous browser cookie, so they can undo
    token      TEXT NOT NULL UNIQUE,        -- emailed link to manage the reservation
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  `,
  `ALTER TABLE items ADD COLUMN fetch_status TEXT;`,
  `ALTER TABLE items ADD COLUMN fetch_info TEXT;`,
  `ALTER TABLE users ADD COLUMN display_name TEXT;`,
  `ALTER TABLE lists ADD COLUMN revealed_at TEXT;`,
  // Other people's lists a user keeps in their Saved tab. Keyed by the family link they saved,
  // so resetting that link (to revoke it) also drops it from everyone's Saved tab.
  `CREATE TABLE saved_lists (
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    link_id    INTEGER NOT NULL REFERENCES share_links(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, link_id)
  );`,
  // Devices (and networks) people have used while logged in or on their private link, as keyed
  // hashes only (see server/familiar.ts): spots the owner opening their own family link logged out.
  `CREATE TABLE known_devices (
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device    TEXT NOT NULL,
    network   TEXT NOT NULL,
    last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, device, network)
  );`,
  // People a user follows: all of their lists show in the follower's Saved tab (worked out when the
  // tab loads, nothing is copied). Anyone who can open one of their family links may follow them.
  `CREATE TABLE follows (
    id          INTEGER PRIMARY KEY,
    follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (follower_id, followee_id)
  );
  CREATE INDEX follows_followee ON follows(followee_id);`,
];

const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
for (let v = user_version; v < migrations.length; v++) {
  db.exec('BEGIN');
  db.exec(migrations[v]);
  db.exec(`PRAGMA user_version = ${v + 1}`);
  db.exec('COMMIT');
}

const one = <T>(sql: string, ...params: SQLInputValue[]) => db.prepare(sql).get(...params) as T | undefined;
const all = <T>(sql: string, ...params: SQLInputValue[]) => db.prepare(sql).all(...params) as T[];
const run = (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).run(...params);

export const token = (bytes = 16) => randomBytes(bytes).toString('base64url');

/**
 * The readable part of a link, e.g. "Gelsie's Christmas 2026" -> "Gelsie's-Christmas-2026".
 * Only spaces become hyphens; characters that would break or garble a link (/ ? # % \ " < > ` { } | ^)
 * are dropped, and everything else (apostrophes, accents) is kept. Cosmetic: links work by code.
 */
export function slugify(title: string): string {
  return title.normalize('NFC').replace(/[\/?#%\\"<>`{}|^\p{Cc}]/gu, '')
    .trim().replace(/\s+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'list';
}

/** Bring older lists' slugs up to date when the slug rules change. */
function refreshSlugs() {
  for (const l of all<{ id: number; title: string; slug: string }>('SELECT id, title, slug FROM lists')) {
    const slug = slugify(l.title);
    if (slug !== l.slug) run('UPDATE lists SET slug = ? WHERE id = ?', slug, l.id);
  }
}

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes (0/o, 1/l/i)
// Family codes are short and friendly. Owner codes grant edit access, so they're long
// enough (~109 bits) that guessing one is not a realistic attack.
const CODE_LENGTH: Record<LinkKind, number> = { family: 4, owner: 22 };
function newLinkCode(kind: LinkKind): string {
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH[kind] }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    if (!one('SELECT 1 FROM share_links WHERE code = ?', code)) return code;
  }
}

// ---- users ----
export function upsertUser(u: User) {
  run(`INSERT INTO users (id, email, name) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET email = excluded.email, name = excluded.name`, u.id, u.email, u.name);
}
export const getUser = (id: string) => one<User>('SELECT * FROM users WHERE id = ?', id);
export const setDisplayName = (id: string, name: string) => run('UPDATE users SET display_name = ? WHERE id = ?', name, id);

/** The name to show other people: their chosen name, else Auth0's, but never an email address. */
export function displayName(u: User): string | null {
  if (u.display_name?.trim()) return u.display_name.trim();
  return u.name && !u.name.includes('@') ? u.name : null;
}

// ---- lists ----
export const listsForOwner = (ownerId: string) => all<List & { item_count: number; family_code: string | null }>(
  `SELECT l.*, (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id) AS item_count,
     (SELECT code FROM share_links s WHERE s.list_id = l.id AND s.kind = 'family') AS family_code
   FROM lists l WHERE owner_id = ? ORDER BY created_at DESC`, ownerId);
export const getList = (id: number) => one<List>('SELECT * FROM lists WHERE id = ?', id);

export function createList(ownerId: string, title: string, description: string | null): List {
  const list = one<List>(`INSERT INTO lists (owner_id, slug, title, description) VALUES (?, ?, ?, ?) RETURNING *`,
    ownerId, slugify(title), title, description)!;
  listLinks(list.id); // every list starts with its family link and owner link
  return list;
}
export function updateList(id: number, title: string, description: string | null) {
  run('UPDATE lists SET title = ?, slug = ?, description = ? WHERE id = ?', title, slugify(title), description, id);
}
/** Permanent: there's no un-reveal. */
export const revealList = (id: number) =>
  run("UPDATE lists SET revealed_at = COALESCE(revealed_at, strftime('%Y-%m-%dT%H:%M:%SZ', 'now')) WHERE id = ?", id);
export const deleteList = (id: number) => run('DELETE FROM lists WHERE id = ?', id);

// ---- share links ----
export const linksForList = (listId: number) =>
  all<ShareLink>('SELECT * FROM share_links WHERE list_id = ? ORDER BY id', listId);
export const getLinkByCode = (code: string) => one<ShareLink>('SELECT * FROM share_links WHERE code = ?', code);
export const createLink = (listId: number, kind: LinkKind) =>
  one<ShareLink>('INSERT INTO share_links (list_id, kind, code) VALUES (?, ?, ?) RETURNING *', listId, kind, newLinkCode(kind))!;

/**
 * A list's two links: one family link, one owner link. Creates any that are missing, which
 * covers lists made before links were automatic. If an older list has several of a kind,
 * the oldest is the one shown (the others keep working until that kind is reset).
 */
export function listLinks(listId: number): Record<LinkKind, ShareLink> {
  const links = linksForList(listId);
  const pick = (kind: LinkKind) => links.find(l => l.kind === kind) ?? createLink(listId, kind);
  return { family: pick('family'), owner: pick('owner') };
}

/** Replace a list's link of one kind with a new code; the old link(s) stop working. */
export function resetLink(listId: number, kind: LinkKind): ShareLink {
  run('DELETE FROM share_links WHERE list_id = ? AND kind = ?', listId, kind);
  return createLink(listId, kind);
}

// ---- saved lists (other people's family links) ----
export interface SavedList {
  code: string; list_id: number; title: string; slug: string; revealed_at: string | null;
  item_count: number; owner_id: string; saved_at: string;
}
export const savedLists = (userId: string) => all<SavedList>(
  `SELECT s.code, l.id AS list_id, l.title, l.slug, l.revealed_at, l.owner_id, v.created_at AS saved_at,
     (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id) AS item_count
   FROM saved_lists v JOIN share_links s ON s.id = v.link_id JOIN lists l ON l.id = s.list_id
   WHERE v.user_id = ? ORDER BY v.created_at DESC, v.rowid DESC`, userId);
export const isSaved = (userId: string, linkId: number) =>
  !!one('SELECT 1 FROM saved_lists WHERE user_id = ? AND link_id = ?', userId, linkId);
/** False if it was already saved. */
export const saveList = (userId: string, linkId: number) =>
  run('INSERT INTO saved_lists (user_id, link_id) VALUES (?, ?) ON CONFLICT DO NOTHING', userId, linkId).changes > 0;
export const unsaveList = (userId: string, linkId: number) =>
  run('DELETE FROM saved_lists WHERE user_id = ? AND link_id = ?', userId, linkId);

// ---- follows ----
export interface Follow { id: number; follower_id: string; followee_id: string; created_at: string }
export const isFollowing = (followerId: string, followeeId: string) =>
  !!one('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId);
export const follow = (followerId: string, followeeId: string) =>
  run('INSERT INTO follows (follower_id, followee_id) VALUES (?, ?) ON CONFLICT DO NOTHING', followerId, followeeId);
export const unfollow = (followerId: string, followeeId: string) =>
  run('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?', followerId, followeeId);
export const following = (userId: string) =>
  all<Follow>('SELECT * FROM follows WHERE follower_id = ? ORDER BY created_at, id', userId);
export const followers = (userId: string) =>
  all<Follow>('SELECT * FROM follows WHERE followee_id = ? ORDER BY created_at, id', userId);
export const listCount = (ownerId: string) =>
  one<{ n: number }>('SELECT COUNT(*) AS n FROM lists WHERE owner_id = ?', ownerId)!.n;
export const getFollow = (id: number) => one<Follow>('SELECT * FROM follows WHERE id = ?', id);
export const deleteFollow = (id: number) => run('DELETE FROM follows WHERE id = ?', id);
/** Every list belonging to the people userId follows. */
export const followedLists = (userId: string) => all<List & { item_count: number }>(
  `SELECT l.*, (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id) AS item_count
   FROM follows f JOIN lists l ON l.owner_id = f.followee_id WHERE f.follower_id = ?`, userId);

// ---- known devices (hashes only; see server/familiar.ts) ----
const DEVICE_DAYS = 90;
export function rememberDevice(userId: string, device: string, network: string) {
  run(`INSERT INTO known_devices (user_id, device, network) VALUES (?, ?, ?)
    ON CONFLICT DO UPDATE SET last_seen = CURRENT_TIMESTAMP`, userId, device, network);
  run(`DELETE FROM known_devices WHERE last_seen < datetime('now', '-${DEVICE_DAYS} days')`);
}
/** How a visitor's device and network compare with the ones userId has used recently. */
export function deviceMatch(userId: string, device: string, network: string) {
  const recent = `last_seen >= datetime('now', '-${DEVICE_DAYS} days')`;
  return {
    /** Same device on the same network. */
    exact: !!one(`SELECT 1 FROM known_devices WHERE user_id = ? AND device = ? AND network = ? AND ${recent}`, userId, device, network),
    /** Same device, any network. */
    device: !!one(`SELECT 1 FROM known_devices WHERE user_id = ? AND device = ? AND ${recent}`, userId, device),
    /** Someone else has used a device that looks the same (e.g. the same phone model). */
    shared: !!one(`SELECT 1 FROM known_devices WHERE user_id != ? AND device = ? AND ${recent}`, userId, device),
  };
}

// ---- items ----
// Note: itemsForList never touches reservations, so pages built from it can't leak them.
export const itemsForList = (listId: number) => all<Item>('SELECT * FROM items WHERE list_id = ? ORDER BY id', listId);
export const getItem = (id: number) => one<Item>('SELECT * FROM items WHERE id = ?', id);

export function createItem(listId: number, f: ItemFields): Item {
  return one<Item>(`INSERT INTO items (list_id, url, title, image_url, price, notes)
    VALUES (?, ?, ?, ?, ?, ?) RETURNING *`, listId, f.url, f.title, f.image_url, f.price, f.notes)!;
}
export function updateItem(id: number, f: ItemFields) {
  run('UPDATE items SET url = ?, title = ?, image_url = ?, price = ?, notes = ? WHERE id = ?',
    f.url, f.title, f.image_url, f.price, f.notes, id);
}
export const setItemUrl = (id: number, url: string) => run('UPDATE items SET url = ? WHERE id = ?', url, id);
export const deleteItem = (id: number) => run('DELETE FROM items WHERE id = ?', id);
export const setFetchStatus = (id: number, status: FetchStatus | null) =>
  run('UPDATE items SET fetch_status = ? WHERE id = ?', status, id);
export const setFetchStatusAndInfo = (id: number, status: FetchStatus | null, info: unknown) =>
  run('UPDATE items SET fetch_status = ?, fetch_info = ? WHERE id = ?', status, info == null ? null : JSON.stringify(info), id);
export const setFetchInfo = (id: number, info: unknown) =>
  run('UPDATE items SET fetch_info = ? WHERE id = ?', JSON.stringify(info), id);
export const pendingItems = () => all<Item>("SELECT * FROM items WHERE fetch_status = 'pending'");

// ---- reservations ----
export const reservationsForList = (listId: number) => all<Reservation>(
  `SELECT r.* FROM reservations r JOIN items i ON i.id = r.item_id WHERE i.list_id = ?`, listId);
export const reservationForItem = (itemId: number) =>
  one<Reservation>('SELECT * FROM reservations WHERE item_id = ?', itemId);
export const getReservationByToken = (t: string) => one<Reservation>('SELECT * FROM reservations WHERE token = ?', t);

/** Returns the new reservation, or undefined if the item was already reserved. */
export function reserveItem(itemId: number, name: string, email: string | null, visitorId: string) {
  return one<Reservation>(`INSERT INTO reservations (item_id, name, email, visitor_id, token)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(item_id) DO NOTHING RETURNING *`,
    itemId, name, email, visitorId, token());
}
export const releaseByVisitor = (itemId: number, visitorId: string) =>
  run('DELETE FROM reservations WHERE item_id = ? AND visitor_id = ?', itemId, visitorId);
export const releaseByToken = (t: string) => run('DELETE FROM reservations WHERE token = ?', t);

// After everything above is defined.
refreshSlugs();
