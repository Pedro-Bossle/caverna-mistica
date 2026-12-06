import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { LOGO_PLATAFORMA, PLATAFORMA_NOME, origemPublica } from '../lib/plataforma';
import { fetchMinhaCasa, type StatusCasa } from '../services/casa';
import {
  atualizarCasa,
  fetchCasasAssociacao,
  mudarStatusCasa,
  PLANOS,
  planoSugerido,
  STATUS_LABEL,
  type CasaAssociacao,
  type PlanoCasa,
} from '../services/associacao';
import { FormNovaCasa } from '../components/FormNovaCasa/FormNovaCasa';
import { formatDateBR } from '../utils/formatDate';
import './Plataforma.css';

type Aba = 'visao' | 'casas' | 'nova';

function diasAte(data: string | null): number | null {
  if (!data) return null;
  const alvo = new Date(`${data}T12:00:00`);
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / 86_400_000);
}

/** Área da diretoria da associação: cadastra, libera, suspende casas e acompanha planos. */
export default function Associacao() {
  const navigate = useNavigate();
  const [liberado, setLiberado] = useState<boolean | null>(null);
  const [aba, setAba] = useState<Aba>('visao');
  const [casas, setCasas] = useState<CasaAssociacao[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<StatusCasa | 'todas'>('todas');
  const [aberta, setAberta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setCasas(await fetchCasasAssociacao());
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as casas.');
    }
  }, []);

  useEffect(() => {
    document.title = `Associação · ${PLATAFORMA_NOME}`;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data?.session) {
        navigate('/login', { replace: true });
        return;
      }
      const casa = await fetchMinhaCasa().catch(() => null);
      if (!casa?.associacao) {
        setLiberado(false);
        return;
      }
      setLiberado(true);
      await carregar();
    })();
  }, [navigate, carregar]);

  const sair = async () => {
    await supabase.auth.signOut();
    navigate('/login', { replace: true });
  };

  const contagem = useMemo(() => {
    const c = { aguardando: 0, teste: 0, ativa: 0, suspensa: 0, testeAcabando: 0 };
    casas.forEach((x) => {
      c[x.status] += 1;
      const d = diasAte(x.teste_ate);
      if (x.status === 'teste' && d != null && d <= 7) c.testeAcabando += 1;
    });
    return c;
  }, [casas]);

  const filtradas = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return casas.filter(
      (c) =>
        (filtro === 'todas' || c.status === filtro) &&
        (!t || [c.nome, c.cidade, c.dirigente_nome, c.dirigente_email].some((v) => (v ?? '').toLowerCase().includes(t))),
    );
  }, [casas, busca, filtro]);

  const acao = async (id: string, fn: () => Promise<void>, msg: string) => {
    setOcupado(id);
    setAviso(null);
    try {
      await fn();
      await carregar();
      setAviso(msg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível concluir.');
    } finally {
      setOcupado(null);
    }
  };

  if (liberado === null) return <div className="plat assoc"><p className="assoc-vazio">Carregando…</p></div>;
  if (!liberado) {
    return (
      <div className="plat assoc">
        <div className="assoc-corpo">
          <p className="plat-aviso plat-aviso--erro">Este acesso não é da diretoria da associação.</p>
          <button type="button" className="plat-btn plat-btn--sec" onClick={() => navigate('/dashboard')}>
            Ir para a área da casa
          </button>
        </div>
      </div>
    );
  }

  const botoesStatus = (c: CasaAssociacao) => {
    const b: Array<{ rotulo: string; status: StatusCasa; msg: string; estilo: string }> = [];
    if (c.status === 'aguardando') b.push({ rotulo: 'Liberar teste (30 dias)', status: 'teste', msg: `${c.nome} liberada para teste.`, estilo: 'plat-btn--bordo' });
    if (c.status === 'teste' || c.status === 'aguardando') b.push({ rotulo: 'Ativar', status: 'ativa', msg: `${c.nome} ativada.`, estilo: 'plat-btn--sec' });
    if (c.status === 'teste' || c.status === 'ativa') b.push({ rotulo: 'Suspender', status: 'suspensa', msg: `${c.nome} suspensa.`, estilo: 'plat-btn--sec' });
    if (c.status === 'suspensa') b.push({ rotulo: 'Reativar', status: 'ativa', msg: `${c.nome} reativada.`, estilo: 'plat-btn--bordo' });
    return b;
  };

  const linhaCasa = (c: CasaAssociacao) => {
    const d = diasAte(c.teste_ate);
    return (
      <article key={c.id} className="assoc-casa">
        <img className="assoc-casa__logo" src={c.logo || LOGO_PLATAFORMA} alt="" />
        <div>
          <h3>
            {c.nome}
            <span className={`assoc-status assoc-status--${c.status}`}>{STATUS_LABEL[c.status]}</span>
          </h3>
          <p>
            {[c.cidade && `${c.cidade}${c.uf ? `/${c.uf}` : ''}`, c.dirigente_nome, `${c.filhos} filhos cadastrados`]
              .filter(Boolean)
              .join(' · ')}
            {c.status === 'teste' && d != null ? ` · teste ${d < 0 ? 'encerrado' : `termina em ${d} dia${d === 1 ? '' : 's'}`}` : ''}
          </p>
        </div>
        <div className="assoc-casa__acoes">
          {botoesStatus(c).map((b) => (
            <button
              key={b.rotulo}
              type="button"
              className={`plat-btn ${b.estilo}`}
              disabled={ocupado === c.id}
              onClick={() => void acao(c.id, () => mudarStatusCasa(c.id, b.status), b.msg)}
            >
              {b.rotulo}
            </button>
          ))}
          <button type="button" className="plat-btn plat-btn--sec" onClick={() => setAberta(aberta === c.id ? null : c.id)}>
            {aberta === c.id ? 'Fechar' : 'Ficha'}
          </button>
        </div>
        {aberta === c.id ? <FichaCasa casa={c} onSalvar={(patch) => acao(c.id, () => atualizarCasa(c.id, patch), 'Ficha salva.')} /> : null}
      </article>
    );
  };

  return (
    <div className="plat assoc">
      <header className="assoc-topo">
        <img src={LOGO_PLATAFORMA} alt="" />
        <div>
          <strong>{PLATAFORMA_NOME}</strong>
          <small>Área da associação</small>
        </div>
        <div className="assoc-topo__acoes">
          <button type="button" className="plat-btn plat-btn--linha" onClick={() => void sair()}>
            Sair
          </button>
        </div>
      </header>
      <nav className="assoc-abas" aria-label="Seções">
        {(
          [
            ['visao', 'Visão geral'],
            ['casas', 'Terreiros'],
            ['nova', 'Nova casa'],
          ] as Array<[Aba, string]>
        ).map(([id, rotulo]) => (
          <button key={id} type="button" className={aba === id ? 'is-on' : ''} onClick={() => setAba(id)}>
            {rotulo}
          </button>
        ))}
      </nav>

      <main className="assoc-corpo">
        {erro ? <p className="plat-aviso plat-aviso--erro">{erro}</p> : null}
        {aviso ? <p className="plat-aviso plat-aviso--ok">{aviso}</p> : null}

        {aba === 'visao' && (
          <>
            <div className="assoc-kpis">
              <div className="assoc-kpi">
                <span>Aguardando liberação</span>
                <strong>{contagem.aguardando}</strong>
              </div>
              <div className="assoc-kpi">
                <span>Em teste</span>
                <strong>{contagem.teste}</strong>
              </div>
              <div className="assoc-kpi">
                <span>Ativas</span>
                <strong>{contagem.ativa}</strong>
              </div>
              <div className="assoc-kpi">
                <span>Suspensas</span>
                <strong>{contagem.suspensa}</strong>
              </div>
            </div>
            <h2 style={{ margin: '0.5rem 0 0', fontSize: '1.05rem' }}>Aguardando liberação</h2>
            <div className="assoc-lista">
              {casas.filter((c) => c.status === 'aguardando').map(linhaCasa)}
              {contagem.aguardando === 0 ? <p className="assoc-vazio">Nenhuma casa aguardando.</p> : null}
            </div>
            <h2 style={{ margin: '0.5rem 0 0', fontSize: '1.05rem' }}>Teste grátis terminando (7 dias)</h2>
            <div className="assoc-lista">
              {casas
                .filter((c) => c.status === 'teste' && (diasAte(c.teste_ate) ?? 99) <= 7)
                .map(linhaCasa)}
              {contagem.testeAcabando === 0 ? <p className="assoc-vazio">Nenhum teste terminando.</p> : null}
            </div>
          </>
        )}

        {aba === 'casas' && (
          <>
            <div className="assoc-ferramentas">
              <input type="search" placeholder="Buscar casa, cidade ou dirigente" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as StatusCasa | 'todas')}>
                <option value="todas">Todas as situações</option>
                {(Object.keys(STATUS_LABEL) as StatusCasa[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="assoc-lista">
              {filtradas.map(linhaCasa)}
              {filtradas.length === 0 ? <p className="assoc-vazio">Nenhuma casa encontrada.</p> : null}
            </div>
          </>
        )}

        {aba === 'nova' && (
          <section className="assoc-ficha">
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Cadastrar casa</h2>
            <FormNovaCasa
              associacao
              onCriada={(r) => {
                setAviso(
                  `Casa cadastrada${r.slug ? ` em ${origemPublica()}/${r.slug}` : ''}. ${
                    r.email_enviado
                      ? 'O dirigente recebeu o acesso por e-mail.'
                      : r.senha_temporaria
                        ? `O e-mail não foi enviado: passe ao dirigente a senha provisória ${r.senha_temporaria} (ele troca no primeiro acesso).`
                        : 'Avise o dirigente para usar "Esqueci minha senha" na entrada.'
                  }`,
                );
                setAba('casas');
                void carregar();
              }}
            />
          </section>
        )}
      </main>
    </div>
  );
}

function FichaCasa({
  casa,
  onSalvar,
}: {
  casa: CasaAssociacao;
  onSalvar: (patch: { plano: PlanoCasa | null; obs: string | null; teste_ate: string | null }) => Promise<void>;
}) {
  const [plano, setPlano] = useState<PlanoCasa | ''>(casa.plano ?? '');
  const [obs, setObs] = useState(casa.obs ?? '');
  const [testeAte, setTesteAte] = useState(casa.teste_ate ?? '');
  const sugerido = planoSugerido(casa.filhos);
  return (
    <div className="assoc-ficha" style={{ gridColumn: '1 / -1' }}>
      <dl>
        <div>
          <dt>Endereço público</dt>
          <dd>{casa.slug ? `${origemPublica()}/${casa.slug}` : '—'}</dd>
        </div>
        <div>
          <dt>Dirigente</dt>
          <dd>{casa.dirigente_nome || '—'}</dd>
        </div>
        <div>
          <dt>Contato</dt>
          <dd>{[casa.dirigente_email, casa.dirigente_telefone].filter(Boolean).join(' · ') || '—'}</dd>
        </div>
        <div>
          <dt>Linhas</dt>
          <dd>{casa.linhas?.length ? casa.linhas.join(', ') : '—'}</dd>
        </div>
        <div>
          <dt>Filhos</dt>
          <dd>
            {casa.filhos} cadastrados{casa.filhos_estimado != null ? ` (informou ${casa.filhos_estimado})` : ''}
          </dd>
        </div>
        <div>
          <dt>Acessos ativos</dt>
          <dd>{casa.acessos}</dd>
        </div>
        <div>
          <dt>Cadastro</dt>
          <dd>{formatDateBR(casa.created_at)}</dd>
        </div>
        <div>
          <dt>Liberada em</dt>
          <dd>{casa.liberado_em ? formatDateBR(casa.liberado_em) : '—'}</dd>
        </div>
      </dl>
      <div className="plat-form__duas">
        <label className="plat-campo">
          Plano (faixa de filhos)
          <select value={plano} onChange={(e) => setPlano(e.target.value as PlanoCasa | '')}>
            <option value="">A definir</option>
            {(Object.keys(PLANOS) as PlanoCasa[]).map((p) => (
              <option key={p} value={p}>
                {PLANOS[p]}
                {p === sugerido ? ' (sugerido)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="plat-campo">
          Teste grátis até
          <input type="date" value={testeAte} onChange={(e) => setTesteAte(e.target.value)} />
        </label>
      </div>
      <label className="plat-campo">
        Observações da associação
        <textarea rows={3} value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      <div>
        <button
          type="button"
          className="plat-btn plat-btn--bordo"
          onClick={() => void onSalvar({ plano: plano || null, obs: obs.trim() || null, teste_ate: testeAte || null })}
        >
          Salvar ficha
        </button>
      </div>
    </div>
  );
}
