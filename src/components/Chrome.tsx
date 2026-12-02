import { useGSAP } from '@gsap/react';
import { useEffect, useRef, useState } from 'react';
import { site } from '../content/site';
import { finePointer, getLenis, gsap, lockScroll, reducedMotion, scrollToSection as goTo } from '../lib/motion';
import { RollText } from './Magnetic';
import s from './Chrome.module.css';

const SECTIONS = [
  { id: 'sobre', label: 'Sobre' },
  { id: 'giro', label: '360°' },
  { id: 'detalhes', label: 'Detalhes' },
  { id: 'ficha', label: 'Ficha' },
  { id: 'links', label: 'Links' },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    lockScroll(open);
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);

  useGSAP(
    () => {
      if (!open || reducedMotion()) return;
      gsap.fromTo(menu.current, { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 0.8, ease: 'expo.inOut' });
      gsap.from(menu.current!.querySelectorAll('li'), { yPercent: 120, opacity: 0, duration: 0.9, stagger: 0.06, ease: 'expo.out', delay: 0.3 });
    },
    { dependencies: [open] },
  );

  const jump = (id: string) => {
    setOpen(false);
    requestAnimationFrame(() => goTo(id));
  };

  return (
    <>
      <header className={s.nav}>
        <a href="#top" className={s.brand} onClick={(e) => (e.preventDefault(), getLenis()?.scrollTo(0) ?? window.scrollTo(0, 0))}>
          {site.name}
        </a>
        <nav aria-label="Seções" className={s.links}>
          {SECTIONS.map((x) => (
            <a key={x.id} href={`#${x.id}`} onClick={(e) => (e.preventDefault(), goTo(x.id))} className="mono">
              <RollText>{x.label}</RollText>
            </a>
          ))}
        </nav>
        <button className={`mono ${s.menuBtn}`} aria-expanded={open} aria-controls="menu" onClick={() => setOpen((v) => !v)}>
          {open ? 'Fechar' : 'Menu'}
        </button>
      </header>
      {open && (
        <div ref={menu} id="menu" className={s.menu} role="dialog" aria-modal="true" aria-label="Menu">
          <ul>
            {SECTIONS.map((x) => (
              <li key={x.id}>
                <a href={`#${x.id}`} onClick={(e) => (e.preventDefault(), jump(x.id))}>
                  {x.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mono">{site.links.map((l) => l.label).join(' · ')}</p>
        </div>
      )}
    </>
  );
}

/** Ponto + anel. Some dentro do hero (lá a lente é o cursor) e mostra rótulos de [data-cursor]. */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [enabled] = useState(() => finePointer());

  useEffect(() => {
    if (!enabled) return;
    document.documentElement.classList.add('has-cursor');
    const dx = gsap.quickTo(dot.current, 'x', { duration: 0.12, ease: 'power3.out' });
    const dy = gsap.quickTo(dot.current, 'y', { duration: 0.12, ease: 'power3.out' });
    const rx = gsap.quickTo(ring.current, 'x', { duration: 0.5, ease: 'power3.out' });
    const ry = gsap.quickTo(ring.current, 'y', { duration: 0.5, ease: 'power3.out' });
    let mode = '';
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      dx(e.clientX);
      dy(e.clientY);
      rx(e.clientX);
      ry(e.clientY);
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-cursor], a, button');
      let next = '';
      if (t?.dataset.cursor === 'lens') next = t.hasAttribute('data-scrolled') ? '' : 'lens';
      else if (t?.dataset.cursor) next = t.dataset.cursor;
      else if (t) next = 'link';
      if (next !== mode) {
        mode = next;
        ring.current!.dataset.mode = mode;
        ring.current!.querySelector('span')!.textContent = mode && mode !== 'link' && mode !== 'lens' ? mode : '';
      }
    };
    const hide = () => gsap.to([dot.current, ring.current], { opacity: 0, duration: 0.2 });
    const show = () => gsap.to([dot.current, ring.current], { opacity: 1, duration: 0.2 });
    window.addEventListener('pointermove', move);
    document.addEventListener('pointerleave', hide);
    document.addEventListener('pointerenter', show);
    return () => {
      document.documentElement.classList.remove('has-cursor');
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', hide);
      document.removeEventListener('pointerenter', show);
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div className={s.cursor} aria-hidden="true">
      <div ref={ring} className={s.ring}>
        <span />
      </div>
      <div ref={dot} className={s.dot} />
    </div>
  );
}

/** Grão de filme bem leve por cima de tudo. */
export function Grain() {
  return <div className={s.grain} aria-hidden="true" />;
}
