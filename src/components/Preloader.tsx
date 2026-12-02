import { useGSAP } from '@gsap/react';
import { useRef } from 'react';
import { loadHeroAssets, onAssetsProgress } from '../hero/CarStage';
import { gsap, lockScroll, reducedMotion } from '../lib/motion';
import s from './Preloader.module.css';

/** Contador real de carregamento; quando termina, a cortina sobe e o carro entra. */
export function Preloader({ onDone }: { onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const value = q(`.${s.value}`)[0] as HTMLElement;
      const bar = q(`.${s.bar}`)[0] as HTMLElement;
      lockScroll(true);
      window.scrollTo(0, 0);
      const shown = { v: 0 };
      let target = 0;
      const render = () => {
        value.textContent = String(Math.round(shown.v)).padStart(3, '0');
        bar.style.transform = `scaleX(${shown.v / 100})`;
      };
      const off = onAssetsProgress((p) => {
        target = p * 100;
        gsap.to(shown, { v: target, duration: reducedMotion() ? 0 : 0.9, ease: 'power2.out', onUpdate: render, overwrite: true });
      });
      let cancelled = false;
      const minTime = new Promise((r) => setTimeout(r, reducedMotion() ? 0 : 1300));
      const assets = loadHeroAssets().catch(() => null);

      Promise.all([assets, minTime]).then(() => {
        if (cancelled) return;
        gsap.to(shown, {
          v: 100,
          duration: reducedMotion() ? 0 : 0.5,
          ease: 'power2.out',
          onUpdate: render,
          onComplete: () => {
            const tl = gsap.timeline({
              onComplete: () => {
                gsap.set(root.current, { display: 'none' });
              },
            });
            tl.to(q(`.${s.count}`), { yPercent: -110, duration: 0.7, ease: 'power3.in' })
              .to(q(`.${s.meta}`), { autoAlpha: 0, duration: 0.4 }, 0)
              .to(root.current, { yPercent: -100, duration: reducedMotion() ? 0 : 1.1, ease: 'expo.inOut' }, 0.45)
              .add(() => {
                lockScroll(false);
                onDone();
              }, 0.75);
          },
        });
      });
      return () => {
        cancelled = true;
        off();
      };
    },
    { scope: root },
  );

  return (
    <div ref={root} className={s.preloader} role="status" aria-label="Carregando">
      <div className={s.countWrap}>
        <p className={s.count}>
          <span className={s.value}>000</span>
        </p>
      </div>
      <div className={s.meta}>
        <p className="mono">Gustavo Gaspar</p>
        <div className={s.track}>
          <span className={s.bar} />
        </div>
        <p className="mono">Preparando o estúdio</p>
      </div>
    </div>
  );
}
