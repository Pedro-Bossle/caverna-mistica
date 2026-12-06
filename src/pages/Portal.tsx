import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CASA } from '../components/AuthShell/AuthShell';
import { PageMeta } from '../components/Seo/PageMeta';
import { AtivarNotificacoes } from '../components/AtivarNotificacoes/AtivarNotificacoes';
import {
  lerSessaoPortal,
  numeroWhatsapp,
  portalAgendar,
  portalAtualizarDados,
  portalCancelar,
  portalDisponibilidade,
  portalEntrar,
  portalMeusDados,
  portalPublico,
  portalSair,
  salvarSessaoPortal,
  SessaoExpiradaError,
  type PortalDados,
  type PortalDia,
  type PortalOrisa,
  type PortalPublico,
} from '../services/portal';
import { cpfValido, formatarCpf, somenteDigitosCpf } from '../utils/cpf';
import { signoFromDate, SIGNOS_LISTA } from '../utils/signo';
import { montarLinkPagamento } from '../utils/linkPagamento';
import { formatMoneyBRL } from '../utils/money';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../utils/telefone';
import './Portal.css';
import { CampoData } from '../components/CampoData/CampoData';
import { BASE } from '../lib/plataforma';
import { PreencherTeste } from '../components/ModoTeste/PreencherTeste';
import { ENTRADAS_PORTAL_TESTE } from '../lib/local/semente';

