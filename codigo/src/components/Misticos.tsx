import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from './Icones';
import { ARCANOS, SIGNOS, type Arcano, type Signo } from '../lib/misticos';
import { LOJA, linkWhatsLoja } from '../lib/loja';
import { rolarPara } from '../lib/rolagem';

const calmo = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────────── Roda da entrada: fases da lua e os quatro elementos ───────────── */

/** Parte iluminada da lua. p: 0 = nova, 0,25 = quarto crescente, 0,5 = cheia, 0,75 = minguante. */
function luaPath(cx: number, cy: number, r: number, p: number) {
  const rx = Math.abs(Math.cos(2 * Math.PI * p)) * r;
  const top = `${cx} ${cy - r}`;
  const bot = `${cx} ${cy + r}`;
  if (p <= 0.5) {
    // lado direito iluminado
    const s = p < 0.25 ? 1 : 0;
    return `M${top}A${r} ${r} 0 0 1 ${bot}A${rx} ${r} 0 0 ${s} ${top}Z`;
  }
  const s = p < 0.75 ? 1 : 0;
  return `M${top}A${r} ${r} 0 0 0 ${bot}A${rx} ${r} 0 0 ${s} ${top}Z`;
}

/** Triângulos alquímicos: fogo, ar, água, terra. */
function Elemento({ tipo, x, y }: { tipo: number; x: number; y: number }) {
  const s = 11;
  const cima = tipo < 2; // fogo e ar apontam para cima
  const d = cima
    ? `M${x} ${y - s}L${x + s} ${y + s * 0.75}H${x - s}Z`
    : `M${x} ${y + s}L${x + s} ${y - s * 0.75}H${x - s}Z`;
  const barra = tipo % 2 === 1; // ar e terra têm o traço
  return (
    <g className="roda__elem">
      <path d={d} />
      {barra ? <path d={`M${x - s * 0.72} ${y + (cima ? 3 : -3)}H${x + s * 0.72}`} /> : null}
    </g>
  );
}

export function Roda() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (calmo()) return;
    let pedido = 0;
    const girar = () => {
      pedido = 0;
      if (ref.current) ref.current.style.transform = `rotate(${window.scrollY * 0.06}deg)`;
    };
    const ao = () => {
      if (!pedido) pedido = requestAnimationFrame(girar);
    };
    window.addEventListener('scroll', ao, { passive: true });
    return () => {
      window.removeEventListener('scroll', ao);
      cancelAnimationFrame(pedido);
    };
  }, []);

  const C = 300;
  const marcas = Array.from({ length: 72 }, (_, i) => {
    const a = (i * 5 * Math.PI) / 180;
    const longa = i % 9 === 0;
    const r1 = 292;
    const r2 = longa ? 276 : 284;
    return (
      <line
        key={i}
        x1={C + r1 * Math.cos(a)}
        y1={C + r1 * Math.sin(a)}
        x2={C + r2 * Math.cos(a)}
        y2={C + r2 * Math.sin(a)}
        className={longa ? 'roda__marca roda__marca--longa' : 'roda__marca'}
      />
    );
  });
  const luas = Array.from({ length: 8 }, (_, i) => {
    const a = ((i * 45 - 90) * Math.PI) / 180;
    const x = C + 252 * Math.cos(a);
    const y = C + 252 * Math.sin(a);
    const p = i / 8;
    return (
      <g key={i} className="roda__lua">
        <circle cx={x} cy={y} r={10} />
        {p > 0 ? <path d={luaPath(x, y, 10, p)} /> : null}
      </g>
    );
  });
  const elementos = Array.from({ length: 4 }, (_, i) => {
    const a = ((i * 90 - 90 + 22.5) * Math.PI) / 180;
    return <Elemento key={i} tipo={i} x={C + 252 * Math.cos(a)} y={C + 252 * Math.sin(a)} />;
  });

  return (
    <svg ref={ref} className="roda" viewBox="0 0 600 600" aria-hidden="true" focusable="false">
      <circle cx={C} cy={C} r={292} className="roda__anel" />
      <circle cx={C} cy={C} r={226} className="roda__anel roda__anel--fino" />
      {marcas}
      {luas}
      {elementos}
    </svg>
  );
}

/* ───────────── Desenho de um cristal (ponta lapidada) ───────────── */

