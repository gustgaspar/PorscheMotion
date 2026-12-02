import { useGSAP } from '@gsap/react';
import { useRef } from 'react';
import { Magnetic, RollText } from '../components/Magnetic';
import { site } from '../content/site';
import { gsap, reducedMotion } from '../lib/motion';
import s from './Links.module.css';

const Arrow = () => (
  <svg viewBox="0 0 24 24" className={s.arrow} aria-hidden="true">
    <path d="M6 18 18 6M8 6h10v10" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export function Links() {
  const root = useRef<HTMLElement>(null);
  const email = site.links.find((l) => l.href.startsWith('mailto:'));

  useGSAP(
    () => {
      if (reducedMotion()) return;
      gsap.from(gsap.utils.toArray(`.${s.row}`, root.current), {
        yPercent: 60,
        opacity: 0,
        stagger: 0.08,
        duration: 1.1,
        ease: 'expo.out',
        scrollTrigger: { trigger: root.current, start: 'top 72%' },
      });
    },
    { scope: root },
  );

  return (
    <section ref={root} id="links" className={s.section} aria-labelledby="links-title">
      <header className={s.head}>
        <h2 id="links-title" className={s.title}>
          Links
        </h2>
        <p className="mono">Onde me encontrar</p>
      </header>
      <ul className={s.list}>
        {site.links.map((l) => (
          <li key={l.label}>
            <a className={s.row} href={l.href} target={l.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" data-cursor="Abrir">
              <span className={s.label}>
                <RollText>{l.label}</RollText>
              </span>
              <span className={`mono ${s.handle}`}>{l.handle}</span>
              <Arrow />
            </a>
          </li>
        ))}
      </ul>
      {email && (
        <div className={s.cta}>
          <Magnetic>
            <a className={s.ctaBtn} href={email.href}>
              <RollText>Mandar um e-mail</RollText>
            </a>
          </Magnetic>
        </div>
      )}
    </section>
  );
}
