// Gera os quadros do giro 360° a partir da folha de vistas (7 carros em fundo branco).
//   public/orbit/{2400,1200}/{000,045,…,315,top}.webp   RGBA, todos no mesmo quadro 2,5:1
//   src/orbit/views.json                                 ângulos, arquivos e geometria do quadro
//   scripts/.cache/orbit-*.png                           folhas de conferência
// Coordenadas desta folha estão em pixels da folha original (1536×1024); o script escala para a 4K.
import sharp from 'sharp';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { clamp01, components, edgeMatte, luma, refineAlpha, smooth } from './lib/matte.mjs';

const SRC_4K = 'assets/source/porsche-gallery-4k.png';
const SRC_1X = 'assets/source/porsche-gallery.png';
const VISION = 'scripts/.cache/gallery-alpha.png';
const BASE = { w: 1536, h: 1024 };
const FRAME = { w: 2400, h: 960, ground: 0.8, topCenter: 0.47 };
const SIZES = [2400, 1200];
const SIDE_WIDTH = 0.8; // lateral ocupa 80% da largura do quadro

// ---- folha (4K se existir; senão 2× local) ----
let sheet;
if (existsSync(SRC_4K)) sheet = sharp(SRC_4K);
else {
  console.warn('sem a versão 4K: usando upscale local 2×');
  sheet = sharp(SRC_1X).resize({ width: BASE.w * 2, kernel: 'lanczos3' }).sharpen({ sigma: 0.6 });
}
const { data: SH, info: SI } = await sheet.removeAlpha().raw().toBuffer({ resolveWithObject: true });
const SX = SI.width / BASE.w, SY = SI.height / BASE.h, S = (SX + SY) / 2;
console.log(`folha ${SI.width}×${SI.height} (escala ${S.toFixed(3)})`);

// ---- máscara do Vision: um componente por carro ----
const { data: VIS } = await sharp(VISION).greyscale().resize(BASE.w, BASE.h).raw().toBuffer({ resolveWithObject: true });
const visBin = new Uint8Array(BASE.w * BASE.h);
for (let i = 0; i < visBin.length; i++) visBin[i] = VIS[i] > 127 ? 1 : 0;
const boxes = [];
components(visBin, BASE.w, BASE.h, (comp, box) => comp.length > 5000 && boxes.push(box));
if (boxes.length !== 7) throw new Error(`esperava 7 carros, achei ${boxes.length}`);
// ordem de leitura: linhas pelo topo, depois esquerda→direita
boxes.sort((a, b) => a.y0 - b.y0);
const rows = [];
for (const b of boxes) {
  const row = rows.find((r) => Math.abs(r[0].y0 - b.y0) < 60);
  if (row) row.push(b);
  else rows.push([b]);
}
const grid = rows.flatMap((r) => r.sort((a, b) => a.x0 - b.x0));
const [A, B, C, D, E, F] = grid; // G (3/4 pequena) repete a D

// ---- vistas ----
// scale: px do quadro por px da folha, relativo à lateral (A). Ajuste fino visual.
// decals: retângulos [x, y, w, h] na folha original com texto que precisa ler certo depois do espelho.
const DECALS = {
  A: [[562, 229, 80, 22]],
  D: [[679, 551, 76, 22], [1142, 560, 56, 22]],
  E: [[80, 805.5, 91, 7.5], [94, 813.5, 48, 8], [83, 845, 72, 21], [469, 864, 32, 18]],
};
const VIEWS = [
  { angle: 0, key: 'frente', box: B, scale: 0.93 },
  { angle: 45, key: 'dianteira-esquerda', box: D, scale: 0.9 },
  { angle: 90, key: 'lateral-esquerda', box: A, scale: 1, mirror: 'A' },
  { angle: 135, key: 'traseira-esquerda', box: E, scale: 1.12, mirror: 'E' },
  { angle: 180, key: 'traseira', box: C, scale: 0.96 },
  { angle: 225, key: 'traseira-direita', box: E, scale: 1.12 },
  { angle: 270, key: 'lateral-direita', box: A, scale: 1 },
  { angle: 315, key: 'dianteira-direita', box: D, scale: 0.9, mirror: 'D' },
  { angle: null, key: 'planta', box: F, scale: 1.42, mirror: 'F', top: true },
];

