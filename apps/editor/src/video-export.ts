// Encode a loop rendered frame by frame. Each frame gets an exact timestamp,
// so the video doesn't depend on how fast this machine renders, and the clip
// stops one frame short of the loop's start so players repeat it seamlessly.
// The editor imports this module on demand, so the muxer loads only on export.
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
  WebMOutputFormat,
  getFirstEncodableVideoCodec,
} from 'mediabunny';

export type VideoResult = { blob: Blob; extension: 'mp4' | 'webm' | 'gif' };

export async function encodeLoop({
  canvas,
  fps,
  frames,
  render,
  progress,
  signal,
  small = false,
}: {
  canvas: HTMLCanvasElement;
  fps: number;
  frames: number;
  /** Draw the frame at `time` seconds onto the canvas. */
  render: (time: number) => void;
  progress: (done: number) => void;
  signal: AbortSignal;
  /** Trade quality for size, for gallery previews. */
  small?: boolean;
}): Promise<VideoResult> {
  const { width, height } = canvas;
  const quality = small ? QUALITY_MEDIUM : QUALITY_HIGH;
  // H.264 in MP4 plays almost everywhere. Fall back to WebM where it can't be encoded.
  const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'vp8'], {
    width,
    height,
    quality,
    frameRate: fps,
  });
  if (!codec)
    throw new Error('This browser cannot encode video at ' + width + ' × ' + height + '.');
  const mp4 = codec === 'avc';
  const output = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const source = new CanvasSource(canvas, { codec, quality, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: fps });
  await output.start();
  try {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      render(i / fps);
      await source.add(i / fps, 1 / fps);
      progress((i + 1) / frames);
    }
    signal.throwIfAborted();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
  return {
    blob: new Blob([output.target.buffer!], { type: output.format.mimeType }),
    extension: mp4 ? 'mp4' : 'webm',
  };
}