type Aba = 'comunicados' | 'calendario' | 'minha';
type AbaMinha = 'debitos' | 'agendar' | 'atendimentos' | 'dados';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** 'AAAA-MM-DD' → Date local (meio-dia, sem pular de dia por fuso). */
function dataLocal(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

function dataBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

const FUSO = 'America/Sao_Paulo';

/** Sempre no horário de Brasília, onde as casas atendem. */
function dataHoraBr(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: FUSO })} às ${d.toLocaleTimeString(
    'pt-BR',
    { hour: '2-digit', minute: '2-digit', timeZone: FUSO },
  )}`;
}

function horaCurta(h: string | null): string | null {
  return h ? h.slice(0, 5) : null;
}

function rotuloTipoEvento(t: string | null): string | null {
  const v = String(t ?? '').toLowerCase();
  if (v === 'quimbanda') return 'Quimbanda';
  if (v === 'umbanda') return 'Umbanda';
  if (v === 'nacao' || v === 'nação') return 'Nação';
  return null;
}

export default function Portal() {
  const { token: tokenParam, slug } = useParams();
  const token = tokenParam || slug || '';
  const [pub, setPub] = useState<PortalPublico | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aba, setAba] = useState<Aba>('comunicados');

  const [sessao, setSessao] = useState<string | null>(() => lerSessaoPortal());
  const [nome, setNome] = useState<string | null>(null);
  const [dados, setDados] = useState<PortalDados | null>(null);
  const [avisoLogin, setAvisoLogin] = useState<string | null>(null);

  // Lembra o endereço do portal: o app instalado na Tela de Início abre direto aqui
  useEffect(() => {
    try {
      localStorage.setItem('app_inicio', window.location.pathname.slice(BASE.length) || '/');
    } catch {
      /* sem storage */
    }
  }, []);

  // Página pessoal: fora do Google
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, nofollow';
    document.head.appendChild(m);
    return () => {
      m.remove();
    };
  }, []);

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    portalPublico(token)
      .then((p) => {
        if (!vivo) return;
        setPub(p);
        if (p.ok && !(p.comunicados ?? []).length) setAba((a) => (a === 'comunicados' ? 'calendario' : a));
      })
      .catch(() => vivo && setPub({ ok: false }))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [token]);

  const encerrar = useCallback((motivo?: string) => {
    salvarSessaoPortal(null);
    setSessao(null);
    setDados(null);
    setNome(null);
    if (motivo) setAvisoLogin(motivo);
  }, []);

  const recarregarDados = useCallback(async () => {
    if (!sessao) return;
    try {
      const d = await portalMeusDados(sessao);
      setDados(d);
      setNome(d.pessoa?.nome?.split(' ')[0] ?? null);
    } catch (e) {
      if (e instanceof SessaoExpiradaError) encerrar(e.message);
      else setAvisoLogin(e instanceof Error ? e.message : 'Não foi possível carregar seus dados.');
    }
  }, [sessao, encerrar]);

  useEffect(() => {
    void recarregarDados();
  }, [recarregarDados]);

  const sair = async () => {
    if (sessao) await portalSair(sessao).catch(() => undefined);
    encerrar();
  };

  const ile = pub?.ile;
  const nomeIle = ile?.nome || CASA.nome;

  return (
    <div className="portal">
      <PageMeta title="Portal do membro" site={ile?.nome} path={slug ? `/${slug}` : '/portal'} description={`Portal do membro${ile?.nome ? ` do ${ile.nome}` : ''}.`} />
      <header className="portal__topo">
        <img className="portal__logo" src={ile?.logo || CASA.logo} alt="" width={76} height={76} />
        <p className="portal__casa">{nomeIle}</p>
        <p className="portal__sub">Portal do membro</p>
      </header>

      {carregando && <main className="portal__cartao portal__cartao--centro">Carregando…</main>}

      {!carregando && !pub?.ok && (
        <main className="portal__cartao portal__cartao--centro">
          {slug ? (
            <>
              <h1 className="portal__titulo">Página não encontrada</h1>
              <p className="portal__suave">
                Confira o endereço ou <Link to="/">volte para o início</Link>.
              </p>
            </>
          ) : (
            <>
              <h1 className="portal__titulo">Link inválido ou desativado</h1>
              <p className="portal__suave">Peça o link atualizado do portal para a casa.</p>
            </>
          )}
        </main>
      )}

      {!carregando && pub?.ok && (
        <>
          <nav className="portal__abas" aria-label="Seções do portal">
            {(
              [
                ['comunicados', 'Comunicados'],
                ['calendario', 'Calendário'],
                ['minha', sessao ? 'Minha área' : 'Entrar'],
              ] as Array<[Aba, string]>
            ).map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                className={`portal__aba${aba === id ? ' is-ativa' : ''}`}
                aria-current={aba === id ? 'page' : undefined}
                onClick={() => setAba(id)}
              >
                {rotulo}
              </button>
            ))}
          </nav>

          <main className="portal__conteudo">
            {aba === 'comunicados' && <Comunicados itens={pub.comunicados ?? []} />}
            {aba === 'calendario' && <Calendario eventos={pub.eventos ?? []} />}
            {aba === 'minha' &&
              (sessao ? (
                <MinhaArea
                  sessao={sessao}
                  nome={nome}
                  dados={dados}
                  agendamentoAtivo={ile?.agendamento_ativo !== false}
                  onSair={() => void sair()}
                  onRecarregar={recarregarDados}
                  onExpirou={encerrar}
                />
              ) : (
                <Entrar
                  token={token}
                  aviso={avisoLogin}
                  onEntrou={(s, n) => {
                    salvarSessaoPortal(s);
                    setAvisoLogin(null);
                    setNome(n);
                    setSessao(s);
                  }}
                />
              ))}
          </main>
          <p className="portal__rodape">
            {ile?.endereco ? `${ile.endereco}${ile.cidade ? ` · ${ile.cidade}${ile.uf ? `/${ile.uf}` : ''}` : ''}` : nomeIle}
          </p>
        </>
      )}
    </div>
  );
}

/* ───────────────────────── Comunicados ───────────────────────── */

function Comunicados({ itens }: { itens: NonNullable<PortalPublico['comunicados']> }) {
  if (!itens.length) {
    return (
      <section className="portal__cartao portal__cartao--centro">
        <p className="portal__suave">Nenhum comunicado no momento. Confira o calendário para as próximas datas.</p>
      </section>
    );
  }
  return (
    <section className="portal__lista" aria-label="Comunicados">
      {itens.map((c) => (
        <article key={c.id} className={`portal__cartao portal__comunicado${c.fixado ? ' is-fixado' : ''}`}>
          <header className="portal__comunicado-topo">
            <h2>{c.titulo}</h2>
            <span className="portal__data">
              {c.fixado && <span className="portal__selo">Fixado</span>}
              {new Date(c.publicado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
            </span>
          </header>
          {c.texto && <p className="portal__texto">{c.texto}</p>}
        </article>
      ))}
    </section>
  );
}

/* ───────────────────────── Calendário ───────────────────────── */

function Calendario({ eventos }: { eventos: NonNullable<PortalPublico['eventos']> }) {
  const grupos = useMemo(() => {
    const out: Array<{ chave: string; titulo: string; itens: typeof eventos }> = [];
    for (const e of eventos) {
      const d = dataLocal(e.data);
      const chave = `${d.getFullYear()}-${d.getMonth()}`;
      let g = out.find((x) => x.chave === chave);
      if (!g) {
        g = { chave, titulo: `${MESES_LONGOS[d.getMonth()]} ${d.getFullYear()}`, itens: [] };
        out.push(g);
      }
      g.itens.push(e);
    }
    return out;
  }, [eventos]);

  if (!eventos.length) {
    return (
      <section className="portal__cartao portal__cartao--centro">
        <p className="portal__suave">Nenhuma data marcada nos próximos meses.</p>
      </section>
    );
  }
  return (
    <section className="portal__lista" aria-label="Calendário">
      {grupos.map((g) => (
        <div key={g.chave} className="portal__mes">
          <h2 className="portal__mes-titulo">{g.titulo}</h2>
          {g.itens.map((e) => {
            const d = dataLocal(e.data);
            const tipo = rotuloTipoEvento(e.tipo);
            return (
              <article key={e.id} className="portal__cartao portal__evento">
                <div className="portal__evento-dia" aria-hidden>
                  <strong>{d.getDate()}</strong>
                  <span>{SEMANA[d.getDay()]}</span>
                </div>
                <div className="portal__evento-corpo">
                  <h3>{e.nome}</h3>
                  <p className="portal__suave">
                    {[
                      `${d.getDate()} de ${MESES[d.getMonth()]}`,
                      horaCurta(e.hora) && `às ${horaCurta(e.hora)}`,
                      tipo,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {e.descricao && <p className="portal__texto">{e.descricao}</p>}
                  {e.local && <p className="portal__local">{e.local}</p>}
                </div>
              </article>
            );
          })}
        </div>
      ))}
    </section>
  );
}

/* ───────────────────────── Entrar ───────────────────────── */

function Entrar({ token, aviso, onEntrou }: { token: string; aviso: string | null; onEntrou: (s: string, n: string | null) => void }) {
  // CPF (só números, com máscara) ou e-mail (qualquer coisa com letra ou @)
  const [ident, setIdent] = useState('');
  const [nasc, setNasc] = useState('');
  const ehEmail = /[a-z@]/i.test(ident);
  const identValido = ehEmail ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ident.trim()) : somenteDigitosCpf(ident).length === 11;
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!identValido) {
      setErro(ehEmail ? 'Confira o e-mail digitado.' : 'Digite o CPF completo (11 números) ou o seu e-mail.');
      return;
    }
    if (!nasc) {
      setErro('Preencha a data de nascimento.');
      return;
    }
    setEnviando(true);
    try {
      const r = await portalEntrar(token, ehEmail ? ident.trim().toLowerCase() : somenteDigitosCpf(ident), nasc);
      if (r.ok && r.sessao) onEntrou(r.sessao, r.nome ?? null);
      else setErro(r.erro || 'Não foi possível entrar.');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="portal__cartao portal__entrar" onSubmit={(e) => void enviar(e)}>
      <h1 className="portal__titulo">Entre na sua área</h1>
      <p className="portal__suave">Veja seus débitos, seus dados e agende um horário com os zeladores.</p>
      {aviso && <p className="portal__aviso">{aviso}</p>}
      <PreencherTeste
        opcoes={ENTRADAS_PORTAL_TESTE.map((t) => ({
          rotulo: t.rotulo,
          preencher: () => {
            setIdent(t.ident);
            setNasc(t.nascimento);
            setErro(null);
          },
        }))}
      />
      <label className="portal__campo">
        <span>CPF ou e-mail</span>
        <input
          type="text"
          inputMode={ehEmail ? 'email' : 'text'}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="000.000.000-00 ou seu@email.com"
          value={ident}
          onChange={(e) => {
            const v = e.target.value;
            setIdent(/[a-z@]/i.test(v) ? v.replace(/\s/g, '') : formatarCpf(v));
          }}
        />
      </label>
      <label className="portal__campo">
        <span>Data de nascimento</span>
        <CampoData value={nasc} onChange={(e) => setNasc(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
      </label>
      {erro && (
        <p className="portal__erro" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="portal__botao" disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
      <p className="portal__nota">Seus dados ficam visíveis só nesta aba e a sessão encerra sozinha em 2 horas.</p>
    </form>
  );
}

/* ───────────────────────── Minha área ───────────────────────── */

function MinhaArea({
  sessao,
  nome,
  dados,
  agendamentoAtivo,
  onSair,
  onRecarregar,
  onExpirou,
}: {
  sessao: string;
  nome: string | null;
  dados: PortalDados | null;
  agendamentoAtivo: boolean;
  onSair: () => void;
  onRecarregar: () => Promise<void>;
  onExpirou: (motivo?: string) => void;
}) {
  const [aba, setAba] = useState<AbaMinha>('debitos');

  return (
    <section className="portal__minha">
      <div className="portal__ola">
        <p>
          Olá, <strong>{nome || dados?.pessoa?.nome?.split(' ')[0] || 'membro'}</strong>
        </p>
        <button type="button" className="portal__link" onClick={onSair}>
          Sair
        </button>
      </div>

      <AtivarNotificacoes
        publico="membro"
        sessaoPortal={sessao}
        variante="portal"
        descricao="Comunicados da casa, lembrete do seu horário na véspera e aviso de mensalidade em aberto."
      />

      <div className="portal__sub-abas" role="tablist" aria-label="Minha área">
        {(
          [
            ['debitos', 'Débitos'],
            ['agendar', 'Agendar'],
            ['atendimentos', 'Atendimentos'],
            ['dados', 'Meus dados'],
          ] as Array<[AbaMinha, string]>
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            className={`portal__sub-aba${aba === id ? ' is-ativa' : ''}`}
            onClick={() => setAba(id)}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {!dados && <div className="portal__cartao portal__cartao--centro">Carregando…</div>}
      {dados && aba === 'debitos' && <Debitos dados={dados} />}
      {dados && aba === 'agendar' && (
        <Agendar sessao={sessao} dados={dados} ativo={agendamentoAtivo} onRecarregar={onRecarregar} onExpirou={onExpirou} />
      )}
      {dados && aba === 'atendimentos' && <Atendimentos dados={dados} />}
      {dados && aba === 'dados' && (
        <MeusDados sessao={sessao} dados={dados} onRecarregar={onRecarregar} onExpirou={onExpirou} />
      )}
    </section>
  );
}

function Debitos({ dados }: { dados: PortalDados }) {
  const atendAbertos = dados.atendimentos.filter((a) => a.status === 'em_andamento' && Number(a.valor) > 0);
  const visitasAbertas = dados.visitas.filter((v) => !v.pago && Number(v.valor) > 0);
  const totalMens = dados.mensalidades.reduce((s, m) => s + Number(m.valor), 0);
  const totalCob = dados.cobrancas.reduce((s, c) => s + Number(c.saldo), 0);
  const totalAt =
    atendAbertos.reduce((s, a) => s + Number(a.valor), 0) + visitasAbertas.reduce((s, v) => s + Number(v.valor), 0);
  const total = Math.round((totalMens + totalCob + totalAt) * 100) / 100;
  const link =
    total > 0
      ? montarLinkPagamento({ valor: total, descricao: 'Débitos em aberto', nome: dados.pessoa?.nome ?? null })
      : null;

  return (
    <div className="portal__lista">
      <div className={`portal__cartao portal__total${total > 0 ? '' : ' is-zerado'}`}>
        <span>{total > 0 ? 'Total em aberto' : 'Tudo em dia'}</span>
        <strong>{formatMoneyBRL(total)}</strong>
        {link && (
          <a className="portal__botao portal__botao--claro" href={link}>
            Pagar com Pix
          </a>
        )}
      </div>

      {dados.mensalidades.length > 0 && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Mensalidades</h2>
          <ul className="portal__linhas">
            {dados.mensalidades.map((m) => (
              <li key={`${m.ano}-${m.mes}`}>
                <span>
                  {MESES_LONGOS[m.mes - 1]} de {m.ano}
                </span>
                <strong>{formatMoneyBRL(Number(m.valor))}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {dados.cobrancas.length > 0 && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Cobranças</h2>
          <ul className="portal__linhas">
            {dados.cobrancas.map((c) => (
              <li key={c.id}>
                <span>
                  {c.descricao || (String(c.tipo).toLowerCase() === 'mensalidade' ? 'Mensalidade' : c.tipo || 'Cobrança')}
                  {c.vencimento && <small>vence {dataBr(c.vencimento)}</small>}
                </span>
                <strong>{formatMoneyBRL(Number(c.saldo))}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(atendAbertos.length > 0 || visitasAbertas.length > 0) && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Atendimentos a pagar</h2>
          <ul className="portal__linhas">
            {atendAbertos.map((a) => (
              <li key={a.id}>
                <span>
                  {a.itens.length ? a.itens.join(', ') : 'Atendimento'}
                  <small>{dataBr(a.data)}</small>
                </span>
                <strong>{formatMoneyBRL(Number(a.valor))}</strong>
              </li>
            ))}
            {visitasAbertas.map((v) => (
              <li key={v.id}>
                <span>
                  {v.resumo || 'Atendimento'}
                  <small>{dataBr(v.data)}</small>
                </span>
                <strong>{formatMoneyBRL(Number(v.valor))}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {total > 0 && (
        <p className="portal__nota">Já pagou? A baixa é feita pela casa e pode levar alguns dias para aparecer aqui.</p>
      )}
    </div>
  );
}

function Agendar({
  sessao,
  dados,
  ativo,
  onRecarregar,
  onExpirou,
}: {
  sessao: string;
  dados: PortalDados;
  ativo: boolean;
  onRecarregar: () => Promise<void>;
  onExpirou: (motivo?: string) => void;
}) {
  const [atendente, setAtendente] = useState<string | null>(dados.atendentes.length === 1 ? dados.atendentes[0].id : null);
  const [dias, setDias] = useState<PortalDia[] | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [horario, setHorario] = useState<string | null>(null);
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [avisar, setAvisar] = useState<{ rotulo: string; href: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const tratar = useCallback(
    (e: unknown, padrao: string) => {
      if (e instanceof SessaoExpiradaError) onExpirou(e.message);
      else setErro(e instanceof Error ? e.message : padrao);
    },
    [onExpirou],
  );

  const carregarDias = useCallback(
    async (id: string) => {
      setDias(null);
      setDia(null);
      setHorario(null);
      setErro(null);
      try {
        const d = await portalDisponibilidade(sessao, id);
        setDias(d);
        setDia(d[0]?.data ?? null);
      } catch (e) {
        tratar(e, 'Não foi possível carregar os horários.');
        setDias([]);
      }
    },
    [sessao, tratar],
  );

  useEffect(() => {
    if (atendente) void carregarDias(atendente);
  }, [atendente, carregarDias]);

  const horarios = dias?.find((d) => d.data === dia)?.horarios ?? [];
  const nomeAtendente = dados.atendentes.find((a) => a.id === atendente)?.nome ?? '';

  const confirmar = async () => {
    if (!atendente || !horario) return;
    setEnviando(true);
    setErro(null);
    try {
      const r = await portalAgendar(sessao, atendente, horario, obs);
      setOk(`Agendado com ${r.atendente} — ${dataHoraBr(r.inicio)}.`);
      const num = numeroWhatsapp(r.atendente_whatsapp);
      setAvisar(
        num
          ? {
              rotulo: `Avisar ${r.atendente.split(' ')[0]} no WhatsApp`,
              href: `https://wa.me/${num}?text=${encodeURIComponent(
                `Olá! Acabei de agendar pelo portal do membro com você: ${dataHoraBr(r.inicio)}. Nome: ${dados.pessoa?.nome ?? ''}.`,
              )}`,
            }
          : null,
      );
      setHorario(null);
      setObs('');
      await onRecarregar();
      void carregarDias(atendente);
    } catch (e) {
      tratar(e, 'Não foi possível agendar.');
      void carregarDias(atendente);
    } finally {
      setEnviando(false);
    }
  };

  const cancelar = async (id: string) => {
    if (!window.confirm('Cancelar este agendamento?')) return;
    setErro(null);
    try {
      await portalCancelar(sessao, id);
      setOk('Agendamento cancelado.');
      await onRecarregar();
      if (atendente) void carregarDias(atendente);
    } catch (e) {
      tratar(e, 'Não foi possível cancelar.');
    }
  };

  return (
    <div className="portal__lista">
      {dados.agendamentos.length > 0 && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Seus próximos horários</h2>
          <ul className="portal__linhas">
            {dados.agendamentos.map((a) => (
              <li key={a.id}>
                <span>
                  {dataHoraBr(a.inicio)}
                  <small>{a.atendente ? `com ${a.atendente}` : a.titulo}</small>
                </span>
                {a.pode_cancelar && (
                  <button type="button" className="portal__link" onClick={() => void cancelar(a.id)}>
                    Cancelar
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {ok && (
        <p className="portal__sucesso" role="status">
          {ok}
        </p>
      )}
      {ok && avisar && (
        <a className="portal__botao portal__botao--whats" href={avisar.href} target="_blank" rel="noreferrer">
          {avisar.rotulo}
        </a>
      )}

      {!ativo ? (
        <div className="portal__cartao portal__cartao--centro">
          <p className="portal__suave">O agendamento pelo portal está fechado no momento. Fale com a casa para marcar.</p>
        </div>
      ) : (
        <div className="portal__cartao">
          <h2 className="portal__secao">Marcar um horário</h2>
          <p className="portal__rotulo">Com quem?</p>
          <div className="portal__escolhas">
            {dados.atendentes.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`portal__escolha${atendente === a.id ? ' is-ativa' : ''}`}
                aria-pressed={atendente === a.id}
                onClick={() => {
                  setOk(null);
                  setAvisar(null);
                  setAtendente(a.id);
                }}
              >
                {a.nome}
              </button>
            ))}
          </div>

          {atendente && dias === null && <p className="portal__suave">Buscando horários livres…</p>}
          {atendente && dias && dias.length === 0 && (
            <p className="portal__suave">Sem horários livres com {nomeAtendente} nas próximas semanas. Fale com a casa.</p>
          )}

          {atendente && dias && dias.length > 0 && (
            <>
              <p className="portal__rotulo">Dia</p>
              <div className="portal__dias" role="listbox" aria-label="Dias com horário livre">
                {dias.map((d) => {
                  const dt = dataLocal(d.data);
                  return (
                    <button
                      key={d.data}
                      type="button"
                      role="option"
                      aria-selected={dia === d.data}
                      className={`portal__dia${dia === d.data ? ' is-ativa' : ''}`}
                      onClick={() => {
                        setDia(d.data);
                        setHorario(null);
                      }}
                    >
                      <span>{SEMANA[dt.getDay()]}</span>
                      <strong>{dt.getDate()}</strong>
                      <span>{MESES[dt.getMonth()]}</span>
                    </button>
                  );
                })}
              </div>

              <p className="portal__rotulo">Horário</p>
              <div className="portal__horas">
                {horarios.map((h) => (
                  <button
                    key={h.inicio}
                    type="button"
                    className={`portal__hora${horario === h.inicio ? ' is-ativa' : ''}`}
                    aria-pressed={horario === h.inicio}
                    onClick={() => setHorario(h.inicio)}
                  >
                    {h.hora}
                  </button>
                ))}
              </div>

              <label className="portal__campo">
                <span>Motivo ou observação (opcional)</span>
                <textarea rows={2} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />
              </label>

              {erro && (
                <p className="portal__erro" role="alert">
                  {erro}
                </p>
              )}
              <button type="button" className="portal__botao" disabled={!horario || enviando} onClick={() => void confirmar()}>
                {enviando
                  ? 'Agendando…'
                  : horario
                    ? `Confirmar ${dataBr(dia).slice(0, 5)} às ${horarios.find((h) => h.inicio === horario)?.hora ?? ''}`
                    : 'Escolha um horário'}
              </button>
            </>
          )}
          {erro && (!dias || dias.length === 0) && (
            <p className="portal__erro" role="alert">
              {erro}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Atendimentos({ dados }: { dados: PortalDados }) {
  const itens = [
    ...dados.atendimentos
      .filter((a) => a.status !== 'em_andamento' || Number(a.valor) > 0)
      .map((a) => ({
        id: `a-${a.id}`,
        data: a.data,
        titulo: a.itens.length ? a.itens.join(', ') : 'Atendimento',
        valor: Number(a.valor),
        pago: a.status !== 'em_andamento',
        forma: a.forma_pagamento,
      })),
    ...dados.visitas.map((v) => ({
      id: `v-${v.id}`,
      data: v.data,
      titulo: v.resumo || 'Atendimento',
      valor: Number(v.valor ?? 0),
      pago: v.pago,
      forma: null as string | null,
    })),
  ].sort((x, y) => (x.data < y.data ? 1 : -1));

  if (!itens.length) {
    return (
      <div className="portal__cartao portal__cartao--centro">
        <p className="portal__suave">Nenhum atendimento registrado ainda.</p>
      </div>
    );
  }
  return (
    <div className="portal__cartao">
      <h2 className="portal__secao">Histórico de atendimentos</h2>
      <ul className="portal__linhas">
        {itens.map((i) => (
          <li key={i.id}>
            <span>
              {i.titulo}
              <small>
                {dataBr(i.data)}
                {i.valor > 0 && (i.pago ? ` · pago${i.forma ? ` (${i.forma})` : ''}` : ' · a pagar')}
              </small>
            </span>
            {i.valor > 0 && <strong className={i.pago ? '' : 'is-aberto'}>{formatMoneyBRL(i.valor)}</strong>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MeusDados({
  sessao,
  dados,
  onRecarregar,
  onExpirou,
}: {
  sessao: string;
  dados: PortalDados;
  onRecarregar: () => Promise<void>;
  onExpirou: (motivo?: string) => void;
}) {
  const p = dados.pessoa;
  const cad = dados.cadastro;
  const [editando, setEditando] = useState(false);
  const [ok, setOk] = useState<string | null>(null);

  const pessoais: Array<[string, string]> = [
    ['Nome', p?.nome || '—'],
    ['CPF', p?.cpf || '—'],
    ['Nascimento', dataBr(p?.data_nascimento)],
    ['Signo', p?.signo || '—'],
    ['Telefone', p?.contato ? formatarTelefoneMascara(p.contato) : '—'],
    ['E-mail', p?.email || '—'],
  ];

  const o = cad?.orisas;
  const posicoes: Array<[string, PortalOrisa]> = o
    ? ([
        ['Cabeça', o.cabeca],
        ['Corpo', o.corpo],
        ['Passagem', o.passagem],
        ['Saída', o.saida],
      ] as Array<[string, PortalOrisa]>).filter(([, v]) => v)
    : [];
  const datasOrisa: Array<[string, string]> = o
    ? ([
        ['Bori', o.bori],
        ['Iniciação', o.iniciacao],
        ['Feitura', o.feitura],
      ].filter(([, v]) => v) as Array<[string, string]>).map(([k, v]) => [k, dataBr(v)])
    : [];

  return (
    <div className="portal__lista">
      {ok && (
        <p className="portal__sucesso" role="status">
          {ok}
        </p>
      )}

      <div className="portal__cartao">
        <div className="portal__cartao-topo">
          <h2 className="portal__secao">Dados pessoais e contato</h2>
          {!editando && (
            <button
              type="button"
              className="portal__link"
              onClick={() => {
                setOk(null);
                setEditando(true);
              }}
            >
              Editar
            </button>
          )}
        </div>
        {editando ? (
          <EditarDados
            sessao={sessao}
            dados={dados}
            onCancelar={() => setEditando(false)}
            onSalvou={async (mudou) => {
              setEditando(false);
              setOk(mudou.length ? `Dados atualizados: ${mudou.join(', ')}.` : 'Nada mudou.');
              await onRecarregar();
            }}
            onExpirou={onExpirou}
          />
        ) : (
          <dl className="portal__dl">
            {pessoais.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="portal__cartao">
        <h2 className="portal__secao">Na casa</h2>
        <dl className="portal__dl">
          <div>
            <dt>Entrada na casa</dt>
            <dd>{dataBr(p?.data_entrada)}</dd>
          </div>
          {datasOrisa.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {p?.obs && (
          <>
            <p className="portal__rotulo">Observações</p>
            <p className="portal__texto" style={{ marginTop: 0 }}>
              {p.obs}
            </p>
          </>
        )}
      </div>

      {posicoes.length > 0 && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Orisás</h2>
          <div className="portal__orisas">
            {posicoes.map(([pos, v]) => (
              <BlocoOrisa key={pos} titulo={pos} o={v} />
            ))}
          </div>
        </div>
      )}

      {(cad?.orumale.length ?? 0) > 0 && (
        <div className="portal__cartao">
          <h2 className="portal__secao">Orumalé</h2>
          <div className="portal__orisas">
            {cad!.orumale.map((r, i) => (
              <div key={i} className="portal__orisa">
                <strong>{[r.orisa, r.qualidade].filter(Boolean).join(' ') || '—'}</strong>
                {r.sobrenome && <span>{r.sobrenome}</span>}
                {r.digina && <span>Digina: {r.digina}</span>}
                {r.data_feitura && <span>Feitura: {dataBr(r.data_feitura)}</span>}
                {r.historico.length > 0 && (
                  <ul className="portal__historico">
                    {r.historico.map((h, j) => (
                      <li key={j}>
                        {h.data ? `${dataBr(h.data)} · ` : ''}
                        {h.descricao}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {(cad?.exus.length ?? 0) > 0 && <ListaEntidades titulo="Quimbanda" itens={cad!.exus} />}
      {(cad?.umbanda.length ?? 0) > 0 && <ListaEntidades titulo="Umbanda" itens={cad!.umbanda} />}

      <p className="portal__nota">
        Você pode corrigir seus dados pessoais e de contato. Os dados espirituais só a casa altera.
      </p>
    </div>
  );
}

function BlocoOrisa({ titulo, o }: { titulo: string; o: PortalOrisa }) {
  if (!o) return null;
  return (
    <div className="portal__orisa">
      <small>{titulo}</small>
      <strong>{[o.orisa, o.qualidade].filter(Boolean).join(' ') || '—'}</strong>
      {o.sobrenome && <span>{o.sobrenome}</span>}
      {o.digina && <span>Digina: {o.digina}</span>}
      {o.reza && <em>{o.reza}</em>}
    </div>
  );
}

function ListaEntidades({ titulo, itens }: { titulo: string; itens: Array<{ nome: string; data_feitura: string | null }> }) {
  return (
    <div className="portal__cartao">
      <h2 className="portal__secao">{titulo}</h2>
      <ul className="portal__linhas">
        {itens.map((e, i) => (
          <li key={i}>
            <span>{e.nome}</span>
            {e.data_feitura && <small>{dataBr(e.data_feitura)}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function EditarDados({
  sessao,
  dados,
  onCancelar,
  onSalvou,
  onExpirou,
}: {
  sessao: string;
  dados: PortalDados;
  onCancelar: () => void;
  onSalvou: (mudou: string[]) => Promise<void>;
  onExpirou: (motivo?: string) => void;
}) {
  const p = dados.pessoa;
  const [form, setForm] = useState({
    nome: p?.nome ?? '',
    data_nascimento: p?.data_nascimento ?? '',
    cpf: '',
    contato: somenteDigitosTelefone(p?.contato ?? ''),
    email: p?.email ?? '',
    signo: p?.signo ?? '',
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (form.nome.trim().length < 3) return setErro('Informe o nome completo.');
    if (!form.data_nascimento) return setErro('Informe a data de nascimento.');
    if (form.cpf && !cpfValido(form.cpf)) return setErro('CPF inválido. Confira os 11 números.');
    if (form.contato && (form.contato.length < 10 || form.contato.length > 11)) return setErro('Telefone com DDD, ex.: (54) 99999-9999.');
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setErro('E-mail inválido.');
    setSalvando(true);
    try {
      const mudou = await portalAtualizarDados(sessao, { ...form, nome: form.nome.trim(), email: form.email.trim() });
      await onSalvou(mudou);
    } catch (err) {
      if (err instanceof SessaoExpiradaError) onExpirou(err.message);
      else setErro(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form className="portal__form" onSubmit={(e) => void salvar(e)}>
      <label className="portal__campo">
        <span>Nome completo</span>
        <input value={form.nome} maxLength={120} autoComplete="name" onChange={(e) => setForm({ ...form, nome: e.target.value })} />
      </label>
      <label className="portal__campo">
        <span>Data de nascimento</span>
        <CampoData
          value={form.data_nascimento}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => {
            const iso = e.target.value;
            const auto = iso ? signoFromDate(iso) : '';
            setForm((f) => ({ ...f, data_nascimento: iso, signo: auto || f.signo }));
          }}
        />
      </label>
      <label className="portal__campo">
        <span>Signo</span>
        <select value={form.signo} onChange={(e) => setForm({ ...form, signo: e.target.value })}>
          <option value="">—</option>
          {form.signo && !SIGNOS_LISTA.includes(form.signo) && <option value={form.signo}>{form.signo}</option>}
          {SIGNOS_LISTA.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="portal__campo">
        <span>{p?.tem_cpf ? `CPF (atual ${p.cpf}; deixe em branco para manter)` : 'CPF'}</span>
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder="000.000.000-00"
          value={formatarCpf(form.cpf)}
          onChange={(e) => setForm({ ...form, cpf: somenteDigitosCpf(e.target.value) })}
        />
      </label>
      <label className="portal__campo">
        <span>Telefone / WhatsApp</span>
        <input
          inputMode="tel"
          autoComplete="tel"
          placeholder="(54) 99999-9999"
          value={formatarTelefoneMascara(form.contato)}
          onChange={(e) => setForm({ ...form, contato: somenteDigitosTelefone(e.target.value).slice(0, 11) })}
        />
      </label>
      <label className="portal__campo">
        <span>E-mail</span>
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
      </label>
      {erro && (
        <p className="portal__erro" role="alert">
          {erro}
        </p>
      )}
      <p className="portal__nota" style={{ textAlign: 'left' }}>
        CPF, e-mail e data de nascimento são usados para entrar no portal: se mudar, use os novos na próxima vez.
      </p>
      <div className="portal__form-acoes">
        <button type="button" className="portal__botao portal__botao--sec" onClick={onCancelar} disabled={salvando}>
          Cancelar
        </button>
        <button type="submit" className="portal__botao" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