// ---- referência de cor: pintura do hero ----
async function heroPaint() {
  const base = await sharp('public/car/car-base.webp').raw().toBuffer();
  const masks = await sharp('public/car/car-masks.png').raw().toBuffer();
  let r = 0, g = 0, b = 0, l = 0, n = 0;
  for (let i = 0; i < masks.length / 4; i++) {
    if (masks[i * 4] < 220 || base[i * 4 + 3] < 255) continue;
    r += base[i * 4]; g += base[i * 4 + 1]; b += base[i * 4 + 2]; l += luma(base[i * 4], base[i * 4 + 1], base[i * 4 + 2]); n++;
  }
  return { r: r / n, g: g / n, b: b / n, l: l / n };
}
const HERO = await heroPaint();
console.log('pintura do hero', Object.fromEntries(Object.entries(HERO).map(([k, v]) => [k, Math.round(v)])));

const BG = 253;
const paintWeight = (r, g, b, l) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const sat = mx === 0 ? 0 : (mx - mn) / mx;
  return smooth(80, 135, l) * (1 - smooth(0.1, 0.2, sat));
};

/** Recorta um carro da folha: alpha refinado, borda sem halo e sombra de estúdio como preto translúcido. */
function cutCar(box, { shadow: withShadow = true } = {}) {
  const pad = { x: 26, top: 22, bottom: 34 };
  const ox0 = Math.max(0, box.x0 - pad.x), oy0 = Math.max(0, box.y0 - pad.top);
  const ox1 = Math.min(BASE.w - 1, box.x1 + pad.x), oy1 = Math.min(BASE.h - 1, box.y1 + pad.bottom);
  const x0 = Math.round(ox0 * SX), y0 = Math.round(oy0 * SY);
  const W = Math.round((ox1 - ox0 + 1) * SX), H = Math.round((oy1 - oy0 + 1) * SY), N = W * H;
  const R = new Float32Array(N), G = new Float32Array(N), Bc = new Float32Array(N), L = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const j = ((y0 + y) * SI.width + (x0 + x)) * 3, i = y * W + x;
      R[i] = SH[j]; G[i] = SH[j + 1]; Bc[i] = SH[j + 2];
      L[i] = luma(R[i], G[i], Bc[i]);
    }
  // máscara do Vision ampliada para este recorte (bilinear)
  const vision = new Float32Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const fx = ox0 + x / SX - 0.5, fy = oy0 + y / SY - 0.5;
      const ix = Math.max(0, Math.min(BASE.w - 2, Math.floor(fx))), iy = Math.max(0, Math.min(BASE.h - 2, Math.floor(fy)));
      const tx = clamp01(fx - ix), ty = clamp01(fy - iy);
      const v = (a, b) => VIS[(iy + b) * BASE.w + ix + a];
      vision[y * W + x] = (v(0, 0) * (1 - tx) + v(1, 0) * tx) * (1 - ty) + (v(0, 1) * (1 - tx) + v(1, 1) * tx) * ty;
    }
  // só este carro: zera a máscara fora da caixa dele (o recorte pode pegar a ponta do vizinho)
  const bx0 = (box.x0 - 4 - ox0) * SX, bx1 = (box.x1 + 4 - ox0) * SX, by0 = (box.y0 - 4 - oy0) * SY, by1 = (box.y1 + 4 - oy0) * SY;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (x < bx0 || x > bx1 || y < by0 || y > by1) vision[y * W + x] = 0;
  const groundY = (box.y1 + 1 - oy0) * SY; // base dos pneus no recorte
  const carH = (box.y1 - box.y0) * SY;
  const { alpha, inside } = refineAlpha({ L, vision, W, H, grow: Math.round(3 * S), holeMin: Math.round(80 * S * S), bg: BG });
  // sombra de contato fica fora do carro (o Vision já corta ali)
  for (let i = 0; i < N; i++) {
    const y = (i / W) | 0;
    if (!inside[i] && y > groundY - carH * 0.12) alpha[i] = Math.min(alpha[i], vision[i] / 255);
  }
  const contact = (i, x, y) => y > groundY - carH * 0.04 && L[i] < 200;
  const { oR, oG, oB, oA } = edgeMatte({ R, G, B: Bc, L, alpha, W, H, band: Math.round(3 * S), rad: Math.round(5 * S), bg: BG, skip: contact });
  const shadow = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = (i / W) | 0, x = i % W;
    if (withShadow && oA[i] < 1 && y > groundY - carH * 0.3 && x > bx0 - 6 * S && x < bx1 + 6 * S) shadow[i] = clamp01((BG - 3 - L[i]) / (BG - 3)) * (1 - oA[i]);
  }
  return { W, H, N, ox0, oy0, R: oR, G: oG, B: oB, A: oA, shadow, groundY, carH, box };
}

