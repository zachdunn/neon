# Neon

Design a neon sign in the browser. Draw a tube, set type in monoline script, or import an SVG. Switch between **Shape** to edit the paths and **Light** to orbit the sign and see how it lights the wall. Export a PNG, a GLB model, or the project as JSON.

[Open the editor](https://zachdunn.com/neon) · [Try the plant-wall sign](https://zachdunn.com/neon#live-laugh-love)

![Three lines of warm-white script on a leafy plant wall in the Light editor](docs/images/plant-wall.jpg)

## Share a preset

Choose a card in the gallery and copy the address, or copy the card’s link directly. Opening the link starts a fresh copy of that preset. Edits save automatically in this browser. Reload to continue, or open any earlier draft under **Your saved signs** in the gallery. Export the project as JSON for a separate copy.

![The gallery with four starter signs and a blank canvas](docs/images/gallery.jpg)

## Run locally

This project uses [pnpm](https://pnpm.io). The version is pinned in `package.json`, so with [Corepack](https://nodejs.org/api/corepack.html) enabled (`corepack enable`) the right one runs automatically. Node 24 is pinned in `.node-version`.

```sh
pnpm install
pnpm dev
```

Run `pnpm typecheck` to check TypeScript and `pnpm build:worker` to create the production build.

## Deployment

Cloudflare Workers Builds watches `main`, runs `pnpm build:worker`, and deploys `dist-worker` to the `neon-editor` Worker. The [Wrangler configuration](wrangler.jsonc) mounts the static assets at [zachdunn.com/neon](https://zachdunn.com/neon).
