// The trailing slash keeps relative asset URLs inside the editor mount.
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/neon') {
      url.pathname = '/neon/';
      return Response.redirect(url, 308);
    }
    if (!url.pathname.startsWith('/neon/')) return new Response(null, { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const asset = new URL('https://tube-works.pages.dev');
    asset.pathname = url.pathname.slice('/neon'.length);
    asset.search = url.search;
    // Only forward static-asset request headers to the Pages origin.
    const headers = new Headers();
    for (const name of ['If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    return fetch(asset, { method: request.method, headers });
  }
};