/** Clareia a pintura (cinza → branco do hero) com uma curva v' = 1 − (1 − v)^k. */
function whiten(car, k) {
  const { N, R, G, B, A } = car;
  const tint = [HERO.r / HERO.l, HERO.g / HERO.l, HERO.b / HERO.l];
  for (let i = 0; i < N; i++) {
    if (A[i] <= 0) continue;
    const l = luma(R[i], G[i], B[i]);
    const w = paintWeight(R[i], G[i], B[i], l);
    if (w <= 0 || l < 1) continue;
    const l2 = 255 * (1 - Math.pow(1 - l / 255, k));
    const ratio = l2 / l;
    for (const [arr, c] of [[R, 0], [G, 1], [B, 2]]) {
      const scaled = arr[i] * ratio;
      const tinted = l2 * tint[c];
      arr[i] = Math.min(255, (1 - w) * arr[i] + w * (scaled * 0.55 + tinted * 0.45));
    }
  }
}

function paintMean(car) {
  let s = 0, n = 0;
  for (let i = 0; i < car.N; i++) {
    if (car.A[i] < 1) continue;
    const l = luma(car.R[i], car.G[i], car.B[i]);
    const w = paintWeight(car.R[i], car.G[i], car.B[i], l);
    if (w > 0.9) { s += l; n++; }
  }
  return { mean: s / n, n };
}

/** Acha k tal que a média da pintura clareada bata com a do hero (mesma amostra de pixels). */
function solveK(cars) {
  const samples = [];
  for (const car of cars)
    for (let i = 0; i < car.N; i += 7) {
      if (car.A[i] < 1) continue;
      const l = luma(car.R[i], car.G[i], car.B[i]);
      if (paintWeight(car.R[i], car.G[i], car.B[i], l) > 0.9) samples.push(l);
    }
  let lo = 1, hi = 4;
  for (let it = 0; it < 40; it++) {
    const k = (lo + hi) / 2;
    const m = samples.reduce((acc, l) => acc + 255 * (1 - Math.pow(1 - l / 255, k)), 0) / samples.length;
    if (m < HERO.l) lo = k;
    else hi = k;
  }
  return (lo + hi) / 2;
}

/** RGBA final: carro por cima da sombra preta. */
function toRGBA(car) {
  const { N, R, G, B, A, shadow } = car;
  const out = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) {
    const a = A[i], s = shadow[i];
    const oa = a + s * (1 - a);
    if (oa <= 0) continue;
    out[i * 4] = Math.round((R[i] * a) / oa);
    out[i * 4 + 1] = Math.round((G[i] * a) / oa);
    out[i * 4 + 2] = Math.round((B[i] * a) / oa);
    out[i * 4 + 3] = Math.round(clamp01(oa) * 255);
  }
  return out;
}

function flop(buf, W, H) {
  const out = Buffer.alloc(buf.length);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) buf.copy(out, (y * W + (W - 1 - x)) * 4, (y * W + x) * 4, (y * W + x) * 4 + 4);
  return out;
}

/**
 * Depois do espelho o texto fica ao contrário. Dentro de cada retângulo:
 * fundo Mb = região sem o texto (texto achado por passa-alta e apagado por interpolação na linha);
 * resultado = Mb + espelho(M − Mb), ou seja, só o "resíduo" do texto é desespelhado e o degradê da pintura fica.
 */
