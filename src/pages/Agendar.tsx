import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CASA } from '../components/AuthShell/AuthShell';
import { CampoData } from '../components/CampoData/CampoData';
import { PageMeta } from '../components/Seo/PageMeta';
import {
  agendarCadastrar,
  agendarConfirmar,
  agendarDisponibilidade,
  agendarIdentificar,
  agendarPublico,
  type AgendarConfirmado,
  type AgendarEntrada,
  type AgendarPublico,
} from '../services/agendar';
import { numeroWhatsapp, SessaoExpiradaError, type PortalDia } from '../services/portal';
import { downloadIcs, googleCalendarUrl } from '../utils/ics';
import { formatMoneyBRL } from '../utils/money';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../utils/telefone';
import './Portal.css';
import { PreencherTeste } from '../components/ModoTeste/PreencherTeste';
import { ENTRADAS_AGENDAR_TESTE } from '../lib/local/semente';

/** WhatsApp da casa desta página (Dados da casa); definido quando a página carrega. */
let whatsappCasa: string | null = null;
function linkWhatsCasa(): string {
  return whatsappCasa ? `https://wa.me/${whatsappCasa}` : '#';
}
const FUSO = 'America/Sao_Paulo';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const CHAVE = 'agendar_sessao';

type Sessao = { sessao: string; nome: string; filho: boolean };

