import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icone } from '../components/Icones';
import { LOGO } from '../components/Layout';
import { A_CONFIRMAR, LOJA } from '../lib/loja';
import {
  Agendamento,
  Cliente,
  Config,
  LOGIN_TESTE,
  STATUS_ROTULO,
  Servico,
  Status,
  agendamentos,
  agendamentosDoCliente,
  cliente as getCliente,
  clientes as getClientes,
  config as getConfig,
  dataBr,
  dataHoraBr,
  diaSemana,
  disponibilidade,
  entrar,
  horaBr,
  logado,
  mensagemParaCliente,
  mudarStatus,
  removerAgendamento,
  removerCliente,
  removerServico,
  sair,
  salvarAgendamento,
  salvarCliente,
  salvarConfig,
  salvarServico,
  servico as getServico,
  servicos as getServicos,
} from '../lib/dados';
import { buildWaMeLink, openExternal } from '../utils/whatsappLink';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../utils/telefone';
import { dataLocalIso } from '../utils/dataLocal';

type Aba = 'agenda' | 'clientes' | 'ajustes';

export default function Admin() {
  const [ok, setOk] = useState(logado());
  return ok ? <Painel onSair={() => { sair(); setOk(false); }} /> : <Entrar onEntrar={() => setOk(true)} />;
}

/* ───────── Entrada ───────── */

function Entrar({ onEntrar }: { onEntrar: () => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    if (entrar(email, senha)) onEntrar();
    else setErro('E-mail ou senha não conferem.');
  };
  return (
    <div className="entrar">
      <form className="entrar__card" onSubmit={enviar}>
        <img src={LOGO} alt="" width="72" height="72" />
        <p className="kicker">Área da loja · esboço</p>
        <h1>{LOJA.nome}</h1>
        <p className="entrar__aviso">
          Modo de teste: os dados ficam só neste navegador. Use <code>{LOGIN_TESTE.email}</code> e a senha{' '}
          <code>{LOGIN_TESTE.senha}</code>.
        </p>
        <label className="campo">
          <span>E-mail</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
        </label>
        {erro ? <p className="ag__erro" role="alert">{erro}</p> : null}
        <button type="submit" className="btn btn--pri btn--bloco">
          Entrar
        </button>
        <button
          type="button"
          className="btn btn--sec btn--bloco"
          onClick={() => {
            setEmail(LOGIN_TESTE.email);
            setSenha(LOGIN_TESTE.senha);
          }}
        >
          Preencher login de teste
        </button>
        <Link to="/" className="entrar__voltar">
          <Icone nome="voltar" /> Voltar ao site
        </Link>
      </form>
    </div>
  );
}

/* ───────── Painel ───────── */

function Painel({ onSair }: { onSair: () => void }) {
  const [aba, setAba] = useState<Aba>('agenda');
  const [v, setV] = useState(0);
  const atualizar = () => setV((x) => x + 1);
  const pendentes = agendamentos().filter((a) => a.status === 'solicitado' && new Date(a.fim) > new Date()).length;
  const navigate = useNavigate();

  const abas: Array<[Aba, string, string]> = [
    ['agenda', 'Agenda', 'calendario'],
    ['clientes', 'Clientes', 'pessoas'],
    ['ajustes', 'Serviços e horários', 'ajustes'],
  ];

  return (
    <div className="painel">
      <aside className="painel__lado">
        <div className="painel__marca">
          <img src={LOGO} alt="" width="40" height="40" />
          <div>
            <strong>{LOJA.nome}</strong>
            <small>Painel · esboço</small>
          </div>
        </div>
        <nav className="painel__abas" aria-label="Seções do painel">
          {abas.map(([id, rotulo, ic]) => (
            <button key={id} type="button" className={aba === id ? 'sel' : ''} onClick={() => setAba(id)} aria-current={aba === id ? 'page' : undefined}>
              <Icone nome={ic} />
              <span>{rotulo}</span>
              {id === 'agenda' && pendentes ? <b className="painel__badge">{pendentes}</b> : null}
            </button>
          ))}
        </nav>
        <div className="painel__pe">
          <button type="button" onClick={() => navigate('/')}>
            <Icone nome="voltar" /> <span>Ver o site</span>
          </button>
          <button type="button" onClick={onSair}>
            <Icone nome="sair" /> <span>Sair</span>
          </button>
        </div>
      </aside>
      <main className="painel__main">
        <p className="painel__faixa">
          <Icone nome="estrela" /> Esboço em modo de teste: nada aqui é enviado para a loja nem para clientes, a não ser as
          mensagens que você abrir no WhatsApp.
        </p>
        {aba === 'agenda' && <AgendaTela v={v} atualizar={atualizar} />}
        {aba === 'clientes' && <ClientesTela v={v} atualizar={atualizar} />}
        {aba === 'ajustes' && <AjustesTela atualizar={atualizar} />}
      </main>
    </div>
  );
}

