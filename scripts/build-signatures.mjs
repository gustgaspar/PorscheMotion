// Gera as assinaturas "Gaspar" e "Gustavo":
//   fill    -> contorno da fonte script (Ms Madi, OFL) + floreio afunilado
//   strokes -> centerline ordenada (esqueleto Zhang-Suen) usada como máscara de "caneta"
// Saída: src/signatures/<nome>.json + scripts/.cache/sig-<nome>.png (preview)
import opentype from 'opentype.js';
import sharp from 'sharp';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const FONT_FILE = 'scripts/fonts/MsMadi-Regular.ttf';
const SIZE = 200; // unidades do viewBox por em
const RASTER = 4; // fator de rasterização para o esqueleto
const buf = readFileSync(FONT_FILE);
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
mkdirSync('src/signatures', { recursive: true });

// floreio: cúbica em coordenadas relativas ao bbox do texto (u: 0..1 largura, v: 0..1 altura; v=1 é a base do bbox)
const FLOURISH = {
  gaspar: { p: [[0.16, 0.93], [0.5, 1.1], [0.88, 0.98], [1.08, 0.56]], width: 6.5, taper: [0.1, 0.72] },
  gustavo: { p: [[0.2, 0.95], [0.52, 1.1], [0.9, 1.0], [1.07, 0.6]], width: 6.5, taper: [0.1, 0.72] },
};

// opentype.js 2.0 gera "NaN" no toPathData() em alguns tamanhos; serializamos os comandos na mão
function pathData(path) {
  const f = (v) => (+v.toFixed(2)).toString();
  return path.commands.map((c) => {
    if (c.type === 'M' || c.type === 'L') return c.type + f(c.x) + ' ' + f(c.y);
    if (c.type === 'Q') return 'Q' + f(c.x1) + ' ' + f(c.y1) + ' ' + f(c.x) + ' ' + f(c.y);
    if (c.type === 'C') return 'C' + f(c.x1) + ' ' + f(c.y1) + ' ' + f(c.x2) + ' ' + f(c.y2) + ' ' + f(c.x) + ' ' + f(c.y);
    return 'Z';
  }).join('');
}

const cubic = (p, t) => {
  const mt = 1 - t;
  return [0, 1].map((k) => mt * mt * mt * p[0][k] + 3 * mt * mt * t * p[1][k] + 3 * mt * t * t * p[2][k] + t * t * t * p[3][k]);
};

function flourishShape(def, bb) {
  const pts = def.p.map(([u, v]) => [bb.x1 + (bb.x2 - bb.x1) * u, bb.y1 + (bb.y2 - bb.y1) * v]);
  const n = 160, center = [];
  for (let i = 0; i <= n; i++) center.push(cubic(pts, i / n));
  const left = [], right = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = center[Math.max(0, i - 1)], b = center[Math.min(n, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    // espessura: entra fina, engorda, sai em fio (pena)
    const [t0, t1] = def.taper;
    const w = def.width * (t < t0 ? Math.sin((t / t0) * Math.PI / 2) : t > t1 ? Math.cos(((t - t1) / (1 - t1)) * Math.PI / 2) ** 1.4 : 1) * 0.5 + 0.35;
    left.push([center[i][0] + nx * w, center[i][1] + ny * w]);
    right.push([center[i][0] - nx * w, center[i][1] - ny * w]);
  }
  const outline = [...left, ...right.reverse()];
  const d = 'M' + outline.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L') + 'Z';
  return { d, center, maxW: def.width + 1 };
}

// ---------- esqueletização ----------
function zhangSuen(img, W, H) {
  const idx = (x, y) => y * W + x;
  let changed = true;
  const del = [];
  while (changed) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (!img[idx(x, y)]) continue;
        const p2 = img[idx(x, y - 1)], p3 = img[idx(x + 1, y - 1)], p4 = img[idx(x + 1, y)], p5 = img[idx(x + 1, y + 1)];
        const p6 = img[idx(x, y + 1)], p7 = img[idx(x - 1, y + 1)], p8 = img[idx(x - 1, y)], p9 = img[idx(x - 1, y - 1)];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
        let A = 0; for (let k = 0; k < 8; k++) if (!seq[k] && seq[k + 1]) A++;
        if (A !== 1) continue;
        if (step === 0 ? (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) : (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0)) del.push(idx(x, y));
      }
      if (del.length) changed = true;
      for (const i of del) img[i] = 0;
    }
  }
  return img;
}

