// Product lookup: link in, { title, price, imageUrl } out.
//
// Which providers a shop gets is set in providers.json (overridable with config/providers.json):
// by default ZenRows and Zyte, but e.g. Amazon only Zyte (faster, cheaper, more accurate there).
// When a shop has more than one, they're raced: all start at once, the first answer fills the
// item, later ones only fill what's still missing, and the rest are stopped once everything is
// found. With no provider configured, we fetch the page ourselves (fine for dev).
// jobs.ts runs this in the background and updates the item as each answer arrives.
import { readFileSync, statSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { config } from './config.ts';
import { formatPrice, parseProduct, scrape, type Scraped } from './scrape.ts';
import defaults from './providers.json' with { type: 'json' };

export type Product = Scraped; // { title?, price?, imageUrl? }
export const CORE_FIELDS = ['title', 'price', 'imageUrl'] as const;
export type CoreField = typeof CORE_FIELDS[number];
export const missingFields = (p: Product) => CORE_FIELDS.filter(f => !p[f]);

export type Provider = 'ZenRows' | 'Zyte';
const PROVIDERS: Record<Provider, { key: () => string | undefined; env: string; run: (url: string, step: Step, signal: AbortSignal) => Promise<Product> }> = {
  ZenRows: { key: () => config.lookup.zenrowsApiKey, env: 'ZENROWS_API_KEY', run: zenrows },
  Zyte: { key: () => config.lookup.zyteApiKey, env: 'ZYTE_API_KEY', run: zyte },
};

/** What one provider did, for the item's "lookup details" popup. */
export interface Step {
  provider: Provider | 'Direct fetch';
  ms: number;
  found: CoreField[];
  /** Of what it found, what was used (the rest came from a faster provider). */
  used?: CoreField[];
  /** Stopped because another provider had already found everything. */
  stopped?: boolean;
  error?: string;
  /** ZenRows credits used (X-Request-Credits), summed over retries. Zyte reports no cost. */
  credits?: number;
  /** The provider's request ID(s), for their support. */
  requestIds?: string[];
  notes: string[];
}

// ---------------------------------------------------------------- which providers

interface ProvidersFile { default: Provider[]; sites: Record<string, Provider[]> }
const overridesPath = process.env.PROVIDERS_CONFIG ?? './config/providers.json';
let loaded: { mtime: number; file: ProvidersFile } = { mtime: 0, file: defaults as ProvidersFile };

/** providers.json, or the override file if there is one (re-read when it changes). */
function providersFile(): ProvidersFile {
  let mtime = 0;
  try { mtime = statSync(overridesPath).mtimeMs; } catch { /* no override */ }
  if (mtime !== loaded.mtime) {
    let file = defaults as ProvidersFile;
    if (mtime) {
      try {
        file = { ...file, ...JSON.parse(readFileSync(overridesPath, 'utf8')) };
        console.log(`[lookup] providers from ${overridesPath}`);
      } catch (err) { console.error(`[lookup] ignoring ${overridesPath}: ${err}`); }
    }
    loaded = { mtime, file };
  }
  return loaded.file;
}

/** "amazon.*" matches amazon.com, www.amazon.co.uk...; "a.co" matches a.co and its subdomains. */
function siteMatches(pattern: string, host: string): boolean {
  const p = pattern.toLowerCase().replace(/^www\./, '');
  if (p.endsWith('.*')) return new RegExp(`(^|\\.)${p.slice(0, -2).replace(/\./g, '\\.')}\\.[a-z]{2,}(\\.[a-z]{2,})?$`).test(host);
  return host === p || host.endsWith(`.${p}`);
}

export interface Plan {
  /** Providers to race, all configured. Empty: fetch the page ourselves. */
  providers: Provider[];
  /** The providers.json site rule that chose them, if not the default. */
  rule?: string;
  /** Listed but left out for lack of an API key, e.g. "Zyte (no ZYTE_API_KEY)". */
  unconfigured: string[];
}

export function planLookup(url: string): Plan {
  const file = providersFile();
  const host = new URL(url).hostname.toLowerCase();
  const rule = Object.keys(file.sites ?? {}).find(p => siteMatches(p, host));
  const listed = [...new Set(rule ? file.sites[rule] : file.default)].filter(p => {
    if (p in PROVIDERS) return true;
    console.warn(`[lookup] unknown provider "${p}" in providers.json`);
    return false;
  });
  return {
    providers: listed.filter(p => PROVIDERS[p].key()),
    rule,
    unconfigured: listed.filter(p => !PROVIDERS[p].key()).map(p => `${p} (no ${PROVIDERS[p].env})`),
  };
}

async function runStep(provider: Step['provider'], fn: (step: Step) => Promise<Product>, url: string, signal?: AbortSignal) {
  const step: Step = { provider, ms: 0, found: [], notes: [] };
  const started = Date.now();
  let product: Product = {};
  try { product = await fn(step); } catch (err) {
    if (signal?.aborted) step.stopped = true;
    else {
      step.error = String(err instanceof Error ? err.message : err);
      console.warn(`[lookup] ${provider} failed for ${url}: ${step.error}`);
    }
  }
  step.ms = Date.now() - started;
  step.found = CORE_FIELDS.filter(f => product[f]);
  return { product, step };
}

/** Run one provider. Never throws; returns whatever it found. */
export const lookupWith = (provider: Provider, url: string, signal: AbortSignal) =>
  runStep(provider, step => PROVIDERS[provider].run(url, step, signal), url, signal);

/** Without any provider: fetch the page ourselves. Never throws. */
export const directLookup = (url: string) => runStep('Direct fetch', () => scrape(url), url);

// ---------------------------------------------------------------- ZenRows

// The free plan allows only a few requests at once: queue them, and retry the free failures
// (429 too many requests, 422 RESP001 couldn't get content) after a pause.
const ZENROWS_CONCURRENCY = 2;
let active = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (active >= ZENROWS_CONCURRENCY) await new Promise<void>(resolve => waiting.push(resolve));
  active++;
  try {
    signal.throwIfAborted(); // stopped while queued: hand the slot straight on
    return await fn();
  } finally { active--; waiting.shift()?.(); }
}

