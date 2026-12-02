// Giro 360°: duas vistas vizinhas (de/para) com uma transição de "chicote":
// blur direcional, leve deslocamento/compressão e troca no meio. Mais a vista de cima (planta).

export const vertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

export const fragment = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uRes;       // canvas em px do dispositivo
uniform vec4 uFrame;     // quadro: x, y (topo), w, h em px do dispositivo
uniform sampler2D tFrom;
uniform sampler2D tTo;
uniform sampler2D tTop;
uniform float uT;        // 0..1 entre as vistas
uniform float uBlur;     // comprimento do blur em uv do quadro
uniform float uSheen;
uniform float uPlan;     // 0 = giro, 1 = vista de cima
uniform float uGround;
uniform float uTopCenter;
uniform float uOpacity;

in vec2 vUv;
out vec4 fragColor;

const int TAPS = 12;

// sem desvio por pixel: dentro de um if as derivadas do mipmap ficam indefinidas (vira uma linha cinza na borda)
vec4 tex(sampler2D t, vec2 p) {
  vec2 inside = step(vec2(0.0), p) * step(p, vec2(1.0));
  return texture(t, p) * inside.x * inside.y;
}

// desloca, comprime em x em volta do centro e borra na horizontal
vec4 view(sampler2D t, vec2 uv, float shift, float sx, float blur) {
  vec2 p = vec2((uv.x - 0.5 - shift) / sx + 0.5, uv.y);
  if (blur < 0.0005) return tex(t, p);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < TAPS; i++) {
    float o = (float(i) / float(TAPS - 1) - 0.5) * blur;
    acc += tex(t, p + vec2(o, 0.0));
  }
  return acc / float(TAPS);
}

vec4 orbit(vec2 uv) {
  float t = uT;
  float m = smoothstep(0.38, 0.62, t);
  // ângulo crescendo = lado próximo do carro corre para a esquerda
  float sa = -0.05 * t, xa = 1.0 - 0.06 * t;
  float sb = 0.05 * (1.0 - t), xb = 0.94 + 0.06 * t;
  vec4 c = view(tFrom, uv, sa, xa, uBlur) * (1.0 - m) + view(tTo, uv, sb, xb, uBlur) * m;

  // brilho atravessando a lataria no sentido do giro (sombra é preta: não acende)
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float x = uv.x + (uv.y - 0.5) * 0.35;
  float band = exp(-pow((x - (1.15 - t * 1.3)) * 7.0, 2.0)) * sin(3.14159 * t) * uSheen;
  c.rgb = min(c.rgb + band * lum * 0.4, vec3(c.a));

  // reflexo bem sutil no piso (sempre amostrado, mascarado abaixo do chão)
  float d = max(uv.y - uGround, 0.0);
  vec2 r = vec2(uv.x, uGround - d);
  vec4 rf = view(tFrom, r, sa, xa, 0.0) * (1.0 - m) + view(tTo, r, sb, xb, 0.0) * m;
  float k = 0.1 * exp(-d * 24.0) * step(uGround, uv.y);
  c += rf * k * (1.0 - c.a);
  return c;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = (px - uFrame.xy) / uFrame.zw;
  vec4 col = vec4(0.0);
  float p = uPlan;
  if (p < 0.999) {
    // câmera subindo: o giro achata em volta do chão e some
    float sy = 1.0 - 0.4 * p;
    col = orbit(vec2(uv.x, uGround + (uv.y - uGround) / sy)) * (1.0 - smoothstep(0.0, 0.6, p));
  }
  if (p > 0.001) {
    float sy = 0.55 + 0.45 * p;
    vec4 top = tex(tTop, vec2(uv.x, uTopCenter + (uv.y - uTopCenter) / sy));
    float k = smoothstep(0.4, 1.0, p);
    col = col * (1.0 - top.a * k) + top * k;
  }
  fragColor = col * uOpacity;
}`;