const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// percorre o esqueleto como uma caneta: anda pixel a pixel escolhendo sempre o vizinho mais alinhado
// com a direção recente (atravessa cruzamentos em linha reta); levanta a caneta quando não há saída.
function penWalk(sk, W, H) {
  const id = (x, y) => y * W + x;
  const visited = new Uint8Array(W * H);
  const unvisitedNb = (x, y) => {
    const r = [];
    for (const [dx, dy] of N8) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && sk[id(xx, yy)] && !visited[id(xx, yy)]) r.push([xx, yy]); }
    return r;
  };
  const degree = (x, y) => { let n = 0; for (const [dx, dy] of N8) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && sk[id(xx, yy)]) n++; } return n; };
  // colunas -> pixels, para achar rápido o próximo início mais à esquerda
  const cols = Array.from({ length: W }, () => []);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (sk[id(x, y)]) cols[x].push(y);
  let colPtr = 0;
  const nextStart = (from) => {
    // preferir continuar perto de onde a caneta parou (até 14px raster), senão o pixel livre mais à esquerda
    if (from) {
      let best = null, bd = 14 * 14;
      for (let x = Math.max(0, from[0] - 14); x <= Math.min(W - 1, from[0] + 14); x++) for (const y of cols[x]) {
        if (visited[id(x, y)]) continue; const d = (x - from[0]) ** 2 + (y - from[1]) ** 2; if (d < bd) { bd = d; best = [x, y]; }
      }
      if (best) return best;
    }
    for (; colPtr < W; colPtr++) {
      const free = cols[colPtr].filter((y) => !visited[id(colPtr, y)]);
      if (free.length) {
        // dentro da coluna, prefira uma ponta (grau 1)
        const tip = free.find((y) => degree(colPtr, y) === 1);
        return [colPtr, tip ?? free[0]];
      }
    }
    return null;
  };
  const strokes = [];
  let p = nextStart(null);
  while (p) {
    const pts = [p]; visited[id(...p)] = 1;
    for (;;) {
      const [x, y] = pts[pts.length - 1];
      const cand = unvisitedNb(x, y);
      if (!cand.length) break;
      let pick = cand[0];
      if (cand.length > 1 || pts.length > 1) {
        const back = pts[Math.max(0, pts.length - 7)];
        let dx = x - back[0], dy = y - back[1]; const l = Math.hypot(dx, dy);
        if (l > 0) { dx /= l; dy /= l; }
        let best = -Infinity;
        for (const c of cand) {
          let cx = c[0] - x, cy = c[1] - y; const cl = Math.hypot(cx, cy); cx /= cl; cy /= cl;
          // alinhamento + leve preferência por passos ortogonais (evita pular degraus)
          const score = (l > 0 ? dx * cx + dy * cy : -c[0]) + (cl === 1 ? 0.05 : 0);
          if (score > best) { best = score; pick = c; }
        }
        if (l > 0 && best < -0.35) break; // virada brusca demais: caneta levanta
      }
      visited[id(...pick)] = 1;
      // marca vizinhos "degrau" redundantes para não virarem traços fantasmas
      for (const [dx, dy] of N8) { const xx = x + dx, yy = y + dy; if (Math.abs(xx - pick[0]) <= 1 && Math.abs(yy - pick[1]) <= 1 && sk[id(xx, yy)] && degree(xx, yy) <= 2) visited[id(xx, yy)] = 1; }
      pts.push(pick);
    }
    strokes.push(pts);
    p = nextStart(pts[pts.length - 1]);
  }
  return strokes;
}

function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let idx = -1, dmax = 0;
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax <= eps) return [a, b];
  return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
}

