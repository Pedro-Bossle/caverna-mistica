import './EventCard.css';
import { googleCalendarUrl } from '../../utils/ics.ts';
import { BASE, origemPublica } from '../../lib/plataforma';

// 🔵 ÍCONE: Mapeamento de tipos para ícones — adicione novos tipos aqui
export const EVENT_TYPE_ICONS = {
  umbanda: BASE + '/icons/Umbanda.png',
  quimbanda: BASE + '/icons/Quimbanda.png',
  nacao: BASE + '/icons/Nação.png',
  // 🔵 ÍCONE: "outro" usa imagem enviada pelo usuário (base64 após crop)
  outro: null,
};

const EVENT_TYPE_ICONS_FALLBACK = {
  umbanda: BASE + '/icons/umbanda.svg',
  quimbanda: BASE + '/icons/quimbanda.svg',
  nacao: BASE + '/icons/nacao.svg',
  outro: null,
};

const EVENT_TYPE_LABELS = {
  umbanda: 'Umbanda',
  quimbanda: 'Quimbanda',
  nacao: 'Nação',
  outro: 'Evento',
};

function iconCandidatesByTipo(tipo) {
  if (tipo === 'outro') return [];
  if (tipo === 'umbanda') {
    return [BASE + '/icons/Umbanda.png', BASE + '/icons/umbanda.png', BASE + '/icons/umbanda.svg', BASE + '/icons/Umbanda.svg'];
  }
  if (tipo === 'quimbanda') {
    return [BASE + '/icons/Quimbanda.png', BASE + '/icons/quimbanda.png', BASE + '/icons/quimbanda.svg', BASE + '/icons/Quimbanda.svg'];
  }
  if (tipo === 'nacao') {
    return [BASE + '/icons/Nação.png', BASE + '/icons/nacao.png', BASE + '/icons/nacao.svg', BASE + '/icons/Nação.svg'];
  }
  return [BASE + '/icons/umbanda.svg'];
}

// 🔵 ÍCONE: Tamanho do ícone no card — mobile: 48px, desktop: 56px
export const ICON_SIZE = { mobile: 48, desktop: 56 };

export function resolverIconeEvento(evento) {
  if (evento?.tipo === 'outro' && evento?.icone_customizado) return evento.icone_customizado;
  return EVENT_TYPE_ICONS[evento?.tipo] || EVENT_TYPE_ICONS.umbanda;
}

function partesData(value) {
  if (!value) return null;
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return {
    dia: String(d.getDate()).padStart(2, '0'),
    mes: d.toLocaleDateString('pt-BR', { month: 'long' }),
    semana: d.toLocaleDateString('pt-BR', { weekday: 'long' }),
    ano: d.getFullYear(),
  };
}

