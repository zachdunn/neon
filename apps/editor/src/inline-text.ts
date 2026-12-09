import * as THREE from 'three';
import { letterLayout, type LetterStyle, type Point } from '@neon-signs/sign';
import { HtmlSurface } from './html-surface';

const styles: [LetterStyle, string][] = [
  ['evening', 'Evening'],
  ['hershey', 'Hershey'],
  ['outline', 'Outline'],
];
/** CSS pixels per sign unit in the text field. Kept low so the 1px caret reads as a tube. */
const PPU = 55;
/** CSS pixels per sign unit in the lettering bar. */
const BAR_PPU = 110;
const MAX = 32;
const PAD = 0.08;

export type TextEdit = {
  /** Where the text's center sits on the sign, and how much the user has scaled it. */
  center: Point;
  scale: number;
  /** Just in front of the sign's tubes. */
  z: number;
  text: string;
  style: LetterStyle;
  color: string;
};
type Handlers = {
  /** Show `text` as tubes. Returns an error to show, or ''. */
  change(text: string, style: LetterStyle): string;
  finish(commit: boolean): void;
};

const measure = document.createElement('canvas').getContext('2d')!;

/**
 * Edit sign text in place. A real contenteditable line is drawn over the
 * tubes with HTML-in-Canvas: its glyphs are invisible and spaced to match the
 * neon letters, so the browser's own caret, selection, IME and hit testing
 * land on the glass.
 */
