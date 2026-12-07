export type RendererPreference = "auto" | "webgpu" | "webgl";
export type Quality = "performance" | "balanced" | "high";
export type RenderPreferences = { renderer: RendererPreference; quality: Quality };
const key = "neon-render-preferences-v1";
export function readPreferences(): RenderPreferences {
  try {
    const p = JSON.parse(localStorage.getItem(key) || "{}");
    return {
      renderer: ["auto", "webgpu", "webgl"].includes(p.renderer) ? p.renderer : "auto",
      quality: ["performance", "balanced", "high"].includes(p.quality) ? p.quality : "balanced",
    };
  } catch {
    return { renderer: "auto", quality: "balanced" };
  }
}
export function writePreferences(p: RenderPreferences) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}
export function pixelRatio(q: Quality) {
  return Math.min(devicePixelRatio, q === "performance" ? 1 : q === "high" ? 2 : 1.5);
}
