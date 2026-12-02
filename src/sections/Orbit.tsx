import { useGSAP } from '@gsap/react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { Magnetic } from '../components/Magnetic';
import { site } from '../content/site';
import { finePointer, gsap, reducedMotion, ScrollTrigger } from '../lib/motion';
import { ORBIT, OrbitStage, STEP, VIEW_COUNT, frameRect, heading, pickSize, viewSrc, webgl2Available } from '../orbit/OrbitStage';
import s from './Orbit.module.css';

const START = 270; // mesmo perfil do carro do hero
const TICKS = 48; // um tracinho a cada 7,5°
const pad = (n: number) => String(n).padStart(3, '0');
const nearestView = (angle: number) => ORBIT.views[Math.round((((angle % 360) + 360) % 360) / STEP) % VIEW_COUNT];
const viewName = (angle: number) => site.orbit.views[nearestView(angle).key];

type Api = {
  rotate: (steps: number) => void;
  goTo: (deg: number) => void;
  plan: (on: boolean) => void;
};

/** Giro 360°: arrastar troca entre 8 vistas com transição de chicote; o prato e o número giram junto. */
export function Orbit() {
  const root = useRef<HTMLElement>(null);
  const stageEl = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLImageElement>(null);
  const dial = useRef<SVGSVGElement>(null);
  const wall = useRef<HTMLDivElement>(null); // número de parede, atrás do carro
  const wallNum = useRef<HTMLSpanElement>(null);
  const readDeg = useRef<HTMLSpanElement>(null);
  const readName = useRef<HTMLSpanElement>(null);
  const api = useRef<Api | null>(null);
  const [gl] = useState(webgl2Available);
  const [fine] = useState(finePointer);
  const [plan, setPlan] = useState(false);
  const [settled, setSettled] = useState(START);

  useGSAP(
    () => {
      const reduced = reducedMotion();
      const el = stageEl.current!;
      const svg = dial.current!;
      const state = { angle: START, plan: 0, fade: 0 };
      const stage = gl ? new OrbitStage(canvas.current!, { reduced }) : null;
      let W = 1,
        H = 1;
      let frame = frameRect(1, 1);
      let visible = false;
      let dirty = true;
      let vel = 0;
      let last = START;
      const drawn = { angle: NaN, plan: NaN, fade: NaN };
      let tween: gsap.core.Tween | null = null;
      let touched = false;
      let shownView = '';

      const ticks = Array.from(svg.querySelectorAll<SVGLineElement>('[data-tick]'));
      const labels = Array.from(svg.querySelectorAll<SVGTextElement>('[data-angle]'));
      const ring = svg.querySelector<SVGEllipseElement>('[data-ring]')!;
      const pointer = svg.querySelector<SVGGElement>('[data-pointer]')!;
      const geo = { cx: 0, cy: 0, rx: 1, ry: 1 };

      const layout = () => {
        const r = el.getBoundingClientRect();
        W = Math.max(1, r.width);
        H = Math.max(1, r.height);
        stage?.resize(W, H);
        frame = stage?.frame ?? frameRect(W, H);
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        geo.cx = frame.x + frame.w / 2;
        geo.cy = frame.y + frame.h * ORBIT.frame.ground;
        geo.rx = Math.min(frame.w * 0.45, W * 0.44);
        geo.ry = Math.max(12, frame.h * 0.075);
        ring.setAttribute('cx', String(geo.cx));
        ring.setAttribute('cy', String(geo.cy));
        ring.setAttribute('rx', String(geo.rx));
        ring.setAttribute('ry', String(geo.ry));
        pointer.setAttribute('transform', `translate(${geo.cx} ${geo.cy + geo.ry + 9})`);
        if (fallback.current)
          Object.assign(fallback.current.style, {
            left: `${frame.x}px`,
            top: `${frame.y}px`,
            width: `${frame.w}px`,
            height: `${frame.h}px`,
          });
        dirty = true;
      };

      const drawDial = (angle: number) => {
        const { cx, cy, rx, ry } = geo;
        ticks.forEach((t, k) => {
          const rel = ((k * (360 / TICKS) - angle) * Math.PI) / 180;
          const depth = (Math.cos(rel) + 1) / 2; // 0 atrás, 1 na frente
          const x = cx + rx * Math.sin(rel),
            y = cy + ry * Math.cos(rel);
          const len = (k % 6 === 0 ? 14 : 6) * (0.4 + 0.6 * depth);
          t.setAttribute('x1', x.toFixed(1));
          t.setAttribute('x2', x.toFixed(1));
          t.setAttribute('y1', (y - len / 2).toFixed(1));
          t.setAttribute('y2', (y + len / 2).toFixed(1));
          t.style.opacity = (0.08 + 0.92 * depth * depth).toFixed(3);
        });
        labels.forEach((t) => {
          const rel = ((Number(t.dataset.angle) - angle) * Math.PI) / 180;
          const depth = (Math.cos(rel) + 1) / 2;
          t.setAttribute('x', (cx + rx * 1.02 * Math.sin(rel)).toFixed(1));
          t.setAttribute('y', (cy + ry * Math.cos(rel) + 10 + 14 * depth).toFixed(1));
          t.style.opacity = (depth ** 3).toFixed(3);
          t.style.pointerEvents = depth > 0.5 ? 'auto' : 'none';
        });
      };

      const draw = () => {
        const a = state.angle;
        stage?.render(a, vel, state.plan, state.fade);
        drawDial(a);
        const h = heading(a);
        wallNum.current!.textContent = pad(h);
        readDeg.current!.textContent = state.plan > 0.5 ? '—' : `${pad(h)}°`;
        const v = state.plan > 0.5 ? 'planta' : nearestView(a).key;
        if (v !== shownView) {
          shownView = v;
          readName.current!.textContent = site.orbit.views[v];
          if (fallback.current && v !== 'planta') fallback.current.src = viewSrc(1200, nearestView(a).file);
          if (fallback.current && v === 'planta') fallback.current.src = viewSrc(1200, ORBIT.top.file);
        }
        const p = state.plan;
        svg.style.opacity = String(1 - p);
        wall.current!.style.opacity = String(1 - p);
        drawn.angle = a;
        drawn.plan = p;
        drawn.fade = state.fade;
      };

      const tick = (_t: number, dtMs: number) => {
        if (!visible) return;
        const dt = Math.max(dtMs / 1000, 1 / 240);
        const raw = (state.angle - last) / dt;
        last = state.angle;
        vel += (raw - vel) * Math.min(1, dt * 14);
        if (Math.abs(vel) < 0.4 && raw === 0) vel = 0;
        if (!dirty && vel === 0 && drawn.angle === state.angle && drawn.plan === state.plan && drawn.fade === state.fade) return;
        dirty = false;
        draw();
      };
      gsap.ticker.add(tick);

      // ---- movimento ----
      const snap = (a: number) => Math.round(a / STEP) * STEP;
      const settle = (target: number, opts: { duration?: number; ease?: string } = {}) => {
        gsap.killTweensOf(state, 'angle');
        const to = snap(target);
        const dist = Math.abs(to - state.angle);
        tween = gsap.to(state, {
          angle: to,
          duration: reduced ? 0.2 : (opts.duration ?? gsap.utils.clamp(0.45, 1.4, 0.45 + dist / 220)),
          ease: reduced ? 'none' : (opts.ease ?? 'power3.out'),
          onComplete: () => setSettled(heading(to)),
        });
      };
      const setPlanTo = (on: boolean) => {
        setPlan(on);
        gsap.to(state, {
          plan: on ? 1 : 0,
          duration: reduced ? 0.2 : 1.1,
          ease: 'expo.inOut',
          overwrite: 'auto',
        });
      };
      api.current = {
        rotate: (steps) => {
          touched = true;
          if (state.plan > 0) setPlanTo(false);
          const base = tween?.isActive() ? (tween.vars.angle as number) : snap(state.angle);
          settle(base + steps * STEP, { duration: 0.8, ease: 'power2.inOut' });
        },
        goTo: (deg) => {
          touched = true;
          const delta = ((((deg - heading(state.angle)) % 360) + 540) % 360) - 180;
          settle(state.angle + delta, {
            duration: 0.6 + Math.abs(delta) / 300,
            ease: 'power2.inOut',
          });
        },
        plan: (on) => {
          touched = true;
          setPlanTo(on);
        },
      };

      // ---- arrastar ----
      let drag: {
        id: number;
        x0: number;
        a0: number;
        moved: boolean;
        samples: { t: number; a: number }[];
      } | null = null;
      const down = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        touched = true;
        gsap.killTweensOf(state, 'angle'); // inclusive a volta de apresentação
        drag = {
          id: e.pointerId,
          x0: e.clientX,
          a0: state.angle,
          moved: false,
          samples: [{ t: performance.now(), a: state.angle }],
        };
      };
      const move = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.x0;
        if (!drag.moved) {
          if (Math.abs(dx) < 6) return;
          drag.moved = true;
          drag.x0 = e.clientX;
          el.setPointerCapture?.(e.pointerId);
          el.classList.add(s.grabbing);
          if (state.plan > 0) setPlanTo(false);
        }
        // lado próximo acompanha o dedo: arrastar para a esquerda = ângulo sobe.
        // ~200° por largura de palco, mas sem ficar nervoso em tela estreita.
        state.angle = drag.a0 - ((e.clientX - drag.x0) / Math.max(W, 900)) * 200;
        const now = performance.now();
        drag.samples.push({ t: now, a: state.angle });
        while (drag.samples.length > 2 && now - drag.samples[0].t > 120) drag.samples.shift();
      };
      const up = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return;
        const d = drag;
        drag = null;
        el.classList.remove(s.grabbing);
        if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
        if (!d.moved) {
          const label = (e.target as Element).closest?.<SVGTextElement>('[data-angle]');
          if (label && e.type === 'pointerup') api.current!.goTo(Number(label.dataset.angle));
          else settle(state.angle);
          return;
        }
        const now = performance.now();
        const s0 = d.samples[0];
        const v = (state.angle - s0.a) / Math.max((now - s0.t) / 1000, 0.016);
        settle(state.angle + gsap.utils.clamp(-135, 135, v * 0.3));
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);

      const ro = new ResizeObserver(layout);
      ro.observe(el);
      layout();

      // ---- carregamento, visibilidade e intro ----
      let loaded: Promise<void> = Promise.resolve();
      const load = () => {
        if (stage) {
          loaded = stage.load(pickSize(frame.w), START, () =>
            gsap.to(state, {
              fade: 1,
              duration: reduced ? 0 : 0.8,
              ease: 'power2.out',
            }),
          );
        } else {
          ORBIT.views.forEach((v) => (new Image().src = viewSrc(1200, v.file)));
          state.fade = 1;
        }
      };
      const triggers = [
        ScrollTrigger.create({
          trigger: root.current,
          start: 'top bottom+=120%',
          once: true,
          onEnter: load,
        }),
        ScrollTrigger.create({
          trigger: root.current,
          start: 'top bottom',
          end: 'bottom top',
          onToggle: (self) => {
            visible = self.isActive;
            dirty = true;
          },
        }),
      ];
      if (!reduced) {
        const chars = root.current!.querySelectorAll('[data-char]');
        gsap.set(chars, { yPercent: 110 });
        triggers.push(
          ScrollTrigger.create({
            trigger: el,
            start: 'top 62%',
            once: true,
            onEnter: () => {
              gsap.to(chars, {
                yPercent: 0,
                duration: 1.2,
                stagger: 0.07,
                ease: 'expo.out',
              });
              // uma volta completa para mostrar que gira (só se ninguém mexeu ainda)
              loaded.then(() => {
                if (touched) return;
                last = state.angle = START - 360;
                tween = gsap.to(state, {
                  angle: START,
                  duration: 2.8,
                  ease: 'power3.inOut',
                  delay: 0.2,
                  onComplete: () => setSettled(START),
                });
              });
            },
          }),
        );
      }

      return () => {
        gsap.ticker.remove(tick);
        triggers.forEach((t) => t.kill());
        tween?.kill();
        ro.disconnect();
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        stage?.destroy();
        api.current = null;
      };
    },
    { scope: root },
  );

  const onKey = (e: KeyboardEvent) => {
    const map: Record<string, () => void> = {
      ArrowLeft: () => api.current?.rotate(1),
      ArrowRight: () => api.current?.rotate(-1),
      Home: () => api.current?.goTo(START),
    };
    if (map[e.key]) {
      e.preventDefault();
      map[e.key]();
    }
  };

  const name = viewName(settled);
  return (
    <section ref={root} id="giro" className={s.section} aria-labelledby="giro-title">
      <header className={s.head}>
        <h2 id="giro-title" className="mono">
          {site.orbit.title}
        </h2>
        <p className="mono">{site.orbit.note}</p>
      </header>

      <div
        ref={stageEl}
        className={s.stage}
        role="slider"
        tabIndex={0}
        aria-label="Ângulo da Porsche"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={settled}
        aria-valuetext={`${name}, ${settled} graus`}
        aria-describedby="giro-hint"
        data-cursor="Arrastar"
        onKeyDown={onKey}
      >
        <div ref={wall} className={s.wall} aria-hidden="true">
          <span className={s.wallClip}>
            <span data-char className={s.wallInner}>
              <span ref={wallNum}>{pad(START)}</span>
              <span className={s.wallDeg}>°</span>
            </span>
          </span>
        </div>
        <svg ref={dial} className={s.dial} aria-hidden="true">
          <ellipse data-ring className={s.ring} />
          {Array.from({ length: TICKS }, (_, k) => (
            <line key={k} data-tick={k} className={k % 6 === 0 ? s.major : s.minor} />
          ))}
          {ORBIT.views
            .filter((v) => v.angle % 45 === 0)
            .map((v) => (
              <text key={v.angle} data-angle={v.angle} className={s.dialLabel}>
                {pad(v.angle)}
              </text>
            ))}
          <g data-pointer className={s.pointer}>
            <path d="M0 -6 L5.5 4 L-5.5 4 Z" />
          </g>
        </svg>
        {gl ? <canvas ref={canvas} className={s.canvas} /> : <img ref={fallback} className={s.fallback} src={viewSrc(1200, nearestView(START).file)} alt="" />}
      </div>

      <div className={s.foot}>
        <p className={`mono ${s.readout}`} aria-hidden="true">
          <span ref={readDeg} className={s.readDeg}>
            {pad(START)}°
          </span>
          <span ref={readName}>{viewName(START)}</span>
        </p>
        <div className={s.controls}>
          <Magnetic>
            <button type="button" className={s.round} aria-label="Girar para a esquerda" onClick={() => api.current?.rotate(1)}>
              <span aria-hidden="true">←</span>
            </button>
          </Magnetic>
          <span id="giro-hint" className={`mono ${s.hint}`}>
            {fine ? site.orbit.hintMouse : site.orbit.hintTouch}
          </span>
          <Magnetic>
            <button type="button" className={s.round} aria-label="Girar para a direita" onClick={() => api.current?.rotate(-1)}>
              <span aria-hidden="true">→</span>
            </button>
          </Magnetic>
        </div>
        <button type="button" className={`mono ${s.pill}`} aria-pressed={plan} onClick={() => api.current?.plan(!plan)}>
          {plan ? 'Voltar ao giro' : site.orbit.views.planta}
        </button>
      </div>
    </section>
  );
}
