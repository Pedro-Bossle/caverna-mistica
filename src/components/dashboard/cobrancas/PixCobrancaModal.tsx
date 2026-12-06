import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { fetchConfigIle, type ConfigIle } from '../../../services/configIle';
import { formatMoneyBRL } from '../../../utils/money';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import { gerarPixCopiaECola } from '../../../utils/pixBrCode';
import { montarLinkPagamento } from '../../../utils/linkPagamento';
import { buildWaMeLink, openExternal } from '../../../utils/whatsappLink';

/** Configuração da casa lida uma vez por sessão (chave, cidade, QR enviado). */
let configPromise: Promise<ConfigIle> | null = null;
export function carregarConfigPix(): Promise<ConfigIle> {
  if (!configPromise) {
    configPromise = fetchConfigIle().catch((e) => {
      configPromise = null;
      throw e;
    });
  }
  return configPromise;
}

/** Monta o Pix copia e cola de um valor com os dados da casa (ou null sem chave). */
export async function pixCopiaEColaDoIle(valor: number, txid?: string): Promise<string | null> {
  try {
    const cfg = await carregarConfigPix();
    if (!cfg.chave_pix) return null;
    return gerarPixCopiaECola({
      chave: cfg.chave_pix,
      chaveTipo: cfg.chave_pix_tipo,
      nome: cfg.nome_ile || 'Ile',
      cidade: cfg.cidade,
      valor,
      txid,
    });
  } catch {
    return null;
  }
}

type Props = {
  open: boolean;
  onClose: () => void;
  /** Valor a pagar (saldo em aberto). */
  valor: number;
  /** Quem paga e o quê (aparece no topo). */
  titulo?: string;
  subtitulo?: string;
  /** Identificador curto que aparece no extrato do banco. */
  txid?: string;
  /** Telefone de quem paga (abre o WhatsApp direto na conversa). */
  telefone?: string | null;
};

export function PixCobrancaModal({ open, onClose, valor, titulo, subtitulo, txid, telefone }: Props) {
  const [cfg, setCfg] = useState<ConfigIle | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);

  useEffect(() => {
    if (!open) return;
    let vivo = true;
    setErro(null);
    carregarConfigPix()
      .then((c) => vivo && setCfg(c))
      .catch(() => vivo && setErro('Não foi possível carregar os dados do Pix da casa.'));
    return () => {
      vivo = false;
    };
  }, [open]);

  const codigo = useMemo(() => {
    if (!cfg?.chave_pix) return null;
    return gerarPixCopiaECola({
      chave: cfg.chave_pix,
      chaveTipo: cfg.chave_pix_tipo,
      nome: cfg.nome_ile || 'Ile',
      cidade: cfg.cidade,
      valor,
      txid,
    });
  }, [cfg, valor, txid]);

  useEffect(() => {
    if (!codigo) {
      setQr(null);
      return;
    }
    let vivo = true;
    QRCode.toDataURL(codigo, { errorCorrectionLevel: 'M', margin: 1, width: 480, color: { dark: '#1c0a12', light: '#ffffff' } })
      .then((url) => vivo && setQr(url))
      .catch(() => vivo && setErro('Não foi possível gerar o QR Code.'));
    return () => {
      vivo = false;
    };
  }, [codigo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!copiado) return;
    const t = window.setTimeout(() => setCopiado(false), 2000);
    return () => window.clearTimeout(t);
  }, [copiado]);

  if (!open) return null;

  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      setErro('Não foi possível copiar. Selecione o código e copie manualmente.');
    }
  };

  const link = montarLinkPagamento({ valor, descricao: subtitulo || 'Pagamento', nome: titulo });
  const mensagem = [
    `Olá${titulo ? `, ${titulo.split(/\s+/)[0]}` : ''}!`,
    `Segue o link para pagar ${formatMoneyBRL(valor)} via Pix${subtitulo ? ` (${subtitulo})` : ''}:`,
    link,
    '',
    'É só abrir, copiar o código e colar no app do banco. Obrigado!',
  ].join('\n');

  const enviarWhatsapp = () => {
    openExternal(buildWaMeLink(telefone, mensagem) ?? `https://wa.me/?text=${encodeURIComponent(mensagem)}`);
  };

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setLinkCopiado(true);
      window.setTimeout(() => setLinkCopiado(false), 2000);
    } catch {
      setErro('Não foi possível copiar o link.');
    }
  };

  const nomeArquivo = `pix-${(titulo || 'cobranca').normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}.png`;
  const qrEnviado = !codigo && cfg?.pix_qr_base64 ? cfg.pix_qr_base64 : null;

  return (
    <div className="dash-modal-overlay" role="dialog" aria-modal="true" aria-label="Pagar com Pix" onClick={onModalOverlayClick(onClose)}>
      <div className="dash-modal dash-modal--narrow dash-pix" onClick={(e) => e.stopPropagation()}>
        <header className="dash-modal__head">
          <div>
            <h2>Pagar com Pix</h2>
            {(titulo || subtitulo) && (
              <p className="dash-muted">
                {titulo}
                {titulo && subtitulo ? ' · ' : ''}
                {subtitulo}
              </p>
            )}
          </div>
          <button type="button" className="dash-modal__close" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </header>

        <p className="dash-pix__valor">{formatMoneyBRL(valor)}</p>

        {erro && (
          <p className="dash-error" role="alert">
            {erro}
          </p>
        )}

        {!cfg && !erro && <p className="dash-muted">Carregando…</p>}

        {cfg && codigo && (
          <>
            <div className="dash-pix__qr">
              {qr ? <img src={qr} alt={`QR Code Pix de ${formatMoneyBRL(valor)}`} /> : <span className="dash-muted">Gerando QR Code…</span>}
            </div>
            <p className="dash-pix__dica">Abra o app do banco, escolha Pix › Ler QR Code. O valor já vem preenchido.</p>
            <label className="dash-pix__codigo">
              <span>Pix copia e cola</span>
              <textarea readOnly value={codigo} rows={3} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <div className="dash-pix__acoes">
              <button type="button" className="dash-btn-primary" onClick={() => void copiar()}>
                {copiado ? 'Código copiado' : 'Copiar código'}
              </button>
              {qr && (
                <a className="dash-btn-secondary" href={qr} download={nomeArquivo}>
                  Baixar QR Code
                </a>
              )}
            </div>
            <div className="dash-pix__link">
              <p>Link de cobrança: a pessoa abre no celular e copia o Pix com o valor.</p>
              <div className="dash-pix__acoes">
                <button type="button" className="dash-btn-whats" onClick={enviarWhatsapp}>
                  Enviar no WhatsApp
                </button>
                <button type="button" className="dash-btn-secondary" onClick={() => void copiarLink()}>
                  {linkCopiado ? 'Link copiado' : 'Copiar link'}
                </button>
              </div>
            </div>
          </>
        )}

        {cfg && !codigo && qrEnviado && (
          <>
            <div className="dash-pix__qr">
              <img src={qrEnviado} alt="QR Code Pix da casa" />
            </div>
            <p className="dash-pix__dica">Este QR Code não traz o valor: digite {formatMoneyBRL(valor)} no app do banco.</p>
          </>
        )}

        {cfg && !codigo && !qrEnviado && (
          <p className="dash-muted">
            Cadastre a chave Pix da casa em <strong>Dados da casa</strong> para gerar o QR Code das cobranças.
          </p>
        )}
      </div>
    </div>
  );
}

