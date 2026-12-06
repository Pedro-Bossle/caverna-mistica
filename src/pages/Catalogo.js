import { useParams } from 'react-router-dom';
import CatalogoComponent from '../components/Catalogo/Catalogo';
import { PageMeta } from '../components/Seo/PageMeta';

/** /<casa>/catalogo — serviços e produtos da casa com valores. */
const Catalogo = () => {
  const { slug = '' } = useParams();
  return (
    <>
      <PageMeta title="Catálogo" path={`/${slug}/catalogo`} description="Serviços e produtos da casa, com valores." />
      <CatalogoComponent modo="catalogo" slug={slug} />
    </>
  );
};
export default Catalogo;
