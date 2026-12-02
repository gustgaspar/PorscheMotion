import { useGSAP } from '@gsap/react';
import { useRef } from 'react';
import { site } from '../content/site';
import { gsap, reducedMotion } from '../lib/motion';
import s from './Details.module.css';

/** Galeria horizontal fixada: cada card entra por clip-path e a foto desliza por dentro. */
export function Details() {
  const root = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      if (reducedMotion()) return;
      const mm = gsap.matchMedia();
      mm.add('(min-width: 721px)', () => {
        const el = track.current!;
        const distance = () => el.scrollWidth - window.innerWidth;
        const move = gsap.to(el, {
          x: () => -distance(),
          ease: 'none',
          scrollTrigger: {
            trigger: root.current,
            start: 'top top',
            end: () => `+=${distance()}`,
            pin: true,
            scrub: 1,
            invalidateOnRefresh: true,
          },
        });
        el.querySelectorAll<HTMLElement>(`.${s.card}`).forEach((card) => {
          const img = card.querySelector('img');
          gsap.fromTo(
            card.querySelector(`.${s.plate}`),
            { clipPath: 'inset(100% 0 0 0)' },
            { clipPath: 'inset(0% 0 0 0)', ease: 'expo.out', duration: 1.2, scrollTrigger: { trigger: card, containerAnimation: move, start: 'left 92%', toggleActions: 'play none none reverse' } },
          );
          gsap.fromTo(img, { xPercent: 14 }, { xPercent: -14, ease: 'none', scrollTrigger: { trigger: card, containerAnimation: move, start: 'left right', end: 'right left', scrub: true } });
        });
      });
      // no celular: rolagem horizontal nativa com snap; cards revelam ao entrar
      mm.add('(max-width: 720px)', () => {
        gsap.utils.toArray<HTMLElement>(`.${s.plate}`).forEach((p) =>
          gsap.fromTo(p, { clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0% 0 0 0)', duration: 1, ease: 'expo.out', scrollTrigger: { trigger: root.current, start: 'top 70%' } }),
        );
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="detalhes" className={s.section} aria-labelledby="detalhes-title">
      <header className={s.head}>
        <h2 id="detalhes-title" className={s.title}>
          De perto
        </h2>
        <p className="mono">{site.detailsNote}</p>
      </header>
      <div ref={track} className={s.track}>
        {site.details.map((d) => (
          <figure key={d.src} className={s.card} data-cursor="Zoom">
            <div className={s.plate}>
              <img src={d.src} alt={d.label} loading="lazy" decoding="async" />
            </div>
            <figcaption>
              <span>{d.label}</span>
              <span className="mono">{d.note}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
