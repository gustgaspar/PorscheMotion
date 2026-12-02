import { useGSAP } from '@gsap/react';
import { useRef } from 'react';
import { site } from '../content/site';
import { getLenis, gsap, reducedMotion } from '../lib/motion';
import s from './Manifesto.module.css';

export function Manifesto() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      if (reducedMotion()) return;

      // palavras acendem conforme a leitura
      gsap.fromTo(
        q(`.${s.word}`),
        { opacity: 0.14 },
        {
          opacity: 1,
          stagger: 0.1,
          ease: 'none',
          scrollTrigger: { trigger: q(`.${s.text}`)[0], start: 'top 78%', end: 'bottom 45%', scrub: true },
        },
      );

      // selo girando, acelera com o scroll
      const badge = q(`.${s.badge} svg`)[0];
      const spin = gsap.to(badge, { rotation: 360, duration: 14, repeat: -1, ease: 'none' });

      // marquee: velocidade e inclinação seguem a velocidade do scroll
      const track = q(`.${s.marqueeTrack}`)[0] as HTMLElement;
      const half = () => track.scrollWidth / 2;
      let x = 0;
      let skew = 0;
      // x e skew passam os dois pelo GSAP: um style.transform manual seria
      // sobrescrito pelo quickSetter do skew e a faixa ficaria parada
      const xTo = gsap.quickSetter(track, 'x', 'px');
      const skewTo = gsap.quickSetter(track, 'skewX', 'deg');
      const tick = (_t: number, dt: number) => {
        const v = getLenis()?.velocity ?? 0;
        x -= (dt / 1000) * (60 + Math.abs(v) * 30) * (v < 0 ? -1 : 1);
        const h = half();
        if (x <= -h) x += h;
        if (x > 0) x -= h;
        skew += (gsap.utils.clamp(-12, 12, -v * 0.6) - skew) * 0.12;
        xTo(x);
        skewTo(skew);
        spin.timeScale(1 + Math.min(Math.abs(v) * 0.15, 6));
      };
      gsap.ticker.add(tick);
      return () => gsap.ticker.remove(tick);
    },
    { scope: root },
  );

  const words = site.manifesto.split(' ');
  const marquee = [...site.marquee, ...site.marquee];

  return (
    <section ref={root} id="sobre" className={s.section} aria-labelledby="sobre-title">
      <div className={s.inner}>
        <h2 id="sobre-title" className={`mono ${s.eyebrow}`}>
          Sobre
        </h2>
        <p className={s.text}>
          {words.map((w, i) => (
            <span key={i} className={s.word}>
              {w}{' '}
            </span>
          ))}
        </p>
        <div className={s.badge} aria-hidden="true">
          <svg viewBox="0 0 200 200">
            <defs>
              <path id="badge-circle" d="M100 100 m-78 0 a78 78 0 1 1 156 0 a78 78 0 1 1 -156 0" />
            </defs>
            <text>
              <textPath href="#badge-circle">Disponível para projetos · Disponível para projetos ·</textPath>
            </text>
          </svg>
          <span className={s.badgeCore} />
        </div>
      </div>
      <div className={s.marquee} aria-hidden="true">
        <div className={s.marqueeTrack}>
          {[...marquee, ...marquee].map((w, i) => (
            <span key={i}>
              {w}
              <i>/</i>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
