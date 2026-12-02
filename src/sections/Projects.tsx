import { site } from '../content/site';
import s from './Links.module.css';

/** Lista de projetos. Só aparece quando site.projects tiver itens. */
export function Projects() {
  if (!site.projects.length) return null;
  return (
    <section id="projetos" className={s.section} aria-labelledby="projetos-title">
      <header className={s.head}>
        <h2 id="projetos-title" className={s.title}>
          Projetos
        </h2>
        <p className="mono">{site.projects.length} trabalhos</p>
      </header>
      <ul className={s.list}>
        {site.projects.map((p) => (
          <li key={p.href}>
            <a className={s.row} href={p.href} target="_blank" rel="noreferrer" data-cursor="Abrir">
              <span className={s.label}>{p.title}</span>
              <span className={`mono ${s.handle}`}>{p.year}</span>
              <svg viewBox="0 0 24 24" className={s.arrow} aria-hidden="true">
                <path d="M6 18 18 6M8 6h10v10" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
