// A tiny History-API router: enough for a handful of pages, no dependency.

export const route = $state({ path: location.pathname });

export function navigate(to: string) {
  history.pushState(null, '', to);
  route.path = new URL(to, location.origin).pathname;
  window.scrollTo(0, 0);
}

window.addEventListener('popstate', () => { route.path = location.pathname; });

// Intercept clicks on internal <a href="/..."> links. Auth routes need a real page load.
const SERVER_PATHS = ['/login', '/signup', '/logout', '/callback'];
document.addEventListener('click', e => {
  const a = (e.target as Element).closest?.('a');
  if (!a || a.target || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || SERVER_PATHS.some(p => url.pathname.startsWith(p))) return;
  e.preventDefault();
  navigate(url.pathname + url.search + url.hash);
});

/** Match "/lists/:id" style patterns. Returns params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  const optional = p.filter(x => x.endsWith('?')).length;
  if (s.length > p.length || s.length < p.length - optional) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const key = p[i].replace(/\?$/, '');
    if (key.startsWith(':')) { if (s[i] !== undefined) params[key.slice(1)] = decodeURIComponent(s[i]); }
    else if (key !== s[i]) return null;
  }
  return params;
}
