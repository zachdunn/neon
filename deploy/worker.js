export default {
  async fetch(request) {
    const url = new URL(request.url);
    const entry = url.pathname === '/neon' || url.pathname === '/neon/';
    if (!entry && !url.pathname.startsWith('/neon/')) return new Response(null, { status: 404 });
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
    const response = await fetch(asset, { method: request.method, headers });
    if (!entry || !response.ok || request.method === 'HEAD') return response;

    // Resolve Vite's entry URLs under the mount while keeping SVG fragment links local.
    const underMount = attribute => ({
      element(element) {
        const value = element.getAttribute(attribute);
        if (value?.startsWith('./')) element.setAttribute(attribute, '/neon/' + value.slice(2));
      }
    });
    const html = new HTMLRewriter()
      .on('script[src]', underMount('src'))
      .on('link[href]', underMount('href'));
    if (url.pathname.endsWith('/')) {
      // Existing visitors can have the previous permanent redirect to /neon/ cached.
      html.on('head', { element(head) {
        head.prepend('<script>history.replaceState(history.state,"","/neon"+location.search+location.hash)</script>', { html: true });
      } });
    }
    return html.transform(response);
  }
};