function fixDecal(buf, W, car, rect) {
  const [rx, ry, rw, rh] = rect;
  const x0 = Math.round((rx - car.ox0) * SX), y0 = Math.round((ry - car.oy0) * SY);
  const w = Math.round(rw * SX), h = Math.round(rh * SY);
  const mx0 = W - x0 - w; // retângulo no recorte já espelhado
  const px = (x, y) => (y * W + x) * 4;
  const M = new Float32Array(w * h * 3), Lm = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = px(mx0 + x, y0 + y), q = y * w + x;
      M[q * 3] = buf[p]; M[q * 3 + 1] = buf[p + 1]; M[q * 3 + 2] = buf[p + 2];
      Lm[q] = luma(buf[p], buf[p + 1], buf[p + 2]);
    }
  // texto = pixel que foge do fundo da linha. Polaridade pela mediana do retângulo:
  // fundo claro (pintura) → texto escuro; fundo escuro (placa) → texto claro.
  const sorted = Float32Array.from(Lm).sort();
  const darkBg = sorted[sorted.length >> 1] < 110;
  let text = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Lm.slice(y * w, y * w + w).sort();
    const bg = row[Math.floor(row.length * (darkBg ? 0.2 : 0.8))];
    for (let x = 0; x < w; x++) {
      const l = Lm[y * w + x];
      text[y * w + x] = (darkBg ? l - bg : bg - l) > 22 ? 1 : 0;
    }
  }
  // engorda 2px para pegar a borda anti-serrilhada das letras
  const grown = new Uint8Array(w * h);
  const g = Math.max(1, Math.round(0.8 * S));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!text[y * w + x]) continue;
      for (let dy = -g; dy <= g; dy++)
        for (let dx = -g; dx <= g; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) grown[yy * w + xx] = 1;
        }
    }
  text = grown;
  // Mb: interpola o fundo na linha por cima do texto
  const Mb = Float32Array.from(M);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!text[y * w + x]) continue;
      let a = x - 1, b = x + 1;
      while (a >= 0 && text[y * w + a]) a--;
      while (b < w && text[y * w + b]) b++;
      const qa = a >= 0 ? y * w + a : -1, qb = b < w ? y * w + b : -1;
      if (qa < 0 && qb < 0) continue; // linha inteira "texto" (faixa escura): fica como está
      const t = qa >= 0 && qb >= 0 ? (x - a) / (b - a) : 0;
      for (let c = 0; c < 3; c++) {
        const va = qa >= 0 ? M[qa * 3 + c] : M[qb * 3 + c];
        const vb = qb >= 0 ? M[qb * 3 + c] : va;
        Mb[(y * w + x) * 3 + c] = va * (1 - t) + vb * t;
      }
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const q = y * w + x, f = y * w + (w - 1 - x), p = px(mx0 + x, y0 + y);
      for (let c = 0; c < 3; c++) buf[p + c] = Math.max(0, Math.min(255, Math.round(Mb[q * 3 + c] + (M[f * 3 + c] - Mb[f * 3 + c]))));
    }
  return { x: mx0, y: y0, w, h };
}

// ---- processa ----
const cache = new Map();
const cutOnce = (name, box) => {
  if (!cache.has(name)) cache.set(name, cutCar(box, { shadow: name !== 'F' })); // planta: vista de cima, sem sombra de chão
  return cache.get(name);
};
const names = new Map([[A, 'A'], [B, 'B'], [C, 'C'], [D, 'D'], [E, 'E'], [F, 'F']]);
const cars = VIEWS.map((v) => cutOnce(names.get(v.box), v.box));
const uniq = [...new Set(cars)];
const before = uniq.map(paintMean);
const K = solveK(uniq);
for (const car of uniq) whiten(car, K);
console.log(`clareamento k=${K.toFixed(2)} | média antes ${before.map((b) => Math.round(b.mean)).join('/')} → hero ${Math.round(HERO.l)}`);

for (const s of SIZES) mkdirSync(`public/orbit/${s}`, { recursive: true });
const k0 = (SIDE_WIDTH * FRAME.w) / ((A.x1 - A.x0) * SX); // px do quadro por px da folha 4K
const manifest = { frame: FRAME, sizes: SIZES, views: [], top: null };
const sheetTiles = [];
const decalDebug = [];

