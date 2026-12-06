import './PageHero.css';

/** Faixa de título das páginas internas públicas: fundo escuro, título em fonte display e linha dourada. */
const PageHero = ({ eyebrow, title, lead }) => (
  <header className="page-hero">
    <div className="page-hero__inner">
      {eyebrow ? <span className="page-hero__eyebrow">{eyebrow}</span> : null}
      <h1 className="page-hero__title">{title}</h1>
      <div className="page-hero__orn" aria-hidden="true"><i /></div>
      {lead ? <p className="page-hero__lead">{lead}</p> : null}
    </div>
  </header>
);

export default PageHero;