export class InlineText {
  private readonly line: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly status: HTMLElement;
  private readonly lineSurface: HtmlSurface;
  private readonly barSurface: HtmlSurface;
  private edit: TextEdit | null = null;
  private frameBox = { left: 0, top: 0, bottom: 0 };

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private readonly handlers: Handlers,
  ) {
    const line = document.createElement('div');
    line.className = 'neon-type';
    line.contentEditable = 'plaintext-only';
    line.spellcheck = false;
    line.setAttribute('role', 'textbox');
    line.setAttribute('aria-label', 'Sign text');
    line.setAttribute('aria-describedby', 'neon-type-help');
    line.dataset.placeholder = 'Type your sign';
    this.line = line;

    const bar = document.createElement('div');
    bar.className = 'neon-type-bar';
    bar.innerHTML = `<div role="radiogroup" aria-label="Lettering">${styles
      .map(
        ([value, label]) =>
          `<button type="button" role="radio" tabindex="-1" data-style="${value}">${label}</button>`,
      )
      .join('')}</div><small id="neon-type-help" role="status"></small>`;
    this.bar = bar;
    this.status = bar.querySelector('small')!;

    // Both elements sit inside the WebGL canvas, so keep their input away
    // from the canvas's own pointer, wheel and keyboard handlers.
    for (const node of [line, bar])
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'dblclick', 'wheel'])
        node.addEventListener(type, (event) => event.stopPropagation());
    // Style buttons never take focus from the text.
    bar.addEventListener('pointerdown', (event) => event.preventDefault());
    bar.addEventListener('click', (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>('[data-style]');
      if (!button || !this.edit) return;
      this.edit.style = button.dataset.style as LetterStyle;
      this.render(this.selection());
    });
    line.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        this.close(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.close(false);
      }
    });
    line.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) this.render(this.selection());
    });
    line.addEventListener('compositionend', () => this.render(this.selection()));
    line.addEventListener('blur', () => {
      // Leaving the window keeps the edit open; clicking elsewhere finishes it.
      setTimeout(() => {
        if (this.edit && document.hasFocus() && document.activeElement !== line) this.close(true);
      });
    });

    this.lineSurface = new HtmlSurface(
      renderer,
      line,
      new THREE.MeshBasicMaterial({ toneMapped: false, depthWrite: false }),
    );
    this.barSurface = new HtmlSurface(
      renderer,
      bar,
      new THREE.MeshBasicMaterial({ depthWrite: false }),
    );
    for (const surface of [this.lineSurface, this.barSurface]) {
      surface.mesh.renderOrder = 2;
      scene.add(surface.mesh);
    }
    line.hidden = bar.hidden = true;
  }

  get open() {
    return this.edit !== null;
  }

  start(edit: TextEdit) {
    this.close(true);
    this.edit = { ...edit, text: Array.from(edit.text).slice(0, MAX).join('') };
    this.line.style.setProperty('--neon', edit.color);
    this.line.hidden = this.bar.hidden = false;
    this.line.textContent = this.edit.text;
    const end = this.edit.text.length;
    this.render({ start: end, end });
    // Focus after the click that started the edit has finished moving focus.
    requestAnimationFrame(() => {
      if (!this.edit) return;
      this.line.focus({ preventScroll: true });
      this.restore({ start: end, end });
    });
  }

  close(commit: boolean) {
    if (!this.edit) return;
    this.edit = null;
    this.line.hidden = this.bar.hidden = true;
    this.lineSurface.hide();
    this.barSurface.hide();
    if (document.activeElement === this.line) this.line.blur();
    this.handlers.finish(commit);
  }

  /** The text being typed, with the caret's code unit offsets. */
  private selection() {
    const range = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null;
    const offset = (node: Node, at: number) => {
      if (!this.line.contains(node)) return this.line.textContent?.length ?? 0;
      const before = document.createRange();
      before.selectNodeContents(this.line);
      before.setEnd(node, at);
      return before.toString().length;
    };
    if (!range) return { start: 0, end: 0 };
    return {
      start: offset(range.startContainer, range.startOffset),
      end: offset(range.endContainer, range.endOffset),
    };
  }

  private restore({ start, end }: { start: number; end: number }) {
    const point = (target: number): [Node, number] => {
      let seen = 0;
      for (const span of this.line.children) {
        const text = span.firstChild;
        const length = text?.textContent?.length ?? 0;
        if (text && target <= seen + length) return [text, target - seen];
        seen += length;
      }
      return [this.line, this.line.childNodes.length];
    };
    const range = document.createRange();
    range.setStart(...point(start));
    range.setEnd(...point(end));
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  /** Rebuild the line from what was typed so every character spans its neon glyph. */
  private render(caret: { start: number; end: number }) {
    const edit = this.edit;
    if (!edit) return;
    let text = (this.line.textContent ?? edit.text).replace(/\s/g, ' ');
    if (Array.from(text).length > MAX) text = Array.from(text).slice(0, MAX).join('');
    edit.text = text;
    const layout = letterLayout(text, edit.style, true);
    const lineHeight = (layout.top - layout.bottom + 2 * PAD) * PPU;
    const fontSize = Math.max(10, (layout.top - layout.bottom) * PPU * 0.9);
    const font = `${fontSize}px monospace`;
    measure.font = font;
    this.line.style.font = font;
    this.line.style.height = this.line.style.lineHeight = lineHeight + 'px';
    // Script tails swing past their advance, so pad the frame on both sides.
    this.line.style.padding = `0 ${PAD * PPU}px`;
    this.line.replaceChildren(
      ...layout.glyphs.map((glyph) => {
        const span = document.createElement('span');
        span.textContent = glyph.char;
        const width = (glyph.end - glyph.start) * PPU;
        span.style.letterSpacing = width - measure.measureText(glyph.char).width + 'px';
        if (glyph.missing) span.className = 'missing';
        return span;
      }),
    );
    const first = layout.glyphs[0];
    this.frameBox = {
      left: (first ? first.start : -0.6) - PAD,
      top: layout.top + PAD,
      bottom: layout.bottom - PAD,
    };
    this.line.style.minWidth = first ? '' : 1.2 * PPU + 'px';
    for (const button of this.bar.querySelectorAll<HTMLButtonElement>('[data-style]'))
      button.setAttribute('aria-checked', String(button.dataset.style === edit.style));
    const missing = layout.glyphs.filter((g) => g.missing).map((g) => g.char);
    const error = this.handlers.change(text, edit.style);
    this.status.textContent = missing.length
      ? `${edit.style[0].toUpperCase() + edit.style.slice(1)} has no “${missing[0]}”`
      : error || 'Enter to finish · Esc to undo';
    if (document.activeElement === this.line) this.restore(caret);
  }

  /** Call every frame before rendering. */
  frame(camera: THREE.Camera) {
    const edit = this.edit;
    if (!edit) return;
    const k = edit.scale,
      [cx, cy] = edit.center;
    const worldPerPixel = k / PPU;
    const left = cx + this.frameBox.left * k;
    this.lineSurface.place(camera, left, cy + this.frameBox.top * k, edit.z, worldPerPixel);
    const barWidth = (this.bar.offsetWidth * k) / BAR_PPU;
    this.barSurface.place(
      camera,
      cx - barWidth / 2,
      cy + this.frameBox.bottom * k - 0.08 * k,
      edit.z,
      k / BAR_PPU,
    );
  }
}
