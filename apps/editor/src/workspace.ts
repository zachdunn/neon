import editorIcons from './editor-icons.svg?raw';
import { htmlInCanvas } from './html-surface';
import { surfaces, materialUrl, type Surface } from './surfaces';
import {
  animationPresets,
  tubeStyles,
  scenePresets,
  type TubeStyle,
  type ScenePreset,
} from '@neon-signs/sign';

const icon = (name: string) =>
  `<svg class="editor-icon" aria-hidden="true" focusable="false"><use href="#icon-${name}"/></svg>`;

const range = (
  label: string,
  id: string,
  min: number,
  max: number,
  step: number,
  value: number,
) => `
  <label class="range"><span>${label}</span><output for="${id}">${value}</output>
  <input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;

/** A group of radio buttons drawn as tiles. `art` is optional markup above each label. */
const tiles = (
  name: string,
  legend: string,
  options: { value: string; label: string; detail?: string; art?: string; title?: string }[],
  className = '',
  checkFirst = true,
) => `
  <fieldset class="tiles ${className}" id="${name}"><legend>${legend}</legend>${options
    .map(
      (o, i) => `<label class="tile"${o.title ? ` title="${o.title}"` : ''}>
    <input type="radio" name="${name}" value="${o.value}" ${checkFirst && i === 0 ? 'checked' : ''}>${o.art ?? ''}<span class="tile-label">${o.label}</span>${o.detail ? `<small>${o.detail}</small>` : ''}</label>`,
    )
    .join('')}</fieldset>`;

/** Fit a width:height frame inside the tile's 56 × 40 art box. */
export const frameStyle = (width: number, height: number) => {
  const scale = Math.min(56 / width, 40 / height);
  return `width:${Math.round(width * scale)}px;height:${Math.round(height * scale)}px`;
};
/** A short run of lettering in a style's glass: its color, thickness, glow and effect. */
const styleArt = (s: TubeStyle) =>
  `<svg class="style-art${s.effect ? ' effect-' + s.effect : ''}" viewBox="0 0 44 22" aria-hidden="true" style="--c:${s.color};--w:${(s.radius * 104).toFixed(2)};--g:${(s.emission * 1.5).toFixed(1)}px"><path d="M4 16C7 4 12 3 13 9S12 18 17 17 22 6 25 8 25 17 29 16 34 5 37 7 39 15 41 14"/><path class="core" d="M4 16C7 4 12 3 13 9S12 18 17 17 22 6 25 8 25 17 29 16 34 5 37 7 39 15 41 14"/></svg>`;
/** The scene's wall, dimmed to its room light, with a tube glowing by its bloom. */
const sceneArt = (s: ScenePreset) =>
  `<span class="scene-art${s.wall === 'floating' ? ' floating' : ''}" aria-hidden="true" style="--dim:${Math.max(0.05, Math.min(0.6, 0.6 - s.lighting.room * 0.9)).toFixed(2)};--bloom:${(2 + s.lighting.bloom * 7).toFixed(1)}px">${s.wall === 'floating' ? '' : `<img alt="" src="${materialUrl(s.wall)}">`}<i></i></span>`;
const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);
const frame = (width: number, height: number, id = '') =>
  `<span class="frame-art" aria-hidden="true"><span ${id ? `id="${id}" ` : ''}style="${frameStyle(width, height)}"></span></span>`;

const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const mod = mac ? '⌘' : 'Ctrl';
const keys = (...parts: string[]) => parts.map((part) => `<kbd>${part}</kbd>`).join('');
const shortcutGroups: [string, [string, string][]][] = [
  [
    'Tools',
    [
      [keys('V'), 'Select'],
      [keys('D'), 'Draw a tube'],
      [keys('T'), 'Add text'],
      [keys('O'), 'Orbit the camera'],
      [keys('S'), 'Switch Light and Shape'],
      [keys('P'), 'Power on or off'],
    ],
  ],
  [
    'Selection',
    [
      ['Click', 'Select an object'],
      [keys('Shift') + ' or ' + keys(mod) + ' click', 'Add or remove'],
      ['Drag on empty space', 'Select everything it crosses'],
      [keys(mod, 'A'), 'Select all'],
      [keys(mod, 'G'), 'Group'],
      [keys('Shift', mod, 'G'), 'Ungroup'],
      [keys('Delete'), 'Delete the selection'],
      ...(htmlInCanvas
        ? ([['Double-click text or ' + keys('Enter'), 'Retype text on the sign']] as [
            string,
            string,
          ][])
        : []),
    ],
  ],
  [
    'Editing',
    [
      [keys(mod, 'Z'), 'Undo'],
      [mac ? keys('Shift', mod, 'Z') : keys('Ctrl', 'Y'), 'Redo'],
      [keys(mod, 'V'), 'Paste SVG markup'],
      [keys('Esc'), 'Close the scene panel, then back to Orbit'],
      [keys('?'), 'Show this help'],
    ],
  ],
];
const agentTools: [string, string][] = [
  ['get_sign', 'Read the open sign: wall, lighting and every object'],
  ['add_text · add_tube · import_svg', 'Add lettering, a tube through points, or SVG art'],
  ['update_objects · delete_objects', 'Recolor, resize, move or remove objects'],
  ['set_scene · set_animation', 'Pick the wall and lighting, and animate the sign'],
  ['render_image', 'Look at the result, so the agent can check its work'],
  ['export_video · export_project', 'Download a loop or the project file'],
];
const helpDialog = `<dialog id="help-dialog" aria-labelledby="help-heading"><form method="dialog">
<div class="help-top"><h2 id="help-heading">Help</h2><button value="close" class="help-close" aria-label="Close">×</button></div>
<div class="help-tabs" role="tablist"><button type="button" role="tab" id="help-tab-keys" aria-controls="help-keys" aria-selected="true">Keyboard shortcuts</button><button type="button" role="tab" id="help-tab-agents" aria-controls="help-agents" aria-selected="false">Use with an agent</button></div>
<section id="help-keys" role="tabpanel" aria-labelledby="help-tab-keys" class="shortcut-groups">${shortcutGroups.map(([title, rows]) => `<div><h3>${title}</h3><dl>${rows.map(([key, action]) => `<div><dt>${key}</dt><dd>${action}</dd></div>`).join('')}</dl></div>`).join('')}</section>
<section id="help-agents" role="tabpanel" aria-labelledby="help-tab-agents" class="agent-guide" hidden>
<p>Neon publishes its editing tools through <a href="https://developer.chrome.com/docs/ai/webmcp" target="_blank" rel="noopener">WebMCP</a>, so an agent running in your browser can build a sign by calling them directly instead of clicking through the interface.</p>
<p class="agent-status" id="agent-status"></p>
<ol>
<li>In Chrome, open <code>chrome://flags/#enable-webmcp-testing</code>, turn on <strong>WebMCP for testing</strong>, and relaunch.</li>
<li>Reopen Neon. Its tools register as soon as the page loads.</li>
<li>Ask an agent that supports WebMCP, such as Gemini in Chrome, to make a sign. To call the tools by hand, try the <a href="https://chromewebstore.google.com/detail/model-context-tool-inspec/gbpdfapgefenggkahomfgkhfehlcenpd" target="_blank" rel="noopener">Model Context Tool Inspector</a> extension.</li>
</ol>
<p class="agent-prompt">“Make an <em>Open late</em> sign in pink Evening script on the brick wall with a slow flicker, then render it so I can see.”</p>
<h3>Tools</h3>
<dl class="agent-tools">${agentTools.map(([name, about]) => `<div><dt><code>${name}</code></dt><dd>${about}</dd></div>`).join('')}</dl>
<p class="hint">Each tool call is one undo step and saves like a manual edit.</p>
</section><label class="help-setting"><input id="show-metrics" type="checkbox"> Show performance metrics</label></form></dialog>`;

export const workspace = `${editorIcons}
<header><div class="identity"><h1><a id="home-link" href="./" aria-label="Neon home" title="Back to gallery"><svg class="neon-wordmark" viewBox="0 0 100 34" aria-hidden="true" focusable="false"><g transform="translate(8 4) skewX(-12)" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 25V3Q2 0 4 3L17 23Q19 26 19 23V1 M43 1H30Q26 1 26 5V21Q26 25 30 25H43 M30 13H40 M67 10V8Q67 1 59 1H57Q49 1 49 9V17Q49 25 57 25H59Q67 25 67 18V14 M74 25V3Q74 0 76 3L89 23Q91 26 91 23V1"/></g></svg></a></h1><span class="slash">/</span><button id="back" hidden title="Back to gallery">Gallery</button><button id="title" class="sign-title" title="Rename sign" disabled><span id="title-text"></span>${icon('edit-2')}</button><input id="title-input" class="sign-title-input" maxlength="60" autocomplete="off" aria-label="Sign name" hidden></div>
<nav class="switch" aria-label="Editor view"><button id="lit" aria-pressed="true">Light</button><button id="shape" aria-pressed="false">Shape</button></nav>
<div class="actions"><button id="new-sign" title="Start a new sign">New</button><button id="undo" aria-label="Undo" title="Undo (⌘Z / Ctrl+Z)" disabled>${icon('corner-up-left')}</button><button id="redo" aria-label="Redo" title="Redo (⇧⌘Z / Ctrl+Shift+Z)" disabled>${icon('corner-up-right')}</button>
<button class="solid" popovertarget="exports">Export</button><button class="help-button" data-help aria-label="Shortcuts and agent tools" title="Shortcuts and agent tools (?)">?</button><a class="repo-link" href="https://github.com/zachdunn/neon" target="_blank" rel="noopener" aria-label="Neon on GitHub" title="Neon on GitHub">${icon('github')}</a></div><div class="gallery-actions"><button id="gallery-svg" title="Choose, paste, or drop an SVG">Import SVG</button><button id="gallery-new" class="solid">New sign</button><button class="help-button" data-help aria-label="Shortcuts and agent tools" title="Shortcuts and agent tools (?)">?</button><a class="repo-link" href="https://github.com/zachdunn/neon" target="_blank" rel="noopener" aria-label="Neon on GitHub" title="Neon on GitHub">${icon('github')}</a></div></header>
<input id="svg-file" type="file" accept=".svg,image/svg+xml" hidden><main><section id="home" hidden><section id="resume" class="resume" hidden></section><div class="home-body"><small role="status" id="gallery-status"></small><section id="saved-section" aria-labelledby="saved-heading" hidden><h2 id="saved-heading">Your signs</h2><div class="gallery" id="saved-gallery"></div></section><section aria-labelledby="presets-heading"><h2 id="presets-heading">Starters</h2><div class="gallery" id="gallery"></div></section></div><footer class="site-footer"><p>Neon is a side project by <a href="https://zachdunn.com" rel="author">Zach Dunn</a>.</p><nav aria-label="About Neon"><a href="https://github.com/zachdunn/neon">Source on GitHub</a><a href="https://github.com/zachdunn/neon/blob/main/CREDITS.md">Credits</a><a href="https://github.com/zachdunn/neon/blob/main/LICENSE">MIT license</a></nav></footer></section>
<section class="editor" id="editor" hidden><div class="viewport" id="viewport">
<div id="render"></div><span id="performance-metrics" hidden></span><svg id="draft" viewBox="-3 -2 6 4" aria-label="Shape editing canvas"></svg>
<div id="compass" role="group" aria-label="Camera orientation" title="Drag to orbit · Click an axis to snap">
  <svg viewBox="-42 -42 84 84" aria-hidden="true">
    <circle r="32" fill="none" stroke="currentColor" opacity=".16"></circle>
    <line id="arm-x"/><line id="arm-y"/><line id="arm-z"/>
  </svg>
  <button id="axis-x" title="Right or left view" aria-label="Right or left view">X</button>
  <button id="axis-y" title="Top or bottom view" aria-label="Top or bottom view">Y</button>
  <button id="axis-z" title="Front or back view" aria-label="Front or back view">Z</button>
  <button id="angled" title="Drag to orbit · Click for three-quarter view">Perspective</button>