export function Gema({ cor }: { cor: string }) {
  return (
    <svg className="gema" viewBox="0 0 120 160" aria-hidden="true" focusable="false" style={{ color: cor }}>
      <g fill="currentColor">
        <path d="M60 6 L94 46 L60 58 Z" opacity="0.95" />
        <path d="M60 6 L26 46 L60 58 Z" opacity="0.75" />
        <path d="M26 46 L60 58 L60 152 L30 138 Z" opacity="0.85" />
        <path d="M94 46 L60 58 L60 152 L90 138 Z" />
      </g>
      <g fill="#fff">
        <path d="M60 6 L26 46 L60 58 Z" opacity="0.28" />
        <path d="M36 54 L52 60 L52 132 L38 126 Z" opacity="0.22" />
        <path d="M60 58 L94 46 L60 6 Z" opacity="0.06" />
      </g>
      <path d="M60 6 L94 46 L90 138 L60 152 L30 138 L26 46 Z M26 46 L60 58 L94 46 M60 58 V152" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/* ───────────── Qual cristal é o seu? ───────────── */

export function CristalDoSigno() {
  const [sel, setSel] = useState<Signo | null>(null);
  const cartao = useRef<HTMLDivElement>(null);

  const escolher = (s: Signo) => {
    setSel(s);
    // no celular o resultado fica embaixo da lista
    if (window.innerWidth < 960) window.setTimeout(() => rolarPara(cartao.current), 40);
  };

  return (
    <div className="wrap cristal">
      <div className="cristal__esq">
        <h2>Qual cristal combina com você?</h2>
        <p className="cristal__lead">Escolha o seu signo e veja o cristal ligado a ele.</p>
        <div className="signos" role="radiogroup" aria-label="Signos">
          {SIGNOS.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={sel?.id === s.id}
              className={`signo${sel?.id === s.id ? ' sel' : ''}`}
              onClick={() => escolher(s)}
            >
              <span className="signo__sim" aria-hidden="true">
                {s.simbolo}
                {'︎'}
              </span>
              <strong>{s.nome}</strong>
              <small>{s.datas}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="cristal__res" ref={cartao} aria-live="polite">
        <div className={`resultado${sel ? ' resultado--on' : ''}`} key={sel?.id ?? 'vazio'}>
          <div className="resultado__arco" style={sel ? ({ '--brilho': sel.cor } as React.CSSProperties) : undefined}>
            {sel ? <Gema cor={sel.cor} /> : <span className="resultado__q" aria-hidden="true">?</span>}
          </div>
          {sel ? (
            <>
              <p className="resultado__signo">
                {sel.nome} · {sel.datas}
              </p>
              <h3>{sel.cristal}</h3>
              <p className="resultado__frase">{sel.frase}</p>
              <a
                className="cm-btn cm-btn--ametista"
                href={linkWhatsLoja(
                  `Olá, ${LOJA.nome}! Sou de ${sel.nome} e vi no site que o meu cristal é ${sel.cristal.toLowerCase()}. Vocês têm?`,
                )}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icone nome="whatsapp" /> Perguntar se tem na loja
              </a>
            </>
          ) : (
            <>
              <h3>O seu cristal aparece aqui</h3>
              <p className="resultado__frase">Toque no seu signo para descobrir.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────── Tire uma carta (leque dos atendimentos) ───────────── */

export function TireUmaCarta() {
  const [carta, setCarta] = useState<Arcano | null>(null);
  const [virada, setVirada] = useState(false);
  const tempo = useRef(0);

  useEffect(() => () => window.clearTimeout(tempo.current), []);

  const sortear = () => {
    let nova: Arcano;
    do nova = ARCANOS[Math.floor(Math.random() * ARCANOS.length)];
    while (carta && nova.nome === carta.nome);
    if (virada && !calmo()) {
      // desvira, troca e vira de novo
      setVirada(false);
      tempo.current = window.setTimeout(() => {
        setCarta(nova);
        setVirada(true);
      }, 420);
    } else {
      setCarta(nova);
      setVirada(true);
    }
  };

  return (
    <div className="tirar">
      <div className="leque">
        {[0, 1, 2].map((i) =>
          i === 1 ? (
            <button
              key={i}
              type="button"
              className={`carta carta--1 carta--vira${virada ? ' virada' : ''}`}
              onClick={sortear}
              aria-label={virada && carta ? `Carta tirada: ${carta.nome}. Tirar outra carta` : 'Tirar uma carta'}
            >
              <span className="carta__face carta__verso">
                <span className="carta__moldura">
                  <Icone nome="lua" className="carta__sim" />
                  <span className="carta__pontos" />
                </span>
              </span>
              <span className="carta__face carta__frente">
                {carta ? (
                  <span className="carta__frente-in">
                    <span className="carta__num">{carta.numero}</span>
                    <span className="carta__estrela" aria-hidden="true">
                      <Icone nome="estrela" />
                    </span>
                    <span className="carta__nome">{carta.nome}</span>
                  </span>
                ) : null}
              </span>
            </button>
          ) : (
            <div key={i} className={`carta carta--${i}`} aria-hidden="true">
              <div className="carta__moldura">
                <Icone nome="estrela" className="carta__sim" />
                <span className="carta__pontos" />
              </div>
            </div>
          ),
        )}
      </div>

      <div className="tirar__txt" aria-live="polite">
        {virada && carta ? (
          <>
            <p className="tirar__frase">{carta.frase}</p>
            <div className="tirar__acoes">
              <Link to="/agendar" className="cm-btn cm-btn--chama cm-btn--sm">
                Agendar a leitura completa
              </Link>
              <button type="button" className="tirar__outra" onClick={sortear}>
                Tirar outra
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="tirar__frase tirar__frase--conv">Pense numa pergunta e toque na carta do meio.</p>
            <button type="button" className="cm-btn cm-btn--vidro cm-btn--sm" onClick={sortear}>
              <Icone nome="cartas" /> Tirar uma carta
            </button>
          </>
        )}
      </div>
    </div>
  );
}
