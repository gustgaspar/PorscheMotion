import { useGSAP } from '@gsap/react';
import { useRef } from 'react';
import { site } from '../content/site';
import { gsap, reducedMotion } from '../lib/motion';
import s from './Specs.module.css';

/** Números que rolam como um odômetro quando a seção entra na tela. */
function Odometer({ value }: { value: string }) {
  return (
    <span className={s.odo} aria-label={value}>
      {value.split('').map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className={s.digit} data-digit={ch} aria-hidden="true">
            <span className={s.reel}>
              {Array.from({ length: 10 }, (_, n) => (
                <span key={n}>{n}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i} aria-hidden="true">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

export function Specs() {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const reels = gsap.utils.toArray<HTMLElement>(`.${s.digit}`, root.current);
      const target = (el: HTMLElement) => -Number(el.dataset.digit) * 10;
      if (reducedMotion()) {
        reels.forEach((d) => gsap.set(d.firstElementChild, { yPercent: target(d) }));
        return;
      }
      reels.forEach((d, i) => {
        gsap.fromTo(
          d.firstElementChild,
          { yPercent: 0 },
          {
            yPercent: target(d),
            duration: 1.6 + (i % 4) * 0.15,
            ease: 'expo.out',
            scrollTrigger: { trigger: d, start: 'top 88%', toggleActions: 'play none none reverse' },
          },
        );
      });
      gsap.from(gsap.utils.toArray(`.${s.item}`, root.current), {
        y: 40,
        opacity: 0,
        stagger: 0.08,
        duration: 1,
        ease: 'expo.out',
        scrollTrigger: { trigger: root.current, start: 'top 70%' },
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} id="ficha" className={s.section} aria-labelledby="ficha-title">
      <header className={s.head}>
        <h2 id="ficha-title" className={s.title}>
          Ficha
        </h2>
        <p className="mono">{site.specsSubject}</p>
      </header>
      <dl className={s.grid}>
        {site.specs.map((x) => (
          <div key={x.label} className={s.item}>
            <dt className="mono">{x.label}</dt>
            <dd>
              <Odometer value={x.value} />
              <span className={s.unit}>{x.unit}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
