import { useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { supabase } from '../lib/supabaseClient';
import { fetchCasaPublica } from '../services/casa';
import { CASA } from '../components/AuthShell/AuthShell';
import { PageMeta } from '../components/Seo/PageMeta';
import { lerLinkPagamento } from '../utils/linkPagamento';
import { gerarPixCopiaECola } from '../utils/pixBrCode';
import { formatMoneyBRL } from '../utils/money';
import './Pagar.css';

type PixPublico = { nome_ile: string | null; chave_pix: string | null; chave_pix_tipo: string | null; cidade: string | null };

/** Página pública do link de cobrança: QR Pix e copia e cola com o valor. */
export default function Pagar() {
  const { search } = useLocation();
  const { slug = '' } = useParams();
  const [logo, setLogo] = useState<string | null>(null);
  const dados = useMemo(() => lerLinkPagamento(search), [search]);
  const [pix, setPix] = useState<PixPublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    fetchCasaPublica(slug)
      .then((c) => vivo && setLogo(c.logo ?? null))
      .catch(() => undefined);
    supabase
      .rpc('pix_publico', { p_slug: slug })
      .then(({ data, error }) => {
        if (!vivo) return;
        const row = (Array.isArray(data) ? data[0] : data) as PixPublico | undefined;
        if (error || !row?.chave_pix) setErro('O Pix da casa não está disponível agora. Fale com a casa pelo WhatsApp.');
        else setPix(row);
      });
    return () => {
      vivo = false;
    };
  }, [slug]);

  const codigo = useMemo(() => {
    if (!pix?.chave_pix || !dados) return null;
    return gerarPixCopiaECola({
      chave: pix.chave_pix,
      chaveTipo: pix.chave_pix_tipo,
      nome: pix.nome_ile || CASA.nome,
      cidade: pix.cidade,
      valor: dados.valor,
    });
  }, [pix, dados]);

  useEffect(() => {
    if (!codigo) return;
    let vivo = true;
    QRCode.toDataURL(codigo, { errorCorrectionLevel: 'M', margin: 1, width: 520, color: { dark: '#1c0a12', light: '#ffffff' } })
      .then((url) => vivo && setQr(url))
      .catch(() => vivo && setErro('Não foi possível gerar o QR Code.'));
    return () => {
      vivo = false;
    };
  }, [codigo]);

  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      setErro('Não foi possível copiar. Toque e segure no código abaixo para copiar.');
    }
  };

  return (
    <div className="pagar">
      <PageMeta title="Pagamento" site={pix?.nome_ile} path={`/${slug}/pagar`} description={`Pagamento via Pix${pix?.nome_ile ? ` à ${pix.nome_ile}` : ''}.`} />
      <header className="pagar__topo">
        <img className="pagar__logo" src={logo || CASA.logo} alt="" width={72} height={72} />
        <p className="pagar__casa">{pix?.nome_ile || CASA.nome}</p>
      </header>

      <main className="pagar__cartao">
        {!dados ? (
          <>
            <h1 className="pagar__titulo">Link de pagamento inválido</h1>
            <p className="pagar__texto">Peça um novo link para a casa.</p>
          </>
        ) : (
          <>
            <p className="pagar__ola">{dados.nome ? `Olá, ${dados.nome}!` : 'Pagamento via Pix'}</p>
            {dados.descricao && <p className="pagar__desc">{dados.descricao}</p>}
            <p className="pagar__valor">{formatMoneyBRL(dados.valor)}</p>

            {erro && (
              <p className="pagar__erro" role="alert">
                {erro}
              </p>
            )}

            {codigo && (
              <>
                <button type="button" className="pagar__copiar" onClick={() => void copiar()}>
                  {copiado ? 'Código copiado! Agora cole no app do banco' : 'Copiar código Pix'}
                </button>
                <ol className="pagar__passos">
                  <li>Abra o app do seu banco e entre em Pix.</li>
                  <li>Escolha “Pix copia e cola” e cole o código.</li>
                  <li>Confira o valor e o recebedor e confirme.</li>
                </ol>
                <div className="pagar__qr">
                  {qr ? <img src={qr} alt={`QR Code Pix de ${formatMoneyBRL(dados.valor)}`} /> : <span>Gerando QR Code…</span>}
                </div>
                <p className="pagar__nota">Está em outro aparelho? Leia o QR Code com o app do banco.</p>
                <details className="pagar__codigo">
                  <summary>Ver código Pix</summary>
                  <code>{codigo}</code>
                </details>
              </>
            )}
            {!codigo && !erro && <p className="pagar__texto">Carregando…</p>}
          </>
        )}
      </main>
      <p className="pagar__rodape">Pagamento direto na conta da casa. Ninguém da casa pede senha ou código por mensagem.</p>
    </div>
  );
}
