import { useGSAP } from '@gsap/react';
import { useEffect, useRef, useState } from 'react';
import { SignatureSVG } from '../components/SignatureSVG';
import { site } from '../content/site';
import { CarStage, loadHeroAssets, webglAvailable } from '../hero/CarStage';
import { IMG, PLACEMENT, carRect } from '../hero/placement';
import { finePointer, gsap, reducedMotion, ScrollTrigger } from '../lib/motion';
import { signatures } from '../lib/signature';
import s from './Hero.module.css';

const split = (word: string) =>
  word.split('').map((c, i) => (
    <span className={s.char} key={i}>
      <span className={s.charIn}>
        <span className={s.charScroll}>{c}</span>
      </span>
    </span>
  ));

export function Hero({ started }: { started: boolean }) {
  const root = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<CarStage | null>(null);
  const [gl] = useState(() => webglAvailable());
  const [ready, setReady] = useState(!gl);
  const [revealed, setRevealed] = useState(false);
  const [touch] = useState(() => !finePointer());

  // posiciona as anotações (e o fallback) sobre o retângulo do carro
  useEffect(() => {
    const el = root.current!;
    const layout = () => {
      const r = carRect(el.clientWidth, el.clientHeight);
      el.style.setProperty('--car-x', `${r.x}px`);
      el.style.setProperty('--car-y', `${r.y}px`);
      el.style.setProperty('--car-w', `${r.w}px`);
      el.style.setProperty('--car-h', `${r.h}px`);
      stageRef.current?.resize(el.clientWidth, el.clientHeight);
    };
    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // palco WebGL
  useEffect(() => {
    if (!gl) return;
    let disposed = false;
    let stage: CarStage | null = null;
    let io: IntersectionObserver | null = null;
    loadHeroAssets().then((assets) => {
      if (disposed || !canvasRef.current || !root.current) return;
      stage = new CarStage(canvasRef.current, assets, { reduced: reducedMotion() });
      stage.resize(root.current.clientWidth, root.current.clientHeight);
      stage.onReveal = (on) => {
        setRevealed(on);
        document.documentElement.classList.toggle('night', on);
      };
      stage.onOverCar = (over) => root.current?.toggleAttribute('data-over-car', over);
      stageRef.current = stage;
      if (import.meta.env.DEV) (window as unknown as { __stage: CarStage }).__stage = stage;
      io = new IntersectionObserver(([e]) => stage?.setVisible(e.isIntersecting));
      io.observe(root.current);
      setReady(true);
    });
    return () => {
      disposed = true;
      io?.disconnect();
      stage?.destroy();
      stageRef.current = null;
    };
  }, [gl]);

  // ponteiro -> lente
  useEffect(() => {
    const el = root.current!;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const move = (e: PointerEvent) => stageRef.current?.pointerMove(...local(e), e.pointerType !== 'mouse');
    const down = (e: PointerEvent) => stageRef.current?.pointerDown(...local(e), e.pointerType !== 'mouse');
    const up = (e: PointerEvent) => stageRef.current?.pointerUp(e.pointerType !== 'mouse');
    const leave = () => stageRef.current?.pointerLeave();
    const click = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, a')) return;
      const r = el.getBoundingClientRect();
      if ((e as PointerEvent).pointerType && (e as PointerEvent).pointerType !== 'mouse') return;
      stageRef.current?.click(e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('click', click);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('click', click);
    };
  }, []);

  // ESC fecha a revelação
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && stageRef.current?.reveal(false);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // entrada: o carro chega pela direita com desfoque
  useGSAP(
    () => {
      if (!started || !ready) return;
      const st = stageRef.current;
      const q = gsap.utils.selector(root);
      if (reducedMotion()) {
        if (st) Object.assign(st.state, { fade: 1, intro: 0 });
        return;
      }
      const tl = gsap.timeline();
      if (st) {
        tl.to(st.state, { fade: 1, duration: 0.3 }, 0);
        tl.to(st.state, { intro: 0, duration: 1.9, ease: 'expo.out' }, 0);
      }
      tl.from(q(`.${s.wallA} .${s.charIn}`), { yPercent: 115, duration: 1.3, stagger: 0.05, ease: 'expo.out' }, 0.1)
        .from(q('[data-draw]'), { strokeDashoffset: 1, duration: 1.1, stagger: 0.12, ease: 'power3.inOut' }, 0.9)
        .from(q('[data-reveal]'), { autoAlpha: 0, y: 10, duration: 0.8, stagger: 0.07, ease: 'power3.out' }, 1.1);
    },
    { scope: root, dependencies: [started, ready] },
  );

  // scroll: assinatura Gaspar, zoom na porta, selo, saída
  useGSAP(
    () => {
      if (!ready) return;
      const st = stageRef.current;
      const q = gsap.utils.selector(root);
      const counter = q(`.${s.counterValue}`)[0] as HTMLElement;

      if (reducedMotion()) {
        if (st) st.state.gaspar = 1;
        gsap.set(q(`.${s.wallB}`), { autoAlpha: 0 });
        return;
      }

      gsap.set(q(`.${s.wallB} .${s.charScroll}`), { yPercent: 110 });
      const num = { v: 0 };
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: root.current,
          start: 'top top',
          end: '+=260%',
          pin: true,
          scrub: 0.9,
          // o hero é criado depois (assets assíncronos) mas fica no topo: precisa recalcular antes dos outros
          refreshPriority: 10,
          onUpdate: (self) => {
            st?.setScroll(self.progress);
            root.current?.toggleAttribute('data-scrolled', self.progress > 0.01);
          },
        },
      });
      tl.to(q(`.${s.annotations}`), { autoAlpha: 0, y: -14, duration: 0.05 }, 0)
        .to(q(`.${s.cue}, .${s.revealBtn}`), { autoAlpha: 0, duration: 0.04 }, 0)
        .to(q(`.${s.wallA} .${s.charScroll}`), { yPercent: -112, stagger: 0.006, duration: 0.08, ease: 'power2.in' }, 0)
        .fromTo(q(`.${s.counter}`), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.04 }, 0.06)
        .to(num, { v: 100, duration: 0.62, onUpdate: () => (counter.textContent = String(Math.round(num.v)).padStart(3, '0')) }, 0.08)
        .to(q(`.${s.counter}`), { autoAlpha: 0, duration: 0.04 }, 0.72)
        .fromTo(q(`.${s.wallB} .${s.charScroll}`), { yPercent: 110 }, { yPercent: 0, stagger: 0.008, duration: 0.1, ease: 'power3.out' }, 0.7)
        .fromTo(q(`.${s.wallB}`), { '--wdth': 62 }, { '--wdth': 125, duration: 0.16, ease: 'power2.out' }, 0.7)
        .to(q(`.${s.nightfall}`), { autoAlpha: 1, duration: 0.1 }, 0.9);
      if (st) {
        tl.to(st.state, { zoom: 1, duration: 0.3, ease: 'power2.inOut' }, 0.03)
          .to(st.state, { gaspar: 1, duration: 0.62 }, 0.08)
          .to(st.state, { zoom: 0, duration: 0.16, ease: 'power2.inOut' }, 0.64)
          .fromTo(st.state, { sweep: -0.5 }, { sweep: 1.5, duration: 0.13, ease: 'power1.inOut' }, 0.7)
          .to(st.state, { exit: 1, duration: 0.16, ease: 'power2.in' }, 0.84)
          .to(st.state, { blur: 1, duration: 0.1, ease: 'power1.in' }, 0.86);
      }
      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    },
    { scope: root, dependencies: [ready] },
  );

  const gp = PLACEMENT.gaspar;
  const [, , vbw, vbh] = signatures.gaspar.viewBox;
  const sigH = (gp.width / vbw) * vbh;

  return (
    <section ref={root} className={s.hero} data-cursor="lens" aria-label="Porsche 718 Cayman GT4 RS com a assinatura de Gustavo Gaspar">
      <h1 className="sr-only">
        {site.name} — {site.role}
      </h1>

      <div className={s.wall} aria-hidden="true">
        <span className={s.wallA}>{split('GUSTAVO')}</span>
        <span className={s.wallB}>{split('GASPAR')}</span>
      </div>

      {gl ? (
        <canvas ref={canvasRef} className={s.canvas} aria-hidden="true" />
      ) : (
        <div className={s.fallback} aria-hidden="true">
          <img src="/car/car-base.webp" alt="" width={IMG.w} height={IMG.h} />
          <SignatureSVG
            sig={signatures.gaspar}
            title="Gaspar"
            mode="static"
            className={s.fallbackSig}
            style={{
              left: `${((gp.cx - gp.width / 2) / IMG.w) * 100}%`,
              top: `${((gp.cy - sigH / 2) / IMG.h) * 100}%`,
              width: `${(gp.width / IMG.w) * 100}%`,
              transform: `rotate(${gp.rotate}deg)`,
            }}
          />
        </div>
      )}

      {/* desenho técnico sobre a foto */}
      <div className={s.annotations} aria-hidden="true">
        <svg viewBox={`0 0 ${IMG.w} ${IMG.h}`} preserveAspectRatio="none" className={s.lines}>
          <circle cx="1040" cy="470" r="5" className={s.dot} data-reveal="" />
          <path d="M1040 470 L1165 140 L1195 140" pathLength={1} data-draw="" />
          <circle cx="205" cy="262" r="5" className={s.dot} data-reveal="" />
          <path d="M205 262 L300 110 L330 110" pathLength={1} data-draw="" />
          <path d="M29 772 V812 M1763 772 V812 M29 792 H800 M974 792 H1763" pathLength={1} data-draw="" />
        </svg>
        <span className={s.label} style={{ left: `${(1195 / IMG.w) * 100}%`, top: `${(140 / IMG.h) * 100}%` }} data-reveal="">
          Assinatura <em>role a página</em>
        </span>
        <span className={s.label} style={{ left: `${(330 / IMG.w) * 100}%`, top: `${(110 / IMG.h) * 100}%` }} data-reveal="">
          Edição Gustavo <em>{touch ? 'segure no carro' : 'passe o mouse'}</em>
        </span>
        <span className={`${s.label} ${s.dim}`} style={{ left: '50%', top: `${(792 / IMG.h) * 100}%` }} data-reveal="">
          {IMG.w} px
        </span>
      </div>

      <div className={s.foot}>
        <p className={`mono ${s.byline}`} data-reveal="">
          {site.name}
          <br />
          <span>{site.role}</span>
        </p>
        <div className={s.center}>
          {gl && (
            <button className={`mono ${s.revealBtn}`} data-reveal="" aria-pressed={revealed} onClick={() => stageRef.current?.reveal(!revealed)}>
              {revealed ? 'Voltar ao estúdio' : 'Ver edição Gustavo'}
            </button>
          )}
          <p className={`mono ${s.counter}`} aria-hidden="true">
            Assinando <span className={s.counterValue}>000</span>%
          </p>
        </div>
        <p className={`mono ${s.cue}`} data-reveal="">
          Role para assinar <span className={s.cueLine} />
        </p>
      </div>

      <p className={`mono ${s.caption}`} aria-live="polite" data-on={revealed || undefined}>
        {revealed ? (touch ? 'Edição Gustavo · toque duas vezes para voltar' : 'Edição Gustavo · clique ou Esc para voltar') : ''}
      </p>

      <div className={s.nightfall} aria-hidden="true" />
    </section>
  );
}
