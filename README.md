# Tube Works

A mobile-friendly 3D neon sign studio. Private during development.

## Development

```sh
npm install
npm run dev
npm run build
```

The first milestone uses Three.js, real tube geometry, distributed point lights, editable strokes, and a starter gallery. WebGPU, licensed stroke fonts, bloom and advanced exports are tracked as follow-up work.

## Production

Cloudflare Pages builds `main` into `tube-works.pages.dev`. The `neon-editor`
Worker in `deploy/worker.js` mounts that build at <https://zachdunn.com/neon/>.
Its zone routes are `zachdunn.com/neon` and `zachdunn.com/neon/*`.
The relative Vite base lets the same build serve both URLs.
