# Neon Sign Editor

Design a neon sign in the browser. Bend glass tubes by hand, set a line of script, or import an SVG logo, then hang it on brick, marble, a plant wall or a billboard and see how it lights the wall. Animate it and export a looping video.

[Open the editor](https://zachdunn.com/neon) · [Try the plant-wall sign](https://zachdunn.com/neon#live-laugh-love)

![Live laugh love in warm-white script on a plant wall, with the scene panel open](docs/images/editor.jpg)

- **Light** orbits the sign in 3D with real glow, wall spill and shadows. **Shape** is a flat drafting view for drawing tubes and dragging points.
- Pick one object or several (Shift- or ⌘-click, drag a box, or ⌘A) to recolor, resize, duplicate or group them.
- Animate the whole sign or one object at a time: flicker, buzz, sequence, pulse or chase, in a loop that repeats seamlessly.
- Export a PNG, an MP4 or GIF loop, a GLB model, or the project as JSON.
- Signs save automatically in your browser and show up in the gallery with a rendered preview.
- Press <kbd>?</kbd> in the editor for keyboard shortcuts and a guide to using it with an agent.

<p>
  <img src="docs/images/shape.jpg" width="49%" alt="Shape view with two words selected together">
  <img src="docs/images/animate.jpg" width="49%" alt="The animation menu with a tile for each effect">
</p>

![The gallery with the latest sign and the starter signs](docs/images/gallery.jpg)

## Use it with an agent (WebMCP)

The editor registers [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools, so an agent in your browser can build a sign by calling them instead of clicking through the UI. Browsers without WebMCP skip this.

1. In Chrome, open `chrome://flags/#enable-webmcp-testing`, turn on **WebMCP for testing**, and relaunch.
2. Open [the editor](https://zachdunn.com/neon). The tools register when the page loads. The **?** menu's "Use with an agent" tab confirms whether your browser exposes them.
3. Ask an agent that supports WebMCP, such as Gemini in Chrome, for a sign. For example: _"Make an Open late sign in pink Evening script on the brick wall with a slow flicker, then render it so I can see."_ To call tools by hand, use the [Model Context Tool Inspector](https://chromewebstore.google.com/detail/model-context-tool-inspec/gbpdfapgefenggkahomfgkhfehlcenpd) extension.

A good agent loop is `get_sign` to read the sign, a few edits, then `render_image` to check the result.

| Tool                              | What it does                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `get_sign`                        | Describe the open sign: wall, lighting and every object with its id and bounds                              |
| `open_preset`                     | Start from a gallery preset                                                                                 |
| `add_text`                        | Set a line of lettering in Evening, Hershey or outline style                                                |
| `add_tube`                        | Draw a tube through a list of points, open or closed                                                        |
| `import_svg`                      | Turn SVG markup into neon                                                                                   |
| `update_objects`                  | Recolor, resize, brighten, move or give objects their own animation effect                                  |
| `delete_objects`                  | Remove objects                                                                                              |
| `set_scene`                       | Rename the sign, pick the wall, switch the power and tune lighting                                          |
| `set_animation`                   | Pick a looping effect, its length, strength and seed                                                        |
| `undo`                            | Undo or redo one step                                                                                       |
| `export_project` / `load_project` | Save and restore the project JSON                                                                           |
| `render_image`                    | Return a JPEG of the current view, optionally at a moment in the animation, so the agent can check its work |
| `export_video`                    | Render the animation loop to MP4 (or WebM) or GIF and download it                                           |

Every edit is one undo step and autosaves like a manual edit.

## Run locally

Neon uses [pnpm](https://pnpm.io) (pinned in `package.json`, so `corepack enable` picks it up) and Node 24.

```sh
pnpm install
pnpm dev
```

`pnpm typecheck` checks every package and `pnpm build:worker` makes the production build.

## Project layout

| Path            | Package              | What's in it                                                                                   |
| --------------- | -------------------- | ---------------------------------------------------------------------------------------------- |
| `apps/editor`   | `@neon-signs/editor` | The web app: three.js scene, Shape and Light editors, gallery, autosave and WebMCP tools       |
| `packages/sign` | `@neon-signs/sign`   | The sign model with no UI: tubes, lettering, tube paths, SVG import, presets and wall finishes |

## Contributing

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org). [AGENTS.md](AGENTS.md) has the commands, deployment notes and conventions.

## License

[MIT](LICENSE). Fonts, icons and textures are credited in [CREDITS.md](CREDITS.md).