</div>
<div class="zoom-tools" role="group" aria-label="View controls"><button id="zoom-out" aria-label="Zoom out">${icon('minus')}</button><button id="zoom-in" aria-label="Zoom in">${icon('plus')}</button><button id="reset-view" title="Restore front view and starting zoom" aria-label="Reset view">${icon('maximize')}<span>Reset view</span></button><button id="layers-toggle" title="Show layers" aria-label="Layers" aria-controls="layers-panel" aria-expanded="false">${icon('layers')}<span>Layers</span></button></div>
<aside id="layers-panel" aria-labelledby="layers-heading" hidden><div class="layers-top"><h2 id="layers-heading">Layers</h2><button id="layers-close" aria-label="Close layers" title="Close layers">×</button></div><div class="layers" id="layers"></div><p id="layers-empty" class="hint" hidden>Nothing here yet. Draw a tube or add text to start.</p></aside>
<div id="selection-marquee" hidden></div><div id="selection-frame" hidden></div><div class="view-tools"><button id="animate" popovertarget="animation-menu" title="Animate the sign">${icon('zap')}<span id="animate-label">Animate</span></button><button id="power">${icon('power')}Power</button></div>
<nav class="tools" aria-label="Editor tools"><button id="orbit" title="Drag to orbit in Light view (Esc)">${icon('globe')}Orbit</button><button id="select" title="Select an item or drag across items to select them · Shift- or ⌘-click to add or remove · ⌘A selects all">${icon('mouse-pointer')}Select</button><button id="draw">${icon('edit-2')}Draw</button><button id="text-tool">${icon('type')}Text</button><button id="import-svg" title="Choose, paste, or drop an SVG" aria-label="Import SVG">${icon('upload')}SVG</button></nav>
<div id="object-bar" hidden><label class="chip" title="Glass color"><input id="color" type="color" aria-label="Glass color"></label>
<button id="object-settings" aria-label="Object settings" title="Object settings">${icon('sliders')}</button><div id="multi-bar" hidden><span id="multi-count" role="status"></span><button id="make-group" title="Group (⌘G / Ctrl+G)" class="solid">Group</button></div></div><small id="status" role="status"></small></div>
<div class="scene-drawer"><button id="scene-toggle" class="panel-icon" aria-label="Open scene panel" title="Open scene panel" aria-controls="scene-menu" aria-expanded="false">${icon('chevron-right')}</button>
<aside class="popover scene" id="scene-menu" aria-label="Scene and object settings" inert><div class="pane" id="scene-pane"><h2 id="scene-heading">Scene</h2>
${tiles(
  'scene-preset',
  'Setting',
  scenePresets.map((s) => ({
    value: s.id,
    label: s.name,
    art: sceneArt(s),
    detail: capitalize(s.about),
  })),
  'scene-presets',
  false,
)}<details class="customize" id="scene-custom"><summary><span>Customize</span><small id="custom-summary"></small>${icon('chevron-right')}</summary><div class="customize-body">
<fieldset class="wall-picker" id="wall"><legend>Wall <small id="wall-name"></small></legend>
${(Object.keys(surfaces) as Surface[])
  .map(
    (surface) => `<label class="wall-choice" title="${surfaces[surface]}">
  <input type="radio" name="wall" value="${surface}" id="wall-${surface}">
  <span class="wall-sample" aria-hidden="true">${surface === 'floating' ? '' : `<img alt="" src="${materialUrl(surface)}">`}</span>
  <span class="sr-only">${surfaces[surface]}</span></label>`,
  )
  .join('')}
