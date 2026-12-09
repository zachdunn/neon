# AGENTS.md

Guidance for coding agents and contributors working in this repository.

## Project

Neon is a browser editor for neon signs, built with Vite, TypeScript and three.js. It's a pnpm workspace:

- `apps/editor` (`@neon-signs/editor`): the web app. `src/main.ts` holds editor state and UI wiring; `src/webmcp.ts` exposes WebMCP tools for browser agents.
- `packages/sign` (`@neon-signs/sign`): the sign model with no UI (tubes, lettering, tube paths, SVG import, presets, wall finishes). It ships TypeScript source; there's no build step.

## Commands

Use pnpm. The version is pinned in `package.json` (`corepack enable` picks it up) and Node in `.node-version`.

- `pnpm install`
- `pnpm dev`: run the editor locally
- `pnpm typecheck`: type-check every package
- `pnpm lint`: lint with Oxlint (`.oxlintrc.json`); warnings fail too
- `pnpm format`: format with Oxfmt (`.oxfmtrc.json`); `pnpm format:check` checks without writing
- `pnpm build:worker`: production build into `apps/editor/dist-worker`
- `node apps/editor/scripts/render-starters.mjs <dev server url>`: re-render the starter signs' gallery stills and loops into `apps/editor/public/previews`. Run it after changing a starter preset. It needs `pnpm dev` running, Playwright with Chromium, and ffmpeg.

Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm build` before you open a pull request. CI runs all four, plus `pnpm build:worker`.

## Deployment

Cloudflare Workers Builds deploys `main` to the `neon-editor` Worker at zachdunn.com/neon, using the root `wrangler.jsonc`. Its build command is `pnpm build:worker`, set in the Cloudflare dashboard. If you move build output or rename that script, update the dashboard too.

The editor uses path routes (`/neon`, `/neon/new`, `/neon/sign/<slug>`, built in `apps/editor/src/routes.ts`). Each one must also be listed in `apps/editor/deploy/_redirects`, which serves `index.html` for it; any other path gets the 404 page. Old hash links (`/neon#<slug>`) are rewritten to their path on load.

## Commits and pull requests

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) for every commit message and every pull request title. Pull requests are squash-merged, so the title becomes the commit on `main`.

```
<type>(<optional scope>): <summary>
```

- Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `style`, `test`, `build`, `ci`, `chore`, `revert`.
- Scopes, when they help: `editor`, `sign`, `webmcp`, `deps`, `deploy`.
- Write the summary in the imperative and lower case, with no trailing period, in 72 characters or fewer: `feat(editor): add a marble wall finish`.
- Mark breaking changes with `!` after the type or scope, and explain them in a `BREAKING CHANGE:` footer.
- Use the body to explain why, when the summary doesn't make that obvious.
