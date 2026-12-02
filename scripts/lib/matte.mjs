// Utilitários de recorte em pixels crus (sem dependências), parametrizados por largura/altura.
// Mesma técnica de prepare-car.mjs, que fica intocado para não mexer nos assets do hero.

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Erosão/dilatação binária com caixa separável de raio r. */
export function morph(m, W, H, r, dilate) {
  const N = W * H;
  const t = new Uint8Array(N), o = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = dilate ? 0 : 1;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        const s = xx < 0 || xx >= W ? 0 : m[y * W + xx];
        if (dilate ? s : !s) { v = dilate ? 1 : 0; break; }
      }
      t[y * W + x] = v;
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = dilate ? 0 : 1;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        const s = yy < 0 || yy >= H ? 0 : t[yy * W + x];
        if (dilate ? s : !s) { v = dilate ? 1 : 0; break; }
      }
      o[y * W + x] = v;
    }
  return o;
}

/** Componentes conexos (4-vizinhança). Chama onComponent(pixels[], box) para cada um. */
export function components(m, W, H, onComponent) {
  const N = W * H;
  const seen = new Uint8Array(N), stack = new Int32Array(N), comp = [];
  for (let s = 0; s < N; s++) {
    if (!m[s] || seen[s]) continue;
    let sp = 0;
    stack[sp++] = s;
    seen[s] = 1;
    comp.length = 0;
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    while (sp) {
      const p = stack[--sp];
      comp.push(p);
      const x = p % W, y = (p / W) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && m[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[sp++] = p - W; }
      if (y < H - 1 && m[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[sp++] = p + W; }
    }
    onComponent(comp, { x0, y0, x1, y1 });
  }
}

/**
 * Alpha refinado a partir da máscara do Vision: dilata um pouco, trata regiões brancas grandes
 * como fundo (vãos do aerofólio) e pequenas como brilho, e deixa transparente o que é quase branco.
 */
export function refineAlpha({ L, vision, W, H, grow, holeMin, bg = 255 }) {
  const N = W * H;
  const inside = new Uint8Array(N);
  for (let i = 0; i < N; i++) inside[i] = vision[i] > 127 ? 1 : 0;
  const near = morph(inside, W, H, grow, true);
  const hiCut = bg - 7, loCut = bg - 3;
  const white = new Uint8Array(N);
  for (let i = 0; i < N; i++) white[i] = near[i] && L[i] >= hiCut ? 1 : 0;
  const hole = new Uint8Array(N);
  components(white, W, H, (comp) => {
    if (comp.length >= holeMin) for (const p of comp) hole[p] = 1;
  });
  const alpha = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!near[i] || hole[i]) continue;
    alpha[i] = white[i] ? 1 : clamp01((loCut - L[i]) / 10);
  }
  return { alpha, inside };
}

/**
 * Tira o halo claro da borda: na faixa junto ao fundo, obs = a·F + (1−a)·bg,
 * com F estimado pela média do interior vizinho. skip(i, x, y) preserva pixels (ex.: sombra de contato).
 */
export function edgeMatte({ R, G, B, L, alpha, W, H, band: bandR, rad, bg = 255, skip }) {
  const N = W * H;
  const oR = Float32Array.from(R), oG = Float32Array.from(G), oB = Float32Array.from(B), oA = Float32Array.from(alpha);
  const zero = new Uint8Array(N);
  for (let i = 0; i < N; i++) zero[i] = alpha[i] <= 0 ? 1 : 0;
  const nearZero = morph(zero, W, H, bandR, true);
  const band = new Uint8Array(N);
  for (let i = 0; i < N; i++) band[i] = alpha[i] > 0 && nearZero[i] ? 1 : 0;
  const step = rad > 6 ? 2 : 1; // amostragem esparsa no raio grande (4K)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!band[i] || (skip && skip(i, x, y))) continue;
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let dy = -rad; dy <= rad; dy += step)
        for (let dx = -rad; dx <= rad; dx += step) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const j = yy * W + xx;
          if (alpha[j] < 1 || band[j]) continue;
          sr += R[j]; sg += G[j]; sb += B[j]; n++;
        }
      if (!n) continue;
      const F = [sr / n, sg / n, sb / n];
      const LF = luma(F[0], F[1], F[2]);
      const a = clamp01((bg - L[i]) / Math.max(bg - LF, 10));
      oA[i] = Math.min(alpha[i], a);
      const un = (o, f) => (oA[i] > 0.35 ? Math.max(0, Math.min(255, (o - (1 - oA[i]) * bg) / oA[i])) * 0.5 + f * 0.5 : f);
      oR[i] = un(R[i], F[0]);
      oG[i] = un(G[i], F[1]);
      oB[i] = un(B[i], F[2]);
    }
  return { oR, oG, oB, oA };
}
