// Amazon short links (a.co/d/..., amzn.to/...) are flaky to open and to scrape. Each is just a
// redirect, so ask for it once without following it and read where it points: no Amazon page is
// loaded. (a.co answers GET with a 301 at once, but leaves HEAD hanging.)

const SHORT_HOSTS = ['a.co', 'amzn.to', 'amzn.eu', 'amzn.asia'];
const isShort = (u: URL) => SHORT_HOSTS.includes(u.hostname.replace(/^www\./, ''));

export const isShortLink = (url: string) => { try { return isShort(new URL(url)); } catch { return false; } };

/** "https://www.amazon.com/dp/B0049C2S32?ref=...&rsd=..." -> "https://www.amazon.com/dp/B0049C2S32". */
export function cleanAmazonUrl(url: string): string {
  const u = new URL(url);
  if (!/(^|\.)amazon\.[a-z.]+$/.test(u.hostname)) return url;
  const asin = u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1];
  return asin ? `https://${u.hostname}/dp/${asin.toUpperCase()}` : url;
}

/** Where a short link points (tidied up), or null if it isn't one or couldn't be resolved. */
export async function expandShortLink(url: string): Promise<string | null> {
  let u = new URL(url);
  if (!isShort(u)) return null;
  for (let hop = 0; hop < 3 && isShort(u); hop++) {
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    await res.body?.cancel();
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!location) return null;
    u = new URL(location, u);
  }
  return isShort(u) || !/^https?:$/.test(u.protocol) ? null : cleanAmazonUrl(u.href);
}
