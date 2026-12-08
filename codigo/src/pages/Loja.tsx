import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../components/Icones';
import { Borda, EMBLEMA, LOGO, Rodape, Topo, WhatsFlutuante, useIrPara } from '../components/Layout';
import { A_CONFIRMAR, LOJA, VITRINE, linkWhatsLoja } from '../lib/loja';
import { duracaoTexto, servicos } from '../lib/dados';

const Ph = ({ children = A_CONFIRMAR }: { children?: string }) => <span className="ph">{children}</span>;

/** Leque de cartas (só desenho): o verso das cartas de tarô. */
function Leque() {
  return (
    <div className="leque" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className={`carta carta--${i}`}>
          <div className="carta__moldura">
            <Icone nome={i === 1 ? 'lua' : 'estrela'} className="carta__sim" />
            <span className="carta__pontos" />
          </div>
        </div>
      ))}
    </div>
  );
}

const VIDEO = `${process.env.PUBLIC_URL}/video/fumaca.mp4`;
const VIDEO_CAPA = `${process.env.PUBLIC_URL}/video/fumaca.jpg`;

/** Fumaça de incenso ao fundo da entrada. Com "reduzir movimento" fica só a imagem parada. */
function Fumaca() {
  const ref = useRef<HTMLVideoElement>(null);
  const [calmo] = useState(() => {
    const economia = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches || Boolean(economia);
  });
  useEffect(() => {
    const v = ref.current;
    if (!v || calmo) return;
    v.muted = true;
    const tocar = () =>
      v.play().catch(() => {
        /* sem autoplay: fica a capa */
      });
    // Só roda enquanto a entrada está na tela: poupa bateria e deixa a rolagem leve.
    const obs = new IntersectionObserver(([e]) => (e.isIntersecting ? tocar() : v.pause()), { threshold: 0.05 });
    obs.observe(v);
    const aba = () => (document.hidden ? v.pause() : tocar());
    document.addEventListener('visibilitychange', aba);
    return () => {
      obs.disconnect();
      document.removeEventListener('visibilitychange', aba);
    };
  }, [calmo]);
  if (calmo) return <img className="entrada__video" src={VIDEO_CAPA} alt="" aria-hidden="true" />;
  return (
    <video
      ref={ref}
      className="entrada__video"
      src={VIDEO}
      poster={VIDEO_CAPA}
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}

export default function Loja() {
  const ir = useIrPara();
  const lista = servicos(true);

  return (
    <>
      <Topo escuro />
      <main className="cm">
        {/* ── Entrada da caverna ── */}
        <section className="entrada">
          <Fumaca />
          <div className="entrada__brilho" aria-hidden="true" />
          <div className="wrap entrada__in">
            <div className="entrada__txt">
              <p className="entrada__onde">
                <Icone nome="pin" /> Loja mística e esotérica no São Pelegrino, Caxias do Sul
              </p>
              <h1>Cristais, rituais e aromaterapia</h1>
              <p className="entrada__lead">
                Produtos para equilíbrio e proteção energética, para levar da loja ou receber em casa: enviamos para todo o
                Brasil. E Leitura de Cartas com hora marcada.
              </p>
              <div className="entrada__acoes">
                <Link to="/agendar" className="cm-btn cm-btn--chama">
                  <Icone nome="cartas" /> Agendar uma leitura
                </Link>
                <button type="button" className="cm-btn cm-btn--vidro" onClick={() => ir('vitrine')}>
                  Ver o que tem na loja
                </button>
              </div>
            </div>

            <div className="arco" aria-hidden="true">
              <svg className="arco__aneis" viewBox="0 0 400 520" fill="none">
                <path className="arco__anel arco__anel--1" d="M24 520V200a176 176 0 0 1 352 0v320" />
                <path className="arco__anel arco__anel--2" d="M6 520V194a194 194 0 0 1 388 0v326" />
                <path className="arco__chama" d="M-6 470C-34 330-14 150 118 52" />
              </svg>
              <div className="arco__janela">
                <img src={EMBLEMA} alt="" width="640" height="640" fetchPriority="high" />
              </div>
            </div>
          </div>
          <Borda />
        </section>

        {/* ── Vitrine ── */}
        <section className="cm-sec cm-sec--claro" id="vitrine">
          <div className="wrap">
            <div className="cm-cab">
              <h2>O que você encontra na Caverna</h2>
              <p>
                Peças para levar para casa ou receber pelo correio. Pergunte pelo WhatsApp quais modelos estão disponíveis e
                os valores.
              </p>
            </div>
            <ul className="nichos">
              {VITRINE.map((v, i) => (
                <li key={v.id} className={`nicho nicho--${['ametista', 'agua', 'chama'][i % 3]}`}>
                  <div className="nicho__arco">
                    <img src={v.foto} alt="" width="640" height="800" loading="lazy" decoding="async" />
                    <span className="nicho__ic">
                      <Icone nome={v.icone} />
                    </span>
                  </div>
                  <h3>{v.nome}</h3>
                  <a
                    className="nicho__wa"
                    href={linkWhatsLoja(`Olá, ${LOJA.nome}! Vi no site e queria saber dos ${v.nome.toLowerCase()} disponíveis.`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Perguntar sobre ${v.nome.toLowerCase()} no WhatsApp`}
                  >
                    <Icone nome="whatsapp" /> Perguntar
                  </a>
                </li>
              ))}
            </ul>
            <p className="cm-nota">
              <Icone nome="envio" /> Envio para todo o Brasil · valores, prazos e frete <Ph /> · fotos ilustrativas
            </p>
          </div>
        </section>

        {/* ── Atendimentos ── */}
        <section className="cm-sec cm-sec--gruta" id="atendimentos">
          <Borda topo />
          <div className="wrap atend">
            <div className="atend__txt">
              <h2>Leitura de Cartas e consultas, com hora marcada</h2>
              <p className="atend__lead">
                Escolha o atendimento, o dia e o horário aqui no site. O pedido chega pronto no WhatsApp da loja, e é por lá
                que a gente confirma.
              </p>
              <ul className="servs-lista">
                {lista.map((s, i) => (
                  <li key={s.id} className="serv-l">
                    <span className="serv-l__ic">
                      <Icone nome={i === 0 ? 'cartas' : 'consulta'} />
                    </span>
                    <div className="serv-l__txt">
                      <h3>{s.nome}</h3>
                      {s.descricao ? <p>{s.descricao}</p> : null}
                      <dl>
                        <div>
                          <dt>Duração</dt>
                          <dd>{s.duracao_min ? duracaoTexto(s) : <Ph />}</dd>
                        </div>
                        <div>
                          <dt>Valor</dt>
                          <dd>
                            <Ph />
                          </dd>
                        </div>
                        <div>
                          <dt>Quem atende</dt>
                          <dd>
                            <Ph />
                          </dd>
                        </div>
                      </dl>
                    </div>
                    <Link to={`/agendar?servico=${s.id}`} className="cm-btn cm-btn--claro cm-btn--sm">
                      Agendar
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="atend__outros">
                Outros tipos de consulta, duração e valores <Ph />
              </p>
            </div>
            <Leque />
          </div>
          <Borda />
        </section>

        {/* ── Sobre ── */}
        <section className="cm-sec cm-sec--claro" id="sobre">
          <div className="wrap sobre2">
            <div className="sobre2__selo">
              <img src={LOGO} alt={`Logo da ${LOJA.nome}`} width="253" height="253" loading="lazy" decoding="async" />
            </div>
            <div className="sobre2__txt">
              <h2>A {LOJA.nome}</h2>
              <p className="sobre2__grande">
                Uma loja de artigos místicos e esotéricos na Av. Júlio de Castilhos, no São Pelegrino.
              </p>
              <p>
                Cristais, rituais e aromaterapia, com produtos para equilíbrio e proteção energética e envio para todo o
                Brasil. Na loja também tem Leitura de Cartas e consultas, com hora marcada.
              </p>
              <p className="sobre2__ph">
                História da loja e quem atende: <Ph />
              </p>
            </div>
          </div>
        </section>

        {/* ── Visite ── */}
        <section className="cm-sec cm-sec--pedra" id="visite">
          <div className="wrap visita">
            <div className="visita__end">
              <h2>Venha conhecer a loja</h2>
              <address>
                {LOJA.endereco}
                <br />
                {LOJA.bairro}, {LOJA.cidade}
                <br />
                <span>CEP {LOJA.cep}</span>
              </address>
              <div className="visita__acoes">
                <a className="cm-btn cm-btn--ametista" href={LOJA.mapaUrl} target="_blank" rel="noopener noreferrer">
                  <Icone nome="pin" /> Como chegar
                </a>
                <a
                  className="cm-btn cm-btn--linha"
                  href={linkWhatsLoja(`Olá, ${LOJA.nome}! Vim pelo site.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icone nome="whatsapp" /> Chamar no WhatsApp
                </a>
              </div>
            </div>
            <dl className="visita__info">
              <div>
                <dt>
                  <Icone nome="relogio" /> Horários
                </dt>
                <dd>
                  <Ph />
                </dd>
              </div>
              <div>
                <dt>
                  <Icone nome="whatsapp" /> WhatsApp e telefone
                </dt>
                <dd>
                  <a href={linkWhatsLoja(`Olá, ${LOJA.nome}!`)} target="_blank" rel="noopener noreferrer">
                    {LOJA.telefone}
                  </a>
                </dd>
              </div>
              <div>
                <dt>
                  <Icone nome="instagram" /> Instagram
                </dt>
                <dd>
                  <a href={LOJA.instagramUrl} target="_blank" rel="noopener noreferrer">
                    {LOJA.instagram}
                  </a>
                </dd>
              </div>
              <div>
                <dt>
                  <Icone nome="link" /> Linktree
                </dt>
                <dd>
                  <a href={LOJA.linktreeUrl} target="_blank" rel="noopener noreferrer">
                    {LOJA.linktree}
                  </a>
                </dd>
              </div>
              <div>
                <dt>
                  <Icone nome="email" /> E-mail
                </dt>
                <dd>
                  <Ph />
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* ── Chamada final ── */}
        <section className="fim">
          <Borda topo />
          <div className="wrap fim__in">
            <div className="fim__arco" aria-hidden="true">
              <Icone nome="lua" />
            </div>
            <h2>Quer marcar a sua Leitura de Cartas?</h2>
            <p>Escolha o dia e o horário e confirme pelo WhatsApp.</p>
            <Link to="/agendar" className="cm-btn cm-btn--chama">
              <Icone nome="calendario" /> Escolher um horário
            </Link>
          </div>
        </section>
      </main>
      <Rodape />
      <WhatsFlutuante />
    </>
  );
}
