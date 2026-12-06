import { useMemo } from 'react';
import {
  isCobrancaPendente,
  valorSaldoCobranca,
  valorTotalCobranca,
  type CobrancaComMembro,
} from '../../../services/cobrancas';
import { formatDateBR } from '../../../utils/formatDate';
import { IconeLapis, IconeLixeira } from '../Icones';

type Props = {
  cobrancas: CobrancaComMembro[];
  onEdit: (c: CobrancaComMembro) => void;
  onDelete: (c: CobrancaComMembro) => void;
};

const formatBRL = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

export function CobrancasReadOnlySummary({ cobrancas, onEdit, onDelete }: Props) {
  const subtotalDevido = useMemo(
    () =>
      cobrancas.filter((c) => isCobrancaPendente(c)).reduce((a, c) => a + valorSaldoCobranca(c), 0),
    [cobrancas],
  );

  if (cobrancas.length === 0) {
    return (
      <section className="dash-form-section">
        <h2 className="dash-form-section__title">Cobranças</h2>
        <p className="dash-muted">Nenhuma cobrança associada. As cobranças são gerenciadas na tela Cobranças.</p>
      </section>
    );
  }

  return (
    <section className="dash-form-section">
      <h2 className="dash-form-section__title">Cobranças (resumo)</h2>
      <p className="dash-muted">Edite ou exclua por linha; para a lista completa use o menu Cobranças.</p>
      <ul className="dash-cob-resumo">
        {cobrancas.map((c) => {
          const pendente = isCobrancaPendente(c);
          const total = valorTotalCobranca(c);
          const saldo = valorSaldoCobranca(c);
          const parcial = saldo > 0.001 && saldo < total - 0.001;
          return (
            <li key={c.id} className="dash-cob-resumo__item">
              <div className="dash-cob-resumo__info">
                <strong className="dash-cob-resumo__desc">{c.descricao?.trim() || 'Cobrança'}</strong>
                <span className="dash-cob-resumo__meta">
                  Venc. {formatDateBR(c.vencimento ?? null)}
                  {parcial && <> · resta {formatBRL(saldo)}</>}
                </span>
              </div>
              <div className="dash-cob-resumo__lado">
                <span className="dash-cob-resumo__valor">{formatBRL(total)}</span>
                <span className={`dash-badge ${pendente ? 'dash-badge--devendo' : 'dash-badge--ok'}`}>
                  {pendente ? 'Devendo' : 'Em dia'}
                </span>
              </div>
              <div className="dash-cob-resumo__acoes">
                <button
                  type="button"
                  className="dash-icon-action dash-icon-action--edit"
                  aria-label="Editar cobrança"
                  title="Editar"
                  onClick={() => onEdit(c)}
                >
                  <IconeLapis />
                </button>
                <button
                  type="button"
                  className="dash-icon-action dash-icon-action--danger"
                  aria-label="Excluir cobrança"
                  title="Excluir"
                  onClick={() => onDelete(c)}
                >
                  <IconeLixeira />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="dash-cob-subtotal dash-cob-resumo-subtotal" role="status">
        <strong>Subtotal em aberto (devendo):</strong> {formatBRL(subtotalDevido)}
      </p>
    </section>
  );
}
