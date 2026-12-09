import { displayTubes, animator, animates, type Project, type Animator } from '@neon-signs/sign';
import { materialUrl } from './surfaces';

const NS = 'http://www.w3.org/2000/svg';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let uid = 0;

/** CSS background for a sign's wall finish, darkened so the glass reads. */
export function wallBackground(wall: Project['wall'], shade = 0.55) {
  if (wall === 'floating') return 'radial-gradient(120% 90% at 50% 45%,#1d1c26,#0b0b10)';
  const tint = `#060608${Math.round(shade * 255)
    .toString(16)
    .padStart(2, '0')}`;
  return `linear-gradient(${tint},${tint}),url("${materialUrl(wall)}") center/cover`;
}

/** A sign's picture in the gallery, which can run its loop on demand. */
export type SignArt = { element: Element; animated: boolean; play(): void; pause(): void };

/**
 * Draws a sign as lit SVG glass: a blurred halo, the tube's colour and a hot
 * core. Animated signs run the same animator as the editor and video export,
 * so a thumbnail flickers exactly like the exported loop.
 */
export function signArt(
  project: Project,
  { pad = 0.14, glow = 1, minAspect = 0 }: { pad?: number; glow?: number; minAspect?: number } = {},
): SignArt {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sign-art');
  const filter = 'sign-glow-' + ++uid;
  const defs = document.createElementNS(NS, 'defs');
  svg.append(defs);
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const parts: { id: string; group: SVGGElement; bands: SVGPathElement[] }[] = [];
  for (const tube of project.tubes) {
    const group = document.createElementNS(NS, 'g');
    const bands: SVGPathElement[] = [];
    for (const t of displayTubes(tube)) {
      const d = [t.points, ...(t.holes ?? [])]
        .map(
          (points) =>
            points
              .map(([x, y], i) => {
                left = Math.min(left, x - t.radius);
                right = Math.max(right, x + t.radius);
                top = Math.min(top, -y - t.radius);
                bottom = Math.max(bottom, -y + t.radius);
                return (i ? 'L' : 'M') + x + ' ' + -y;
              })
              .join(' ') + (t.holes ? 'Z' : ''),
        )
        .join(' ');
      const layer = (width: number, color: string, className: string) => {
        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', d);
        path.setAttribute('class', className);
        // Filled SVG shapes keep their colour; a white core would wash them out.
        path.setAttribute('fill', t.holes && className !== 'core' ? color : 'none');
        path.setAttribute('fill-rule', 'evenodd');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', String(width));
        group.append(path);
        return path;
      };
      const halo = layer(2 * t.radius * 5, t.color, 'halo');
      halo.setAttribute('filter', `url(#${filter})`);
      layer(2 * t.radius * 1.4, t.color, 'glass');
      bands.push(layer(2 * t.radius * 0.55, '#fffaf2', 'core'), halo);
    }
    parts.push({ id: tube.id, group, bands });
    svg.append(group);
  }
  if (Number.isFinite(left)) {
    let w = right - left,
      h = bottom - top;
    const p = Math.max(0.1, Math.max(w, h) * pad);
    let x = left - p;
    const y = top - p;
    w += 2 * p;
    h += 2 * p;
    if (minAspect && w / h < minAspect) {
      const wide = h * minAspect;
      x -= (wide - w) / 2;
      w = wide;
    }
    svg.setAttribute('viewBox', [x, y, w, h].join(' '));
    // One filter region over the whole sign, so a small part like the dot
    // of an i doesn't get its glow clipped to a box.
    defs.innerHTML = `<filter id="${filter}" filterUnits="userSpaceOnUse" x="${x - w}" y="${y - h}" width="${3 * w}" height="${3 * h}"><feGaussianBlur stdDeviation="${0.045 * glow}"/></filter>`;
  } else svg.setAttribute('viewBox', '-1.8 -1.45 3.6 2.9');

  const animated = animates(project);
  let anim: Animator | undefined,
    frame = 0;
  const start = performance.now();
  const light = (levels?: Map<string, number>, phase = 0) => {
    for (const part of parts) {
      const chase = anim?.chase.get(part.id);
      // A chasing tube stays lit; its bands come from the dash pattern.
      const level = chase || !levels ? 1 : (levels.get(part.id) ?? 1);
      part.group.style.opacity = String(0.12 + 0.88 * level);
      for (const band of part.bands) {
        if (chase && levels) {
          band.setAttribute('stroke-dasharray', '.18 .14');
          band.setAttribute('stroke-dashoffset', String(-phase * chase.cycles * 0.96));
        } else band.removeAttribute('stroke-dasharray');
      }
    }
  };
  const tick = (now: number) => {
    const time = (now - start) / 1000;
    light(anim!.levels(time), anim!.phase(time));
    frame = requestAnimationFrame(tick);
  };
  return {
    element: svg,
    animated,
    play() {
      if (!animated || frame || reducedMotion.matches) return;
      anim ??= animator(project.tubes, project.animation);
      frame = requestAnimationFrame(tick);
    },
    pause() {
      cancelAnimationFrame(frame);
      frame = 0;
      light();
    },
  };
}