for (let vi = 0; vi < VIEWS.length; vi++) {
  const v = VIEWS[vi], car = cars[vi];
  let rgba = toRGBA(car);
  let cx = ((car.box.x0 + car.box.x1 + 1) / 2 - car.ox0) * SX;
  if (v.mirror) {
    rgba = flop(rgba, car.W, car.H);
    cx = car.W - cx;
    for (const rect of DECALS[v.mirror] ?? []) {
      const r = fixDecal(rgba, car.W, car, rect);
      decalDebug.push({ view: v.key, rgba, W: car.W, H: car.H, r });
    }
  }
  const scale = k0 * v.scale;
  const w = Math.round(car.W * scale), h = Math.round(car.H * scale);
  const left = Math.round(FRAME.w / 2 - cx * scale);
  const top = v.top
    ? Math.round(FRAME.h * FRAME.topCenter - ((car.box.y0 + car.box.y1) / 2 - car.oy0) * SY * scale)
    : Math.round(FRAME.h * FRAME.ground - car.groundY * scale);
  const resized = await sharp(rgba, { raw: { width: car.W, height: car.H, channels: 4 } }).resize(w, h, { kernel: 'lanczos3' }).raw().toBuffer();
  // compõe no quadro (recorta o que passar da borda)
  const frame = Buffer.alloc(FRAME.w * FRAME.h * 4);
  for (let y = 0; y < h; y++) {
    const fy = top + y;
    if (fy < 0 || fy >= FRAME.h) continue;
    for (let x = 0; x < w; x++) {
      const fx = left + x;
      if (fx < 0 || fx >= FRAME.w) continue;
      resized.copy(frame, (fy * FRAME.w + fx) * 4, (y * w + x) * 4, (y * w + x) * 4 + 4);
    }
  }
  const file = v.top ? 'top' : String(v.angle).padStart(3, '0');
  for (const s of SIZES) {
    await sharp(frame, { raw: { width: FRAME.w, height: FRAME.h, channels: 4 } })
      .resize(s, Math.round((s * FRAME.h) / FRAME.w), { kernel: 'lanczos3' })
      .webp({ quality: s > 2000 ? 86 : 88, alphaQuality: 90, effort: 6, smartSubsample: true })
      .toFile(`public/orbit/${s}/${file}.webp`);
  }
  if (v.top) manifest.top = { file, key: v.key };
  else manifest.views.push({ angle: v.angle, file, key: v.key });
  sheetTiles.push({ frame, key: v.key });
  console.log(`${file}  ${v.key.padEnd(20)} ${w}×${h}${v.mirror ? '  (espelhada)' : ''}`);
}
writeFileSync('src/orbit/views.json', JSON.stringify(manifest, null, 2) + '\n');

// ---- conferência: grade 3×3 sobre o fundo do site com a linha do chão ----
const TW = 800, TH = 320;
const composites = [];
for (let i = 0; i < sheetTiles.length; i++) {
  const t = sheetTiles[i];
  const tile = await sharp(t.frame, { raw: { width: FRAME.w, height: FRAME.h, channels: 4 } }).resize(TW, TH).png().toBuffer();
  const line = Buffer.from(`<svg width="${TW}" height="${TH}"><line x1="0" x2="${TW}" y1="${TH * FRAME.ground}" y2="${TH * FRAME.ground}" stroke="#D1105A" stroke-width="1"/><text x="10" y="22" font-family="Menlo" font-size="16" fill="#333">${t.key}</text></svg>`);
  composites.push({ input: tile, left: (i % 3) * TW, top: Math.floor(i / 3) * TH }, { input: line, left: (i % 3) * TW, top: Math.floor(i / 3) * TH });
}
await sharp({ create: { width: TW * 3, height: TH * 3, channels: 3, background: '#E4E5E7' } }).composite(composites).png().toFile('scripts/.cache/orbit-sheet.png');

// decals corrigidos, ampliados
const decalTiles = [];
let dy = 0;
for (const d of decalDebug) {
  const m = 12;
  const left = Math.max(0, d.r.x - m), top = Math.max(0, d.r.y - m);
  const width = Math.min(d.W - left, d.r.w + 2 * m), height = Math.min(d.H - top, d.r.h + 2 * m);
  const img = await sharp(d.rgba, { raw: { width: d.W, height: d.H, channels: 4 } }).extract({ left, top, width, height }).flatten({ background: '#ffffff' }).resize({ width: width * 2 }).png().toBuffer();
  const meta = await sharp(img).metadata();
  decalTiles.push({ input: img, left: 0, top: dy });
  dy += meta.height + 8;
}
if (decalTiles.length) {
  const maxW = Math.max(...(await Promise.all(decalTiles.map(async (t) => (await sharp(t.input).metadata()).width))));
  await sharp({ create: { width: maxW, height: dy, channels: 3, background: '#888' } }).composite(decalTiles).png().toFile('scripts/.cache/orbit-decals.png');
}
console.log('ok -> public/orbit, src/orbit/views.json, scripts/.cache/orbit-sheet.png');
