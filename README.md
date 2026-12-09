# Neon

Design a neon sign in the browser. Draw a tube, set type in monoline script, or import an SVG. Switch between **Shape** to edit the paths and **Light** to orbit the sign and see how it lights the wall. Animate it with a flicker, buzz, sequence, pulse or chase that loops seamlessly, for the whole sign or one object at a time. Export a looping MP4 or GIF, a PNG, a GLB model, or the project as JSON.

[Open the editor](https://zachdunn.com/neon) · [Try the plant-wall sign](https://zachdunn.com/neon#live-laugh-love)

![Three lines of warm-white script on a leafy plant wall in the Light editor](docs/images/plant-wall.jpg)

## Share a preset

Choose a card in the gallery and copy the address, or copy the card’s link directly. Opening the link starts a fresh copy of that preset. Edits save automatically in this browser. Reload to continue, or open any earlier draft under **Your saved signs** in the gallery. Export the project as JSON for a separate copy.

![The gallery with four starter signs and a blank canvas](docs/images/gallery.jpg)

## Agent tools (WebMCP)

The editor registers [WebMCP](https://webmachinelearning.github.io/webmcp/) tools, so a browser agent can build a sign without clicking through the UI. Browsers without WebMCP skip this. In Chrome, enable `chrome://flags/#enable-webmcp-testing` to try it locally.

| Tool | What it does |
| --- | --- |
| `get_sign` | Describe the open sign: wall, lighting and every object with its id and bounds |
| `open_preset` | Start from a gallery preset |
| `add_text` | Set a line of lettering in Evening, Hershey or outline style |
| `add_tube` | Draw a tube through a list of points, open or closed |
| `import_svg` | Turn SVG markup into neon |
| `update_objects` | Recolor, resize, brighten, move or give objects their own animation effect |
| `delete_objects` | Remove objects |
| `set_scene` | Rename the sign, pick the wall, switch the power and tune lighting |
| `set_animation` | Pick a looping effect, its length, strength and seed |
| `undo` | Undo or redo one step |
| `export_project` / `load_project` | Save and restore the project JSON |
| `render_image` | Return a JPEG of the current view, optionally at a moment in the animation, so the agent can check its work |
| `export_video` | Render the animation loop to MP4 (or WebM) or GIF and download it |

Every edit is one undo step and autosaves like a manual edit.

## Run locally

This project uses [pnpm](https://pnpm.io). The version is pinned in `package.json`, so with [Corepack](https://nodejs.org/api/corepack.html) enabled (`corepack enable`) the right one runs automatically. Node 24 is pinned in `.node-version`.

```sh
pnpm install
pnpm dev
```

Run `pnpm typecheck` to check TypeScript in every package and `pnpm build:worker` to create the production build.

## Project layout

| Path | Package | What's in it |
| --- | --- | --- |
| `apps/editor` | `@neon-signs/editor` | The web app: three.js scene, Shape and Light editors, gallery, autosave and WebMCP tools |
| `packages/sign` | `@neon-signs/sign` | The sign model with no UI: tubes, lettering, tube paths, SVG import, presets and wall finishes |

`@neon-signs/sign` ships TypeScript source and the editor imports it directly, so there's no separate build step.

## Contributing

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org). See [AGENTS.md](AGENTS.md).

## Deployment

Cloudflare Workers Builds watches `main`, runs `pnpm build:worker`, and deploys `apps/editor/dist-worker` to the `neon-editor` Worker. The [Wrangler configuration](wrangler.jsonc) mounts the static assets at [zachdunn.com/neon](https://zachdunn.com/neon).

## License

[MIT](LICENSE). Fonts, icons and textures are credited in [CREDITS.md](CREDITS.md).
