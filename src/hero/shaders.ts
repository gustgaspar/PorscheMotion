export const vertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}
`;

// Tudo em pixels CSS com origem no topo-esquerdo.
// Saída em alpha pré-multiplicado: o "dia" é transparente fora do carro/sombra (o letreiro do DOM aparece atrás),
// a "noite" (dentro da lente) é opaca.
export const fragment = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 uRes;
uniform vec4 uCar;      // retângulo da foto na tela (x, y, w, h)
uniform vec2 uImg;      // tamanho da foto em px
uniform vec4 uInkRect;  // área do canvas de tinta, em px da foto
uniform sampler2D tBase;
uniform sampler2D tMasks; // r pintura, g pinças, b vidros (dentro) / sombra (fora)
uniform sampler2D tLivery;
uniform sampler2D tInkA;  // Gaspar (dia)
uniform sampler2D tInkB;  // Gustavo (noite)

uniform vec3 uLens;       // x, y, raio
uniform vec3 uTrail[3];
uniform float uLensOn;
uniform float uTime;
uniform vec2 uMouse;
uniform float uSweep;
uniform float uBlur;      // em unidades de uv da foto
uniform float uFade;      // opacidade geral do carro (intro)
uniform vec3 uPen;        // ponta da caneta: x, y, intensidade

uniform vec3 uInk;
uniform vec3 uNight;
uniform vec3 uRuby;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float FLOOR = 0.805; // linha do chão em uv da foto (base dos pneus)

float inside(vec2 uv) {
  return step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
}

vec2 carUv(vec2 px) { return (px - uCar.xy) / uCar.zw; }

// simplex 2D (Ashima / Ian McEwan, MIT)
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

// a foto vem com alpha pré-multiplicado (filtragem correta na borda)
vec4 baseAt(vec2 cuv) {
  vec4 p = texture(tBase, cuv) * inside(cuv);
  return vec4(p.a > 0.002 ? p.rgb / p.a : vec3(0.0), p.a);
}

float inkAt(sampler2D t, vec2 cuv) {
  vec2 iuv = (cuv * uImg - uInkRect.xy) / uInkRect.zw;
  return texture(t, iuv).a * inside(iuv);
}

// ---------- DIA: foto + sombra de estúdio + assinatura Gaspar pintada ----------
vec4 dayLayer(vec2 cuv) {
  float inb = inside(cuv);
  vec4 b = baseAt(cuv);
  vec4 m = texture(tMasks, cuv) * inb;
  float lum = dot(b.rgb, LUMA);
  float shade = clamp(lum / 0.8, 0.0, 1.25);
  float spec = smoothstep(0.8, 0.98, lum);

  float ink = inkAt(tInkA, cuv) * m.r;
  // tinta de caneta: escura, mas o reflexo da lataria passa por cima
  vec3 inkCol = uInk * (0.55 + 0.6 * shade) + spec * 0.4;
  vec3 car = mix(b.rgb, inkCol, ink * 0.96);

  // varredura de luz pela pintura (o "selo")
  float band = exp(-pow((cuv.x + (cuv.y - 0.5) * 0.45 - uSweep) * 11.0, 2.0));
  car += band * m.r * (0.04 + 0.2 * shade * shade) * step(-0.5, uSweep);

  float a = b.a;
  float sh = m.b * 0.9 * (1.0 - a);
  // pré-multiplicado: carro sobre sombra preta
  return vec4(car * a, a + sh);
}

// ---------- NOITE: edição Gustavo ----------
vec3 nightLayer(vec2 px, vec2 cuv) {
  // garagem: gradiente + brilho de chão sob o carro
  vec3 bg = uNight + vec3(0.02, 0.022, 0.03) * (1.0 - px.y / uRes.y);
  float floorY = uCar.y + uCar.w * FLOOR;
  float cx = uCar.x + uCar.z * 0.5;
  float glow = exp(-pow((px.x - cx) / (uCar.z * 0.6), 2.0)) * exp(-abs(px.y - floorY) / (uCar.w * 0.1));
  bg += uRuby * glow * 0.16 + vec3(0.05, 0.055, 0.07) * glow;
  // linhas de luz no teto, bem sutis
  float strip = smoothstep(0.004, 0.0, abs(fract(px.x / uRes.x * 6.0 + 0.5) - 0.5) * 0.02) * smoothstep(0.35, 0.0, px.y / uRes.y);
  bg += strip * 0.025;

  float inb = inside(cuv);
  vec4 b = baseAt(cuv);
  vec4 m = texture(tMasks, cuv) * inb;
  vec4 liv = texture(tLivery, cuv) * inb;
  float lum = dot(b.rgb, LUMA);
  float shade = clamp(lum / 0.8, 0.0, 1.3);
  float spec = smoothstep(0.8, 0.97, lum);

  // envelopamento preto acetinado + grafismos da livery, sombreados pela luz da foto
  vec3 wrap = mix(vec3(0.05, 0.052, 0.06), liv.rgb, liv.a);
  vec3 body = wrap * (0.2 + 1.0 * shade * shade);
  float refl = smoothstep(0.62, 0.95, lum);
  float ph = cuv.x * 1.6 + cuv.y * 0.9 + uMouse.x * 1.2 + uMouse.y * 0.4 + lum * 1.5;
  vec3 irid = 0.5 + 0.5 * cos(6.28318 * (ph + vec3(0.0, 0.33, 0.67)));
  body += refl * mix(vec3(0.82, 0.85, 0.92), irid, 0.4) * 0.42 * (1.0 - liv.a * 0.5) + spec * 0.28;

  vec3 car = b.rgb * 0.62; // pneus, carbono, faróis: um pouco mais escuros
  car = mix(car, body, m.r);
  car = mix(car, b.rgb * vec3(0.32, 0.36, 0.44) + vec3(0.0, 0.01, 0.03), m.b * b.a); // vidro fumê
  float cal = max(max(b.r, b.g), b.b);
  car = mix(car, uRuby * (0.35 + 0.85 * cal) + spec * 0.2, m.g); // pinças em Rubystar

  // assinatura Gustavo em cromo
  float ink = inkAt(tInkB, cuv) * m.r;
  vec3 chrome = mix(vec3(0.62, 0.65, 0.72), vec3(1.0), smoothstep(0.2, 1.0, shade)) + irid * 0.06;
  car = mix(car, chrome, ink);

  // reflexo no chão
  vec2 ruv = vec2(cuv.x, 2.0 * FLOOR - cuv.y);
  float below = step(FLOOR, cuv.y) * inside(ruv);
  vec4 rb = baseAt(ruv) * below;
  vec4 rm = texture(tMasks, ruv) * below;
  vec3 rcol = mix(rb.rgb * 0.5, vec3(0.06), rm.r * 0.7);
  float fade = (1.0 - smoothstep(0.0, 0.14, cuv.y - FLOOR)) * 0.22;
  bg = mix(bg, rcol, rb.a * fade);

  return mix(bg, car, b.a * uFade);
}

float lensSdf(vec2 px) {
  float d = length(px - uLens.xy) - uLens.z;
  for (int i = 0; i < 3; i++) {
    float di = length(px - uTrail[i].xy) - uTrail[i].z;
    d = smin(d, di, 70.0);
  }
  float wobble = clamp(uLens.z / 140.0, 0.0, 1.0) * (1.0 - smoothstep(600.0, 1400.0, uLens.z));
  d += snoise(px * 0.0055 + vec2(uTime * 0.18, -uTime * 0.12)) * 16.0 * wobble;
  return d;
}

void main() {
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  vec2 cuv = carUv(px);

  // dia (com desfoque direcional na saída)
  vec4 day = vec4(0.0);
  if (uBlur > 0.0005) {
    for (int i = 0; i < 12; i++) {
      float t = float(i) / 11.0;
      // rastro para a direita: o carro anda para a esquerda
      day += dayLayer(cuv + vec2((t - 0.85) * uBlur, 0.0));
    }
    day /= 12.0;
  } else {
    day = dayLayer(cuv);
  }
  day *= uFade;

  // ponta da caneta: brilho Rubystar com núcleo quente
  float pd = length(px - uPen.xy);
  vec3 pen = (uRuby * exp(-pd / 9.0) * 0.9 + vec3(1.0, 0.85, 0.9) * exp(-pd / 2.2)) * uPen.z;
  day.rgb += pen;
  day.a = clamp(day.a + max(pen.r, pen.b) * 0.8, 0.0, 1.0);

  vec4 col = day;
  if (uLensOn > 0.001 && uLens.z > 0.5) {
    float d = lensSdf(px);
    float lens = (1.0 - smoothstep(-1.2, 1.2, d)) * uLensOn;
    if (lens > 0.0 || d < 30.0) {
      // refração na borda: empurra a imagem para fora
      vec2 dir = normalize(px - uLens.xy + 0.0001);
      float edge = 1.0 - smoothstep(0.0, 46.0, -d);
      vec2 pr = px - dir * edge * 14.0;
      vec3 night = nightLayer(pr, carUv(pr));
      col = mix(col, vec4(night, 1.0), lens);
      // anel fino Rubystar
      float ring = exp(-abs(d + 1.5) / 1.6) * uLensOn;
      col.rgb += uRuby * ring * 0.55;
      col.a = clamp(col.a + ring * 0.55, 0.0, 1.0);
    }
  }
  fragColor = col;
}
`;
