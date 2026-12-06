import { useMemo } from 'react';
import type { CalendarioItem } from '../eventos/EventosCalendar';
import { normalizeHex } from '../../../services/agendaCategorias';

/* ------------------------------------------------------------------ */
/* Utilidades de data (sempre no fuso local)                           */
/* ------------------------------------------------------------------ */

export function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIso(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

export function startOfWeek(d: Date): Date {
  return addDays(d, -d.getDay());
}

const WEEKDAY_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** "Hoje", "Amanhã", "Ontem" ou "Quarta, 25 de novembro". */
export function rotuloDia(iso: string, hojeIso: string): string {
  const d = parseIso(iso);
  const diff = Math.round((d.getTime() - parseIso(hojeIso).getTime()) / 86_400_000);
  const completo = `${WEEKDAY_LONG[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
  if (diff === 0) return `Hoje · ${completo}`;
  if (diff === 1) return `Amanhã · ${completo}`;
  if (diff === -1) return `Ontem · ${completo}`;
  return completo;
}

export function rotuloMes(d: Date): string {
  const m = MESES[d.getMonth()];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} de ${d.getFullYear()}`;
}

export function rotuloSemana(inicio: Date): string {
  const fim = addDays(inicio, 6);
  if (inicio.getMonth() === fim.getMonth()) {
    return `${inicio.getDate()} a ${fim.getDate()} de ${MESES[fim.getMonth()]}`;
  }
  return `${inicio.getDate()} de ${MESES[inicio.getMonth()].slice(0, 3)} a ${fim.getDate()} de ${MESES[fim.getMonth()].slice(0, 3)}`;
}

/* ------------------------------------------------------------------ */
/* Item da agenda: dados extras para as visões                         */
/* ------------------------------------------------------------------ */

export type AgendaItemVisao = CalendarioItem & {
  /** 'atendimento' | 'compromisso' | 'evento' — o que a pessoa enxerga */
  categoria: 'atendimento' | 'compromisso' | 'evento';
  /** minutos desde 00:00 (null = sem horário) */
  inicioMin: number | null;
  duracaoMin: number;
  /** linha de apoio: cliente, responsável… */
  apoio?: string | null;
};

function horaParaMin(h?: string | null): number | null {
  if (!h) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(h);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutosItem(it: CalendarioItem): number | null {
  return horaParaMin(it.hora);
}

function corDoItem(it: AgendaItemVisao): string {
  if (it.categoria === 'evento') return 'var(--ile-primary, #530526)';
  return normalizeHex(it.cor ?? '') || (it.categoria === 'atendimento' ? '#2e5a44' : '#2d4a80');
}

function rotuloDuracao(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const r = min % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}

/** Itens que tocam o dia (considera compromissos de vários dias). */
export function itensDoDia(items: AgendaItemVisao[], iso: string): AgendaItemVisao[] {
  return items
    .filter((it) => {
      const fim = it.dataFim && it.dataFim > it.data ? it.dataFim : it.data;
      return iso >= it.data && iso <= fim;
    })
    .sort((a, b) => (a.inicioMin ?? -1) - (b.inicioMin ?? -1));
}

/* ------------------------------------------------------------------ */
/* Linha de item (lista e mês compacto)                                */
/* ------------------------------------------------------------------ */

function ItemLinha({
  it,
  hojeIso,
  onClick,
}: {
  it: AgendaItemVisao;
  hojeIso: string;
  onClick: (it: AgendaItemVisao) => void;
}) {
  const passado = (it.dataFim || it.data) < hojeIso;
  const rotuloTipo =
    it.categoria === 'evento' ? 'Evento no site' : it.tipo || (it.categoria === 'atendimento' ? 'Atendimento' : 'Compromisso');
  return (
    <button
      type="button"
      className={`dash-ag-item${passado ? ' is-past' : ''}`}
      style={{ ['--ag-cor' as string]: corDoItem(it) }}
      onClick={() => onClick(it)}
    >
      <span className="dash-ag-item__hora">
        {it.hora ? it.hora.slice(0, 5) : 'Dia todo'}
        {it.hora && it.categoria !== 'evento' && <small>{rotuloDuracao(it.duracaoMin)}</small>}
      </span>
      <span className="dash-ag-item__txt">
        <span className="dash-ag-item__nome">{it.nome || 'Sem título'}</span>
        <span className="dash-ag-item__meta">
          {rotuloTipo}
          {it.apoio ? ` · ${it.apoio}` : ''}
        </span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Lista                                                               */
/* ------------------------------------------------------------------ */

export function AgendaLista({
  items,
  dias,
  hojeIso,
  onItemClick,
  onNovoNoDia,
  vazio,
}: {
  items: AgendaItemVisao[];
  /** dias (ISO) a exibir, em ordem */
  dias: string[];
  hojeIso: string;
  onItemClick: (it: AgendaItemVisao) => void;
  onNovoNoDia?: (iso: string) => void;
  vazio: string;
}) {
  const grupos = useMemo(
    () => dias.map((iso) => ({ iso, itens: itensDoDia(items, iso) })).filter((g) => g.itens.length || g.iso === hojeIso),
    [dias, items, hojeIso],
  );
  if (!grupos.some((g) => g.itens.length)) {
    return (
      <div className="dash-ag-vazio">
        <p>{vazio}</p>
      </div>
    );
  }
  return (
    <div className="dash-ag-lista">
      {grupos.map((g) => (
        <section key={g.iso} className={`dash-ag-dia${g.iso === hojeIso ? ' is-hoje' : ''}`} aria-label={rotuloDia(g.iso, hojeIso)}>
          <header className="dash-ag-dia__head">
            <h3>{rotuloDia(g.iso, hojeIso)}</h3>
            <span>
              {g.itens.length ? `${g.itens.length} ${g.itens.length === 1 ? 'item' : 'itens'}` : 'Livre'}
              {onNovoNoDia && (
                <button type="button" className="dash-ag-dia__add" onClick={() => onNovoNoDia(g.iso)} aria-label={`Novo em ${rotuloDia(g.iso, hojeIso)}`}>
                  +
                </button>
              )}
            </span>
          </header>
          <div className="dash-ag-dia__itens">
            {g.itens.map((it) => (
              <ItemLinha key={`${it.kind}-${it.id}`} it={it} hojeIso={hojeIso} onClick={onItemClick} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Semana (grade de horários)                                          */
/* ------------------------------------------------------------------ */

const PX_POR_MIN = 0.9;

type Bloco = { it: AgendaItemVisao; top: number; height: number; lane: number; lanes: number };

function distribuirFaixas(itens: AgendaItemVisao[], inicioGrade: number): Bloco[] {
  const comHora = itens.filter((i) => i.inicioMin != null);
  const blocos: Bloco[] = [];
  let grupo: Bloco[] = [];
  let grupoFim = -1;
  const fecharGrupo = () => {
    const lanes = Math.max(1, ...grupo.map((b) => b.lane + 1));
    grupo.forEach((b) => (b.lanes = lanes));
    blocos.push(...grupo);
    grupo = [];
  };
  comHora
    .sort((a, b) => a.inicioMin! - b.inicioMin!)
    .forEach((it) => {
      const ini = it.inicioMin!;
      const fim = ini + Math.max(30, it.duracaoMin);
      if (ini >= grupoFim && grupo.length) fecharGrupo();
      const ocupadas = grupo.filter((b) => b.it.inicioMin! + Math.max(30, b.it.duracaoMin) > ini).map((b) => b.lane);
      let lane = 0;
      while (ocupadas.includes(lane)) lane += 1;
      grupo.push({
        it,
        top: (ini - inicioGrade) * PX_POR_MIN,
        height: Math.max(30, it.duracaoMin) * PX_POR_MIN - 2,
        lane,
        lanes: 1,
      });
      grupoFim = Math.max(grupoFim, fim);
    });
  if (grupo.length) fecharGrupo();
  return blocos;
}

export function AgendaSemana({
  items,
  inicioSemana,
  hojeIso,
  onItemClick,
  onNovoNoDia,
}: {
  items: AgendaItemVisao[];
  inicioSemana: Date;
  hojeIso: string;
  onItemClick: (it: AgendaItemVisao) => void;
  onNovoNoDia?: (iso: string, hora?: string) => void;
}) {
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => isoLocal(addDays(inicioSemana, i))), [inicioSemana]);
  const porDia = useMemo(() => dias.map((iso) => itensDoDia(items, iso)), [dias, items]);

  const { iniH, fimH } = useMemo(() => {
    let ini = 8;
    let fim = 20;
    porDia.flat().forEach((it) => {
      if (it.inicioMin == null) return;
      ini = Math.min(ini, Math.floor(it.inicioMin / 60));
      fim = Math.max(fim, Math.ceil((it.inicioMin + it.duracaoMin) / 60));
    });
    return { iniH: Math.max(0, ini), fimH: Math.min(24, fim) };
  }, [porDia]);

  const horas = Array.from({ length: fimH - iniH }, (_, i) => iniH + i);
  const altura = (fimH - iniH) * 60 * PX_POR_MIN;

  return (
    <div className="dash-ag-semana" role="grid" aria-label="Semana">
      <div className="dash-ag-semana__scroll">
      <div className="dash-ag-semana__head" role="row">
        <span aria-hidden />
        {dias.map((iso, i) => {
          const d = parseIso(iso);
          const diaTodo = porDia[i].filter((it) => it.inicioMin == null);
          return (
            <div key={iso} className={`dash-ag-semana__dia${iso === hojeIso ? ' is-hoje' : ''}`} role="columnheader">
              <span className="dash-ag-semana__wd">{WEEKDAY_SHORT[d.getDay()]}</span>
              <span className="dash-ag-semana__num">{d.getDate()}</span>
              {diaTodo.map((it) => (
                <button
                  key={`${it.kind}-${it.id}`}
                  type="button"
                  className="dash-ag-semana__todo"
                  style={{ ['--ag-cor' as string]: corDoItem(it) }}
                  onClick={() => onItemClick(it)}
                >
                  {it.nome}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="dash-ag-semana__body" style={{ height: altura }}>
        <div className="dash-ag-semana__horas" aria-hidden>
          {horas.map((h) => (
            <span key={h} style={{ height: 60 * PX_POR_MIN }}>
              {String(h).padStart(2, '0')}h
            </span>
          ))}
        </div>
        {dias.map((iso, i) => (
          <div
            key={iso}
            className={`dash-ag-semana__col${iso === hojeIso ? ' is-hoje' : ''}${iso < hojeIso ? ' is-past' : ''}`}
            style={{ backgroundSize: `100% ${60 * PX_POR_MIN}px` }}
            onClick={(e) => {
              if (!onNovoNoDia || e.target !== e.currentTarget) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const min = iniH * 60 + (e.clientY - rect.top) / PX_POR_MIN;
              const h = Math.max(0, Math.min(23, Math.floor(min / 60)));
              const m = min % 60 >= 30 ? '30' : '00';
              onNovoNoDia(iso, `${String(h).padStart(2, '0')}:${m}`);
            }}
          >
            {distribuirFaixas(porDia[i], iniH * 60).map((b) => (
              <button
                key={`${b.it.kind}-${b.it.id}`}
                type="button"
                className={`dash-ag-bloco${(b.it.dataFim || b.it.data) < hojeIso ? ' is-past' : ''}`}
                style={{
                  top: b.top,
                  height: b.height,
                  left: `calc(${(100 / b.lanes) * b.lane}% + 2px)`,
                  width: `calc(${100 / b.lanes}% - 4px)`,
                  ['--ag-cor' as string]: corDoItem(b.it),
                }}
                onClick={() => onItemClick(b.it)}
                title={`${b.it.hora ?? ''} ${b.it.nome}`}
              >
                <strong>{b.it.nome || 'Sem título'}</strong>
                <span>
                  {b.it.hora?.slice(0, 5)}
                  {b.it.apoio ? ` · ${b.it.apoio}` : ''}
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mês compacto (celular): pontinhos + lista do dia escolhido          */
/* ------------------------------------------------------------------ */

export function AgendaMesCompacto({
  items,
  mes,
  diaSelecionado,
  hojeIso,
  onSelecionarDia,
}: {
  items: AgendaItemVisao[];
  mes: Date;
  diaSelecionado: string;
  hojeIso: string;
  onSelecionarDia: (iso: string) => void;
}) {
  const celulas = useMemo(() => {
    const primeiro = new Date(mes.getFullYear(), mes.getMonth(), 1);
    const inicio = startOfWeek(primeiro);
    const ultimo = new Date(mes.getFullYear(), mes.getMonth() + 1, 0);
    const total = Math.ceil((ultimo.getDate() + primeiro.getDay()) / 7) * 7;
    return Array.from({ length: total }, (_, i) => addDays(inicio, i));
  }, [mes]);

  return (
    <div className="dash-ag-mesc" role="grid" aria-label={rotuloMes(mes)}>
      {WEEKDAY_SHORT.map((w) => (
        <span key={w} className="dash-ag-mesc__wd" role="columnheader">
          {w.charAt(0)}
        </span>
      ))}
      {celulas.map((d) => {
        const iso = isoLocal(d);
        const doDia = itensDoDia(items, iso);
        const fora = d.getMonth() !== mes.getMonth();
        return (
          <button
            key={iso}
            type="button"
            role="gridcell"
            aria-selected={iso === diaSelecionado}
            aria-label={`${rotuloDia(iso, hojeIso)}: ${doDia.length ? `${doDia.length} itens` : 'livre'}`}
            className={`dash-ag-mesc__d${fora ? ' is-fora' : ''}${iso === hojeIso ? ' is-hoje' : ''}${iso === diaSelecionado ? ' is-sel' : ''}`}
            onClick={() => onSelecionarDia(iso)}
          >
            <span className="dash-ag-mesc__n">{d.getDate()}</span>
            <span className="dash-ag-mesc__dots" aria-hidden>
              {doDia.slice(0, 3).map((it) => (
                <i key={`${it.kind}-${it.id}`} style={{ background: corDoItem(it) }} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