</fieldset>
<label><input id="show-mounts" type="checkbox" checked> Mounting brackets</label>
${range('Wall gap', 'gap', 0.12, 0.7, 0.02, 0.22)}${range('Bloom', 'bloom', 0, 2, 0.05, 0.65)}${range('Room light', 'room', 0, 1, 0.02, 0.22)}${range('Exposure', 'exposure', 0.4, 2, 0.05, 1)}${range('Light spill', 'spill', 0, 2, 0.05, 1)}
<button id="scene-reset" hidden></button></div></details></div>
<section class="pane object" id="object-menu" aria-labelledby="object-title" hidden><button id="object-back" title="Back to scene settings">${icon('chevron-right')}Scene</button><h2 id="object-title">Tube</h2>
${tiles(
  'tube-style',
  'Style',
  tubeStyles.map((s) => ({
    value: s.id,
    label: s.name,
    art: styleArt(s),
    title: capitalize(s.about),
  })),
  'tube-styles',
  false,
)}<label id="svg-style-row" hidden>SVG style<select id="svg-style"><option value="solid">Solid</option><option value="outline">Outline</option></select></label>${range('Radius', 'diam', 0.008, 0.07, 0.002, 0.025)}${range('Brightness', 'emit', 0, 5, 0.1, 2)}${range('Depth', 'depth', -0.05, 0.5, 0.01, 0)}
<label>Animation<select id="object-effect"><option value="">Same as sign</option>${animationPresets.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label>
<label id="smoothing-label">Freehand smoothing<select id="smoothing"><option value="0">Off</option><option value="0.10">Light</option><option value="0.22">Strong</option></select></label>
<button id="ungroup" title="Ungroup (⇧⌘G / Ctrl+Shift+G)" hidden>Ungroup</button>
<div><button id="duplicate">${icon('copy')}Duplicate</button><button id="delete">${icon('trash-2')}<span id="delete-label">Delete</span></button></div></section></aside></div>
<section class="popover animation" id="animation-menu" popover><h2>Animation</h2>
${tiles(
  'anim-preset',
  'Effect',
  animationPresets.map((p) => ({
    value: p.id,
    label: p.name,
    art: `<span class="effect-art effect-${p.id}" aria-hidden="true"><i></i><i></i><i></i></span>`,
  })),
  'effects',
)}
<small id="anim-about" class="hint"></small><small id="anim-mixed" class="hint" hidden>Some objects run their own effect. Change it in each object's settings.</small>
${range('Loop length (seconds)', 'anim-period', 1, 12, 0.5, 4)}${range('Strength', 'anim-amount', 0, 1, 0.05, 0.8)}
<div class="anim-actions"><button id="anim-shuffle" title="Pick different parts and moments">Shuffle</button><button id="anim-play" aria-pressed="true" title="Pause or play the preview">Pause</button></div>
<button id="anim-video" class="solid">Export video…</button></section>
<section class="popover export-menu" id="exports" popover><h2>Export</h2><div class="export-grid">
${[
  ['png', 'image', 'Image', 'PNG of this view'],
  ['video', 'film', 'Video', 'MP4 or GIF loop'],
  ['glb', 'box', '3D model', 'GLB for 3D apps'],
  ['json', 'file-text', 'Project', 'JSON to open again'],
]
  .map(
    ([id, glyph, label, detail]) =>
      `<button id="${id}" class="export-tile">${icon(glyph)}<span class="tile-label">${label}</span><small>${detail}</small></button>`,
  )
  .join('')}
</div></section>
<dialog id="new-dialog" aria-labelledby="new-heading"><form method="dialog">
<h2 id="new-heading">Start a new sign?</h2><p>Start with a blank canvas and fresh scene settings. Your saved signs are available in the gallery.</p>
<div><button value="cancel" autofocus>Cancel</button><button class="solid" value="clear">Start new sign</button></div>
</form></dialog>
<dialog id="video-dialog" aria-labelledby="video-heading"><form id="video-form">
<h2 id="video-heading">Export video</h2><p id="video-note"></p>
${tiles(
  'video-format',
  'Format',
  [
    { value: 'mp4', label: 'MP4', detail: 'Smooth, full color' },
    { value: 'gif', label: 'GIF', detail: 'Plays anywhere' },
  ],
  'formats',
)}
${tiles(
  'video-size',
  'Size',
  [
    { value: 'view', label: 'View', detail: 'As you see it', art: frame(16, 10, 'view-frame') },
    { value: '1080x1080', label: 'Square', detail: '1080 × 1080', art: frame(1, 1) },
    { value: '1080x1920', label: 'Story', detail: '1080 × 1920', art: frame(9, 16) },
    { value: '1920x1080', label: 'Wide', detail: '1920 × 1080', art: frame(16, 9) },
  ],
  'sizes',
)}
<div id="video-repeats-row">${tiles(
  'video-repeats',
  'Length',
  [
    { value: '1', label: '1 loop' },
    { value: '2', label: '2 loops' },
    { value: '3', label: '3 loops' },
  ],
  'segmented',
)}</div>
<progress id="video-progress" max="1" value="0" hidden></progress><small id="video-status" role="status"></small>
<div class="text-actions"><button type="button" id="video-cancel">Cancel</button><button class="solid" type="submit" id="video-start">Export</button></div></form></dialog>
<dialog id="text-dialog" aria-labelledby="text-title"><form id="text-form">
<label id="text-title" for="sign-text">Sign text</label>
<input id="sign-text" maxlength="32" required autocomplete="off" placeholder="After Hours">
<fieldset class="letter-styles"><legend>Lettering style</legend>
${[
  ['evening', 'Evening Script', 'Sacramento study'],
  ['hershey', 'Hershey Script', 'Single-stroke script'],
  ['outline', 'Classic Outline', 'Double-edge lettering'],
]
  .map(
    ([key, name, detail], i) =>
      `<label class="letter-choice"><input type="radio" name="letter-style" value="${key}" ${i === 0 ? 'checked' : ''}><span><strong>${name}</strong><small>${detail}</small></span><svg id="preview-${key}" aria-hidden="true"></svg></label>`,
  )
  .join('')}
</fieldset><small id="text-error" role="status"></small><div class="text-actions"><button type="button" id="cancel-text">Cancel</button><button class="solid" type="submit" id="add-text">Add text</button></div></form></dialog></section></main>${helpDialog}`;
