import { useParams } from 'react-router-dom';
import Eventos from '../components/Eventos/Eventos';
import { PageMeta } from '../components/Seo/PageMeta';

/** /<casa>/eventos — próximos eventos públicos da casa. */
const Calendario = () => {
  const { slug = '' } = useParams();
  return (
    <>
      <PageMeta title="Eventos" path={`/${slug}/eventos`} description="Giras, festas e encontros da casa." />
      <Eventos modo="calendario" slug={slug} />
    </>
  );
};

export default Calendario;
