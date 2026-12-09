import { contourHandles, dragContour } from './contour-handles';
import {
  displayTubes,
  selectionId,
  offsetGeometry,
  tubePath,
  type Tube,
  type Point,
} from '@neon-signs/sign';
import { draftHit } from './draft-hit';

type Hooks = {
  tubes: () => Tube[];
  selected: () => string | null;
  multi: () => ReadonlySet<string>;
  mode: () => string;
  select: (id: string | null) => void;
  draw: (p: Point) => Tube;
  text: (p: Point) => void;
  changed: () => void;
  finish: () => void;
};
export function draftEditor(svg: SVGSVGElement, h: Hooks) {
  const key = selectionId;
  let draggedRing: Point[] | undefined;
  let dragIndices: number[] = [];
  function render() {
    svg.replaceChildren();
    for (const tube of h.tubes().flatMap(displayTubes)) {
      if (tube.holes) {
        const face = document.createElementNS(svg.namespaceURI, 'path');
        const rings = [tube.points, ...tube.holes];
        face.setAttribute(
          'd',
          rings.map((ring) => 'M' + ring.map(([x, y]) => x + ',' + -y).join(' L') + ' Z').join(' '),
        );
        face.setAttribute('fill-rule', 'evenodd');
        face.setAttribute('fill', tube.color);
        face.setAttribute('data-tube', tube.id);
        svg.append(face);
        continue;
      }
      const { c, segments, closed } = tubePath(tube);
      const samples = c.getSpacedPoints(Math.min(segments, 400));
      const line = document.createElementNS(svg.namespaceURI, 'polyline');
      line.setAttribute('points', samples.map((p) => p.x + ',' + -p.y).join(' '));
      line.setAttribute('stroke', tube.color);
      line.setAttribute('stroke-width', String(tube.radius * 2));
      line.setAttribute('data-tube', tube.id);
      svg.append(line);
      if (
        key(tube) !== h.selected() ||
        h.mode() !== 'select' ||
        tube.groups?.length ||
        tube.groupId ||
        tube.svgStyle
      )
        continue;
      let previous: Point | undefined;
      tube.points.forEach(([x, y], i) => {
        if (closed && i === tube.points.length - 1) return;
        if (
          previous &&
          i < tube.points.length - 1 &&
          Math.hypot(x - previous[0], y - previous[1]) < 0.12
        )
          return;
        const dot = document.createElementNS(svg.namespaceURI, 'circle');
        dot.setAttribute('cx', String(x));
        dot.setAttribute('cy', String(-y));
        dot.setAttribute('r', '.034');
        dot.setAttribute('data-tube', tube.id);
        dot.setAttribute('data-index', String(i));
        svg.append(dot);
        previous = [x, y];
      });
    }
    const frames = new Map<string, { left: number; right: number; top: number; bottom: number }>();
    for (const t of h.tubes()) {
      const id = key(t);
      if (
        h.mode() !== 'select' ||
        !(h.multi().has(id) || ((t.groups?.length || t.groupId) && h.selected() === id))
      )
        continue;
      const box = frames.get(id) ?? {
        left: Infinity,
        right: -Infinity,
        top: Infinity,
        bottom: -Infinity,
      };
      for (const [x, y] of t.points) {
        box.left = Math.min(box.left, x - t.radius);
        box.right = Math.max(box.right, x + t.radius);
        box.top = Math.min(box.top, -y - t.radius);
        box.bottom = Math.max(box.bottom, -y + t.radius);
      }
      frames.set(id, box);
    }
    for (const b of frames.values()) {
      const frame = document.createElementNS(svg.namespaceURI, 'rect');
      frame.setAttribute('x', String(b.left));
      frame.setAttribute('y', String(b.top));
      frame.setAttribute('width', String(b.right - b.left));
      frame.setAttribute('height', String(b.bottom - b.top));
      frame.setAttribute('class', 'group-frame');
      svg.append(frame);
    }
    if (h.mode() !== 'select') return;
    const part = h.tubes().find((t) => t.id === h.selected() && (t.svgStyle || t.holes));
    if (!part) return;
    [part.points, ...(part.holes ?? [])].forEach((ring, r) => {
      const indices = ring === draggedRing ? dragIndices : contourHandles(ring).indices;
      for (const index of indices) {
        const [x, y] = ring[index];
        const dot = document.createElementNS(svg.namespaceURI, 'circle');
        dot.setAttribute('cx', String(x));
        dot.setAttribute('cy', String(-y));
        dot.setAttribute('r', '.03');
        dot.setAttribute('data-tube', part.id);
        dot.setAttribute('data-index', String(index));
        dot.setAttribute('data-ring', String(r));
        svg.append(dot);
      }
    });
  }
  function point(e: PointerEvent): Point {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    return [p.x, -p.y];
  }
  let move: ((p: Point) => void) | undefined;
  let touchStart: Point | undefined;
  svg.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const p = point(e);
    touchStart =
      e.pointerType === 'touch' && h.mode() === 'select' ? [e.clientX, e.clientY] : undefined;
    if (h.mode() === 'text') {
      h.text(p);
      return;
    }
    if (h.mode() === 'draw') {
      const t = h.draw(p);
      move = (q) => {
        const last = t.points[t.points.length - 1];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.025) t.points.push(q);
      };
    } else {
      const target = draftHit(svg, e, h.tubes());
      const tube = h.tubes().find((t) => t.id === target.dataset.tube);
      h.select(
        tube ? (!tube.groups?.length && (tube.svgStyle || tube.holes) ? tube.id : key(tube)) : null,
      );
      if (!tube) return;
      if (target.dataset.ring !== undefined) {
        const r = Number(target.dataset.ring);
        draggedRing = r === 0 ? tube.points : tube.holes![r - 1];
        const handles = contourHandles(draggedRing);
        dragIndices = handles.indices;
        const index = Number(target.dataset.index),
          anchor = draggedRing[index];
        const deform = dragContour(draggedRing, index, handles);
        move = (q) => deform([anchor[0] + q[0] - p[0], anchor[1] + q[1] - p[1]]);
      } else if (target.dataset.index !== undefined) {
        const i = Number(target.dataset.index),
          last = tube.points.length - 1;
        const closed = tubePath(tube).closed;
        const anchor = tube.points[i];
        move = (q) => {
          tube.points[i] = [anchor[0] + q[0] - p[0], anchor[1] + q[1] - p[1]];
          if (i === 0 && closed) tube.points[last] = [...tube.points[i]];
        };
      } else {
        const members = h
          .tubes()
          .filter((t) => key(t) === key(tube))
          .map((t) => ({ t, geometry: { points: t.points, holes: t.holes } }));
        move = (q) => {
          for (const { t, geometry } of members)
            Object.assign(t, offsetGeometry(geometry, q[0] - p[0], q[1] - p[1]));
        };
      }
    }
    svg.setPointerCapture(e.pointerId);
    h.changed();
  };
  svg.onpointermove = (e) => {
    if (!move || !svg.hasPointerCapture(e.pointerId)) return;
    if (touchStart && Math.hypot(e.clientX - touchStart[0], e.clientY - touchStart[1]) < 4) return;
    touchStart = undefined;
    move(point(e));
    h.changed();
  };
  svg.onpointerup = svg.onpointercancel = (e) => {
    if (move && svg.hasPointerCapture(e.pointerId)) {
      move = undefined;
      draggedRing = undefined;
      h.finish();
    }
  };
  return {
    render,
    cancel: () => {
      move = undefined;
      draggedRing = undefined;
    },
    point,
  };
}