/** Gera a imagem (data URL) do QR Pix com valor; null se a casa não tem chave. */
export async function gerarQrPixDoIle(valor: number, txid?: string): Promise<{ codigo: string; qr: string } | null> {
  const codigo = await pixCopiaEColaDoIle(valor, txid);
  if (!codigo) return null;
  const qr = await QRCode.toDataURL(codigo, { errorCorrectionLevel: 'M', margin: 1, width: 480, color: { dark: '#1c0a12', light: '#ffffff' } });
  return { codigo, qr };
}

/** QR Pix com valor dentro de outra tela (ex.: Receber pagamento do atendimento). */
export function PixQrInline({ valor, fallbackQr }: { valor: number; fallbackQr?: string | null }) {
  const [res, setRes] = useState<{ codigo: string; qr: string } | null | undefined>(undefined);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    setRes(undefined);
    gerarQrPixDoIle(valor)
      .then((r) => vivo && setRes(r))
      .catch(() => vivo && setRes(null));
    return () => {
      vivo = false;
    };
  }, [valor]);

  if (res === undefined) return <p className="dash-muted">Gerando QR Code…</p>;

  if (!res) {
    return fallbackQr ? (
      <div className="dash-pix__qr">
        <img src={fallbackQr} alt="QR Code Pix da casa" />
      </div>
    ) : (
      <p className="dash-muted">Cadastre a chave Pix em Dados da casa para gerar o QR Code.</p>
    );
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(res.codigo);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* sem permissão de cópia */
    }
  };

  return (
    <div className="dash-pix__inline">
      <div className="dash-pix__qr">
        <img src={res.qr} alt={`QR Code Pix de ${formatMoneyBRL(valor)}`} />
      </div>
      <p className="dash-pix__dica">O valor de {formatMoneyBRL(valor)} já vem preenchido no app do banco.</p>
      <button type="button" className="dash-btn-secondary dash-pix__copiar" onClick={() => void copiar()}>
        {copiado ? 'Código copiado' : 'Copiar Pix copia e cola'}
      </button>
    </div>
  );
}
