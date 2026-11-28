import * as cheerio from 'cheerio';

export interface Scraped { title?: string; imageUrl?: string; price?: string }

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/**
 * Fetch a product page ourselves and pull out name, image and price.
 * Some big shops block this; see lookup.ts for the paid fallbacks.
 */
export async function scrape(url: string): Promise<Scraped> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'en-GB,en;q=0.9' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseProduct(await res.text(), res.url || url);
}

/**
 * Read name, image and price out of a product page's HTML.
 * Tries, in order: JSON-LD Product data, OpenGraph/meta tags, then <title>.
 * Throws if the page has no product data (e.g. a bot-check page).
 */
export function parseProduct(html: string, pageUrl: string): Scraped {
  const $ = cheerio.load(html);

  const meta = (...names: string[]) => {
    for (const n of names) {
      const v = $(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`).first().attr('content')?.trim();
      if (v) return v;
    }
  };

  const product = findJsonLdProduct($);
  const offer = Array.isArray(product?.offers) ? product.offers[0] : product?.offers;

  const title = str(product?.name) ?? meta('og:title', 'twitter:title') ?? ($('title').first().text().trim() || undefined);
  const image = firstImage(product?.image) ?? meta('og:image', 'og:image:secure_url', 'twitter:image');
  const amount = str(offer?.price ?? offer?.lowPrice) ?? meta('product:price:amount', 'og:price:amount', 'price');
  const currency = str(offer?.priceCurrency) ?? meta('product:price:currency', 'og:price:currency', 'priceCurrency');

  // Some shops answer 200 with a bot-check page instead of a 403: treat that as a failure.
  if (!image && !amount && (!title || BLOCK_PAGE.test(title))) throw new Error('No product data (blocked?)');

  return {
    title: title ? decode(title) : undefined,
    imageUrl: image ? new URL(image, pageUrl).href : undefined,
    price: amount ? formatPrice(amount, currency) : undefined,
  };
}

const BLOCK_PAGE = /access denied|robot|captcha|just a moment|attention required|error page|forbidden/i;

/**
 * Best-effort product name from the URL, for shops that block scraping. Many put the name in
 * the path, e.g. /p/ECHO-20-in-Gas-Chainsaw-CS-590/204221580 -> "ECHO 20 in Gas Chainsaw CS 590".
 */
export function titleFromUrl(url: string): string | undefined {
  const words = (seg: string) => decodeURIComponent(seg).split(/[-_+]+/).filter(Boolean);
  const best = new URL(url).pathname.split('/')
    .filter(seg => /[a-z]/i.test(seg) && words(seg).length >= 3)
    .sort((a, b) => words(b).length - words(a).length)[0];
  return best ? words(best).join(' ').replace(/\.html?$/i, '').slice(0, 300) : undefined;
}

function findJsonLdProduct($: cheerio.CheerioAPI): any {
  const isProduct = (n: any) => [n?.['@type']].flat().includes('Product');
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = JSON.parse($(el).text());
      const nodes = [data, data?.['@graph']].flat(2).filter(Boolean);
      const found = nodes.find(isProduct) ?? nodes.map((n: any) => n?.mainEntity).find(isProduct);
      if (found) return found;
    } catch { /* ignore broken JSON-LD */ }
  }
}

function firstImage(img: any): string | undefined {
  const first = Array.isArray(img) ? img[0] : img;
  return str(typeof first === 'object' ? first?.url : first);
}

const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : undefined;

const decode = (s: string) => cheerio.load(`<p>${s}</p>`)('p').text();

export function formatPrice(amount: string, currency?: string): string {
  const n = Number(amount.replace(/,/g, ''));
  if (currency && Number.isFinite(n)) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency }).format(n); } catch { /* bad currency */ }
  }
  return currency ? `${amount} ${currency}` : amount;
}
