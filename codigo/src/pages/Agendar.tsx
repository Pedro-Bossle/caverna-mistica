import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icone } from '../components/Icones';
import { Borda, LOGO, Rodape } from '../components/Layout';
import { A_CONFIRMAR, LOJA, linkWhatsLoja } from '../lib/loja';
import {
  acharOuCriarCliente,
  config,
  dataBr,
  horaBr,
  diaSemana,
  disponibilidade,
  mensagemPedido,
  salvarAgendamento,
  servicos,
} from '../lib/dados';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../utils/telefone';

const Ph = () => <span className="ph">{A_CONFIRMAR}</span>;

export default function Agendar() {
  const [params] = useSearchParams();
  const lista = servicos(true);
  const inicial = Number(params.get('servico')) || null;
  const [servicoId, setServicoId] = useState<number | null>(lista.some((s) => s.id === inicial) ? inicial : null);
  const [data, setData] = useState<string | null>(null);
  const [inicio, setInicio] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [whats, setWhats] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [enviado, setEnviado] = useState<{ link: string; texto: string } | null>(null);
  const [versao, setVersao] = useState(0);

  const cfg = config();
  const dias = useMemo(() => (servicoId ? disponibilidade(servicoId) : []), [servicoId, versao]); // eslint-disable-line react-hooks/exhaustive-deps
  const diaSel = dias.find((d) => d.data === data) ?? null;
  const serv = lista.find((s) => s.id === servicoId);

  const refDia = useRef<HTMLFieldSetElement>(null);
  const refHora = useRef<HTMLFieldSetElement>(null);
  const refDados = useRef<HTMLFieldSetElement>(null);
  /** Leva ao próximo passo (no celular os passos ficam um embaixo do outro). */
  const seguir = (ref: React.RefObject<HTMLElement | null>) => {
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => ref.current?.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'start' }), 60);
  };

  const escolherServico = (id: number) => {
    setServicoId(id);
    setData(null);
    setInicio(null);
    seguir(refDia);
  };

  const confirmar = (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (!serv || !inicio) return setErro('Escolha o serviço, o dia e o horário.');
    if (nome.trim().length < 3) return setErro('Escreva o seu nome.');
    const w = somenteDigitosTelefone(whats);
    if (w.length < 10) return setErro('Confira o WhatsApp com DDD.');
    const cli = acharOuCriarCliente(nome, w, 'site');
    salvarAgendamento({ cliente_id: cli.id, servico_id: serv.id, inicio, origem: 'site', status: 'solicitado', obs: obs.trim() });
    const texto = mensagemPedido({ servico: serv.nome, inicio, nome: nome.trim(), whatsapp: formatarTelefoneMascara(w), obs });
    const link = linkWhatsLoja(texto);
    setEnviado({ link, texto });
    setVersao((v) => v + 1);
    window.open(link, '_blank', 'noopener,noreferrer');
  };

  const passoAtual = !servicoId ? 1 : !data ? 2 : !inicio ? 3 : 4;

  if (enviado) {
    return (
      <div className="ag">
        <CabecalhoAgendar />
        <section className="ag-cab ag-cab--ok">
          <div className="wrap ag-ok">
            <span className="ag-ok__ic">
              <Icone nome="check" />
            </span>
            <h1>Pedido pronto para enviar</h1>
            <p>
              Abrimos o WhatsApp da {LOJA.nome} com o seu pedido. É só enviar a mensagem: a loja confirma o horário por lá.
            </p>
          </div>
          <Borda />
        </section>
        <main className="wrap ag-ok__corpo">
          <p className="ag-ok__rot">A mensagem que vai para a loja</p>
          <pre className="ag__msg">{enviado.texto}</pre>
          <div className="ag-ok__acoes">
            <a className="cm-btn cm-btn--chama" href={enviado.link} target="_blank" rel="noopener noreferrer">
              <Icone nome="whatsapp" /> Abrir o WhatsApp de novo
            </a>
            <Link to="/" className="cm-btn cm-btn--linha">
              Voltar ao site
            </Link>
          </div>
        </main>
        <Rodape />
      </div>
    );
  }

  return (
    <div className="ag">
      <CabecalhoAgendar />
      <section className="ag-cab">
        <div className="wrap">
          <h1>Marque a sua leitura</h1>
          <p className="ag__lead">
            Escolha o atendimento, o dia e o horário. O pedido vai pronto para o WhatsApp da loja, que confirma o horário
            com você.
          </p>
          {!cfg.confirmados && (
            <p className="ag__aviso">
              <Icone nome="relogio" />
              <span>
                Dias e horários de exemplo neste esboço. Horários de atendimento <Ph />
              </span>
            </p>
          )}
        </div>
        <Borda />
      </section>

      <main className="wrap ag__main">
        <form className="ag-grade" onSubmit={confirmar} noValidate>
          <div className="ag-passos">
            {/* 1 · atendimento */}
            <fieldset className={`passo${passoAtual === 1 ? ' passo--agora' : ''}`}>
              <legend>
                <span className="passo__n">1</span> Atendimento
              </legend>
              <div className="opcoes">
                {lista.map((s, i) => (
                  <label key={s.id} className={`opcao${servicoId === s.id ? ' sel' : ''}`}>
                    <input
                      type="radio"
                      name="servico"
                      checked={servicoId === s.id}
                      onChange={() => escolherServico(s.id)}
                    />
                    <span className="opcao__arco">
                      <Icone nome={i === 0 ? 'cartas' : 'consulta'} />
                    </span>
                    <span className="opcao__txt">
                      <strong>{s.nome}</strong>
                      <small>
                        Duração {s.duracao_min ? `${s.duracao_min} min` : <Ph />}
                        <br />
                        Valor <Ph />
                      </small>
                    </span>
                    <span className="opcao__marca" aria-hidden="true">
                      <Icone nome="check" />
                    </span>
                  </label>
                ))}
              </div>
              <p className="passo__nota">
                Outros atendimentos e quem atende: <Ph />
              </p>
            </fieldset>

            {/* 2 · dia */}
            <fieldset ref={refDia} className={`passo${passoAtual === 2 ? ' passo--agora' : ''}`} disabled={!servicoId}>
              <legend>
                <span className="passo__n">2</span> Dia
              </legend>
              {servicoId ? (
                dias.length ? (
                  <div className="dias" role="radiogroup" aria-label="Dias disponíveis">
                    {dias.map((d) => (
                      <button
                        key={d.data}
                        type="button"
                        role="radio"
                        aria-checked={data === d.data}
                        className={`dia${data === d.data ? ' sel' : ''}`}
                        onClick={() => {
                          setData(d.data);
                          setInicio(null);
                          seguir(refHora);
                        }}
                      >
                        <small>{diaSemana(d.data, true)}</small>
                        <strong>{dataBr(d.data).slice(0, 2)}</strong>
                        <small>{MESES[Number(dataBr(d.data).slice(3)) - 1]}</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="passo__vazio">Sem horários livres nos próximos dias. Fale com a loja pelo WhatsApp.</p>
                )
              ) : (
                <p className="passo__vazio">Escolha o atendimento para ver os dias livres.</p>
              )}
            </fieldset>

            {/* 3 · horário */}
            <fieldset ref={refHora} className={`passo${passoAtual === 3 ? ' passo--agora' : ''}`} disabled={!diaSel}>
              <legend>
                <span className="passo__n">3</span> Horário
              </legend>
              {diaSel ? (
                <div className="horas" role="radiogroup" aria-label={`Horários de ${diaSemana(diaSel.data)}`}>
                  {diaSel.horarios.map((h) => (
                    <button
                      key={h.inicio}
                      type="button"
                      role="radio"
                      aria-checked={inicio === h.inicio}
                      className={`hora${inicio === h.inicio ? ' sel' : ''}`}
                      onClick={() => {
                        setInicio(h.inicio);
                        seguir(refDados);
                      }}
                    >
                      {h.hora}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="passo__vazio">Escolha o dia para ver os horários.</p>
              )}
            </fieldset>

            {/* 4 · dados */}
            <fieldset ref={refDados} className={`passo${passoAtual === 4 ? ' passo--agora' : ''}`} disabled={!inicio}>
              <legend>
                <span className="passo__n">4</span> Seus dados
              </legend>
              <div className="campos">
                <label className="campo">
                  <span>Nome</span>
                  <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required />
                </label>
                <label className="campo">
                  <span>WhatsApp com DDD</span>
                  <input
                    value={whats}
                    onChange={(e) => setWhats(formatarTelefoneMascara(e.target.value))}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(54)9.0000-0000"
                    required
                  />
                </label>
                <label className="campo campo--largo">
                  <span>Observação (opcional)</span>
                  <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} />
                </label>
              </div>
            </fieldset>
          </div>

          {/* Resumo do pedido */}
          <aside className="bilhete" aria-label="Seu pedido">
            <div className="bilhete__in">
              <h2>Seu pedido</h2>
              <dl>
                <div className={serv ? 'ok' : ''}>
                  <dt>Atendimento</dt>
                  <dd>{serv ? serv.nome : 'Escolha no passo 1'}</dd>
                </div>
                <div className={diaSel ? 'ok' : ''}>
                  <dt>Dia</dt>
                  <dd>{diaSel ? `${diaSemana(diaSel.data)}, ${dataBr(diaSel.data)}` : 'Escolha no passo 2'}</dd>
                </div>
                <div className={inicio ? 'ok' : ''}>
                  <dt>Horário</dt>
                  <dd>{inicio ? horaBr(inicio) : 'Escolha no passo 3'}</dd>
                </div>
              </dl>
              {erro ? (
                <p className="ag__erro" role="alert">
                  {erro}
                </p>
              ) : null}
              <button type="submit" className="cm-btn cm-btn--chama bilhete__btn" disabled={!inicio}>
                <Icone nome="whatsapp" /> Confirmar pelo WhatsApp
              </button>
              <p className="bilhete__nota">
                Abre o WhatsApp {LOJA.telefone} com tudo escrito. O horário fica reservado quando a loja confirmar.
              </p>
            </div>
          </aside>
        </form>
      </main>
      <Rodape />
    </div>
  );
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function CabecalhoAgendar() {
  return (
    <header className="topo topo--simples topo--escuro topo--rolou ag-topo">
      <div className="wrap topo__in">
        <Link to="/" className="topo__voltar" aria-label="Voltar ao site">
          <Icone nome="voltar" />
        </Link>
        <Link to="/" className="topo__marca">
          <img src={LOGO} alt="" width="40" height="40" />
          <span>{LOJA.nome}</span>
        </Link>
      </div>
    </header>
  );
}
