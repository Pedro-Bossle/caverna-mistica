import { Link } from 'react-router-dom';
import { Icone } from '../components/Icones';
import { EMBLEMA, LOGO, Rodape, Topo, WhatsFlutuante, useIrPara } from '../components/Layout';
import { A_CONFIRMAR, LOJA, VITRINE, linkWhatsLoja } from '../lib/loja';
import { duracaoTexto, servicos } from '../lib/dados';

const Ph = ({ children = A_CONFIRMAR }: { children?: string }) => <span className="ph">{children}</span>;

export default function Loja() {
  const ir = useIrPara();
  const lista = servicos(true);

  return (
    <>
      <Topo />
      <main>
        {/* ── Topo ── */}
        <section className="hero">
          <div className="wrap hero__in">
            <div className="hero__txt">
              <p className="kicker">Loja mística e esotérica · Caxias do Sul</p>
              <h1>
                Cristais, rituais e <em>aromaterapia</em>.
              </h1>
              <p className="hero__lead">
                Produtos para equilíbrio e proteção energética no São Pelegrino, com envio para todo o Brasil. E Leitura
                de Cartas com hora marcada.
              </p>
              <div className="hero__acoes">
                <Link to="/agendar" className="btn btn--pri">
                  <Icone nome="calendario" /> Agendar um horário
                </Link>
                <button type="button" className="btn btn--sec" onClick={() => ir('vitrine')}>
                  Ver a loja
                </button>
              </div>
              <ul className="hero__fatos">
                <li>
                  <Icone nome="pin" /> {LOJA.bairro}, {LOJA.cidade}
                </li>
                <li>
                  <Icone nome="envio" /> Envio para todo o Brasil
                </li>
              </ul>
            </div>
            <div className="hero__arte" aria-hidden="true">
              <div className="hero__aura" />
              <img src={EMBLEMA} alt="" width="640" height="640" fetchPriority="high" />
            </div>
          </div>
        </section>

        {/* ── Vitrine ── */}
        <section className="sec" id="vitrine">
          <div className="wrap">
            <p className="kicker">A loja</p>
            <h2>O que você encontra na Caverna</h2>
            <p className="sec__lead">
              Peças para levar para casa ou receber pelo correio. Disponibilidade, modelos e valores pelo WhatsApp.
            </p>
            <ul className="vitrine">
              {VITRINE.map((v) => (
                <li key={v.id} className="item">
                  <span className={`item__ic item__ic--${v.id}`}>
                    <Icone nome={v.icone} />
                  </span>
                  <h3>{v.nome}</h3>
                  <p className="item__preco">
                    Valores <Ph />
                  </p>
                  <a
                    className="item__wa"
                    href={linkWhatsLoja(`Olá, ${LOJA.nome}! Vi no site e queria saber dos ${v.nome.toLowerCase()} disponíveis.`)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Perguntar <Icone nome="seta" />
                  </a>
                </li>
              ))}
            </ul>
            <p className="nota">
              <Icone nome="envio" /> Envio para todo o Brasil. Prazos e frete <Ph />.
            </p>
          </div>
        </section>

        {/* ── Atendimentos ── */}
        <section className="sec sec--fundo" id="atendimentos">
          <div className="wrap">
            <p className="kicker">Atendimentos</p>
            <h2>Leitura de Cartas e consultas com hora marcada</h2>
            <p className="sec__lead">
              Hoje os horários são combinados pelo WhatsApp ou pela DM. Aqui você escolhe o serviço, o dia e o horário e
              confirma direto no WhatsApp da loja.
            </p>
            <div className="servicos">
              {lista.map((s, i) => (
                <article key={s.id} className="servico">
                  <span className="servico__ic">
                    <Icone nome={i === 0 ? 'cartas' : 'consulta'} />
                  </span>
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
                  <Link to={`/agendar?servico=${s.id}`} className="btn btn--pri btn--bloco">
                    Agendar {s.nome}
                  </Link>
                </article>
              ))}
              <article className="servico servico--vazio">
                <span className="servico__ic">
                  <Icone nome="mais" />
                </span>
                <h3>Outros atendimentos</h3>
                <p>
                  Tipos de consulta, duração e valores <Ph />.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* ── Sobre ── */}
        <section className="sec" id="sobre">
          <div className="wrap sobre">
            <div className="sobre__logo">
              <img src={LOGO} alt={`Logo da ${LOJA.nome}`} width="253" height="253" loading="lazy" decoding="async" />
            </div>
            <div>
              <p className="kicker">Sobre</p>
              <h2>A {LOJA.nome}</h2>
              <p>
                Loja de artigos místicos e esotéricos na Av. Júlio de Castilhos, no São Pelegrino, em Caxias do Sul. Cristais,
                rituais e aromaterapia, com produtos para equilíbrio e proteção energética, e envio para todo o Brasil.
              </p>
              <p>
                Também atendemos com Leitura de Cartas e consultas, com hora marcada.
              </p>
              <p className="sobre__ph">
                História da loja e quem atende: <Ph />
              </p>
            </div>
          </div>
        </section>

        {/* ── Visite / contato ── */}
        <section className="sec sec--fundo" id="visite">
          <div className="wrap">
            <p className="kicker">Visite</p>
            <h2>São Pelegrino, Caxias do Sul</h2>
            <div className="visite">
              <div className="cartao">
                <h3>
                  <Icone nome="pin" /> Endereço
                </h3>
                <p>
                  {LOJA.endereco}
                  <br />
                  {LOJA.bairro} · {LOJA.cidade}
                  <br />
                  CEP {LOJA.cep}
                </p>
                <a className="btn btn--sec btn--sm" href={LOJA.mapaUrl} target="_blank" rel="noopener noreferrer">
                  Como chegar
                </a>
                <h3>
                  <Icone nome="relogio" /> Horários
                </h3>
                <p>
                  <Ph />
                </p>
              </div>
              <div className="cartao">
                <h3>
                  <Icone nome="whatsapp" /> Fale com a loja
                </h3>
                <dl className="contatos">
                  <div>
                    <dt>WhatsApp e telefone</dt>
                    <dd>
                      <a href={linkWhatsLoja(`Olá, ${LOJA.nome}!`)} target="_blank" rel="noopener noreferrer">
                        {LOJA.telefone}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>Instagram</dt>
                    <dd>
                      <a href={LOJA.instagramUrl} target="_blank" rel="noopener noreferrer">
                        {LOJA.instagram}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>Linktree</dt>
                    <dd>
                      <a href={LOJA.linktreeUrl} target="_blank" rel="noopener noreferrer">
                        {LOJA.linktree}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt>E-mail</dt>
                    <dd>
                      <Ph />
                    </dd>
                  </div>
                </dl>
                <a
                  className="btn btn--pri btn--sm"
                  href={linkWhatsLoja(`Olá, ${LOJA.nome}! Vim pelo site.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icone nome="whatsapp" /> Chamar no WhatsApp
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ── Chamada final ── */}
        <section className="chamada">
          <div className="wrap chamada__in">
            <Icone nome="lua" className="chamada__lua" />
            <h2>Quer marcar a sua Leitura de Cartas?</h2>
            <p>Escolha o dia e o horário e confirme pelo WhatsApp.</p>
            <Link to="/agendar" className="btn btn--claro">
              Agendar agora
            </Link>
          </div>
        </section>
      </main>
      <Rodape />
      <WhatsFlutuante />
    </>
  );
}
