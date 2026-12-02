import { useGSAP } from '@gsap/react';
import { useId, useRef, type CSSProperties } from 'react';
import { gsap, ScrollTrigger, reducedMotion } from '../lib/motion';
import { totalLength, type Signature } from '../lib/signature';

type Props = {
  sig: Signature;
  title: string;
  className?: string;
  /** 'view' desenha ao entrar na tela; 'static' já aparece pronta */
  mode?: 'view' | 'static';
  duration?: number;
  delay?: number;
  style?: CSSProperties;
};

export function SignatureSVG({ sig, title, className, mode = 'view', duration = 2.2, delay = 0, style }: Props) {
  const ref = useRef<SVGSVGElement>(null);
  const id = 'sig' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [vx, vy, vw, vh] = sig.viewBox;

  useGSAP(
    () => {
      if (mode === 'static' || reducedMotion()) return;
      const svg = ref.current!;
      const paths = svg.querySelectorAll<SVGPathElement>('[data-mask-stroke]');
      const full = svg.querySelector('[data-mask-full]');
      const total = totalLength(sig);
      gsap.set(paths, { strokeDasharray: '1 2', strokeDashoffset: 1.02 });
      gsap.set(full, { opacity: 0 });
      const tl = gsap.timeline({ paused: true, delay });
      sig.strokes.forEach((s, i) => tl.to(paths[i], { strokeDashoffset: 0, duration: (duration * s.len) / total, ease: s.flourish ? 'power2.in' : 'none' }));
      tl.to(full, { opacity: 1, duration: 0.25 });
      ScrollTrigger.create({
        trigger: svg,
        start: 'top 88%',
        onEnter: () => tl.timeScale(1).play(),
        onLeaveBack: () => tl.timeScale(3).reverse(),
      });
    },
    { scope: ref, dependencies: [sig, mode] },
  );

  return (
    <svg ref={ref} viewBox={`${vx} ${vy} ${vw} ${vh}`} className={className} style={style} role="img" aria-label={title}>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x={vx} y={vy} width={vw} height={vh}>
          <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
            {sig.strokes.map((s, i) => (
              <path key={i} d={s.d} strokeWidth={s.w} pathLength={1} data-mask-stroke="" />
            ))}
          </g>
          <rect x={vx} y={vy} width={vw} height={vh} fill="#fff" data-mask-full="" />
        </mask>
      </defs>
      <g mask={`url(#${id})`} fill="currentColor" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round">
        {sig.fill.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}