/* ───────── Agenda ───────── */

type Filtro = 'proximos' | 'solicitados' | 'passados' | 'todos';

function AgendaTela({ v, atualizar }: { v: number; atualizar: () => void }) {
  const [filtro, setFiltro] = useState<Filtro>('proximos');
  const [editando, setEditando] = useState<Partial<Agendamento> | null>(null);
  const agora = Date.now();
  const lista = useMemo(() => {
    const todos = agendamentos();
    if (filtro === 'proximos') return todos.filter((a) => new Date(a.fim).getTime() >= agora && a.status !== 'cancelado');
    if (filtro === 'solicitados') return todos.filter((a) => a.status === 'solicitado');
    if (filtro === 'passados') return todos.filter((a) => new Date(a.fim).getTime() < agora).reverse();
    return todos;
  }, [filtro, v, agora]); // eslint-disable-line react-hooks/exhaustive-deps

  const porDia = useMemo(() => {
    const m = new Map<string, Agendamento[]>();
    lista.forEach((a) => {
      const k = dataLocalIso(new Date(a.inicio));
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(a);
    });
    return [...m.values()];
  }, [lista]);

  const total = agendamentos();
  const hoje = new Date().toDateString();
  const resumo = [
    { n: total.filter((a) => new Date(a.inicio).toDateString() === hoje && a.status !== 'cancelado').length, r: 'hoje' },
    { n: total.filter((a) => a.status === 'solicitado' && new Date(a.fim).getTime() >= agora).length, r: 'para confirmar' },
    { n: total.filter((a) => new Date(a.fim).getTime() >= agora && a.status === 'confirmado').length, r: 'confirmados' },
  ];

  const whats = (a: Agendamento) => {
    const c = getCliente(a.cliente_id);
    openExternal(buildWaMeLink(c?.whatsapp, mensagemParaCliente(a)));
  };

  const status = (a: Agendamento, s: Status) => {
    mudarStatus(a.id, s);
    atualizar();
    if (s === 'confirmado' || s === 'cancelado') {
      const c = getCliente(a.cliente_id);
      if (c?.whatsapp && window.confirm(`Avisar ${c.nome} pelo WhatsApp?`)) whats({ ...a, status: s });
    }
  };

  return (
    <section>
      <div className="painel__cab">
        <div>
          <h1>Agenda</h1>
          <p>Pedidos do site e horários marcados pela loja.</p>
        </div>
        <button type="button" className="btn btn--pri btn--sm" onClick={() => setEditando({})}>
          <Icone nome="mais" /> Novo agendamento
        </button>
      </div>
      <div className="numeros">
        {resumo.map((x) => (
          <div key={x.r}>
            <strong>{x.n}</strong>
            <span>{x.r}</span>
          </div>
        ))}
      </div>
      <div className="filtros" role="tablist" aria-label="Filtrar agendamentos">
        {(
          [
            ['proximos', 'Próximos'],
            ['solicitados', 'Para confirmar'],
            ['passados', 'Passados'],
            ['todos', 'Todos'],
          ] as Array<[Filtro, string]>
        ).map(([id, r]) => (
          <button key={id} type="button" role="tab" aria-selected={filtro === id} className={filtro === id ? 'sel' : ''} onClick={() => setFiltro(id)}>
            {r}
          </button>
        ))}
      </div>

      {porDia.length === 0 ? <p className="vazio">Nenhum agendamento aqui.</p> : null}
      {porDia.map((grupo) => (
        <div key={grupo[0].inicio} className="dia-grupo">
          <h2>
            {diaSemana(grupo[0].inicio)}, {dataBr(grupo[0].inicio)}
          </h2>
          <ul className="ags">
            {grupo.map((a) => {
              const c = getCliente(a.cliente_id);
              const s = getServico(a.servico_id);
              return (
                <li key={a.id} className={`ag-item ag-item--${a.status}`}>
                  <div className="ag-item__hora">
                    <strong>{horaBr(a.inicio)}</strong>
                    <small>{horaBr(a.fim)}</small>
                  </div>
                  <div className="ag-item__info">
                    <p className="ag-item__nome">{c?.nome ?? 'Cliente removido'}</p>
                    <p>
                      {s?.nome ?? 'Serviço removido'} · {a.origem === 'site' ? 'pelo site' : 'pela loja'}
                    </p>
                    {a.obs ? <p className="ag-item__obs">“{a.obs}”</p> : null}
                    <span className={`selo selo--${a.status}`}>{STATUS_ROTULO[a.status]}</span>
                  </div>
                  <div className="ag-item__acoes">
                    {a.status === 'solicitado' && (
                      <button type="button" className="mini mini--ok" onClick={() => status(a, 'confirmado')}>
                        <Icone nome="check" /> Confirmar
                      </button>
                    )}
                    {a.status === 'confirmado' && new Date(a.inicio).getTime() < agora && (
                      <button type="button" className="mini mini--ok" onClick={() => status(a, 'concluido')}>
                        <Icone nome="check" /> Concluir
                      </button>
                    )}
                    {c?.whatsapp ? (
                      <button type="button" className="mini" onClick={() => whats(a)} aria-label={`WhatsApp de ${c.nome}`}>
                        <Icone nome="whatsapp" /> WhatsApp
                      </button>
                    ) : null}
                    <button type="button" className="mini" onClick={() => setEditando(a)} aria-label="Editar">
                      <Icone nome="lapis" />
                    </button>
                    {a.status !== 'cancelado' && a.status !== 'concluido' && (
                      <button type="button" className="mini mini--perigo" onClick={() => status(a, 'cancelado')} aria-label="Cancelar">
                        <Icone nome="x" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {editando && (
        <AgendamentoForm
          inicial={editando}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            atualizar();
          }}
        />
      )}
    </section>
  );
}

function AgendamentoForm({
  inicial,
  onFechar,
  onSalvo,
  clienteFixo,
}: {
  inicial: Partial<Agendamento>;
  onFechar: () => void;
  onSalvo: () => void;
  clienteFixo?: Cliente;
}) {
  const lista = getServicos();
  const cls = getClientes();
  const [clienteId, setClienteId] = useState<number | 'novo'>(clienteFixo?.id ?? inicial.cliente_id ?? cls[0]?.id ?? 'novo');
  const [novoNome, setNovoNome] = useState('');
  const [novoWhats, setNovoWhats] = useState('');
  const [servicoId, setServicoId] = useState<number>(inicial.servico_id ?? lista[0]?.id ?? 0);
  const [inicio, setInicio] = useState<string>(inicial.inicio ?? '');
  const [status, setStatus] = useState<Status>(inicial.status ?? 'confirmado');
  const [obs, setObs] = useState(inicial.obs ?? '');
  const [erro, setErro] = useState('');
  const dias = useMemo(() => (servicoId ? disponibilidade(servicoId, inicial.id) : []), [servicoId, inicial.id]);
  const [dia, setDia] = useState<string>(inicial.inicio ? new Date(inicial.inicio).toDateString() : '');

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', fechar);
    return () => window.removeEventListener('keydown', fechar);
  }, [onFechar]);

  const diaSel = dias.find((d) => new Date(`${d.data}T12:00:00`).toDateString() === dia);

  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    let cid = clienteId;
    if (cid === 'novo') {
      if (novoNome.trim().length < 3) return setErro('Escreva o nome do cliente.');
      cid = salvarCliente({ nome: novoNome.trim(), whatsapp: somenteDigitosTelefone(novoWhats) }).id;
    }
    if (!servicoId) return setErro('Cadastre um serviço em "Serviços e horários".');
    if (!inicio) return setErro('Escolha o dia e o horário.');
    salvarAgendamento({ id: inicial.id, cliente_id: cid, servico_id: servicoId, inicio, status, obs: obs.trim(), origem: inicial.origem ?? 'painel' });
    onSalvo();
  };

  return (
    <Modal titulo={inicial.id ? 'Editar agendamento' : 'Novo agendamento'} onFechar={onFechar}>
      <form onSubmit={salvar} className="form">
        {!clienteFixo && (
          <label className="campo">
            <span>Cliente</span>
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value === 'novo' ? 'novo' : Number(e.target.value))}>
              {cls.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
              <option value="novo">+ Cliente novo</option>
            </select>
          </label>
        )}
        {clienteId === 'novo' && (
          <div className="campos">
            <label className="campo">
              <span>Nome</span>
              <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
            </label>
            <label className="campo">
              <span>WhatsApp</span>
              <input value={novoWhats} onChange={(e) => setNovoWhats(formatarTelefoneMascara(e.target.value))} inputMode="tel" />
            </label>
          </div>
        )}
        <label className="campo">
          <span>Serviço</span>
          <select value={servicoId} onChange={(e) => { setServicoId(Number(e.target.value)); setInicio(''); }}>
            {lista.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
        </label>
        {inicial.inicio && (
          <p className="form__atual">
            Horário atual: <strong>{dataHoraBr(inicial.inicio)}</strong>
          </p>
        )}
        <div className="campo">
          <span>Dia</span>
          <div className="dias dias--compacto">
            {dias.map((d) => {
              const k = new Date(`${d.data}T12:00:00`).toDateString();
              return (
                <button key={d.data} type="button" className={`dia${dia === k ? ' sel' : ''}`} onClick={() => setDia(k)}>
                  <small>{diaSemana(d.data, true)}</small>
                  <strong>{dataBr(d.data).slice(0, 2)}</strong>
                  <small>{dataBr(d.data).slice(3)}</small>
                </button>
              );
            })}
          </div>
        </div>
        {diaSel && (
          <div className="campo">
            <span>Horário</span>
            <div className="horas">
              {diaSel.horarios.map((h) => (
                <button key={h.inicio} type="button" className={`hora${inicio === h.inicio ? ' sel' : ''}`} onClick={() => setInicio(h.inicio)}>
                  {h.hora}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="campo">
          <span>Situação</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {(Object.keys(STATUS_ROTULO) as Status[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_ROTULO[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Observação</span>
          <textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} />
        </label>
        {erro ? <p className="ag__erro" role="alert">{erro}</p> : null}
        <div className="form__acoes">
          {inicial.id ? (
            <button
              type="button"
              className="btn btn--perigo btn--sm"
              onClick={() => {
                if (window.confirm('Excluir este agendamento?')) {
                  removerAgendamento(inicial.id!);
                  onSalvo();
                }
              }}
            >
              <Icone nome="lixo" /> Excluir
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn--pri btn--sm">
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ───────── Clientes ───────── */

function ClientesTela({ v, atualizar }: { v: number; atualizar: () => void }) {
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<Partial<Cliente> | null>(null);
  const lista = useMemo(() => {
    const q = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const dig = busca.replace(/\D/g, '');
    return getClientes().filter((c) => {
      if (!q) return true;
      const n = c.nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      return n.includes(q) || (dig.length >= 3 && c.whatsapp.includes(dig));
    });
  }, [busca, v]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section>
      <div className="painel__cab">
        <div>
          <h1>Clientes</h1>
          <p>Quem já agendou pelo site ou foi cadastrado pela loja.</p>
        </div>
        <button type="button" className="btn btn--pri btn--sm" onClick={() => setAberto({})}>
          <Icone nome="mais" /> Novo cliente
        </button>
      </div>
      <label className="busca">
        <Icone nome="busca" />
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou WhatsApp" aria-label="Buscar cliente" />
      </label>
      {lista.length === 0 ? <p className="vazio">Nenhum cliente encontrado.</p> : null}
      <ul className="clientes">
        {lista.map((c) => {
          const ags = agendamentosDoCliente(c.id);
          const prox = [...ags].reverse().find((a) => new Date(a.inicio) > new Date() && a.status !== 'cancelado');
          return (
            <li key={c.id}>
              <button type="button" className="cli" onClick={() => setAberto(c)}>
                <span className="cli__ini" aria-hidden="true">
                  {c.nome.trim().charAt(0).toUpperCase()}
                </span>
                <span className="cli__txt">
                  <strong>{c.nome}</strong>
                  <small>
                    {c.whatsapp ? formatarTelefoneMascara(c.whatsapp) : 'Sem WhatsApp'} · {ags.length}{' '}
                    {ags.length === 1 ? 'agendamento' : 'agendamentos'}
                  </small>
                  {prox ? <small className="cli__prox">Próximo: {dataHoraBr(prox.inicio)}</small> : null}
                </span>
                <span className={`selo selo--${c.origem === 'site' ? 'solicitado' : 'confirmado'}`}>{c.origem === 'site' ? 'site' : 'loja'}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {aberto && (
        <ClienteFicha
          inicial={aberto}
          onFechar={() => setAberto(null)}
          onSalvo={() => {
            atualizar();
          }}
          onRemovido={() => {
            setAberto(null);
            atualizar();
          }}
        />
      )}
    </section>
  );
}

function ClienteFicha({
  inicial,
  onFechar,
  onSalvo,
  onRemovido,
}: {
  inicial: Partial<Cliente>;
  onFechar: () => void;
  onSalvo: () => void;
  onRemovido: () => void;
}) {
  const [c, setC] = useState<Partial<Cliente>>({ nome: '', whatsapp: '', email: '', nascimento: '', obs: '', ...inicial });
  const [erro, setErro] = useState('');
  const [salvoMsg, setSalvoMsg] = useState('');
  const [agendando, setAgendando] = useState(false);
  const [v, setV] = useState(0);
  const historico = useMemo(() => (c.id ? agendamentosDoCliente(c.id) : []), [c.id, v]); // eslint-disable-line react-hooks/exhaustive-deps

  const salvar = (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!c.nome || c.nome.trim().length < 3) return setErro('Escreva o nome.');
    const novo = salvarCliente({ ...c, nome: c.nome.trim(), whatsapp: somenteDigitosTelefone(c.whatsapp ?? '') } as Cliente);
    setC(novo);
    setSalvoMsg('Salvo.');
    onSalvo();
  };

  return (
    <Modal titulo={c.id ? c.nome || 'Cliente' : 'Novo cliente'} onFechar={onFechar}>
      <form onSubmit={salvar} className="form">
        <div className="campos">
          <label className="campo campo--largo">
            <span>Nome</span>
            <input value={c.nome} onChange={(e) => setC({ ...c, nome: e.target.value })} />
          </label>
          <label className="campo">
            <span>WhatsApp</span>
            <input value={formatarTelefoneMascara(c.whatsapp)} onChange={(e) => setC({ ...c, whatsapp: somenteDigitosTelefone(e.target.value) })} inputMode="tel" />
          </label>
          <label className="campo">
            <span>Nascimento</span>
            <input type="date" value={c.nascimento} onChange={(e) => setC({ ...c, nascimento: e.target.value })} />
          </label>
          <label className="campo campo--largo">
            <span>E-mail</span>
            <input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
          </label>
          <label className="campo campo--largo">
            <span>Anotações</span>
            <textarea rows={3} value={c.obs} onChange={(e) => setC({ ...c, obs: e.target.value })} />
          </label>
        </div>
        {erro ? <p className="ag__erro" role="alert">{erro}</p> : null}
        {salvoMsg ? <p className="form__ok">{salvoMsg}</p> : null}
        <div className="form__acoes">
          {c.id ? (
            <button
              type="button"
              className="btn btn--perigo btn--sm"
              onClick={() => {
                if (window.confirm(`Excluir ${c.nome} e os agendamentos dele?`)) {
                  removerCliente(c.id!);
                  onRemovido();
                }
              }}
            >
              <Icone nome="lixo" /> Excluir
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn--pri btn--sm">
            Salvar
          </button>
        </div>
      </form>

      {c.id ? (
        <div className="ficha__hist">
          <div className="ficha__hist-cab">
            <h3>Agendamentos</h3>
            <div>
              {c.whatsapp ? (
                <button type="button" className="mini" onClick={() => openExternal(buildWaMeLink(c.whatsapp, `Olá, ${c.nome?.split(' ')[0]}! Aqui é da ${LOJA.nome}.`))}>
                  <Icone nome="whatsapp" /> WhatsApp
                </button>
              ) : null}
              <button type="button" className="mini mini--ok" onClick={() => setAgendando(true)}>
                <Icone nome="mais" /> Agendar
              </button>
            </div>
          </div>
          {historico.length === 0 ? <p className="vazio">Nenhum agendamento ainda.</p> : null}
          <ul className="hist">
            {historico.map((a) => (
              <li key={a.id}>
                <span>
                  {dataHoraBr(a.inicio)} · {getServico(a.servico_id)?.nome ?? 'Serviço removido'}
                </span>
                <span className={`selo selo--${a.status}`}>{STATUS_ROTULO[a.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {agendando && c.id ? (
        <AgendamentoForm
          inicial={{ cliente_id: c.id }}
          clienteFixo={getCliente(c.id)}
          onFechar={() => setAgendando(false)}
          onSalvo={() => {
            setAgendando(false);
            setV((x) => x + 1);
            onSalvo();
          }}
        />
      ) : null}
    </Modal>
  );
}

/* ───────── Serviços e horários ───────── */

const DIAS: Array<[number, string]> = [
  [1, 'seg'],
  [2, 'ter'],
  [3, 'qua'],
  [4, 'qui'],
  [5, 'sex'],
  [6, 'sáb'],
  [7, 'dom'],
];

function AjustesTela({ atualizar }: { atualizar: () => void }) {
  const [lista, setLista] = useState<Servico[]>(getServicos());
  const [cfg, setCfg] = useState<Config>(getConfig());
  const [msg, setMsg] = useState('');

  const salvarServ = (s: Servico) => {
    salvarServico(s);
    setLista(getServicos());
    atualizar();
  };

  return (
    <section>
      <div className="painel__cab">
        <div>
          <h1>Serviços e horários</h1>
          <p>O que aparece no agendamento do site.</p>
        </div>
      </div>

      <div className="cartao">
        <h2>Serviços</h2>
        <ul className="servs">
          {lista.map((s) => (
            <li key={s.id} className="serv">
              <label className="campo">
                <span>Nome</span>
                <input defaultValue={s.nome} onBlur={(e) => e.target.value.trim() && salvarServ({ ...s, nome: e.target.value.trim() })} />
              </label>
              <label className="campo campo--curto">
                <span>Duração (min)</span>
                <input
                  type="number"
                  min={15}
                  step={15}
                  defaultValue={s.duracao_min ?? ''}
                  placeholder={A_CONFIRMAR}
                  onBlur={(e) => salvarServ({ ...s, duracao_min: Number(e.target.value) || null })}
                />
              </label>
              <label className="check">
                <input type="checkbox" checked={s.ativo} onChange={(e) => salvarServ({ ...s, ativo: e.target.checked })} />
                <span>No site</span>
              </label>
              <button
                type="button"
                className="mini mini--perigo"
                aria-label={`Excluir ${s.nome}`}
                onClick={() => {
                  if (window.confirm(`Excluir o serviço ${s.nome}?`)) {
                    removerServico(s.id);
                    setLista(getServicos());
                    atualizar();
                  }
                }}
              >
                <Icone nome="lixo" />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn btn--sec btn--sm"
          onClick={() => {
            salvarServico({ nome: 'Novo serviço', descricao: '', duracao_min: null, ativo: false, ordem: lista.length + 1 });
            setLista(getServicos());
          }}
        >
          <Icone nome="mais" /> Adicionar serviço
        </button>
        <p className="nota">
          Tipos de consulta, duração, valores e quem atende: <span className="ph">{A_CONFIRMAR}</span>. Sem duração, o site usa o
          intervalo entre horários.
        </p>
      </div>

      <form
        className="cartao"
        onSubmit={(e) => {
          e.preventDefault();
          salvarConfig(cfg);
          setMsg('Horários salvos.');
          atualizar();
        }}
      >
        <h2>Horários para agendar</h2>
        <div className="campo">
          <span>Dias da semana</span>
          <div className="semana">
            {DIAS.map(([n, r]) => (
              <label key={n} className={`sem${cfg.dias.includes(n) ? ' sel' : ''}`}>
                <input
                  type="checkbox"
                  checked={cfg.dias.includes(n)}
                  onChange={(e) => setCfg({ ...cfg, dias: e.target.checked ? [...cfg.dias, n].sort() : cfg.dias.filter((x) => x !== n) })}
                />
                {r}
              </label>
            ))}
          </div>
        </div>
        <div className="campos campos--4">
          <label className="campo">
            <span>Das</span>
            <input type="time" value={cfg.hora_inicio} onChange={(e) => setCfg({ ...cfg, hora_inicio: e.target.value })} />
          </label>
          <label className="campo">
            <span>Até</span>
            <input type="time" value={cfg.hora_fim} onChange={(e) => setCfg({ ...cfg, hora_fim: e.target.value })} />
          </label>
          <label className="campo">
            <span>Intervalo (min)</span>
            <input type="number" min={15} step={15} value={cfg.intervalo_min} onChange={(e) => setCfg({ ...cfg, intervalo_min: Number(e.target.value) || 60 })} />
          </label>
          <label className="campo">
            <span>Antecedência (h)</span>
            <input type="number" min={0} value={cfg.antecedencia_horas} onChange={(e) => setCfg({ ...cfg, antecedencia_horas: Number(e.target.value) || 0 })} />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={cfg.confirmados} onChange={(e) => setCfg({ ...cfg, confirmados: e.target.checked })} />
          <span>Horários confirmados com a loja (tira o aviso “horários de exemplo” do site)</span>
        </label>
        {msg ? <p className="form__ok">{msg}</p> : null}
        <button type="submit" className="btn btn--pri btn--sm">
          Salvar horários
        </button>
      </form>
    </section>
  );
}

/* ───────── Janela ───────── */

function Modal({ titulo, onFechar, children }: { titulo: string; onFechar: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = antes;
    };
  }, []);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} onMouseDown={(e) => e.target === e.currentTarget && onFechar()}>
      <div className="modal__caixa">
        <div className="modal__cab">
          <h2>{titulo}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar">
            <Icone nome="x" />
          </button>
        </div>
        <div className="modal__corpo">{children}</div>
      </div>
    </div>
  );
}
