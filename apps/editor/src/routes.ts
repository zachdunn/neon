// Addresses for the gallery and the signs it opens.
//
//   <root>             the gallery
//   <root>/new         a blank sign
//   <root>/sign/<slug> a starter sign
//
// The root is wherever the app is served from: `/neon` when deployed and `/`
// in development. This module ships in the entry chunk, which sits one folder
// below the root (`src/` in development, `assets/` in a build), so the root is
// resolved from this file's own URL rather than from the page's address.

const root = new URL('../', import.meta.url).pathname.replace(/\/$/, '');

/** The address of the gallery (no slug), a blank sign (`blank`) or a starter. */
export function routeUrl(slug?: string): URL {
  const path = !slug ? root || '/' : slug === 'blank' ? root + '/new' : root + '/sign/' + slug;
  const url = new URL(path, location.origin);
  url.search = location.search;
  return url;
}

/** The slug the current address names: `blank` for a new sign, or '' for the gallery. */
export function routeSlug(): string {
  const path = location.pathname.slice(root.length).replace(/\/$/, '');
  if (path === '/new') return 'blank';
  const match = /^\/sign\/([\w-]+)$/.exec(path);
  return match ? match[1] : '';
}

/**
 * Rewrite an address from the old hash style (`/neon#cosmic-diner`) to its
 * path, keeping the history entry, so existing links and bookmarks still work.
 */
export function upgradeHashRoute() {
  const slug = /^#([\w-]+)$/.exec(location.hash)?.[1];
  if (!slug || routeSlug()) return;
  history.replaceState(history.state, '', routeUrl(slug));
}