function dataLocal(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

function dataHoraBr(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: FUSO })} às ${d.toLocaleTimeString(
    'pt-BR',
    { hour: '2-digit', minute: '2-digit', timeZone: FUSO },
  )}`;
}

function lerSessao(): Sessao | null {
  try {
    const s = sessionStorage.getItem(CHAVE);
    return s ? (JSON.parse(s) as Sessao) : null;
  } catch {
    return null;
  }
}

function salvarSessao(s: Sessao | null) {
  try {
    if (s) sessionStorage.setItem(CHAVE, JSON.stringify(s));
    else sessionStorage.removeItem(CHAVE);
  } catch {
    /* sem storage */
  }
}

/** Página pública de agendamento: cria/identifica o perfil, escolhe serviço, com quem e horário. */
export default function Agendar() {
  // <plataforma>/<casa>/agendar é o endereço público; /agendar/<código> continua abrindo
  const { token: tokenParam, slug } = useParams();
  const token = tokenParam || slug || '';
  const [pub, setPub] = useState<AgendarPublico | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [sessao, setSessao] = useState<Sessao | null>(() => lerSessao());
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmado, setConfirmado] = useState<AgendarConfirmado | null>(null);

  // Só o link antigo com código fica fora do Google; /agendar é público
  useEffect(() => {
    if (!tokenParam) return undefined;
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex, follow';
    document.head.appendChild(m);
    return () => m.remove();
  }, [tokenParam]);

  useEffect(() => {
    let vivo = true;
    agendarPublico(token)
      .then((p) => vivo && setPub(p))
      .catch(() => vivo && setPub({ ok: false }))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [token]);

  const sair = useCallback((motivo?: string) => {
    salvarSessao(null);
    setSessao(null);
    setConfirmado(null);
    setAviso(motivo ?? null);
  }, []);

  const ile = pub?.ile;
  whatsappCasa = numeroWhatsapp(ile?.whatsapp);
  const endereco = ile?.endereco ? `${ile.endereco}${ile.cidade ? ` · ${ile.cidade}${ile.uf ? `/${ile.uf}` : ''}` : ''}` : '';

  return (
    <div className="portal">
      <PageMeta
        title="Agendar atendimento"
        path={slug ? `/${slug}/agendar` : '/agendar'}
        site={ile?.nome}
        description={`Agende online seu atendimento${ile?.nome ? ` no ${ile.nome}` : ''}${ile?.cidade ? `, em ${ile.cidade}` : ''}. Escolha o serviço, com quem e o horário livre.`}
      />
      <header className="portal__topo">
        <img className="portal__logo" src={ile?.logo || CASA.logo} alt="" width={76} height={76} />
        <p className="portal__casa">{ile?.nome || CASA.nome}</p>
        <p className="portal__sub">Agendar atendimento</p>
      </header>

      <main className="portal__conteudo">
        {carregando && <div className="portal__cartao portal__cartao--centro">Carregando…</div>}

        {!carregando && !pub?.ok && (
          <div className="portal__cartao portal__cartao--centro">
            <h1 className="portal__titulo">Link inválido ou desativado</h1>
            <p className="portal__suave">
              Peça o link de agendamento atualizado à casa ou{' '}
              <a href={linkWhatsCasa()} target="_blank" rel="noreferrer">
                fale pelo WhatsApp
              </a>
              .
            </p>
          </div>
        )}

        {!carregando && pub?.ok && ile?.agendamento_ativo === false && (
          <div className="portal__cartao portal__cartao--centro">
            <p className="portal__suave">
              O agendamento online está fechado no momento.{' '}
              <a href={linkWhatsCasa()} target="_blank" rel="noreferrer">
                Fale com a casa pelo WhatsApp
              </a>
              .
            </p>
          </div>
        )}

        {!carregando && pub?.ok && ile?.agendamento_ativo !== false && (
          <>
            {!sessao && (
              <Identificar
                token={token}
                aviso={aviso}
                onEntrou={(e) => {
                  const s = { sessao: e.sessao!, nome: e.nome ?? '', filho: Boolean(e.filho) };
                  salvarSessao(s);
                  setAviso(e.ja_tinha ? 'Você já tinha cadastro: usamos o seu perfil.' : null);
                  setSessao(s);
                }}
              />
            )}
            {sessao && !confirmado && (
              <Marcar
                sessao={sessao}
                pub={pub}
                aviso={aviso}
                onTrocar={() => sair()}
                onExpirou={(m) => sair(m)}
                onConfirmou={setConfirmado}
              />
            )}
            {sessao && confirmado && (
              <Confirmado c={confirmado} endereco={endereco} nomeCasa={ile?.nome} onOutro={() => setConfirmado(null)} />
            )}
          </>
        )}
      </main>
      {endereco && <p className="portal__rodape">{endereco}</p>}
    </div>
  );
}

/* ───────── Passo 1: quem é você ───────── */

function Identificar({ token, aviso, onEntrou }: { token: string; aviso: string | null; onEntrou: (e: AgendarEntrada) => void }) {
  const [modo, setModo] = useState<'novo' | 'ja'>('novo');
  const [nome, setNome] = useState('');
  const [nasc, setNasc] = useState('');
  const [whats, setWhats] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2 || !nasc) return setErro('Preencha o nome e a data de nascimento.');
    if (modo === 'novo') {
      if (!/\S+\s+\S+/.test(nome.trim())) return setErro('Informe nome e sobrenome.');
      if (whats.length < 10) return setErro('Informe o WhatsApp com DDD.');
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErro('E-mail inválido.');
    }
    setEnviando(true);
    try {
      const r =
        modo === 'ja'
          ? await agendarIdentificar(token, nome.trim(), nasc)
          : await agendarCadastrar(token, { nome: nome.trim(), data_nascimento: nasc, whatsapp: whats, email: email.trim() });
      if (r.ok && r.sessao) onEntrou(r);
      else {
        setErro(r.erro || 'Não foi possível continuar.');
        if (r.nao_encontrado) setModo('novo');
      }
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível continuar.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="portal__cartao portal__entrar" onSubmit={(e) => void enviar(e)}>
      <h1 className="portal__titulo">Agende seu atendimento</h1>
      <p className="portal__suave">
        Escolha o serviço, com quem e o
        horário livre.
      </p>
      <div className="portal__escolhas" role="tablist" aria-label="Cadastro">
        <button
          type="button"
          role="tab"
          aria-selected={modo === 'novo'}
          className={`portal__escolha${modo === 'novo' ? ' is-ativa' : ''}`}
          onClick={() => setModo('novo')}
        >
          Primeira vez
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={modo === 'ja'}
          className={`portal__escolha${modo === 'ja' ? ' is-ativa' : ''}`}
          onClick={() => setModo('ja')}
        >
          Já tenho cadastro
        </button>
      </div>
      <p className="portal__suave">
        {modo === 'ja'
          ? 'Clientes e filhos da casa: informe seu nome e a data de nascimento para usarmos o seu cadastro.'
          : 'Crie seu cadastro em um minuto. Ele fica salvo para os próximos agendamentos.'}
      </p>
      {aviso && <p className="portal__aviso">{aviso}</p>}
      <PreencherTeste
        opcoes={[
          ...ENTRADAS_AGENDAR_TESTE.ja.map((t) => ({
            rotulo: t.rotulo,
            preencher: () => {
              setModo('ja');
              setNome(t.nome);
              setNasc(t.nascimento);
              setErro(null);
            },
          })),
          {
            rotulo: ENTRADAS_AGENDAR_TESTE.novo.rotulo,
            preencher: () => {
              const t = ENTRADAS_AGENDAR_TESTE.novo;
              setModo('novo');
              setNome(t.nome);
              setNasc(t.nascimento);
              setWhats(t.whatsapp);
              setEmail(t.email);
              setErro(null);
            },
          },
        ]}
      />

      <label className="portal__campo">
        <span>{modo === 'ja' ? 'Seu nome' : 'Nome completo'}</span>
        <input value={nome} maxLength={120} autoComplete="name" onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="portal__campo">
        <span>Data de nascimento</span>
        <CampoData value={nasc} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setNasc(e.target.value)} />
      </label>
      {modo === 'novo' && (
        <>
          <label className="portal__campo">
            <span>WhatsApp</span>
            <input
              inputMode="tel"
              autoComplete="tel"
              placeholder="(54) 99999-9999"
              value={formatarTelefoneMascara(whats)}
              onChange={(e) => setWhats(somenteDigitosTelefone(e.target.value).slice(0, 11))}
            />
          </label>
          <label className="portal__campo">
            <span>E-mail (opcional)</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        </>
      )}
      {erro && (
        <p className="portal__erro" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="portal__botao" disabled={enviando}>
        {enviando ? 'Aguarde…' : 'Continuar'}
      </button>
    </form>
  );
}

/* ───────── Passo 2: serviço, com quem e horário ───────── */

function Marcar({
  sessao,
  pub,
  aviso,
  onTrocar,
  onExpirou,
  onConfirmou,
}: {
  sessao: Sessao;
  pub: AgendarPublico;
  aviso: string | null;
  onTrocar: () => void;
  onExpirou: (m: string) => void;
  onConfirmou: (c: AgendarConfirmado) => void;
}) {
  const servicos = pub.servicos ?? [];
  const atendentes = pub.atendentes ?? [];
  // 'outro' | '<id>' | '<id>::<subitem>'
  const [servico, setServico] = useState<string | null>(null);
  // Categorias na ordem do catálogo; sem categoria vira "Outros serviços"
  const categorias = Array.from(new Set(servicos.map((s) => s.categoria?.trim() || 'Outros serviços')));
  const [categoria, setCategoria] = useState<string | null>(categorias.length === 1 ? categorias[0] : null);
  const catDe = (s: { categoria: string | null }) => s.categoria?.trim() || 'Outros serviços';
  // Opções da categoria: cada subitem vira uma opção; item sem subitens é a própria opção
  const opcoesDe = (cat: string | null) =>
    servicos
      .filter((s) => catDe(s) === cat)
      .flatMap((s) =>
        (s.opcoes ?? []).length
          ? (s.opcoes ?? []).map((o) => ({ chave: `${s.id}::${o.nome}`, id: s.id, opcao: o.nome, titulo: o.nome, item: s.nome, descricao: null as string | null, valor: o.valor ?? s.valor }))
          : [{ chave: String(s.id), id: s.id, opcao: null as string | null, titulo: s.nome, item: s.nome, descricao: s.descricao, valor: s.valor }],
      );
  const opcoesDaCategoria = opcoesDe(categoria);
  const variosItens = new Set(opcoesDaCategoria.map((o) => o.id)).size > 1;
  const descricaoCategoria =
    !variosItens && opcoesDaCategoria[0] ? servicos.find((x) => x.id === opcoesDaCategoria[0].id)?.descricao ?? null : null;
  const escolhida = opcoesDaCategoria.find((o) => o.chave === servico) ?? null;
  const [obs, setObs] = useState('');
  const [atendente, setAtendente] = useState<string | null>(atendentes.length === 1 ? atendentes[0].id : null);
  const [dias, setDias] = useState<PortalDia[] | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [horario, setHorario] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const tratar = useCallback(
    (e: unknown, padrao: string) => {
      if (e instanceof SessaoExpiradaError) onExpirou(e.message);
      else setErro(e instanceof Error ? e.message : padrao);
    },
    [onExpirou],
  );

  const carregar = useCallback(
    async (id: string) => {
      setDias(null);
      setDia(null);
      setHorario(null);
      try {
        const d = await agendarDisponibilidade(sessao.sessao, id);
        setDias(d);
        setDia(d[0]?.data ?? null);
      } catch (e) {
        tratar(e, 'Não foi possível carregar os horários.');
        setDias([]);
      }
    },
    [sessao.sessao, tratar],
  );

  useEffect(() => {
    if (atendente) void carregar(atendente);
  }, [atendente, carregar]);

  const horarios = dias?.find((d) => d.data === dia)?.horarios ?? [];
  const precisaObs = servico === 'outro';
  const podeConfirmar = Boolean(horario && atendente && (escolhida || (precisaObs && obs.trim())));

  const confirmar = async () => {
    if (!horario || !atendente) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await agendarConfirmar(sessao.sessao, atendente, horario, escolhida?.id ?? null, obs.trim(), escolhida?.opcao ?? null);
      onConfirmou(r);
    } catch (e) {
      tratar(e, 'Não foi possível agendar.');
      void carregar(atendente);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="portal__lista">
      <div className="portal__ola">
        <p>
          Olá, <strong>{sessao.nome || 'tudo bem'}</strong>
          {sessao.filho ? ' · filho(a) da casa' : ''}
        </p>
        <button type="button" className="portal__link" onClick={onTrocar}>
          Não é você?
        </button>
      </div>
      {aviso && <p className="portal__sucesso">{aviso}</p>}

      <div className="portal__cartao">
        <h2 className="portal__secao">O que você precisa?</h2>
        <p className="portal__rotulo" style={{ marginTop: 0 }}>
          Categoria
        </p>
        <div className="portal__categorias" role="radiogroup" aria-label="Categoria">
          {categorias.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={categoria === c}
              className={`portal__categoria${categoria === c ? ' is-ativa' : ''}`}
              onClick={() => {
                setCategoria(c);
                setServico((s) => (s && opcoesDe(c).some((o) => o.chave === s) ? s : null));
              }}
            >
              {c}
              <small>{opcoesDe(c).length}</small>
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={servico === 'outro'}
            className={`portal__categoria${servico === 'outro' ? ' is-ativa' : ''}`}
            onClick={() => {
              setCategoria(null);
              setServico('outro');
            }}
          >
            Outro / não sei
          </button>
        </div>

        {categoria && (
          <>
            <p className="portal__rotulo">Escolha a opção</p>
            {descricaoCategoria && (
              <p className="portal__suave" style={{ margin: '-0.25rem 0 0.5rem' }}>
                {descricaoCategoria}
              </p>
            )}
            <div className="portal__servicos">
              {opcoesDaCategoria.map((o) => (
                <button
                  key={o.chave}
                  type="button"
                  aria-pressed={servico === o.chave}
                  className={`portal__servico${servico === o.chave ? ' is-ativa' : ''}`}
                  onClick={() => setServico(o.chave)}
                >
                  <strong>{o.titulo}</strong>
                  {variosItens && o.opcao && <span>{o.item}</span>}
                  {o.descricao && <span>{o.descricao}</span>}
                  {o.valor != null && Number(o.valor) > 0 && <em>{formatMoneyBRL(Number(o.valor))}</em>}
                </button>
              ))}
            </div>
          </>
        )}
        {servico === 'outro' && <p className="portal__suave" style={{ marginTop: '0.75rem' }}>Conte abaixo o que você precisa e a casa orienta.</p>}
        <label className="portal__campo" style={{ marginTop: '0.75rem' }}>
          <span>{precisaObs ? 'Conte o que você precisa' : 'Observação (opcional)'}</span>
          <textarea rows={3} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
      </div>

      <div className="portal__cartao">
        <h2 className="portal__secao">Com quem e quando</h2>
        <div className="portal__escolhas">
          {atendentes.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={atendente === a.id}
              className={`portal__escolha${atendente === a.id ? ' is-ativa' : ''}`}
              onClick={() => setAtendente(a.id)}
            >
              {a.nome}
            </button>
          ))}
        </div>
        {atendente && dias === null && <p className="portal__suave" style={{ marginTop: '0.75rem' }}>Buscando horários livres…</p>}
        {atendente && dias && dias.length === 0 && (
          <p className="portal__suave" style={{ marginTop: '0.75rem' }}>
            Sem horários livres nas próximas semanas.{' '}
            <a href={linkWhatsCasa()} target="_blank" rel="noreferrer">
              Fale com a casa
            </a>
            .
          </p>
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
                  aria-pressed={horario === h.inicio}
                  className={`portal__hora${horario === h.inicio ? ' is-ativa' : ''}`}
                  onClick={() => setHorario(h.inicio)}
                >
                  {h.hora}
                </button>
              ))}
            </div>
          </>
        )}
        {erro && (
          <p className="portal__erro" role="alert">
            {erro}
          </p>
        )}
        <button type="button" className="portal__botao" disabled={!podeConfirmar || enviando} onClick={() => void confirmar()}>
          {enviando
            ? 'Agendando…'
            : !servico
              ? categoria
                ? 'Escolha a opção'
                : 'Escolha a categoria'
              : precisaObs && !obs.trim()
                ? 'Conte o que você precisa'
                : !horario
                  ? 'Escolha um horário'
                  : `Confirmar ${dataLocal(dia!).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${
                      horarios.find((h) => h.inicio === horario)?.hora ?? ''
                    }`}
        </button>
      </div>
    </div>
  );
}

/* ───────── Passo 3: confirmado ───────── */

function Confirmado({ c, endereco, nomeCasa, onOutro }: { c: AgendarConfirmado; endereco: string; nomeCasa?: string | null; onOutro: () => void }) {
  const titulo = `${c.servico} · ${nomeCasa || 'Atendimento'}`;
  const descricao = `${c.servico} com ${c.atendente}.`;
  const msg = `Olá! Acabei de agendar pelo site: ${c.servico} com ${c.atendente}, ${dataHoraBr(c.inicio)}. Nome: ${c.nome}.`;
  // Avisa direto quem vai atender; sem número cadastrado, vai para o WhatsApp da casa
  const numero = numeroWhatsapp(c.atendente_whatsapp) ?? whatsappCasa;
  const quem = numeroWhatsapp(c.atendente_whatsapp) ? c.atendente.split(' ')[0] : 'a casa';
  return (
    <div className="portal__lista">
      <div className="portal__cartao portal__total is-zerado">
        <span>Agendado!</span>
        <strong style={{ fontSize: '1.375rem' }}>{dataHoraBr(c.inicio)}</strong>
        <p style={{ margin: '0.25rem 0 0' }}>
          {c.servico} com {c.atendente}
        </p>
      </div>
      <div className="portal__cartao portal__lista">
        <h2 className="portal__secao">Leve para o seu celular</h2>
        <button
          type="button"
          className="portal__botao"
          onClick={() =>
            downloadIcs({ titulo, inicio: new Date(c.inicio), fim: new Date(c.fim), descricao, local: endereco || undefined, uid: `${c.id}@agendar` })
          }
        >
          Salvar na agenda do celular
        </button>
        <a
          className="portal__botao portal__botao--sec"
          href={googleCalendarUrl({ titulo, inicio: new Date(c.inicio), fim: new Date(c.fim), descricao, local: endereco || undefined })}
          target="_blank"
          rel="noreferrer"
        >
          Adicionar no Google Agenda
        </a>
        {numero ? (
          <a
            className="portal__botao portal__botao--whats"
            href={`https://wa.me/${numero}?text=${encodeURIComponent(msg)}`}
            target="_blank"
            rel="noreferrer"
          >
            Avisar {quem} no WhatsApp
          </a>
        ) : null}
      </div>
      <p className="portal__nota">
        O horário já está na agenda da casa. Precisa remarcar? Fale com a casa pelo WhatsApp.{' '}
        <button type="button" className="portal__link" onClick={onOutro}>
          Marcar outro horário
        </button>
      </p>
    </div>
  );
}
