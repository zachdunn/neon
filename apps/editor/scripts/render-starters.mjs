// Renders each starter sign's gallery still and loop with the editor's own
// renderer, into public/previews. Rerun it after changing a starter preset.
//
//   pnpm dev                                  # in another terminal
//   node apps/editor/scripts/render-starters.mjs [http://localhost:5173/]
//
// Needs Playwright with Chromium (resolvable from here or NODE_PATH) and
// ffmpeg with libx264, which turns Chromium's WebM into an MP4 that plays
// everywhere.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'http://localhost:5173/';
const out = fileURLToPath(new URL('../public/previews/', import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const scratch = mkdtempSync(join(tmpdir(), 'neon-previews-'));
const decode = (dataUrl) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(base);
await page.waitForFunction(() => 'neonStarters' in window);
const slugs = await page.evaluate(() => window.neonStarters);
for (const slug of slugs) {
  await page.goto(base + 'sign/' + slug);
  await page.waitForFunction(() => 'neonRenderPreview' in window);
  await page.waitForTimeout(1500);
  const preview = await page.evaluate(() => window.neonRenderPreview());
  writeFileSync(join(out, slug + '.webp'), decode(preview.poster));
  if (preview.video) {
    const raw = join(scratch, slug + (preview.type?.includes('mp4') ? '.mp4' : '.webm'));
    writeFileSync(raw, decode(preview.video));
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      raw,
      '-an',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '27',
      '-preset',
      'slow',
      '-movflags',
      '+faststart',
      join(out, slug + '.mp4'),
    ]);
  }
  console.log('Rendered', slug);
}
await browser.close();
rmSync(scratch, { recursive: true, force: true });