function formatHora(value) {
  if (!value) return '—';
  const m = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, '0')}h${m[2] === '00' ? '' : m[2]}`;
  return String(value);
}

function textoLocal(value) {
  if (!value) return 'Endereço a definir';
  return String(value).trim();
}

// Link do pin da casa no Google Maps (mesmo usado em Contato e Rodapé).
const MAPS_URL_CASA = 'https://maps.app.goo.gl/xqmvGBdkY1wMJAtg7';

function enderecoEhDaCasa(endereco) {
  const t = String(endereco).toLowerCase();
  return t.includes('pelotas') && t.includes('pio x');
}

function mapsUrl(endereco) {
  const q = textoLocal(endereco);
  if (!q || q === 'Endereço a definir') return null;
  if (enderecoEhDaCasa(q)) return MAPS_URL_CASA;
  // CEP sem hífen (95034385) confunde a busca; formata e indica o país.
  const consulta = q.replace(/\b(\d{5})(\d{3})\b/, '$1-$2');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${consulta}, Brasil`)}`;
}

export default function EventCard({ evento, slug = '' }) {
  const iconeSrc = resolverIconeEvento(evento);
  const fallbackIcon = EVENT_TYPE_ICONS_FALLBACK[evento?.tipo] || EVENT_TYPE_ICONS_FALLBACK.umbanda;
  const iconCandidates = iconCandidatesByTipo(evento?.tipo);
  const dataIso = evento.data ? String(evento.data).slice(0, 10) : undefined;
  const endereco = textoLocal(evento.local);
  const mapsHref = mapsUrl(evento.local);
  const partes = partesData(evento.data);
  const tipoLabel = EVENT_TYPE_LABELS[evento?.tipo] || EVENT_TYPE_LABELS.umbanda;

  // Início no horário local da casa (data + hora do evento); duração padrão de 3 h.
  const inicio = (() => {
    if (!dataIso) return null;
    const [h, m] = String(evento.hora || '19:00').slice(0, 5).split(':').map(Number);
    const [y, mo, d] = dataIso.split('-').map(Number);
    const dt = new Date(y, mo - 1, d, h || 0, m || 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  })();
  const agendaHref = inicio
    ? googleCalendarUrl({
        titulo: evento.nome,
        inicio,
        fim: new Date(inicio.getTime() + 3 * 60 * 60 * 1000),
        descricao: evento.descricao || '',
        local: endereco,
      })
    : null;
  const textoCompartilhar = [
    evento.nome,
    partes ? `${partes.dia} de ${String(partes.mes).toLowerCase()}, ${formatHora(evento.hora)}` : null,
    endereco,
    typeof window !== 'undefined' ? `${origemPublica()}/${slug}/eventos` : null,
  ]
    .filter(Boolean)
    .join('\n');
  const compartilharHref = `https://wa.me/?text=${encodeURIComponent(textoCompartilhar)}`;

  return (
    <article className="event-card-compact">
      <header className="event-card-compact__topo">
        <time
          className="event-card-compact__data"
          {...(dataIso ? { dateTime: dataIso } : {})}
        >
          {partes ? (
            <>
              <b className="event-card-compact__dia">{partes.dia}</b>
              <span className="event-card-compact__mes">
                <span>{partes.mes}</span>
                <small>{partes.semana} · {partes.ano}</small>
              </span>
            </>
          ) : (
            <span className="event-card-compact__mes">Data a definir</span>
          )}
        </time>
        <div className="event-card-compact__icon-wrap" title={tipoLabel}>
          <img
            src={iconeSrc}
            alt={tipoLabel}
            className="event-card-compact__icon"
            onError={(e) => {
              if (evento?.tipo === 'outro') return;
              const idx = Number(e.currentTarget.dataset.iconIdx ?? 0);
              const nextIdx = idx + 1;
              if (nextIdx < iconCandidates.length) {
                e.currentTarget.dataset.iconIdx = String(nextIdx);
                e.currentTarget.src = iconCandidates[nextIdx];
                return;
              }
              e.currentTarget.src = fallbackIcon;
            }}
            data-icon-idx="0"
          />
        </div>
      </header>

      <div className="event-card-compact__corpo">
        <span className="event-card-compact__tipo">{tipoLabel}</span>
        <h3 className="event-card-compact__title">{evento.nome}</h3>
        <p className="event-card-compact__description">{evento.descricao || 'Evento da nossa casa.'}</p>
      </div>

      <footer className="event-card-compact__footer">
        <p className="event-card-compact__linha">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          <span>{formatHora(evento.hora)}</span>
        </p>
        <p className="event-card-compact__linha">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          <span>{endereco}</span>
        </p>
        <div className="event-card-compact__acoes">
          {mapsHref ? (
            <a className="event-card-compact__rota" href={mapsHref} target="_blank" rel="noopener noreferrer">
              Como chegar
            </a>
          ) : null}
          {agendaHref ? (
            <a className="event-card-compact__rota" href={agendaHref} target="_blank" rel="noopener noreferrer">
              Salvar na agenda
            </a>
          ) : null}
          <a className="event-card-compact__rota" href={compartilharHref} target="_blank" rel="noopener noreferrer">
            Compartilhar
          </a>
        </div>
      </footer>
    </article>
  );
}