/**
 * A clip rendered by the real renderer: a still frame, and a loop that loads
 * the first time it plays. Calls `fallback` if the still can't load.
 */
export function clipArt({
  poster,
  video,
  fallback,
}: {
  poster: string;
  video?: string;
  fallback?: () => void;
}): SignArt {
  const box = document.createElement('div');
  box.className = 'sign-clip';
  const still = document.createElement('img');
  still.alt = '';
  still.decoding = 'async';
  still.src = poster;
  if (fallback) still.onerror = fallback;
  box.append(still);
  let clip: HTMLVideoElement | undefined,
    wanted = false;
  return {
    element: box,
    animated: !!video,
    play() {
      if (!video || reducedMotion.matches) return;
      wanted = true;
      if (!clip) {
        clip = document.createElement('video');
        clip.muted = true;
        clip.loop = true;
        clip.playsInline = true;
        clip.setAttribute('aria-hidden', 'true');
        // Show the moving clip only once it's actually running, so a slow load never blanks the still.
        clip.onplaying = () => {
          if (wanted) box.classList.add('playing');
        };
        clip.src = video;
        box.append(clip);
      }
      void clip.play().catch(() => {});
    },
    pause() {
      wanted = false;
      clip?.pause();
      box.classList.remove('playing');
    },
  };
}
/** The committed still and loop for a starter sign, rendered by scripts/render-starters.mjs. */
export const starterClip = (slug: string) => ({
  poster: new URL(/* @vite-ignore */ '../previews/' + slug + '.webp', import.meta.url).href,
  video: new URL(/* @vite-ignore */ '../previews/' + slug + '.mp4', import.meta.url).href,
});

const touch = matchMedia('(hover: none)');
const inView = new IntersectionObserver(
  (entries) => {
    for (const entry of entries)
      arts.get(entry.target)?.[entry.isIntersecting ? 'play' : 'pause']();
  },
  { threshold: 0.6 },
);
const arts = new WeakMap<Element, SignArt>();

/** Plays a card's loop on hover or focus, or while it's on screen on touch devices. */
export function playOnAttention(host: HTMLElement, art: SignArt) {
  if (!art.animated) return;
  arts.set(host, art);
  if (touch.matches) {
    inView.observe(host);
    return;
  }
  host.addEventListener('pointerenter', art.play);
  host.addEventListener('pointerleave', art.pause);
  host.addEventListener('focusin', art.play);
  host.addEventListener('focusout', art.pause);
}
/** Plays a sign's loop whenever it's on screen. */
export function playWhenVisible(host: HTMLElement, art: SignArt) {
  if (!art.animated) return;
  arts.set(host, art);
  inView.observe(host);
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
/** "5 minutes ago", "yesterday", or a date once it's more than a week old. */
export function edited(time: number) {
  const minutes = Math.round((time - Date.now()) / 6e4);
  if (minutes > -1) return 'Edited just now';
  if (minutes > -60) return 'Edited ' + relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return 'Edited ' + relative.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (days > -7) return 'Edited ' + relative.format(days, 'day');
  return 'Edited ' + new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(time);
}