// Catmull-Rom -> cúbicas, e reamostra a curva em pontos densos
function smoothPath(pts) {
  if (pts.length < 2) return { d: '', dense: pts };
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  let d = `M${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
  const dense = [pts[0]];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(2)} ${c1[1].toFixed(2)} ${c2[0].toFixed(2)} ${c2[1].toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
    const seg = [p1, c1, c2, p2];
    const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5));
    for (let s = 1; s <= steps; s++) dense.push(cubic(seg, s / steps));
  }
  return { d, dense };
}
const polyLen = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

async function build(name, text) {
  const path = font.getPath(text, 0, SIZE, SIZE);
  const bb = path.getBoundingBox();
  const glyphD = pathData(path);
  const fl = flourishShape(FLOURISH[name], bb);

  const pad = 14;
  const all = [...fl.center];
  const x0 = Math.floor(Math.min(bb.x1, ...all.map((p) => p[0])) - pad), y0 = Math.floor(Math.min(bb.y1, ...all.map((p) => p[1])) - pad);
  const x1 = Math.ceil(Math.max(bb.x2, ...all.map((p) => p[0])) + pad), y1 = Math.ceil(Math.max(bb.y2, ...all.map((p) => p[1])) + pad);
  const vw = x1 - x0, vh = y1 - y0;

  // raster do texto (sem floreio) para o esqueleto
  const RW = vw * RASTER, RH = vh * RASTER;
  const svgGlyph = `<svg xmlns="http://www.w3.org/2000/svg" width="${RW}" height="${RH}" viewBox="${x0} ${y0} ${vw} ${vh}"><path d="${glyphD}" fill="#fff"/></svg>`;
  const { data } = await sharp(Buffer.from(svgGlyph)).greyscale().raw().toBuffer({ resolveWithObject: true });
  const bin = new Uint8Array(RW * RH);
  for (let i = 0; i < RW * RH; i++) bin[i] = data[i] > 110 ? 1 : 0;

  // espessura máxima (distância ao fundo) para dimensionar a máscara
  let maxHalf = 0;
  {
    const dist = new Float32Array(RW * RH).fill(1e9);
    for (let i = 0; i < RW * RH; i++) if (!bin[i]) dist[i] = 0;
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const i = y * RW + x; if (x) dist[i] = Math.min(dist[i], dist[i - 1] + 1); if (y) dist[i] = Math.min(dist[i], dist[i - RW] + 1); }
    for (let y = RH - 1; y >= 0; y--) for (let x = RW - 1; x >= 0; x--) { const i = y * RW + x; if (x < RW - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1); if (y < RH - 1) dist[i] = Math.min(dist[i], dist[i + RW] + 1); }
    const sorted = []; for (let i = 0; i < RW * RH; i++) if (bin[i]) sorted.push(dist[i]);
    sorted.sort((a, b) => a - b);
    maxHalf = sorted[Math.floor(sorted.length * 0.995)] / RASTER;
  }

  const sk = zhangSuen(bin, RW, RH);
  const ordered = penWalk(sk, RW, RH).filter((s) => polyLen(s) > 5 * RASTER);

  const toView = (p) => [p[0] / RASTER + x0, p[1] / RASTER + y0];
  const strokes = ordered.map((s) => {
    const simp = rdp(s.map(toView), 0.6);
    const { d, dense } = smoothPath(simp);
    return { d, len: +polyLen(dense).toFixed(2), w: +(maxHalf * 2 + 3).toFixed(2), pts: dense.filter((_, i) => i % 2 === 0 || i === dense.length - 1).map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]) };
  });
  // floreio por último
  const flDense = fl.center.map(([x, y]) => [+x.toFixed(1), +y.toFixed(1)]);
  strokes.push({ d: smoothPath(rdp(fl.center, 0.3)).d, len: +polyLen(fl.center).toFixed(2), w: fl.maxW + 3, pts: flDense, flourish: true });

  const out = { name, font: 'Ms Madi (SIL OFL)', viewBox: [x0, y0, vw, vh], fill: [glyphD, fl.d], strokes };
  writeFileSync(`src/signatures/${name}.json`, JSON.stringify(out));

  // preview: fill cinza + traços coloridos em ordem
  const colors = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#9a6324', '#469990', '#000075'];
  const S = 3;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${vw * S}" height="${vh * S}" viewBox="${x0} ${y0} ${vw} ${vh}"><rect x="${x0}" y="${y0}" width="${vw}" height="${vh}" fill="#f4f3ee"/>`;
  svg += out.fill.map((d) => `<path d="${d}" fill="#bbb"/>`).join('');
  strokes.forEach((s, i) => {
    const c = colors[i % colors.length];
    svg += `<path d="${s.d}" fill="none" stroke="${c}" stroke-width="1.2"/>`;
    svg += `<circle cx="${s.pts[0][0]}" cy="${s.pts[0][1]}" r="2.5" fill="${c}"/><text x="${s.pts[0][0] + 3}" y="${s.pts[0][1] - 3}" font-size="9" font-family="Helvetica" fill="${c}">${i}</text>`;
  });
  svg += '</svg>';
  await sharp(Buffer.from(svg)).png().toFile(`scripts/.cache/sig-${name}.png`);
  console.log(`${name}: viewBox ${out.viewBox.join(' ')} | traços ${strokes.length} | comprimento total ${strokes.reduce((a, s) => a + s.len, 0).toFixed(0)} | largura máscara ${strokes[0]?.w}`);
}

await build('gaspar', 'Gaspar');
await build('gustavo', 'Gustavo');
