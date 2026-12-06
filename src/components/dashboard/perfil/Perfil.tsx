import { useEffect, type ReactNode } from 'react';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import './Perfil.css';

/** Esqueleto de perfil compartilhado por Membro e Cliente. */

export function iniciaisNome(nome: string | null | undefined): string {
  const partes = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] ?? '' : '')).toUpperCase();
}

export type PerfilTag = { texto: string; tom?: 'ok' | 'aviso' | 'erro' | 'ouro' | 'neutro' };

export type PerfilAcao = {
  rotulo: string;
  icone: ReactNode;
  onClick: () => void;
  disabled?: boolean;
};

export function PerfilCabecalho({
  tipo,
  nome,
  linha,
  tags,
  acoes,
  destaque,
  onVoltar,
  menu,
  avatarTom = 'ouro',
}: {
  tipo: string;
  nome: string;
  linha?: ReactNode;
  tags?: PerfilTag[];
  acoes?: PerfilAcao[];
  /** Faixa de destaque (ex.: próximo agendamento) */
  destaque?: ReactNode;
  onVoltar: () => void;
  /** Ações menos frequentes (PDF, inativar…) */
  menu?: ReactNode;
  avatarTom?: 'ouro' | 'marca';
}) {
  return (
    <header className="dash-pf">
      <div className="dash-pf__faixa">
        <button type="button" className="dash-pf__voltar" onClick={onVoltar}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Voltar à lista
        </button>
        <span className="dash-pf__tipo">{tipo}</span>
      </div>
      <div className="dash-pf__cartao">
        <div className="dash-pf__id">
          <span className={`dash-pf__avatar dash-pf__avatar--${avatarTom}`} aria-hidden>
            {iniciaisNome(nome)}
          </span>
          <div className="dash-pf__nome">
            <h1>{nome || 'Sem nome'}</h1>
            {linha && <p>{linha}</p>}
          </div>
          {menu && <div className="dash-pf__menu">{menu}</div>}
        </div>
        {tags && tags.length > 0 && (
          <ul className="dash-pf__tags" aria-label="Situação">
            {tags.map((t) => (
              <li key={t.texto} className={`dash-pf__tag dash-pf__tag--${t.tom ?? 'neutro'}`}>
                {t.texto}
              </li>
            ))}
          </ul>
        )}
        {destaque}
        {acoes && acoes.length > 0 && (
          <div className="dash-pf__acoes">
            {acoes.map((a) => (
              <button key={a.rotulo} type="button" className="dash-pf__acao" onClick={a.onClick} disabled={a.disabled}>
                <span aria-hidden>{a.icone}</span>
                {a.rotulo}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

export function PerfilAbas<T extends string>({
  abas,
  ativa,
  onChange,
}: {
  abas: Array<{ id: T; rotulo: string }>;
  ativa: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="dash-pf-abas" role="tablist" aria-label="Seções do perfil">
      {abas.map((a) => (
        <button
          key={a.id}
          type="button"
          role="tab"
          aria-selected={ativa === a.id}
          className={ativa === a.id ? 'is-on' : ''}
          onClick={() => onChange(a.id)}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  );
}

export function PerfilCartao({
  titulo,
  acao,
  children,
  vazio,
}: {
  titulo: string;
  acao?: { rotulo: string; onClick: () => void };
  children?: ReactNode;
  /** Quando não há conteúdo: vira um botão tracejado de adicionar */
  vazio?: { rotulo: string; onClick?: () => void };
}) {
  if (vazio) {
    return vazio.onClick ? (
      <button type="button" className="dash-pf-card dash-pf-card--vazio" onClick={vazio.onClick}>
        + {vazio.rotulo}
      </button>
    ) : (
      <div className="dash-pf-card dash-pf-card--vazio is-static">{vazio.rotulo}</div>
    );
  }
  return (
    <section className="dash-pf-card">
      <header className="dash-pf-card__head">
        <h2>{titulo}</h2>
        {acao && (
          <button type="button" onClick={acao.onClick}>
            {acao.rotulo}
          </button>
        )}
      </header>
      <div className="dash-pf-card__corpo">{children}</div>
    </section>
  );
}

export function PerfilDados({ itens }: { itens: Array<{ rotulo: string; valor: ReactNode }> }) {
  return (
    <dl className="dash-pf-dados">
      {itens.map((i) => (
        <div key={i.rotulo}>
          <dt>{i.rotulo}</dt>
          <dd>{i.valor ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export type LinhaTempoItem = {
  id: string;
  data: string;
  titulo: string;
  detalhe?: string | null;
  tom?: 'marca' | 'ok' | 'aviso' | 'azul' | 'ouro';
  futuro?: boolean;
};

export function PerfilLinhaTempo({ itens, vazio }: { itens: LinhaTempoItem[]; vazio: string }) {
  if (!itens.length) return <p className="dash-pf-vazio">{vazio}</p>;
  return (
    <ol className="dash-pf-tl">
      {itens.map((i) => (
        <li key={i.id} className={`dash-pf-tl__i dash-pf-tl__i--${i.tom ?? 'marca'}${i.futuro ? ' is-futuro' : ''}`}>
          <span className="dash-pf-tl__dot" aria-hidden />
          <div>
            <strong>{i.titulo}</strong>
            <span>
              {i.data}
              {i.detalhe ? ` · ${i.detalhe}` : ''}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Folha para editar só uma seção do perfil. */
export function PerfilFolhaEdicao({
  titulo,
  salvando,
  erro,
  onCancelar,
  onSalvar,
  children,
}: {
  titulo: string;
  salvando: boolean;
  erro?: string | null;
  onCancelar: () => void;
  onSalvar: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !salvando) onCancelar();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancelar, salvando]);

  return (
    <div className="dash-modal-overlay dash-modal-overlay--event-sheet" onClick={onModalOverlayClick(() => !salvando && onCancelar())}>
      <div className="dash-modal dash-event-sheet dash-pf-folha" role="dialog" aria-modal="true" aria-label={titulo}>
        <form
          className="dash-event-sheet__form"
          onSubmit={(e) => {
            e.preventDefault();
            onSalvar();
          }}
        >
          <header className="dash-event-sheet__bar">
            <button type="button" className="dash-event-sheet__bar-btn" onClick={onCancelar} disabled={salvando}>
              Cancelar
            </button>
            <h2 className="dash-event-sheet__bar-title">{titulo}</h2>
            <button type="submit" className="dash-event-sheet__bar-btn dash-event-sheet__bar-btn--primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
          </header>
          <div className="dash-pf-folha__corpo">
            {erro && (
              <p className="dash-error" role="alert">
                {erro}
              </p>
            )}
            {children}
          </div>
        </form>
      </div>
    </div>
  );
}

export const IconeWhatsApp = (
  <svg viewBox="0 0 24 24">
    <path d="M21 12a9 9 0 0 1-13.3 7.9L3 21l1.1-4.7A9 9 0 1 1 21 12Z" />
  </svg>
);
export const IconeEditar = (
  <svg viewBox="0 0 24 24">
    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);
export const IconePdf = (
  <svg viewBox="0 0 24 24">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6" />
  </svg>
);
export const IconeAtender = (
  <svg viewBox="0 0 24 24">
    <path d="m6 3 14 9-14 9V3Z" />
  </svg>
);
export const IconeAgenda = (
  <svg viewBox="0 0 24 24">
    <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
  </svg>
);
export const IconeVenda = (
  <svg viewBox="0 0 24 24">
    <path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2ZM9 7h6M9 11h6M9 15h4" />
  </svg>
);
