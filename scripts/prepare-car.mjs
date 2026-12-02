// Gera os assets do palco do carro a partir da foto original + alpha do Vision.
//   public/car/car-base.webp   RGBA: foto com alpha refinado
//   public/car/car-masks.png   R = lataria pintada, G = pinças, B = vidros (dentro do carro) / sombra de estúdio (fora)
//   public/car/details/*.webp  crops para a galeria
//   scripts/.cache/debug-*.png visualizações para conferência
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const SRC = 'assets/source/porsche-gt4rs.png';
const VISION = 'scripts/.cache/car-alpha.png';
const OUT = 'public/car';
mkdirSync(`${OUT}/details`, { recursive: true });

const { data: src, info } = await sharp(SRC).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;
const vision = await sharp(VISION).greyscale().resize(W, H).raw().toBuffer();

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), L = new Float32Array(N), S = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const r = src[i * 3], g = src[i * 3 + 1], b = src[i * 3 + 2];
  R[i] = r; G[i] = g; B[i] = b;
  L[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  S[i] = mx === 0 ? 0 : (mx - mn) / mx;
}

// ---- morfologia binária (caixa separável) ----
function morph(m, r, dilate) {
  const t = new Uint8Array(N), o = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = dilate ? 0 : 1;
    for (let k = -r; k <= r; k++) {
      const xx = x + k; const s = xx < 0 || xx >= W ? 0 : m[y * W + xx];
      if (dilate ? s : !s) { v = dilate ? 1 : 0; break; }
    }
    t[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = dilate ? 0 : 1;
    for (let k = -r; k <= r; k++) {
      const yy = y + k; const s = yy < 0 || yy >= H ? 0 : t[yy * W + x];
      if (dilate ? s : !s) { v = dilate ? 1 : 0; break; }
    }
    o[y * W + x] = v;
  }
  return o;
}

// ---- alpha do carro ----
const inside = new Uint8Array(N);
for (let i = 0; i < N; i++) inside[i] = vision[i] > 127 ? 1 : 0;
const near = morph(inside, 3, true);

// componentes brancos dentro da área do carro: grandes = fundo (ex.: vão do aerofólio), pequenos = brilho
const white = new Uint8Array(N);
for (let i = 0; i < N; i++) white[i] = near[i] && L[i] >= 248 ? 1 : 0;
const isBgHole = new Uint8Array(N);
{
  const seen = new Uint8Array(N); const stack = new Int32Array(N); const comp = [];
  for (let s = 0; s < N; s++) {
    if (!white[s] || seen[s]) continue;
    let sp = 0; stack[sp++] = s; seen[s] = 1; comp.length = 0;
    while (sp) {
      const p = stack[--sp]; comp.push(p);
      const x = p % W, y = (p / W) | 0;
      if (x > 0 && white[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < W - 1 && white[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && white[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[sp++] = p - W; }
      if (y < H - 1 && white[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[sp++] = p + W; }
    }
    if (comp.length >= 80) for (const p of comp) isBgHole[p] = 1;
  }
}

const alpha = new Float32Array(N);
for (let i = 0; i < N; i++) {
  if (!near[i] || isBgHole[i]) { alpha[i] = 0; continue; }
  const nonWhite = clamp01((252 - L[i]) / 10);
  alpha[i] = white[i] ? 1 : nonWhite; // brilho isolado dentro do carro = sólido
}
// sombra de contato logo abaixo do carro fica fora do alpha (o Vision já recorta ali)
for (let i = 0; i < N; i++) if (!inside[i] && L[i] < 200 && ((i / W) | 0) > 600) alpha[i] = Math.min(alpha[i], vision[i] / 255);

// ---- máscaras ----
// rodas (centro x, y, raio) medidos na foto
const WHEELS = [[355, 575, 142], [1370, 575, 142]];
const inWheel = (x, y, rr = 1) => WHEELS.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < (r * rr) ** 2);
// janela lateral + vidro traseiro (polígono aproximado, refinado pela cor)
const CABIN = [[490, 250], [1000, 215], [1210, 355], [1000, 372], [640, 372], [500, 340]];
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

const paint = new Float32Array(N), caliper = new Float32Array(N), glass = new Float32Array(N), shadow = new Float32Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, a = alpha[i];
  if (a > 0) {
    const r = R[i], g = G[i], b = B[i], l = L[i];
    const red = smooth(0.45, 0.7, S[i]) * (r > g * 1.6 && r > b * 1.4 ? 1 : 0);
    if (red > 0 && inWheel(x, y, 0.8)) caliper[i] = red * a;
    const bluish = smooth(-1, 4, b - r); // vidro puxa pro azul, pintura é quente
    if (inPoly(x, y, CABIN) && l > 70) glass[i] = bluish * a;
    const lightNeutral = smooth(85, 120, l) * (1 - smooth(0.1, 0.2, S[i]));
    const warm = smooth(-3, 1, r - b);
    if (!inWheel(x, y, 0.92)) paint[i] = lightNeutral * warm * (1 - glass[i]) * a;
  }
  // sombra também nos pixels semitransparentes da borda inferior (senão sobra um fio claro sob os pneus)
  if (a < 1 && y > 560) shadow[i] = clamp01((253 - L[i]) / 253);
}

// limpeza: abre/fecha a máscara de pintura para remover pontinhos
function cleanSoft(m, rOpen, rClose) {
  const bin = new Uint8Array(N); for (let i = 0; i < N; i++) bin[i] = m[i] > 0.5 ? 1 : 0;
  let k = morph(morph(bin, rOpen, false), rOpen, true);
  k = morph(morph(k, rClose, true), rClose, false);
  for (let i = 0; i < N; i++) m[i] = k[i] ? Math.max(m[i], 0.5) : 0;
  return m;
}
cleanSoft(paint, 2, 2);
cleanSoft(caliper, 2, 1);
for (let i = 0; i < N; i++) { paint[i] = Math.min(paint[i] > 0 ? 1 : 0, alpha[i]); caliper[i] = caliper[i] > 0 ? alpha[i] : 0; }

// ---- matte da borda: tira o "halo" branco ----
// Na faixa de ~3px junto ao fundo, a cor observada é carro misturado com branco.
// Estimamos a cor do carro pelo interior vizinho (F) e resolvemos obs = a·F + (1−a)·255.
const oR = Float32Array.from(R), oG = Float32Array.from(G), oB = Float32Array.from(B), oA = Float32Array.from(alpha);
{
  const zero = new Uint8Array(N); for (let i = 0; i < N; i++) zero[i] = alpha[i] <= 0 ? 1 : 0;
  const nearZero = morph(zero, 3, true);
  const band = new Uint8Array(N); for (let i = 0; i < N; i++) band[i] = alpha[i] > 0 && nearZero[i] ? 1 : 0;
  const RAD = 5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!band[i]) continue;
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let dy = -RAD; dy <= RAD; dy++) for (let dx = -RAD; dx <= RAD; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx; if (alpha[j] < 1 || band[j]) continue;
      sr += R[j]; sg += G[j]; sb += B[j]; n++;
    }
    if (!n) continue;
    const F = [sr / n, sg / n, sb / n];
    const LF = 0.2126 * F[0] + 0.7152 * F[1] + 0.0722 * F[2];
    const a = clamp01((255 - L[i]) / Math.max(255 - LF, 10));
    // pixels de sombra de contato (escuros, abaixo do carro) não são fundo branco: mantém
    if (y > 600 && L[i] < 200) continue;
    oA[i] = Math.min(alpha[i], a);
    const un = (o, f) => (oA[i] > 0.35 ? Math.max(0, Math.min(255, (o - (1 - oA[i]) * 255) / oA[i])) * 0.5 + f * 0.5 : f);
    oR[i] = un(R[i], F[0]); oG[i] = un(G[i], F[1]); oB[i] = un(B[i], F[2]);
  }
}