async function zenrowsRequest(url: string, extract: boolean, step: Step, signal: AbortSignal): Promise<Response> {
  const params = new URLSearchParams({ apikey: config.lookup.zenrowsApiKey!, url, mode: 'auto' });
  if (extract) params.set('extract', 'auto');
  if (config.lookup.zenrowsProxyCountry) params.set('proxy_country', config.lookup.zenrowsProxyCountry);
  const delays = [5_000, 15_000];
  for (let attempt = 0; ; attempt++) {
    const queued = Date.now();
    const res = await withSlot(() => {
      const waited = Date.now() - queued;
      if (waited > 500) step.notes.push(`Waited ${(waited / 1000).toFixed(1)} s for a free ZenRows slot`);
      return fetch(`https://api.zenrows.com/v1/?${params}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]) });
    }, signal);
    const credits = Number(res.headers.get('x-request-credits'));
    if (credits) step.credits = (step.credits ?? 0) + credits;
    const requestId = res.headers.get('x-request-id');
    if (requestId) (step.requestIds ??= []).push(requestId);
    const retryable = res.status === 429 || (res.status === 422 && attempt === 0);
    if (!retryable || attempt >= delays.length) return res;
    step.notes.push(`HTTP ${res.status}, retried after ${delays[attempt] / 1000} s`);
    await res.body?.cancel();
    await sleep(delays[attempt], undefined, { signal });
  }
}

async function zenrows(url: string, step: Step, signal: AbortSignal): Promise<Product> {
  let res = await zenrowsRequest(url, true, step, signal);

  // Shop not prepared for Extract yet: ask ZenRows to prepare it (free, takes minutes) so the
  // next lookup gets structured data, and read this page's HTML in the meantime.
  if (res.status === 403) {
    const body = await res.json().catch(() => ({}));
    if (body.code === 'REQS007' && /not been prepared|not prepared/i.test(body.detail ?? '')) {
      void prepareDomain(url);
      step.notes.push('Shop not prepared for Extract: asked ZenRows to prepare it, read the page HTML instead');
      res = await zenrowsRequest(url, false, step, signal);
      if (!res.ok) throw new Error(`ZenRows HTTP ${res.status}`);
      return parseProductSafe(await res.text(), url);
    }
    throw new Error(`ZenRows ${body.code ?? 403}: ${body.title ?? ''}`);
  }
  if (!res.ok) throw new Error(`ZenRows HTTP ${res.status}`);

  const body = await res.json();
  const extracted = fromZenrowsParsed(body.parsed ?? {});
  // Extract often misses the price or photo even when the page has them: fill gaps from the
  // HTML that came back in the same response (no extra request).
  const fromHtml = missingFields(extracted).length ? parseProductSafe(body.html ?? '', url) : {};
  const label = (fs: CoreField[]) => fs.map(f => FIELD_LABEL[f]).join(', ') || 'nothing';
  step.notes.push(`Extract: ${label(CORE_FIELDS.filter(f => extracted[f]))}`);
  const filled = CORE_FIELDS.filter(f => !extracted[f] && fromHtml[f]);
  if (filled.length) step.notes.push(`From page HTML: ${label(filled)}`);
  return merge(extracted, fromHtml);
}

/** Field names differ per shop; these are the variants seen so far. Add to them freely. */
function fromZenrowsParsed(p: any): Product {
  const title = first(p, 'product.full_name', 'product.title', 'product.name', 'name', 'title');
  const brand = first(p, 'product.brand.name', 'product.brand', 'brand');
  const amount = first(p,
    'pricing.current_price', 'pricing.price', 'pricing.sale_price',
    'price.current_price', 'price.amount', 'price.price', 'price.value', 'product.price', 'price');
  const currency = first(p, 'pricing.currency', 'price.currency', 'product.currency', 'currency');
  const image = first(p,
    'product.main_image_url', 'product.primary_image_url', 'product.image_url', 'product.image',
    'images.0.url', 'images.0');
  return clean({
    title: typeof title === 'string' ? withBrand(title, brand) : undefined,
    price: amount != null && typeof amount !== 'object' ? price(amount, currency) : undefined,
    imageUrl: typeof image === 'string' ? new URL(image, url0(p)).href : undefined,
  });
}

const preparing = new Set<string>();
async function prepareDomain(pageUrl: string) {
  const domain = new URL(pageUrl).hostname.replace(/^www\./, '');
  if (preparing.has(domain)) return;
  preparing.add(domain);
  try {
    const res = await fetch(`https://api.zenrows.com/v1/extract/prepared-domains?apikey=${config.lookup.zenrowsApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain, example_urls: [pageUrl] }),
    });
    console.log(`[lookup] asked ZenRows to prepare ${domain}: HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[lookup] couldn't ask ZenRows to prepare ${domain}: ${err}`);
  }
}

// ---------------------------------------------------------------- Zyte

async function zyte(url: string, step: Step, signal: AbortSignal): Promise<Product> {
  const res = await fetch('https://api.zyte.com/v1/extract', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(config.lookup.zyteApiKey + ':').toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url, product: true }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
  });
  const requestId = res.headers.get('request-id');
  if (requestId) step.requestIds = [requestId];
  if (!res.ok) throw new Error(`Zyte HTTP ${res.status}`);
  const p = (await res.json()).product ?? {};
  const probability = p.metadata?.probability;
  if (typeof probability === 'number') step.notes.push(`Zyte confidence: ${Math.round(probability * 100)}%`);
  const images = [p.mainImage, ...(p.images ?? [])].map(i => (typeof i === 'string' ? i : i?.url)).filter(Boolean);
  const result = clean({
    title: p.name ? withBrand(p.name, p.brand?.name ?? p.brand) : undefined,
    price: p.price ? price(p.price, p.currency ?? p.currencyRaw) : undefined,
    imageUrl: images.map(improveImage).find(Boolean),
  });
  if (p.price && !result.price) step.notes.push(`Ignored price "${p.price}": no currency`);
  return result;
}

