import type { Tube, Point } from "./model";
import { tubePath } from "./tube-path";

type Hooks = {
  tubes: () => Tube[];
  selected: () => string | null;
  mode: () => string;
  select: (id: string | null) => void;
  draw: (p: Point) => Tube;
  text: (p: Point) => void;
  changed: () => void;
  finish: () => void;
};
export function draftEditor(svg: SVGSVGElement, h: Hooks) {
  const key = (t: Tube) => t.groupId ?? t.id;
  function render() {
    svg.replaceChildren();
    for (const tube of h.tubes()) {
      const { c, segments, closed } = tubePath(tube);
      const samples = c.getSpacedPoints(Math.min(segments, 400));
      const line = document.createElementNS(svg.namespaceURI, "polyline");
      line.setAttribute("points", samples.map((p) => p.x + "," + -p.y).join(" "));
      line.setAttribute("stroke", tube.color);
      line.setAttribute("stroke-width", String(tube.radius * 2));
      line.setAttribute("data-tube", tube.id);
      svg.append(line);
      if (key(tube) !== h.selected() || h.mode() !== "select" || tube.groupId) continue;
      let previous: Point | undefined;
      tube.points.forEach(([x, y], i) => {
        if (closed && i === tube.points.length - 1) return;
        if (
          previous &&
          i < tube.points.length - 1 &&
          Math.hypot(x - previous[0], y - previous[1]) < 0.12
        )
          return;
        const dot = document.createElementNS(svg.namespaceURI, "circle");
        dot.setAttribute("cx", String(x));
        dot.setAttribute("cy", String(-y));
        dot.setAttribute("r", ".034");
        dot.setAttribute("data-tube", tube.id);
        dot.setAttribute("data-index", String(i));
        svg.append(dot);
        previous = [x, y];
      });
    }
  }
  function point(e: PointerEvent): Point {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    return [p.x, -p.y];
  }
  let move: ((p: Point) => void) | undefined;
  svg.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    const p = point(e);
    if (h.mode() === "text") {
      h.text(p);
      return;
    }
    if (h.mode() === "draw") {
      const t = h.draw(p);
      move = (q) => {
        const last = t.points[t.points.length - 1];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.025) t.points.push(q);
      };
    } else {
      const target = e.target as SVGElement;
      const tube = h.tubes().find((t) => t.id === target.dataset.tube);
      h.select(tube ? key(tube) : null);
      if (!tube) return;
      if (target.dataset.index !== undefined) {
        const i = Number(target.dataset.index),
          last = tube.points.length - 1;
        const closed = tubePath(tube).closed;
        move = (q) => {
          tube.points[i] = q;
          if (i === 0 && closed) tube.points[last] = [...q];
        };
      } else {
        const members = h
          .tubes()
          .filter((t) => key(t) === key(tube))
          .map((t) => ({ t, points: t.points }));
        move = (q) => {
          for (const { t, points } of members)
            t.points = points.map(([x, y]) => [x + q[0] - p[0], y + q[1] - p[1]]);
        };
      }
    }
    svg.setPointerCapture(e.pointerId);
    h.changed();
  };
  svg.onpointermove = (e) => {
    if (move && svg.hasPointerCapture(e.pointerId)) {
      move(point(e));
      h.changed();
    }
  };
  svg.onpointerup = svg.onpointercancel = (e) => {
    if (move && svg.hasPointerCapture(e.pointerId)) {
      move = undefined;
      h.finish();
    }
  };
  return {
    render,
    cancel: () => {
      move = undefined;
    },
    point,
  };
}
