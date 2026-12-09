import * as THREE from 'three';
import type { LetterStyle, Point } from '@neon-signs/sign';
import { HtmlSurface } from './html-surface';

const styles: [LetterStyle, string][] = [
  ['evening', 'Evening'],
  ['hershey', 'Hershey'],
  ['outline', 'Outline'],
];

type Handlers = {
  /** Show `text` as live tubes at the anchor. Returns an error to show, or ''. */
  preview(text: string, style: LetterStyle): string;
  commit(): void;
  cancel(): void;
};

/**
 * A sign maker's paper pattern pinned to the wall: a real text field drawn into
 * the scene with HTML-in-Canvas. Typing updates live tubes above it, and the
 * neon's spill lights the paper.
 */
export class WallComposer {
  private readonly surface: HtmlSurface;
  private readonly form: HTMLFormElement;
  private readonly field: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly add: HTMLButtonElement;
  private anchor: Point = [0, 0];

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private readonly handlers: Handlers,
  ) {
    const form = document.createElement('form');
    form.className = 'wall-composer';
    form.setAttribute('aria-label', 'Sign text');
    form.innerHTML = `<input name="text" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Type your sign" aria-label="Sign text">
<fieldset><legend>Lettering</legend>${styles
      .map(
        ([value, label], i) =>
          `<label><input type="radio" name="style" value="${value}" ${i ? '' : 'checked'}>${label}</label>`,
      )
      .join('')}</fieldset>
<p role="status"></p>
<div class="wall-composer-actions"><button type="button" value="cancel">Cancel</button><button type="submit">Hang it</button></div>`;
    this.form = form;
    this.field = form.querySelector('input[name=text]')!;
    this.status = form.querySelector('[role=status]')!;
    this.add = form.querySelector('button[type=submit]')!;
    // The card sits inside the WebGL canvas, so keep its input away from the
    // canvas's own pointer, wheel and keyboard handlers.
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'dblclick', 'wheel'])
      form.addEventListener(type, (event) => event.stopPropagation());
    form.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') this.close(true);
    });
    form.addEventListener('input', () => this.update());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.add.disabled) return;
      this.handlers.commit();
      this.close(false);
    });
    form.querySelector<HTMLButtonElement>('button[value=cancel]')!.onclick = () => this.close(true);
    form.hidden = true;
    this.surface = new HtmlSurface(renderer, form, 2.4, { color: '#ffffff', roughness: 0.95 });
    this.surface.mesh.renderOrder = 1;
    scene.add(this.surface.mesh);
  }

  get open() {
    return !this.form.hidden;
  }

  private get style() {
    return (this.form.querySelector<HTMLInputElement>('input[name=style]:checked')?.value ??
      'evening') as LetterStyle;
  }

  private update() {
    const text = this.field.value.trim();
    const error = this.handlers.preview(text, this.style);
    this.status.textContent = error || (text ? 'Enter to hang it, Esc to cancel' : '');
    this.add.disabled = !text || Boolean(error);
  }

  /** Pin the pattern below `anchor` (or above it, near the floor) on the wall at `wallZ`. */
  show(anchor: Point, wallZ: number) {
    this.anchor = anchor;
    this.field.value = '';
    this.form.hidden = false;
    const below = anchor[1] > -0.6;
    // Height is unknown until the first snapshot, so pin by the top or bottom edge each frame.
    this.surface.mesh.userData.pin = { below, z: wallZ + 0.05 };
    this.update();
    // Focus once the element is laid out inside the canvas.
    requestAnimationFrame(() => this.field.focus({ preventScroll: true }));
  }

  close(cancel: boolean) {
    if (!this.open) return;
    this.form.hidden = true;
    this.surface.mesh.visible = false;
    if (cancel) this.handlers.cancel();
  }

  /** Call every frame before rendering. */
  frame(camera: THREE.Camera) {
    const mesh = this.surface.mesh;
    if (!this.open) {
      mesh.visible = false;
      return;
    }
    const pin = mesh.userData.pin as { below: boolean; z: number };
    const half = mesh.scale.y / 2;
    mesh.position.set(
      this.anchor[0],
      pin.below ? this.anchor[1] - 0.62 - half : this.anchor[1] + 0.62 + half,
      pin.z,
    );
    this.surface.place(camera);
  }
}
