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

Cloudflare Workers Builds watches `main` in `zachdunn/neon`. It runs
`npm run build:worker` and deploys the static files in `dist-worker` to
`neon-editor` using the root Wrangler configuration. The editor lives at
<https://zachdunn.com/neon>. The two entry paths serve the same HTML.

The existing Pages project uses `npm run build` for its root-mounted copy.
