import { t } from './copy';

// Typed wrapper around the Express JSON API (see server/routes).

export interface User {
  id: string; email: string | null; name: string | null;
  display_name: string | null;
  /** What family see: the chosen name, else Auth0's if it isn't an email. */
  displayName: string | null;
}
export interface List {
  id: number; slug: string; title: string; description: string | null; created_at: string; item_count?: number;
  /** In GET /lists: the family link's code, which is also the list's address in the editor. */
  family_code?: string | null;
  /** Set once revealed and completed: reservations are shown to the owner. */
  revealed_at: string | null;
}
/** Who reserved an item, on revealed lists. */
export interface RevealedReservation { item_id: number; name: string }
export interface Item {
  id: number; list_id: number; url: string | null; title: string;
  image_url: string | null; price: string | null; notes: string | null;
  /** pending: details are being looked up in the background. */
  fetch_status: 'pending' | 'done' | 'incomplete' | null;
  /** JSON string describing the last lookup (see server/jobs.ts FetchInfo). */
  fetch_info: string | null;
}

export type CoreField = 'title' | 'price' | 'imageUrl';
export interface FetchInfo {
  mode: 'add' | 'refresh';
  startedAt: string;
  finishedAt?: string;
  totalMs?: number;
  steps: { provider: string; ms: number; found: CoreField[]; used?: CoreField[]; stopped?: boolean; error?: string; credits?: number; cost?: string; requestIds?: string[]; notes: string[] }[];
  /** The providers that were raced, and the site rule (providers.json) that picked them. */
  plan?: { providers: string[]; rule?: string };
  unconfigured?: string[];
  expanded?: { from: string; to?: string; error?: string };
  /** Older lookups (backup after primary). */
  backupFilled?: CoreField[];
  backupSkipped?: string;
  /** Set when the item was rolled over from another list. */
  copiedFrom?: { listId: number; listTitle: string; itemId: number; at: string };
  /** Set when the item was imported from another wishlist site (no lookup ran). */
  importedFrom?: { site: string; listUrl: string; listTitle: string; itemId: number; at: string };
}
export type ItemInput = Partial<Pick<Item, 'url' | 'title' | 'image_url' | 'price' | 'notes'>>;
export type LinkKind = 'family' | 'owner';
export interface ShareLink { id: number; kind: LinkKind; code: string; created_at: string }
/** Every list has exactly one link of each kind. */
export type ListLinks = Record<LinkKind, ShareLink>;
export interface SharedList {
  /** The logged-in owner: shown the editor instead of the family view. */
  isOwner: boolean;
  list: Pick<List, 'id' | 'title' | 'description' | 'slug' | 'revealed_at'>;
  /** True for owner links (and the logged-in owner): items can be added/edited/removed. */
  canEdit: boolean;
  /** On the private link only: the family link's code, for the Share button. */
  familyCode: string | null;
  ownerName: string | null;
  /** Shop links go through an affiliate redirect: show the disclosure. */
  affiliate: boolean;
  hidden: boolean;
  /** Logged out, on a device the owner has used: ask whether this is their list (reservations held back). */
  familiar: boolean;
  items: Item[];
  reservations: { item_id: number; name: string; mine: boolean }[] | null;
  defaultName: string;
  /** Logged in, on someone else's family link: whether it's in the Saved tab. Null: no Save button. */
  saved: boolean | null;
  /** Same conditions: whether you follow the owner. Null: no Follow button. */
  following: boolean | null;
}
/**
 * Someone else's list in the Saved tab. code is its family link's code. saved: you saved it
 * yourself (it can be removed); followed: it's there because you follow its owner.
 */
export interface SavedList {
  code: string; title: string; slug: string; revealed_at: string | null;
  item_count: number; added_at: string; ownerName: string | null;
  saved?: boolean; followed?: boolean;
}
/** Someone you follow, or who follows you. id is the follow's, for removing it. */
export interface Person { id: number; name: string | null; /** People you follow: how many lists they have. */ list_count?: number }

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/**
 * Basic facts about this device, sent with every request, so the server can say "you look familiar"
 * when a list's owner opens their own family link logged out. The server keeps only a hash.
 * Screen sides are sorted so turning a phone doesn't change it.
 */
const deviceHint = (() => {
  try {
    const sides = [screen.width, screen.height].sort((a, b) => a - b).join('x');
    return [sides, devicePixelRatio, Intl.DateTimeFormat().resolvedOptions().timeZone,
      navigator.hardwareConcurrency ?? '', navigator.maxTouchPoints ?? ''].join('|');
  } catch { return ''; }
})();

