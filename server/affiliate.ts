// Affiliate links: on family views, shop links go through Skimlinks, which turns them into the
// shop's affiliate link if it has one (and just redirects if not). Stored URLs stay clean, and
// the editor shows them as they are. Off unless SKIMLINKS_ID is set.
import { config } from './config.ts';

export const affiliateOn = () => !!config.skimlinksId;

export function affiliateUrl(url: string | null): string | null {
  if (!url || !config.skimlinksId) return url;
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  if (!/^https?:$/.test(u.protocol) || u.hostname.endsWith('skimresources.com')) return url;
  return `https://go.skimresources.com/?${new URLSearchParams({ id: config.skimlinksId, xs: '1', url: u.href })}`;
}
