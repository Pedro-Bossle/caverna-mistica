import { useEffect, useState } from 'react';
import { supabase, MODO_TESTE } from '../../lib/supabaseClient';
import { dominioPublico, LOGO_PLATAFORMA, PLATAFORMA_NOME } from '../../lib/plataforma';
import { fetchMinhaCasa, type MinhaCasa } from '../../services/casa';
import { formatDateBR } from '../../utils/formatDate';
import './CasaBloqueada.css';

type Casa = NonNullable<MinhaCasa['terreiro']>;

type Ficha = {
  created_at: string | null;
  dirigente_nome: string | null;
  dirigente_email: string | null;
  dirigente_telefone: string | null;
  cidade: string | null;
  uf: string | null;
  linhas: string[] | null;
  teste_ate: string | null;
};

type Props = {
  casa: Casa;
  email: string | null;
  onLiberada: () => void;
  onSair: () => void;
};

function telefone(t: string | null): string {
  const d = String(t ?? '').replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t ?? '';
}

/**
 * Tela do dirigente enquanto a casa não pode usar a área restrita:
 * aguardando liberação da associação, teste grátis encerrado ou casa suspensa.
 */
export function CasaBloqueada({ casa, email, onLiberada, onSair }: Props) {
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase
      .from('terreiros')
      .select('created_at, dirigente_nome, dirigente_email, dirigente_telefone, cidade, uf, linhas, teste_ate')
      .eq('id', casa.id)
      .maybeSingle()
      .then(({ data }) => vivo && setFicha((data as Ficha) ?? null));
    return () => {
      vivo = false;
    };
  }, [casa.id]);

  const conferir = async () => {
    setConferindo(true);
    setAviso(null);
    try {
      const atual = await fetchMinhaCasa();
      if (atual.terreiro?.liberada) {
        onLiberada();
        return;
      }
      setAviso(
        atual.terreiro?.status === casa.status
          ? 'Ainda não houve mudança. Assim que a associação liberar, é só tocar aqui de novo.'
          : 'A situação mudou. Recarregando…',
      );
      if (atual.terreiro?.status !== casa.status) window.location.reload();
    } catch {
      setAviso('Não foi possível conferir agora. Tente de novo em instantes.');
    } finally {
      setConferindo(false);
    }
  };

  const aguardando = casa.status === 'aguardando';
  const testeEncerrado = casa.status === 'teste';
  const suspensa = casa.status === 'suspensa';

  const etapas = [
    { titulo: 'Cadastro enviado', texto: ficha?.created_at ? `em ${formatDateBR(ficha.created_at)}` : 'dados da casa e do dirigente', estado: 'feito' },
    { titulo: 'Liberação pela associação', texto: aguardando ? 'em análise agora' : 'concluída', estado: aguardando ? 'atual' : 'feito' },
    {
      titulo: 'Teste grátis de 30 dias',
      texto: testeEncerrado ? `terminou${casa.teste_ate ? ` em ${formatDateBR(casa.teste_ate)}` : ''}` : 'todas as telas liberadas',
      estado: aguardando ? 'proximo' : testeEncerrado ? 'atencao' : 'feito',
    },
    { titulo: 'Casa ativa', texto: suspensa ? 'acesso suspenso' : 'uso contínuo com o plano da casa', estado: suspensa ? 'atencao' : 'proximo' },
  ];

  const titulo = aguardando ? 'Cadastro em análise' : testeEncerrado ? 'O teste grátis terminou' : 'Acesso suspenso';
  const resumo = aguardando
    ? 'Recebemos o cadastro da casa. A associação confere os dados e libera o acesso para o teste grátis de 30 dias.'
    : testeEncerrado
      ? 'Para continuar usando, a associação precisa ativar a casa. Nada do que foi cadastrado se perde.'
      : 'O acesso desta casa foi suspenso pela associação. Os dados continuam guardados e voltam assim que a casa for reativada.';

  const local = [ficha?.cidade, ficha?.uf].filter(Boolean).join(' - ');

  return (
    <div className="casa-bloq">
      <header className="casa-bloq__topo">
        <img src={LOGO_PLATAFORMA} alt="" />
        <span>{PLATAFORMA_NOME}</span>
        <button type="button" className="casa-bloq__sair" onClick={onSair}>
          Sair
        </button>
      </header>

      <main className="casa-bloq__corpo">
        <section className={`casa-bloq__hero casa-bloq__hero--${casa.status}`}>
          <span className="casa-bloq__selo">{aguardando ? 'Aguardando liberação' : testeEncerrado ? 'Teste encerrado' : 'Suspensa'}</span>
          <h1>{titulo}</h1>
          <p className="casa-bloq__casa">{casa.nome}</p>
          <p>{resumo}</p>
          <div className="casa-bloq__acoes">
            <button type="button" className="casa-bloq__btn casa-bloq__btn--ouro" disabled={conferindo} onClick={() => void conferir()}>
              {conferindo ? 'Conferindo…' : 'Conferir se já foi liberada'}
            </button>
          </div>
          {aviso ? (
            <p className="casa-bloq__aviso" role="status">
              {aviso}
            </p>
          ) : null}
        </section>

        <section className="casa-bloq__cartao" aria-labelledby="casa-bloq-etapas">
          <h2 id="casa-bloq-etapas">Andamento</h2>
          <ol className="casa-bloq__etapas">
            {etapas.map((e) => (
              <li key={e.titulo} className={`is-${e.estado}`}>
                <span className="casa-bloq__marca" aria-hidden="true">
                  {e.estado === 'feito' ? '✓' : e.estado === 'atencao' ? '!' : ''}
                </span>
                <div>
                  <strong>{e.titulo}</strong>
                  <small>{e.texto}</small>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="casa-bloq__grade">
          <section className="casa-bloq__cartao">
            <h2>{aguardando ? 'O que acontece agora' : 'Como resolver'}</h2>
            <ul className="casa-bloq__lista">
              {aguardando ? (
                <>
                  <li>A associação confere os dados enviados; se precisar de algo, entra em contato pelo WhatsApp do dirigente.</li>
                  <li>Com a liberação, esta mesma entrada abre a área restrita completa, sem novo cadastro.</li>
                  <li>
                    Já dá para divulgar o endereço da casa:{' '}
                    {casa.slug ? <code>{`${dominioPublico()}/${casa.slug}`}</code> : 'definido na liberação'}
                    . Ele abre assim que a casa for liberada.
                  </li>
                </>
              ) : (
                <>
                  <li>Fale com a diretoria da associação para {testeEncerrado ? 'ativar a casa e escolher o plano' : 'entender o motivo e reativar a casa'}.</li>
                  <li>Enquanto isso, o portal do membro e o agendamento da casa ficam fora do ar.</li>
                  <li>Membros, mensalidades, caixa e agenda continuam guardados e voltam do jeito que estavam.</li>
                </>
              )}
            </ul>
          </section>

          <section className="casa-bloq__cartao">
            <h2>Dados do cadastro</h2>
            <dl className="casa-bloq__dados">
              <div>
                <dt>Casa</dt>
                <dd>{casa.nome}</dd>
              </div>
              {local ? (
                <div>
                  <dt>Cidade</dt>
                  <dd>{local}</dd>
                </div>
              ) : null}
              {ficha?.linhas?.length ? (
                <div>
                  <dt>Linhas</dt>
                  <dd>{ficha.linhas.join(', ')}</dd>
                </div>
              ) : null}
              <div>
                <dt>Dirigente</dt>
                <dd>{ficha?.dirigente_nome || '—'}</dd>
              </div>
              <div>
                <dt>Contato</dt>
                <dd>{[ficha?.dirigente_email || email, telefone(ficha?.dirigente_telefone ?? null)].filter(Boolean).join(' · ') || '—'}</dd>
              </div>
            </dl>
            <p className="casa-bloq__nota">Algum dado errado? Avise a associação; ela corrige na ficha da casa.</p>
          </section>
        </div>

        {MODO_TESTE && aguardando ? (
          <p className="casa-bloq__teste">
            Modo de teste: entre como <code>associacao@teste.com</code>, abra <strong>Terreiros</strong> e toque em{' '}
            <strong>Liberar teste</strong> nesta casa. Depois volte aqui e confira.
          </p>
        ) : null}
      </main>
    </div>
  );
}
