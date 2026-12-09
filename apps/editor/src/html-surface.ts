import * as THREE from 'three';

// HTML-in-Canvas (Chrome 157+): live DOM drawn into a WebGL texture that stays
// interactive. three's own HTMLTexture targets the origin trial's
// texElementImage2D, which Chrome removed, so this uploads with the shipped
// texElementSubImage2D into a texture three has already allocated.
type DrawableCanvas = HTMLCanvasElement & {
  requestPaint(): void;
  getElementImageDefaultSize(element: Element): { width: number; height: number };
  updateElementGeometry(element: Element, options: { canvasTransform?: DOMMatrixInit }): void;
};
type ElementGL = WebGL2RenderingContext & {
  texElementSubImage2D(target: number, level: number, x: number, y: number, element: Element): void;
};

export const htmlInCanvas =
  typeof HTMLCanvasElement !== 'undefined' &&
  'requestPaint' in HTMLCanvasElement.prototype &&
  'updateElementGeometry' in HTMLCanvasElement.prototype &&
  'getElementImageDefaultSize' in HTMLCanvasElement.prototype &&
  typeof WebGL2RenderingContext !== 'undefined' &&
  'texElementSubImage2D' in WebGL2RenderingContext.prototype;

const _mvp = new THREE.Matrix4();
const _pixelToLocal = new THREE.Matrix4();
const _viewport = new THREE.Matrix4();

/**
 * A plane in the scene that shows `element` and forwards pointer and keyboard
 * input to it. The plane is `width` world units wide; its height follows the
 * element's aspect ratio.
 */
export class HtmlSurface {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private texture: THREE.DataTexture | null = null;
  private size = { width: 0, height: 0 };
  private readonly canvas: DrawableCanvas;
  private readonly onPaint = (event: Event) => {
    const changed = (event as Event & { changedElements?: readonly Element[] }).changedElements;
    if (!changed || changed.includes(this.element)) this.upload();
  };

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    readonly element: HTMLElement,
    private readonly width: number,
    material: THREE.MeshStandardMaterialParameters = {},
  ) {
    this.canvas = renderer.domElement as DrawableCanvas;
    this.canvas.setAttribute('content', 'drawable');
    element.setAttribute('drawable', '');
    this.canvas.append(element);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.9, ...material }),
    );
    this.mesh.visible = false;
    this.canvas.addEventListener('paint', this.onPaint);
    this.canvas.requestPaint();
  }

  private upload() {
    let size: { width: number; height: number };
    try {
      size = this.canvas.getElementImageDefaultSize(this.element);
    } catch {
      return; // No snapshot yet; the next paint event brings one.
    }
    const width = Math.ceil(size.width),
      height = Math.ceil(size.height);
    if (!width || !height) return;
    if (!this.texture || width !== this.size.width || height !== this.size.height) {
      this.texture?.dispose();
      const texture = new THREE.DataTexture(new Uint8Array(width * height * 4), width, height);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = texture.magFilter = THREE.LinearFilter;
      // texElementSubImage2D writes the element's top row first.
      texture.flipY = false;
      texture.repeat.y = -1;
      texture.offset.y = 1;
      texture.needsUpdate = true;
      this.renderer.initTexture(texture);
      this.texture = texture;
      this.size = { width, height };
      this.mesh.material.map = texture;
      this.mesh.material.needsUpdate = true;
      const aspect = this.element.offsetHeight / Math.max(1, this.element.offsetWidth);
      this.mesh.scale.set(this.width, this.width * aspect, 1);
    }
    const gl = this.renderer.getContext() as ElementGL;
    const handle = (this.renderer.properties.get(this.texture) as { __webglTexture?: WebGLTexture })
      .__webglTexture;
    if (!handle) return;
    this.renderer.state.bindTexture(gl.TEXTURE_2D, handle);
    try {
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.element);
      this.mesh.visible = true;
    } catch {
      // The element can lose its snapshot while it is being removed.
    }
    this.renderer.state.unbindTexture();
  }

  /** Tell the browser where the element is drawn so clicks, selection and the caret line up. */
  place(camera: THREE.Camera) {
    if (!this.mesh.visible) return;
    const canvas = this.canvas;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      ew = this.element.offsetWidth,
      eh = this.element.offsetHeight;
    if (!w || !h || !ew || !eh) return;
    // Element pixels to plane coordinates, then to clip space, then to canvas CSS pixels.
    _pixelToLocal.set(1 / ew, 0, 0, -0.5, 0, -1 / eh, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
    _viewport.set(w / 2, 0, 0, w / 2, 0, -h / 2, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1);
    this.mesh.updateWorldMatrix(true, false);
    _mvp
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.mesh.matrixWorld)
      .multiply(_pixelToLocal)
      .premultiply(_viewport);
    canvas.updateElementGeometry(this.element, {
      canvasTransform: DOMMatrix.fromFloat64Array(Float64Array.from(_mvp.elements)),
    });
  }

  dispose() {
    this.canvas.removeEventListener('paint', this.onPaint);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture?.dispose();
    this.element.remove();
  }
}
