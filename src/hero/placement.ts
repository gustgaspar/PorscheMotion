// Geometria do carro, em pixels da foto original (1774×887).
export const IMG = { w: 1774, h: 887 };

// Área coberta pelos canvas de tinta (porta + vizinhança) e sua resolução.
export const INK_RECT = { x: 600, y: 340, w: 700, h: 340 };
export const INK_SCALE = 2;

// Onde cada assinatura fica na porta: centro, largura e inclinação (sobe para a direita).
export const PLACEMENT = {
  gaspar: { cx: 915, cy: 505, width: 530, rotate: -5 },
  gustavo: { cx: 920, cy: 505, width: 550, rotate: -5 },
};

// Ponto focal do zoom durante a assinatura (porta).
export const FOCUS = { x: 930 / IMG.w, y: 500 / IMG.h };

// Faixa vertical da foto ocupada pelo carro (para hit-test do hover).
export const CAR_BOUNDS = { x0: 29 / IMG.w, x1: 1763 / IMG.w, y0: 205 / IMG.h, y1: 713 / IMG.h };

// Layout responsivo da foto dentro do hero (px CSS).
export function carRect(vw: number, vh: number) {
  const aspect = IMG.w / IMG.h;
  const mobile = vw < 720;
  let w = mobile ? vw * 1.02 : Math.min(vw * 0.88, vh * 1.62);
  if (!mobile) w = Math.max(w, Math.min(vw * 0.7, 900));
  const h = w / aspect;
  const x = (vw - w) / 2;
  const y = vh * (mobile ? 0.5 : 0.55) - h * 0.52;
  return { x, y, w, h };
}
