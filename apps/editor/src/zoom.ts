// Track touches before either editor sees them. If a second finger lands,
// abandon the provisional single-finger edit and reserve both touches for zoom.
export function bindZoom(
  surface: HTMLElement | SVGSVGElement,
  hooks: {
    distance: () => number;
    setDistance: (d: number) => void;
    rollback: () => () => void;
    nativeOrbit: () => boolean;
    placingText: () => boolean;
    placeText: (e: PointerEvent) => void;
  },
) {
  const fingers = new Map<number, { x: number; y: number }>();
  let rollback: (() => void) | undefined;
  let initialSpan = 0,
    initialDistance = 0,
    pinching = false,
    textTap = false;
  function span() {
    const [a, b] = fingers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
  function handle(e: PointerEvent) {
    if (e.pointerType !== 'touch' || hooks.nativeOrbit()) return;
    if (e.type === 'pointerdown') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      surface.setPointerCapture(e.pointerId);
      if (fingers.size === 1) {
        rollback = hooks.rollback();
        textTap = hooks.placingText();
      } else if (fingers.size === 2) {
        if (!pinching) rollback?.();
        pinching = true;
        textTap = false;
        initialSpan = span();
        initialDistance = hooks.distance();
      }
    } else if (!fingers.has(e.pointerId)) return;
    if (pinching || textTap) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
    if (e.type === 'pointermove') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinching && fingers.size >= 2)
        hooks.setDistance((initialDistance * initialSpan) / span());
    }
    if (e.type === 'pointerup' || e.type === 'pointercancel') {
      fingers.delete(e.pointerId);
      if (textTap && e.type === 'pointerup') hooks.placeText(e);
      if (!fingers.size) {
        pinching = false;
        textTap = false;
        rollback = undefined;
      }
    }
  }
  for (const event of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
    surface.addEventListener(event, handle as EventListener, { capture: true });
  }
  surface.addEventListener(
    'wheel',
    ((e: WheelEvent) => {
      if (hooks.nativeOrbit()) return;
      e.preventDefault();
      const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? surface.clientHeight : 1;
      hooks.setDistance(
        hooks.distance() * Math.exp(Math.max(-1, Math.min(1, e.deltaY * scale * 0.002))),
      );
    }) as EventListener,
    { passive: false },
  );
}
