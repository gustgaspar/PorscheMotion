import gasparJson from '../signatures/gaspar.json';
import gustavoJson from '../signatures/gustavo.json';

export type SigStroke = { d: string; len: number; w: number; pts: [number, number][]; flourish?: boolean };
export type Signature = {
  name: string;
  viewBox: [number, number, number, number];
  fill: string[];
  strokes: SigStroke[];
};

export const signatures = {
  gaspar: gasparJson as unknown as Signature,
  gustavo: gustavoJson as unknown as Signature,
};

const fillCache = new WeakMap<Signature, Path2D[]>();
const fillPaths = (sig: Signature) => {
  let p = fillCache.get(sig);
  if (!p) {
    p = sig.fill.map((d) => new Path2D(d));
    fillCache.set(sig, p);
  }
  return p;
};

export const totalLength = (sig: Signature) => sig.strokes.reduce((a, s) => a + s.len, 0);

/** Pinta a assinatura inteira (preenchimento + contorno que engrossa o traço) com a transformação atual. */
export function renderInk(ctx: CanvasRenderingContext2D, sig: Signature, color = '#000', weight = 1.5) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.lineJoin = 'round';
  for (const f of fillPaths(sig)) {
    ctx.fill(f);
    ctx.stroke(f);
  }
  ctx.restore();
}

/**
 * Desenha a assinatura até `progress` (0..1): uma máscara de traço grosso percorre a centerline
 * e recorta a tinta completa (`fullInk`, já renderizada no mesmo espaço do canvas).
 * Usa a transformação atual para a máscara. Retorna a ponta da caneta em px do canvas.
 */
export function drawSignature(ctx: CanvasRenderingContext2D, sig: Signature, progress: number, fullInk: CanvasImageSource) {
  ctx.save();
  if (progress >= 1) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(fullInk, 0, 0);
    ctx.restore();
    return null;
  }
  if (progress <= 0) {
    ctx.restore();
    return null;
  }
  let budget = progress * totalLength(sig);
  let tip: [number, number] | null = null;
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of sig.strokes) {
    if (budget <= 0) break;
    ctx.lineWidth = s.w;
    ctx.beginPath();
    ctx.moveTo(s.pts[0][0], s.pts[0][1]);
    let acc = 0;
    for (let i = 1; i < s.pts.length; i++) {
      const [x0, y0] = s.pts[i - 1];
      const [x1, y1] = s.pts[i];
      const seg = Math.hypot(x1 - x0, y1 - y0);
      if (acc + seg >= budget) {
        const t = (budget - acc) / seg;
        tip = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
        ctx.lineTo(tip[0], tip[1]);
        acc = budget;
        break;
      }
      acc += seg;
      ctx.lineTo(x1, y1);
      tip = [x1, y1];
    }
    ctx.stroke();
    budget -= s.len;
  }
  const m = ctx.getTransform();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.drawImage(fullInk, 0, 0);
  ctx.restore();
  if (!tip) return null;
  const p = m.transformPoint(new DOMPoint(tip[0], tip[1]));
  return [p.x, p.y] as [number, number];
}