// ---------------------------------------------------------------- helpers

export const FIELD_LABEL: Record<CoreField, string> = { title: 'name', price: 'price', imageUrl: 'photo' };

/** Fill b's fields into a where a has none. */
export const merge = (a: Product, b: Product): Product => clean({
  title: a.title ?? b.title, price: a.price ?? b.price, imageUrl: a.imageUrl ?? b.imageUrl,
});

// A price with no currency symbol or code is usually something else (Zyte once returned a
// product's star rating as its price), so ignore it.
const hasCurrency = (price: string) => /[^\d.,\s]/.test(price);

function clean(p: Product): Product {
  const out: Product = {};
  if (p.title?.trim()) out.title = p.title.trim().slice(0, 300);
  if (p.price?.trim() && hasCurrency(p.price)) out.price = p.price.trim().slice(0, 50);
  const img = p.imageUrl && improveImage(p.imageUrl);
  if (img) out.imageUrl = img;
  return out;
}

function parseProductSafe(html: string, url: string): Product {
  try { return parseProduct(html, url); } catch { return {}; }
}

/** First non-empty value at any of the dot paths ("images.0.url" indexes arrays). */
function first(obj: any, ...paths: string[]): any {
  for (const path of paths) {
    const v = path.split('.').reduce((o, k) => o?.[k], obj);
    if (v != null && v !== '' && !(Array.isArray(v) && v.length === 0)) return v;
  }
}
const url0 = (p: any) => first(p, 'product.canonical_url', 'product.product_url') ?? 'https://example.com/';

