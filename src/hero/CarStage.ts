import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';
import { gsap } from '../lib/motion';
import { drawSignature, renderInk, signatures } from '../lib/signature';
import { CAR_BOUNDS, FOCUS, IMG, INK_RECT, INK_SCALE, PLACEMENT, carRect } from './placement';
import { fragment, vertex } from './shaders';

export type HeroAssets = { base: HTMLImageElement; masks: HTMLImageElement; livery: HTMLCanvasElement };

type Rect = { x: number; y: number; w: number; h: number };
type SigName = keyof typeof PLACEMENT;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const damp = (dt: number, k: number) => 1 - Math.exp(-dt * k);

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export class CarStage {
  /** valores animados pelo GSAP (scroll e intro) */
  state = { gaspar: 0, gustavo: 0, zoom: 0, exit: 0, blur: 0, sweep: -1, fade: 0, intro: 1 };

  onReveal?: (on: boolean) => void;
  onOverCar?: (over: boolean) => void;

  private renderer: Renderer;
  private program: Program;
  private mesh: Mesh;
  private inkCanvas: Record<SigName, HTMLCanvasElement>;
  private inkTex: Record<SigName, Texture>;
  private fullInk: Record<SigName, HTMLCanvasElement>;
  private drawn: Record<SigName, number> = { gaspar: -1, gustavo: -1 };
  private penTip: [number, number] | null = null;

  private vw = 1;
  private vh = 1;
  private base: Rect = { x: 0, y: 0, w: 1, h: 1 };
  rect: Rect = { x: 0, y: 0, w: 1, h: 1 };

  private pointer = { x: -9999, y: -9999, inside: false, touch: false, down: false, lastMove: 0, nx: 0.5, ny: 0.5 };
  private lens = { x: -9999, y: -9999, r: 0, reveal: 0 };
  private trail = [0, 1, 2].map(() => ({ x: -9999, y: -9999, r: 0 }));
  private lensAllowed = true;
  private overCar = false;
  private gustavoTween: gsap.core.Tween | null = null;
  revealed = false;
  private visible = true;
  private lastTap = 0;
  private tickFn: (t: number, dt: number) => void;
  private reduced: boolean;

  constructor(canvas: HTMLCanvasElement, assets: HeroAssets, opts: { reduced: boolean }) {
    this.reduced = opts.reduced;
    this.renderer = new Renderer({ canvas, alpha: true, premultipliedAlpha: true, dpr: Math.min(window.devicePixelRatio || 1, 2), depth: false });
    const gl = this.renderer.gl;
    gl.clearColor(0, 0, 0, 0);

    const tex = (image: HTMLImageElement | HTMLCanvasElement, premultiplyAlpha = false) =>
      new Texture(gl, { image, generateMipmaps: false, minFilter: gl.LINEAR, magFilter: gl.LINEAR, flipY: false, premultiplyAlpha, wrapS: gl.CLAMP_TO_EDGE, wrapT: gl.CLAMP_TO_EDGE });

    const makeInk = () => {
      const c = document.createElement('canvas');
      c.width = INK_RECT.w * INK_SCALE;
      c.height = INK_RECT.h * INK_SCALE;
      return c;
    };
    this.inkCanvas = { gaspar: makeInk(), gustavo: makeInk() };
    this.fullInk = { gaspar: makeInk(), gustavo: makeInk() };
    (['gaspar', 'gustavo'] as const).forEach((n) => {
      const ctx = this.fullInk[n].getContext('2d')!;
      this.applyPlacement(ctx, n);
      renderInk(ctx, signatures[n], '#fff', 1.5);
    });
    this.inkTex = { gaspar: tex(this.inkCanvas.gaspar), gustavo: tex(this.inkCanvas.gustavo) };

    this.program = new Program(gl, {
      vertex,
      fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uRes: { value: [1, 1] },
        uCar: { value: [0, 0, 1, 1] },
        uImg: { value: [IMG.w, IMG.h] },
        uInkRect: { value: [INK_RECT.x, INK_RECT.y, INK_RECT.w, INK_RECT.h] },
        tBase: { value: tex(assets.base, true) },
        tMasks: { value: tex(assets.masks) },
        tLivery: { value: tex(assets.livery) },
        tInkA: { value: this.inkTex.gaspar },
        tInkB: { value: this.inkTex.gustavo },
        uLens: { value: [0, 0, 0] },
        uTrail: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
        uLensOn: { value: 0 },
        uTime: { value: 0 },
        uMouse: { value: [0.5, 0.5] },
        uSweep: { value: -1 },
        uBlur: { value: 0 },
        uFade: { value: 0 },
        uPen: { value: [0, 0, 0] },
        uInk: { value: rgb('#15161a') },
        uNight: { value: rgb('#0a0b10') },
        uRuby: { value: rgb('#d1105a') },
      },
    });
    // blending para alpha pré-multiplicado
    this.program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.mesh = new Mesh(gl, { geometry: new Triangle(gl), program: this.program });

    this.tickFn = (t, dt) => this.tick(t, dt / 1000);
    gsap.ticker.add(this.tickFn);
  }

  // ---------- layout ----------
  resize(w: number, h: number) {
    this.vw = w;
    this.vh = h;
    this.renderer.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setSize(w, h);
    this.base = carRect(w, h);
    this.program.uniforms.uRes.value = [w, h];
  }

  /** retângulo base (sem zoom/saída), para posicionar anotações no DOM */
  get layout() {
    return this.base;
  }

  private computeRect() {
    const s = this.state;
    const b = this.base;
    const z = this.vw < 720 ? 0.32 : 0.2;
    const ease = s.zoom * s.zoom * (3 - 2 * s.zoom);
    const scale = 1 + z * ease;
    const fx = b.x + FOCUS.x * b.w;
    const fy = b.y + FOCUS.y * b.h;
    const tx = fx + (this.vw * 0.5 - fx) * ease * 0.7;
    const ty = fy + (this.vh * 0.52 - fy) * ease * 0.5;
    const w = b.w * scale;
    const h = b.h * scale;
    let x = tx - FOCUS.x * w;
    const y = ty - FOCUS.y * h;
    x -= s.exit * (x + w + 60); // sai pela esquerda
    x += s.intro * this.vw * 0.75; // entra pela direita
    this.rect = { x, y, w, h };
  }

  setVisible(v: boolean) {
    this.visible = v;
  }

  /** progresso do hero fixado: a lente só existe com a página no topo */
  setScroll(p: number) {
    const allowed = p < 0.01;
    if (allowed === this.lensAllowed) return;
    this.lensAllowed = allowed;
    if (!allowed && this.revealed) this.reveal(false);
  }

  // ---------- ponteiro ----------
  pointerMove(x: number, y: number, touch: boolean) {
    const p = this.pointer;
    p.x = x;
    p.y = y;
    p.touch = touch;
    p.inside = true;
    p.lastMove = performance.now();
    p.nx = x / this.vw;
    p.ny = y / this.vh;
    if (this.lens.r < 1 && this.lens.reveal < 1) {
      // a lente nasce onde o cursor está
      this.lens.x = x;
      this.lens.y = y;
      this.trail.forEach((t) => ((t.x = x), (t.y = y)));
    }
  }

  pointerLeave() {
    this.pointer.inside = false;
    this.pointer.down = false;
    if (this.revealed) this.reveal(false);
  }

  pointerDown(x: number, y: number, touch: boolean) {
    this.pointerMove(x, y, touch);
    if (touch) {
      this.pointer.down = true;
      const now = performance.now();
      if (now - this.lastTap < 320 && this.lensAllowed) this.reveal(!this.revealed);
      this.lastTap = now;
    }
  }

  pointerUp(touch: boolean) {
    if (touch) this.pointer.down = false;
  }

  /** clique (mouse) no carro alterna a revelação total */
  click(x: number, y: number) {
    if (!this.lensAllowed) return;
    if (this.revealed) this.reveal(false);
    else if (this.isOverCar(x, y)) this.reveal(true);
  }

  isOverCar(x: number, y: number) {
    const r = this.rect;
    const u = (x - r.x) / r.w;
    const v = (y - r.y) / r.h;
    return u > CAR_BOUNDS.x0 && u < CAR_BOUNDS.x1 && v > CAR_BOUNDS.y0 && v < CAR_BOUNDS.y1;
  }

  reveal(on: boolean) {
    if (on === this.revealed) return;
    this.revealed = on;
    const diag = Math.hypot(this.vw, this.vh) * 1.15;
    gsap.to(this.lens, { reveal: on ? diag : 0, duration: on ? 1.15 : 0.8, ease: on ? 'expo.inOut' : 'expo.out', overwrite: true });
    if (on) this.drawGustavo();
    this.onReveal?.(on);
  }

  private drawGustavo() {
    // progress() < 1 cobre também o período de delay (isActive() é falso ali)
    if (this.state.gustavo >= 1 || (this.gustavoTween && this.gustavoTween.progress() < 1)) return;
    this.gustavoTween = gsap.to(this.state, { gustavo: 1, duration: this.reduced ? 0 : 1.9, ease: 'power1.inOut', delay: 0.15 });
  }

  // ---------- tinta ----------
  private applyPlacement(ctx: CanvasRenderingContext2D, name: SigName) {
    const [vx, vy, vw, vh] = signatures[name].viewBox;
    const pl = PLACEMENT[name];
    const s = pl.width / vw;
    ctx.setTransform(INK_SCALE, 0, 0, INK_SCALE, 0, 0);
    ctx.translate(pl.cx - INK_RECT.x, pl.cy - INK_RECT.y);
    ctx.rotate((pl.rotate * Math.PI) / 180);
    ctx.scale(s, s);
    ctx.translate(-(vx + vw / 2), -(vy + vh / 2));
  }

  private paint(name: SigName, progress: number) {
    const p = Math.round(progress * 2000) / 2000;
    if (p === this.drawn[name]) return;
    this.drawn[name] = p;
    const c = this.inkCanvas[name];
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    this.applyPlacement(ctx, name);
    const tip = drawSignature(ctx, signatures[name], p, this.fullInk[name]);
    this.inkTex[name].needsUpdate = true;
    if (name === 'gaspar') this.penTip = tip ? [INK_RECT.x + tip[0] / INK_SCALE, INK_RECT.y + tip[1] / INK_SCALE] : null;
  }

  // ---------- loop ----------
  private tick(t: number, dt: number) {
    if (!this.visible) return;
    dt = Math.min(dt || 0.016, 0.05);
    this.computeRect();
    const s = this.state;
    const r = this.rect;
    const p = this.pointer;
    const L = this.lens;

    // lente
    const enabled = this.lensAllowed && p.inside && s.fade > 0.95 && s.intro < 0.01;
    const over = enabled && this.isOverCar(p.x, p.y);
    if (over !== this.overCar) {
      this.overCar = over;
      this.onOverCar?.(over);
    }
    let targetR = 0;
    if (enabled) targetR = p.touch ? (p.down ? 150 : 0) : over ? 210 : 120;
    const follow = this.reduced ? 1 : damp(dt, 14);
    L.x += (p.x - L.x) * follow;
    L.y += (p.y - L.y) * follow;
    L.r += (targetR - L.r) * (this.reduced ? 1 : damp(dt, 7));
    if (L.r < 0.4 && targetR === 0) L.r = 0;
    let prev = { x: L.x, y: L.y };
    this.trail.forEach((tr, i) => {
      const k = this.reduced ? 1 : damp(dt, 9 - i * 2.4);
      tr.x += (prev.x - tr.x) * k;
      tr.y += (prev.y - tr.y) * k;
      tr.r = L.r * (0.62 - i * 0.13);
      prev = tr;
    });
    const lensR = Math.max(L.r, L.reveal);

    // assinatura Gustavo começa a ser escrita na primeira vez que a lente encosta no carro
    if ((over && L.r > 60) || this.revealed) this.drawGustavo();
    if (lensR < 0.5 && !this.revealed && s.gustavo > 0) {
      this.gustavoTween?.kill();
      this.gustavoTween = null;
      s.gustavo = 0;
    }

    // ficar parado ~0,9 s sobre o carro revela tudo
    if (over && !p.touch && !this.revealed && performance.now() - p.lastMove > 1100 && L.r > 150) this.reveal(true);

    this.paint('gaspar', s.gaspar);
    this.paint('gustavo', s.gustavo);

    const u = this.program.uniforms;
    u.uCar.value = [r.x, r.y, r.w, r.h];
    u.uLens.value = [L.x, L.y, lensR];
    u.uTrail.value = this.trail.flatMap((tr) => [tr.x, tr.y, L.reveal > 1 ? 0 : tr.r]);
    u.uLensOn.value = lensR > 0.5 ? 1 : 0;
    u.uTime.value = t;
    u.uMouse.value = [p.nx, p.ny];
    u.uSweep.value = s.sweep;
    u.uBlur.value = s.blur * 0.28 + s.intro * 0.35;
    u.uFade.value = s.fade;
    const pen = this.penTip && s.gaspar > 0 && s.gaspar < 1 ? this.penTip : null;
    u.uPen.value = pen ? [r.x + (pen[0] / IMG.w) * r.w, r.y + (pen[1] / IMG.h) * r.h, 1] : [0, 0, 0];

    this.renderer.render({ scene: this.mesh });
  }

  destroy() {
    gsap.ticker.remove(this.tickFn);
    gsap.killTweensOf(this.state);
    gsap.killTweensOf(this.lens);
    this.renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

// ---------- carregamento ----------
const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`falha ao carregar ${src}`));
    img.src = src;
  });

let assetsPromise: Promise<HeroAssets> | null = null;
const progressListeners = new Set<(p: number) => void>();
let progressValue = 0;

export function onAssetsProgress(fn: (p: number) => void) {
  progressListeners.add(fn);
  fn(progressValue);
  return () => progressListeners.delete(fn);
}

export function loadHeroAssets() {
  if (assetsPromise) return assetsPromise;
  let done = 0;
  const total = 4;
  const step = <T,>(p: Promise<T>) =>
    p.then((v) => {
      done++;
      progressValue = done / total;
      progressListeners.forEach((fn) => fn(progressValue));
      return v;
    });
  assetsPromise = Promise.all([
    step(loadImage('/car/car-base.webp')),
    step(loadImage('/car/car-masks.png')),
    step(document.fonts.ready.then(() => document.fonts.load('900 1em Archivo'))),
    step(Promise.resolve()),
  ]).then(async ([base, masks]) => ({ base, masks, livery: await (await import('./livery')).drawLivery() }));
  return assetsPromise;
}
