// Encode a loop as an animated GIF. The editor imports this module on demand.
// Neon glow is smooth gradients, which GIF's 256 colors can only approximate,
// so one palette is built from frames across the loop and shared by all of
// them: colors stay put instead of shimmering from frame to frame. After the
// first frame, pixels that didn't change are left transparent so the wall
// behind the sign is stored once.
import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type { VideoResult } from './video-export';

// Leave a pixel alone when it is this close to what is already showing.
const tolerance = 10;

export async function encodeGif({
  canvas,
  fps,
  frames,
  render,
  progress,
  signal,
}: {
  canvas: HTMLCanvasElement;
  fps: number;
  frames: number;
  render: (time: number) => void;
  progress: (done: number) => void;
  signal: AbortSignal;
}): Promise<VideoResult> {
  const { width, height } = canvas;
  const reader = document.createElement('canvas');
  reader.width = width;
  reader.height = height;
  const context = reader.getContext('2d', { willReadFrequently: true })!;
  const pixels: Uint8ClampedArray[] = [];
  for (let i = 0; i < frames; i++) {
    signal.throwIfAborted();
    render(i / fps);
    context.drawImage(canvas, 0, 0);
    pixels.push(context.getImageData(0, 0, width, height).data);
    progress((0.8 * (i + 1)) / frames);
    // Let the page paint the progress bar.
    if (i % 4 === 3) await new Promise(requestAnimationFrame);
  }
  const samples = Math.min(8, frames);
  const sample = new Uint8ClampedArray(width * height * 4 * samples);
  for (let s = 0; s < samples; s++)
    sample.set(pixels[Math.floor((s * frames) / samples)], s * width * height * 4);
  const palette = quantize(sample, 255);
  const clear = palette.length;
  palette.push([0, 0, 0]);
  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  // What a viewer currently sees, so near-identical pixels can stay put.
  const shown = new Uint8ClampedArray(width * height * 3);
  for (let i = 0; i < frames; i++) {
    signal.throwIfAborted();
    const rgba = pixels[i];
    const index = applyPalette(rgba, palette.slice(0, clear));
    for (let j = 0; j < index.length; j++) {
      const r = rgba[j * 4],
        g = rgba[j * 4 + 1],
        b = rgba[j * 4 + 2];
      if (
        i &&
        Math.abs(r - shown[j * 3]) <= tolerance &&
        Math.abs(g - shown[j * 3 + 1]) <= tolerance &&
        Math.abs(b - shown[j * 3 + 2]) <= tolerance
      ) {
        index[j] = clear;
        continue;
      }
      const [pr, pg, pb] = palette[index[j]];
      shown[j * 3] = pr;
      shown[j * 3 + 1] = pg;
      shown[j * 3 + 2] = pb;
    }
    gif.writeFrame(index, width, height, {
      palette,
      delay,
      repeat: 0,
      ...(i && { transparent: true, transparentIndex: clear, dispose: 1 }),
    });
    progress(0.8 + (0.2 * (i + 1)) / frames);
    if (i % 8 === 7) await new Promise(requestAnimationFrame);
  }
  gif.finish();
  return { blob: new Blob([gif.bytes()], { type: 'image/gif' }), extension: 'gif' };
}
