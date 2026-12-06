import { useCallback, useEffect, useRef, useState } from 'react';
import { FORMAS_PAGAMENTO, FORMA_PAGAMENTO_PADRAO, type FormaPagamento } from '../../../lib/formasPagamento';
import { fetchContasAReceber, receberConta, type ContaAReceber } from '../../../services/atendimentos';
import { formatDateBR } from '../../../utils/formatDate';
import { formatMoneyBRL } from '../../../utils/money';
import { matchesSearch } from '../../../utils/searchFold';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import { PixCobrancaModal } from './PixCobrancaModal';

type Props = {
  busca?: string;
  /** Permissão para registrar recebimento. */
  podeReceber: boolean;
  onRecebido?: (msg: string) => void;
  onErro?: (msg: string) => void;
};

/** Cobranças de clientes: atendimentos com comanda aberta e visitas não pagas. */
export function AtendimentosAReceber({ busca = '', podeReceber, onRecebido, onErro }: Props) {
  const [contas, setContas] = useState<ContaAReceber[]>([]);
  const [loading, setLoading] = useState(true);
  const [pixDe, setPixDe] = useState<ContaAReceber | null>(null);
  const [receberDe, setReceberDe] = useState<ContaAReceber | null>(null);
  const [forma, setForma] = useState<FormaPagamento>(FORMA_PAGAMENTO_PADRAO);
  const [salvando, setSalvando] = useState(false);

  const onErroRef = useRef(onErro);
  onErroRef.current = onErro;

  const carregar = useCallback(async () => {
    try {
      setContas(await fetchContasAReceber());
    } catch (e) {
      onErroRef.current?.(e instanceof Error ? e.message : 'Erro ao carregar atendimentos a receber.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const lista = contas.filter((c) => !busca.trim() || matchesSearch(`${c.cliente_nome} ${c.resumo}`, busca));
  const total = lista.reduce((s, c) => s + c.valor, 0);

  const confirmar = async () => {
    if (!receberDe) return;
    setSalvando(true);
    try {
      await receberConta(receberDe, forma);
      onRecebido?.(`Recebido ${formatMoneyBRL(receberDe.valor)} de ${receberDe.cliente_nome}. Lançado no caixa.`);
      setReceberDe(null);
      await carregar();
    } catch (e) {
      onErro?.(e instanceof Error ? e.message : 'Não foi possível registrar o recebimento.');
    } finally {
      setSalvando(false);
    }
  };

  if (loading || !contas.length) return null;

  return (
    <section className="dash-areceber" aria-labelledby="areceber-titulo">
      <header className="dash-areceber__head">
        <h2 id="areceber-titulo">Atendimentos a receber</h2>
        <span className="dash-areceber__total">{formatMoneyBRL(total)}</span>
      </header>
      {lista.length === 0 ? (
        <p className="dash-muted">Nenhum atendimento a receber para esta busca.</p>
      ) : (
        <ul className="dash-areceber__lista">
          {lista.map((c) => (
            <li key={`${c.tipo}-${c.id}`} className="dash-areceber__item">
              <div className="dash-areceber__info">
                <strong>{c.cliente_nome}</strong>
                <span className="dash-areceber__resumo">{c.resumo}</span>
                <span className="dash-areceber__meta">
                  {c.tipo === 'atendimento' ? 'Comanda aberta' : 'Visita não paga'} · {formatDateBR(c.data)}
                </span>
              </div>
              <span className="dash-areceber__valor">{formatMoneyBRL(c.valor)}</span>
              <div className="dash-areceber__acoes">
                <button type="button" className="dash-btn-secondary" onClick={() => setPixDe(c)}>
                  Pix
                </button>
                {podeReceber && (
                  <button
                    type="button"
                    className="dash-btn-primary"
                    onClick={() => {
                      setForma(FORMA_PAGAMENTO_PADRAO);
                      setReceberDe(c);
                    }}
                  >
                    Receber
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <PixCobrancaModal
        open={pixDe != null}
        onClose={() => setPixDe(null)}
        valor={pixDe?.valor ?? 0}
        titulo={pixDe?.cliente_nome}
        subtitulo={pixDe?.resumo}
        txid={pixDe ? `AT${pixDe.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 20)}` : undefined}
        telefone={pixDe?.cliente_whatsapp}
      />

      {receberDe && (
        <div className="dash-modal-overlay" role="dialog" aria-modal="true" aria-label="Receber pagamento" onClick={onModalOverlayClick(() => !salvando && setReceberDe(null))}>
          <div className="dash-modal dash-modal--narrow" onClick={(e) => e.stopPropagation()}>
            <header className="dash-modal__head">
              <div>
                <h2>Receber pagamento</h2>
                <p className="dash-muted">
                  {receberDe.cliente_nome} · {receberDe.resumo}
                </p>
              </div>
              <button type="button" className="dash-modal__close" aria-label="Fechar" onClick={() => setReceberDe(null)} disabled={salvando}>
                ×
              </button>
            </header>
            <p className="dash-pix__valor">{formatMoneyBRL(receberDe.valor)}</p>
            <div className="dash-atend-receipt__modos" role="group" aria-label="Forma de pagamento">
              {FORMAS_PAGAMENTO.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className={`dash-atend-receipt__modo${forma === f.value ? ' is-active' : ''}`}
                  onClick={() => setForma(f.value)}
                  disabled={salvando}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="dash-form-actions">
              <button type="button" className="dash-btn-secondary" onClick={() => setReceberDe(null)} disabled={salvando}>
                Cancelar
              </button>
              <button type="button" className="dash-btn-primary" onClick={() => void confirmar()} disabled={salvando}>
                {salvando ? 'Registrando…' : `Confirmar ${formatMoneyBRL(receberDe.valor)}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
