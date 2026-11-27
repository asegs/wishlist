// Typed wrapper around the Express JSON API (see server/routes).

export interface User { id: string; email: string | null; name: string | null }
export interface List { id: number; slug: string; title: string; description: string | null; item_count?: number }
export interface Item {
  id: number; list_id: number; url: string | null; title: string;
  image_url: string | null; price: string | null; notes: string | null;
}
export type ItemInput = Partial<Pick<Item, 'url' | 'title' | 'image_url' | 'price' | 'notes'>>;
export type LinkKind = 'family' | 'owner';
export interface ShareLink { id: number; kind: LinkKind; code: string; created_at: string }
export interface SharedList {
  list: Pick<List, 'title' | 'description' | 'slug'>;
  ownerName: string | null;
  hidden: boolean;
  items: Item[];
  reservations: { item_id: number; name: string; mine: boolean }[] | null;
  defaultName: string;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  me: () => request<User | null>('GET', '/me'),

  lists: () => request<List[]>('GET', '/lists'),
  createList: (title: string) => request<List>('POST', '/lists', { title }),
  list: (id: number) => request<{ list: List; items: Item[]; links: ShareLink[] }>('GET', `/lists/${id}`),
  updateList: (id: number, data: { title: string; description: string }) => request<List>('PATCH', `/lists/${id}`, data),
  deleteList: (id: number) => request<void>('DELETE', `/lists/${id}`),

  createLink: (listId: number, kind: LinkKind) => request<ShareLink>('POST', `/lists/${listId}/links`, { kind }),
  deleteLink: (id: number) => request<void>('DELETE', `/links/${id}`),

  addItem: (listId: number, data: ItemInput) => request<Item>('POST', `/lists/${listId}/items`, data),
  updateItem: (id: number, data: ItemInput) => request<Item>('PATCH', `/items/${id}`, data),
  refreshItem: (id: number) => request<Item>('POST', `/items/${id}/refresh`),
  deleteItem: (id: number) => request<void>('DELETE', `/items/${id}`),

  shared: (code: string) => request<SharedList>('GET', `/shared/${code}`),
  reserve: (code: string, itemId: number, name: string, email: string) =>
    request<void>('POST', `/shared/${code}/items/${itemId}/reservation`, { name, email }),
  release: (code: string, itemId: number) => request<void>('DELETE', `/shared/${code}/items/${itemId}/reservation`),

  reservation: (token: string) => request<{ name: string; item: Item; listTitle: string }>('GET', `/reservations/${token}`),
  cancelReservation: (token: string) => request<void>('DELETE', `/reservations/${token}`),
};

export const shareUrl = (link: ShareLink, list: Pick<List, 'slug'>) => `${location.origin}/${link.code}/${list.slug}`;
