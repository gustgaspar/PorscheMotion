import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';
import manifest from './views.json';
import { fragment, vertex } from './orbitShaders';

export const ORBIT = manifest;
export const VIEW_COUNT = manifest.views.length;
export const STEP = 360 / VIEW_COUNT;

export type Rect = { x: number; y: number; w: number; h: number };

/** Ângulo contínuo -> vistas vizinhas e fração entre elas. */
export function segment(angle: number) {
  const pos = (((angle % 360) + 360) % 360) / STEP;
  const i = Math.floor(pos) % VIEW_COUNT;
  return { i, j: (i + 1) % VIEW_COUNT, t: pos - Math.floor(pos) };
}

export const heading = (angle: number) => ((Math.round(angle) % 360) + 360) % 360;

export function webgl2Available() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

/** 2400 px só quando o quadro passa de ~1500 px de dispositivo. */
export function pickSize(frameCssWidth: number) {
  const need = frameCssWidth * Math.min(window.devicePixelRatio || 1, 2);
  return need > 1500 ? 2400 : 1200;
}
export const viewSrc = (size: number, file: string) => `/orbit/${size}/${file}.webp`;

/** Quadro 2,5:1 dentro do palco, com o chão a ~80% da altura do palco. */
export function frameRect(w: number, h: number): Rect {
  const mobile = w < 720;
  const ratio = manifest.frame.w / manifest.frame.h;
  const fw = Math.min(w * (mobile ? 1.14 : 0.96), h * ratio);
  const fh = fw / ratio;
  const groundAt = h * (mobile ? 0.78 : 0.8);
  return {
    x: (w - fw) / 2,
    y: groundAt - fh * manifest.frame.ground,
    w: fw,
    h: fh,
  };
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () =>
      img.decode().then(
        () => resolve(img),
        () => resolve(img),
      );
    img.onerror = () => reject(new Error(`falhou ${src}`));
    img.src = src;
  });

/** Renderer WebGL2 do giro. Não tem loop próprio: quem chama decide quando desenhar. */
export class OrbitStage {
  frame: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private renderer: Renderer;
  private program: Program;
  private mesh: Mesh;
  private views: (Texture | null)[] = Array(VIEW_COUNT).fill(null);
  private top: Texture | null = null;
  private w = 1;
  private h = 1;
  private reduced: boolean;
  private opacity = 0;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, opts: { reduced: boolean }) {
    this.reduced = opts.reduced;
    this.renderer = new Renderer({
      canvas,
      webgl: 2,
      alpha: true,
      premultipliedAlpha: true,
      dpr: Math.min(window.devicePixelRatio || 1, 2),
      depth: false,
    });
    const gl = this.renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    const empty = new Texture(gl, {
      width: 1,
      height: 1,
      image: new Uint8Array(4),
      generateMipmaps: false,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });
    this.program = new Program(gl, {
      vertex,
      fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uRes: { value: [1, 1] },
        uFrame: { value: [0, 0, 1, 1] },
        tFrom: { value: empty },
        tTo: { value: empty },
        tTop: { value: empty },
        uT: { value: 0 },
        uBlur: { value: 0 },
        uSheen: { value: opts.reduced ? 0 : 1 },
        uPlan: { value: 0 },
        uGround: { value: manifest.frame.ground },
        uTopCenter: { value: manifest.frame.topCenter },
        uOpacity: { value: 0 },
      },
    });
    this.program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.mesh = new Mesh(gl, {
      geometry: new Triangle(gl),
      program: this.program,
    });
  }

  /** Carrega as vistas a partir do ângulo inicial (a mais próxima primeiro); resolve quando as 8 estão na GPU. */
  async load(size: number, startAngle: number, onFirst?: () => void) {
    const gl = this.renderer.gl;
    const start = segment(startAngle).i;
    const order = [...manifest.views.keys()].sort((a, b) => {
      const d = (k: number) => Math.min((k - start + VIEW_COUNT) % VIEW_COUNT, (start - k + VIEW_COUNT) % VIEW_COUNT);
      return d(a) - d(b);
    });
    const make = (img: HTMLImageElement) => {
      const t = new Texture(gl, {
        image: img,
        generateMipmaps: true,
        minFilter: gl.LINEAR_MIPMAP_LINEAR,
        magFilter: gl.LINEAR,
        flipY: false,
        premultiplyAlpha: true,
        wrapS: gl.CLAMP_TO_EDGE,
        wrapT: gl.CLAMP_TO_EDGE,
      });
      t.update(); // sobe para a GPU agora, não no meio de um giro
      return t;
    };
    let first = true;
    await Promise.all(
      order.map(async (k) => {
        const img = await loadImage(viewSrc(size, manifest.views[k].file));
        if (this.destroyed) return;
        this.views[k] = make(img);
        if (first) {
          first = false;
          onFirst?.();
        }
      }),
    );
    if (this.destroyed || !manifest.top) return;
    loadImage(viewSrc(size, manifest.top.file)).then((img) => {
      if (!this.destroyed) this.top = make(img);
    });
  }

  get ready() {
    return this.views.some(Boolean);
  }
  get complete() {
    return this.views.every(Boolean);
  }
  get topReady() {
    return !!this.top;
  }

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h);
    this.frame = frameRect(w, h);
  }

  /** vista carregada mais próxima de k (enquanto as outras chegam) */
  private nearest(k: number) {
    for (let d = 0; d < VIEW_COUNT; d++) {
      const a = this.views[(k + d) % VIEW_COUNT] ?? this.views[(k - d + VIEW_COUNT) % VIEW_COUNT];
      if (a) return a;
    }
    return null;
  }

  render(angle: number, velocity: number, plan: number, fade = 1) {
    if (!this.ready) return;
    const { i, j, t } = segment(angle);
    const u = this.program.uniforms;
    const dpr = this.renderer.dpr;
    u.uRes.value = [this.w * dpr, this.h * dpr];
    u.uFrame.value = [this.frame.x * dpr, this.frame.y * dpr, this.frame.w * dpr, this.frame.h * dpr];
    u.tFrom.value = this.nearest(i)!;
    u.tTo.value = this.nearest(j)!;
    u.tTop.value = this.top ?? u.tFrom.value;
    u.uT.value = t;
    const speed = Math.abs(velocity);
    // blur: velocidade + um "chicote" no meio da troca
    u.uBlur.value = this.reduced ? 0 : Math.min(speed * 0.00007, 0.026) + Math.sin(Math.PI * t) * 0.016 * Math.min(1, 0.6 + speed / 200);
    u.uPlan.value = this.top ? plan : 0;
    this.opacity = fade;
    u.uOpacity.value = this.opacity;
    this.renderer.render({ scene: this.mesh });
  }

  /** Libera as texturas. Não perde o contexto: no StrictMode o mesmo canvas é reaproveitado na remontagem. */
  destroy() {
    this.destroyed = true;
    const gl = this.renderer.gl;
    for (const t of [...this.views, this.top]) if (t) gl.deleteTexture(t.texture);
    this.views.fill(null);
    this.top = null;
  }
}