/** "Shelving unit" + brand "KALLAX" -> "KALLAX Shelving unit". */
function withBrand(name: string, brand: unknown): string {
  const b = typeof brand === 'string' ? brand.replace(/^(shop|visit the)\s+/i, '').replace(/\s+store$/i, '').trim() : '';
  return b && b.length < 40 && !name.toLowerCase().includes(b.toLowerCase().replace(/[®™]/g, '')) ? `${b} ${name}` : name;
}

/** Number + ISO code ("USD") or symbol ("£") -> "$13.59" / "£49.00". */
function price(amount: unknown, currency: unknown): string {
  const a = String(amount);
  const c = typeof currency === 'string' ? currency.trim() : undefined;
  if (c && /^[A-Z]{3}$/.test(c)) return formatPrice(a, c);
  const n = Number(a.replace(/,/g, ''));
  return c ? `${c}${Number.isFinite(n) ? n.toFixed(2) : a}` : a;
}

// Video thumbnails and 360° spinners that some shops list as product images.
const NOT_A_PHOTO = /boltdns\.net|brightcove|ytimg\.com|youtube\.com|vimeocdn|\.spin(\?|$)/i;

/** Skip video stills, and ask shop CDNs for a decent size instead of a thumbnail. */
export function improveImage(src: string): string | undefined {
  let u: URL;
  try { u = new URL(src); } catch { return undefined; }
  if (!/^https?:$/.test(u.protocol) || NOT_A_PHOTO.test(u.href)) return undefined;
  const host = u.hostname;
  if (host.endsWith('thdstatic.com')) u.pathname = u.pathname.replace(/_\d+\.jpg$/, '_1000.jpg'); // Home Depot
  if (host.endsWith('walmartimages.com')) ['odnHeight', 'odnWidth', 'odnBg'].forEach(k => u.searchParams.delete(k));
  if (host.endsWith('ikea.com') && u.searchParams.get('f')) u.searchParams.set('f', 'xl');
  if (host.endsWith('scene7.com') && !u.searchParams.has('wid')) u.searchParams.set('wid', '800'); // Target
  if (host.endsWith('bbystatic.com')) u.href = u.href.replace(/;maxHeight=\d+;maxWidth=\d+.*$/, ';maxHeight=800;maxWidth=800');
  return u.href;
}
