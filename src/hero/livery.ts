import { IMG } from './placement';

// Livery da edição Gustavo, desenhada em coordenadas da foto.
// No shader ela é multiplicada pelo sombreado da pintura original, então parece aplicada na lataria.
export async function drawLivery() {
  const c = document.createElement('canvas');
  c.width = IMG.w;
  c.height = IMG.h;
  const g = c.getContext('2d')!;
  const ruby = '#d1105a';
  const chalk = '#f2f2ef';

  try {
    await document.fonts.load('900 40px Archivo');
    await document.fonts.load('500 14px "Martian Mono"');
  } catch {
    /* sem fontes, segue com fallback */
  }

  const poly = (pts: number[][], fill: string) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };

  // faixas diagonais no quarto traseiro (ritmo 3 : 1)
  poly([[500, 280], [592, 280], [452, 690], [360, 690]], ruby);
  poly([[612, 280], [638, 280], [498, 690], [472, 690]], ruby);
  // fio branco separando as faixas
  poly([[596, 280], [606, 280], [466, 690], [456, 690]], chalk);

  // friso Rubystar na soleira, da roda traseira até a dianteira
  g.fillStyle = ruby;
  g.fillRect(480, 621, 745, 7);
  g.fillStyle = chalk;
  g.fillRect(480, 630, 745, 2);

  // marcas próprias
  g.fillStyle = chalk;
  g.font = '900 38px Archivo';
  (g as CanvasRenderingContext2D & { fontStretch?: string }).fontStretch = 'expanded';
  g.save();
  g.translate(1192, 437);
  g.transform(1, 0, -0.18, 1, 0, 0); // itálico de decal
  g.fillText('INSANE', 0, 0);
  g.restore();

  g.font = '500 13px "Martian Mono"';
  g.fillStyle = chalk;
  g.fillText('GASPAR RACING · EDIÇÃO GUSTAVO', 120, 470);

  // monograma GG no para-choque dianteiro
  g.beginPath();
  g.arc(1618, 520, 22, 0, Math.PI * 2);
  g.fillStyle = chalk;
  g.fill();
  g.fillStyle = '#111';
  g.font = '900 19px Archivo';
  g.textAlign = 'center';
  g.fillText('GG', 1618, 527);

  return c;
}
