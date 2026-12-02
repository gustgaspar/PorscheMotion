import { Magnetic, RollText } from '../components/Magnetic';
import { SignatureSVG } from '../components/SignatureSVG';
import { site } from '../content/site';
import { useState } from 'react';
import { finePointer, scrollToTop } from '../lib/motion';
import { signatures } from '../lib/signature';
import s from './Footer.module.css';

const YEAR = new Date().getFullYear();

export function Footer() {
  const [fine] = useState(() => finePointer());
  return (
    <footer className={s.footer}>
      <p className={`mono ${s.kicker}`}>Assinado,</p>
      <div className={s.sigs}>
        <SignatureSVG sig={signatures.gustavo} title="Gustavo" className={s.sigA} duration={2} />
        <SignatureSVG sig={signatures.gaspar} title="Gaspar" className={s.sigB} duration={2} delay={1.2} />
      </div>
      <div className={s.bottom}>
        <p className="mono">© {YEAR} {site.name}</p>
        <Magnetic>
          <button className={`mono ${s.top}`} onClick={scrollToTop}>
            <RollText>Voltar ao topo</RollText>
          </button>
        </Magnetic>
        <p className={`mono ${s.hint}`}>{fine ? 'No topo, passe o mouse no carro' : 'No topo, segure no carro'}</p>
      </div>
    </footer>
  );
}