// ---- saídas ----
const to8 = (v) => Math.round(clamp01(v) * 255);
const rgba = Buffer.alloc(N * 4);
for (let i = 0; i < N; i++) { rgba[i * 4] = oR[i]; rgba[i * 4 + 1] = oG[i]; rgba[i * 4 + 2] = oB[i]; rgba[i * 4 + 3] = to8(oA[i]); }
await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92, alphaQuality: 100, smartSubsample: true }).toFile(`${OUT}/car-base.webp`);

const masks = Buffer.alloc(N * 4);
// alpha fica 255: o navegador descarta RGB onde alpha = 0. Vidro (dentro) e sombra (fora) não se sobrepõem, dividem o canal B.
for (let i = 0; i < N; i++) { masks[i * 4] = to8(paint[i]); masks[i * 4 + 1] = to8(caliper[i]); masks[i * 4 + 2] = to8(Math.max(glass[i], shadow[i])); masks[i * 4 + 3] = 255; }
// suaviza 0.6px para bordas anti-serrilhadas
await sharp(masks, { raw: { width: W, height: H, channels: 4 } }).blur(0.6).png({ compressionLevel: 9 }).toFile(`${OUT}/car-masks.png`);

// debug: máscaras coloridas sobre a foto escurecida
const dbg = Buffer.alloc(N * 3);
for (let i = 0; i < N; i++) {
  const base = L[i] * 0.35;
  dbg[i * 3] = Math.min(255, base + paint[i] * 160 + caliper[i] * 255 + shadow[i] * 90);
  dbg[i * 3 + 1] = Math.min(255, base + paint[i] * 90 + glass[i] * 200);
  dbg[i * 3 + 2] = Math.min(255, base + glass[i] * 255 + shadow[i] * 90 + (alpha[i] < 0.5 ? 40 : 0));
}
await sharp(dbg, { raw: { width: W, height: H, channels: 3 } }).png().toFile('scripts/.cache/debug-masks.png');
const ab = Buffer.alloc(N * 3);
for (let i = 0; i < N; i++) { const a = oA[i]; ab[i * 3] = oR[i] * a + 228 * (1 - a); ab[i * 3 + 1] = oG[i] * a + 229 * (1 - a); ab[i * 3 + 2] = oB[i] * a + 231 * (1 - a); }
await sharp(ab, { raw: { width: W, height: H, channels: 3 } }).png().toFile('scripts/.cache/debug-alpha-dark.png');

// ---- crops de detalhe (coordenadas da foto original) ----
const DETAILS = {
  'wheel-rear': [205, 425, 300, 300],
  'wheel-front': [1220, 425, 300, 300],
  wing: [60, 225, 330, 165],
  intake: [530, 420, 190, 190],
  headlight: [1480, 380, 240, 160],
  decal: [960, 555, 210, 70],
  taillight: [85, 360, 170, 110],
  mirror: [930, 320, 160, 110],
};
for (const [name, [left, top, width, height]] of Object.entries(DETAILS)) {
  await sharp(SRC).extract({ left, top, width, height }).webp({ quality: 90 }).toFile(`${OUT}/details/${name}.webp`);
}

const count = (m) => { let n = 0; for (let i = 0; i < N; i++) if (m[i] > 0.5) n++; return n; };
console.log('alpha px', count(alpha), '| paint', count(paint), '| caliper', count(caliper), '| glass', count(glass), '| shadow', count(shadow));