/** editCode: an owner-link code, which lets item edits work without logging in. */
async function request<T>(method: string, path: string, body?: unknown, editCode?: string): Promise<T> {
  const headers: Record<string, string> = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (editCode) headers['X-Edit-Code'] = editCode;
  if (deviceHint) headers['X-Device'] = deviceHint;
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? t('errors.requestFailed', { status: res.status }));
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  me: () => request<User | null>('GET', '/me'),
  setDisplayName: (display_name: string) => request<User>('PATCH', '/me', { display_name }),

  lists: () => request<List[]>('GET', '/lists'),
  createList: (title: string) => request<List>('POST', '/lists', { title }),
  list: (id: number) => request<{ list: List; items: Item[]; links: ListLinks; reservations: RevealedReservation[] | null }>('GET', `/lists/${id}`),
  reveal: (id: number) => request<{ list: List; reservations: RevealedReservation[] }>('POST', `/lists/${id}/reveal`),
  updateList: (id: number, data: { title: string; description: string }) => request<List>('PATCH', `/lists/${id}`, data),
  deleteList: (id: number) => request<void>('DELETE', `/lists/${id}`),

  /** Other lists with unreserved items not already in this one. Hints at reservations: warn first. */
  rolloverCandidates: (listId: number) =>
    request<{ id: number; title: string; created_at: string; completed: boolean; items: Pick<Item, 'id' | 'title' | 'price' | 'image_url'>[] }[]>('GET', `/lists/${listId}/rollover`),
  rollOver: (listId: number, itemIds: number[]) => request<Item[]>('POST', `/lists/${listId}/rollover`, { items: itemIds }),
  /** Whether a link is from a wishlist site we can import from. */
  checkImport: (url: string) => request<{ supported: boolean }>('POST', '/import/check', { url }),
  /** Import step 1: open another site's wishlist. Items already on listId are left out. */
  importPreview: (url: string, listId?: number) =>
    request<{ token: string; title: string | null; skipped: number; items: { id: string; title: string; price: string | null; image_url: string | null }[] }>('POST', '/import/preview', { url, listId }),
  /** Import step 2: add the ticked items, to the list from step 1 or (without one) a new list. */
  importItems: (token: string, itemIds: string[]) =>
    request<{ list: List; added: Item[]; skipped: number }>('POST', '/import', { token, items: itemIds }),
  resetLink: (listId: number, kind: LinkKind) => request<ShareLink>('POST', `/lists/${listId}/links/${kind}/reset`),

  addItem: (listId: number, data: ItemInput, editCode?: string) =>
    request<Item>('POST', `/lists/${listId}/items`, data, editCode),
  updateItem: (id: number, data: ItemInput, editCode?: string) =>
    request<Item>('PATCH', `/items/${id}`, data, editCode),
  getItem: (id: number, editCode?: string) => request<Item>('GET', `/items/${id}`, undefined, editCode),
  refreshItem: (id: number, editCode?: string) => request<Item>('POST', `/items/${id}/refresh`, undefined, editCode),
  deleteItem: (id: number, editCode?: string) => request<void>('DELETE', `/items/${id}`, undefined, editCode),

  shared: (code: string) => request<SharedList>('GET', `/shared/${code}`),
  reserve: (code: string, itemId: number, name: string, email: string) =>
    request<void>('POST', `/shared/${code}/items/${itemId}/reservation`, { name, email }),
  release: (code: string, itemId: number) => request<void>('DELETE', `/shared/${code}/items/${itemId}/reservation`),
  /** Answer to "you look familiar": mine hides reservations in this browser. */
  familiar: (code: string, mine: boolean) => request<void>('POST', `/shared/${code}/familiar`, { mine }),

  saved: () => request<{ lists: SavedList[]; following: Person[] }>('GET', '/saved'),
  /** link: a full link or just the code. added is false if it was already saved. */
  save: (link: string) => request<SavedList & { added: boolean }>('POST', '/saved', { link }),
  unsave: (code: string) => request<void>('DELETE', `/saved/${encodeURIComponent(code)}`),
  /** Follow the owner of a family link: all their lists show in your Saved tab. */
  follow: (code: string) => request<void>('POST', `/shared/${code}/follow`),
  unfollowOwner: (code: string) => request<void>('DELETE', `/shared/${code}/follow`),
  unfollow: (followId: number) => request<void>('DELETE', `/following/${followId}`),
  followers: () => request<Person[]>('GET', '/followers'),
  removeFollower: (followId: number) => request<void>('DELETE', `/followers/${followId}`),

  reservation: (token: string) => request<{ name: string; item: Item; listTitle: string }>('GET', `/reservations/${token}`),
  cancelReservation: (token: string) => request<void>('DELETE', `/reservations/${token}`),
};

export const shareUrl = (link: ShareLink, list: Pick<List, 'slug'>) => `${location.origin}${sharePath(link.code, list)}`;
export const sharePath = (code: string, list: Pick<List, 'slug'>) => `/${code}/${list.slug}`;
/** Where a list lives for its owner: its family link (so a copied address is safe to share). */
export const listPath = (list: Pick<List, 'id' | 'slug' | 'family_code'>) =>
  list.family_code ? sharePath(list.family_code, list) : `/lists/${list.id}`;
