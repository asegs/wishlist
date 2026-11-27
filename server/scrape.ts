import * as cheerio from 'cheerio';

export interface Scraped { title?: string; imageUrl?: string; price?: string }

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/**
 * Fetch a product page and pull out name, image and price.
 * Tries, in order: JSON-LD Product data, OpenGraph/meta tags, then <title>.
 * Some big shops block bots; the item is still saved and can be edited by hand.
 */
export async function scrape(url: string): Promise<Scraped> {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'en-GB,en;q=0.9' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const $ = cheerio.load(await res.text());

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

  return {
    title: title ? decode(title) : undefined,
    imageUrl: image ? new URL(image, res.url || url).href : undefined,
    price: amount ? formatPrice(amount, currency) : undefined,
  };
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

function formatPrice(amount: string, currency?: string): string {
  const n = Number(amount.replace(/,/g, ''));
  if (currency && Number.isFinite(n)) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency }).format(n); } catch { /* bad currency */ }
  }
  return currency ? `${amount} ${currency}` : amount;
}
