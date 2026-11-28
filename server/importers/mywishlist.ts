// mywishlist.online. List pages (/w/<code>/<name>) embed every item as JSON
// (`var wishlist_products = {...}`), with name, price, currency and photo. The shop link is behind
// a redirect page (/x/<shop>/<id>), which we follow to get the real product URL.
import * as cheerio from 'cheerio';
import { formatPrice } from '../scrape.ts';
import { cleanShopUrl, eachLimited, get, httpUrl, type ImportSource, type SourceItem } from './util.ts';

const HOST = 'mywishlist.online';

export const mywishlist: ImportSource = {
  name: HOST,

  match(u) {
    const ok = (u.protocol === 'https:' || u.protocol === 'http:')
      && u.hostname.replace(/^www\./, '') === HOST && /^\/w\/[\w-]+(\/[^/]*)?\/?$/.test(u.pathname);
    return ok ? new URL(`https://${HOST}${u.pathname}`) : null;
  },

  async fetchList(url) {
    const page = parseListPage(await get(url.href));
    await eachLimited(page.items, 4, async item => {
      item.url = item.url ? await resolveRedirect(item.url).catch(() => null) : null;
    });
    return page;
  },
};

/** Read the list title and items from a list page. Item urls are still the /x/ redirects. */
export function parseListPage(html: string): { title: string | null; items: SourceItem[] } {
  const $ = cheerio.load(html);
  const title = $('h1').first().text().trim() || $('meta[property="og:title"]').attr('content')?.trim() || null;
  const json = /var wishlist_products\s*=\s*(\{.*?\});\s*$/m.exec(html)?.[1];
  if (!json) return { title, items: [] };
  const products: Record<string, any> = JSON.parse(json);
  const items = Object.values(products).map((p): SourceItem => {
    const amount = typeof p.price === 'string' || typeof p.price === 'number' ? String(p.price).trim() : '';
    return {
      id: Number(p.id),
      title: String(p.title ?? '').trim().slice(0, 300) || 'Untitled',
      notes: typeof p.description === 'string' && p.description.trim() ? p.description.trim().slice(0, 2000) : null,
      price: amount && Number(amount) > 0 ? formatPrice(amount, p.currency || undefined) : null,
      imageUrl: httpUrl(p.image?.url),
      url: httpUrl(p.redirect_url),
    };
  });
  return { title, items };
}

/** Where a /x/... redirect page sends you: a meta refresh (or location.href) to the shop. */
async function resolveRedirect(redirect: string): Promise<string | null> {
  const html = await get(redirect);
  const target = /http-equiv="refresh"\s+content="\d+;\s*url=([^"]+)"/i.exec(html)?.[1]
    ?? /location\.href\s*=\s*'([^']+)'/.exec(html)?.[1];
  return target ? cleanShopUrl(cheerio.load(`<p>${target}</p>`)('p').text()) : null;
}
