import { jsPDF } from 'jspdf';
import { formatDateBR } from './formatDate';
import { formatMoneyBRL } from './money';
import { formatarPixMascara, inferirPixTipo, isPixTipo, type PixKeyTipo } from './pix';
import { prepararTextoPdf } from './pdfTexto';
import { PDF_COR, PDF_GAP, PDF_MARGEM, cabecalho, carimbo, cartao, cartaoNumero, imagemFormato, larguraUtil } from './pdfTema';

export type ReciboAtendimentoInput = {
  ileNome: string | null;
  logoBase64?: string | null;
  chavePix?: string | null;
  chavePixTipo?: string | null;
  pixQrBase64?: string | null;
  clienteNome: string;
  data: string;
  resumo?: string | null;
  valor?: number | null;
  pago?: boolean;
};

function pixLabel(tipo: string | null | undefined, chave: string): string {
  const t: PixKeyTipo = isPixTipo(tipo) ? tipo : inferirPixTipo(chave);
  return formatarPixMascara(t, chave);
}

/** Gera e baixa o PDF do recibo de um atendimento/visita no tema da casa (cartões bento). */
export async function baixarReciboAtendimento(input: ReciboAtendimentoInput): Promise<void> {
  const doc = prepararTextoPdf(new jsPDF({ unit: 'mm', format: 'a4' }));
  const pageW = doc.internal.pageSize.getWidth();
  const cx = pageW / 2;
  const W = larguraUtil(doc);
  const X = PDF_MARGEM;
  const ile = (input.ileNome || 'Casa').trim();

  let logo = input.logoBase64 || null;
  if (!logo) {
    try {
      const { carregarLogoBase64 } = await import('./logoBase64');
      logo = await carregarLogoBase64();
    } catch {
      logo = null;
    }
  }
  let y = cabecalho(doc, { ileNome: ile, titulo: 'Recibo de atendimento', logoBase64: logo });

  // Cliente (largura total)
  cartaoNumero(doc, X, y, W, 18, 'Cliente', input.clienteNome || '—');
  y += 18 + PDF_GAP;

  // Data | Situação
  const meio = (W - PDF_GAP) / 2;
  cartaoNumero(doc, X, y, meio, 18, 'Data', formatDateBR(input.data));
  cartao(doc, X + meio + PDF_GAP, y, meio, 18, {
    fundo: input.pago ? PDF_COR.verdeFundo : PDF_COR.rosa,
    rotulo: 'Situação',
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...(input.pago ? PDF_COR.verde : PDF_COR.vermelho));
  doc.text(input.pago ? 'Pago' : 'Em aberto', X + meio + PDF_GAP + 4, y + 13);
  y += 18 + PDF_GAP;

  // Descrição
  if (input.resumo?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const linhas = doc.splitTextToSize(input.resumo.trim(), W - 8) as string[];
    const h = 11 + linhas.length * 4.8;
    cartao(doc, X, y, W, h, { rotulo: 'Descrição' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...PDF_COR.texto);
    doc.text(linhas, X + 4, y + 12);
    y += h + PDF_GAP;
  }

  // Valor em destaque
  const valor = input.valor != null && Number.isFinite(Number(input.valor)) ? Number(input.valor) : null;
  if (valor != null) {
    cartao(doc, X, y, W, 24, { fundo: PDF_COR.bordo, rotulo: input.pago ? 'Valor recebido' : 'Valor a pagar', corRotulo: PDF_COR.ouroClaro });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(...PDF_COR.branco);
    doc.text(formatMoneyBRL(valor), cx, y + 17, { align: 'center' });
    y += 24 + PDF_GAP;
  }

  // Pix: só quando ainda está em aberto
  if (!input.pago) {
    let qr: { codigo: string; qr: string } | null = null;
    if (valor != null && valor > 0) {
      try {
        const { gerarQrPixDoIle } = await import('../components/dashboard/cobrancas/PixCobrancaModal');
        qr = await gerarQrPixDoIle(valor);
      } catch {
        qr = null;
      }
    }
    const imgQr = qr?.qr || input.pixQrBase64 || null;
    const qrSize = 52;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    const cod = qr?.codigo ? (doc.splitTextToSize(qr.codigo, W - 24) as string[]) : [];
    const h = 14 + (imgQr ? qrSize + 8 : 0) + (input.chavePix?.trim() ? 6 : 0) + (cod.length ? 5 + cod.length * 3.2 : 0) + 4;
    cartao(doc, X, y, W, h, { fundo: PDF_COR.creme });

    let py = y + 9;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...PDF_COR.bordo);
    doc.text('Pagar com Pix', cx, py, { align: 'center' });
    py += 5;

    if (imgQr) {
      doc.setFillColor(...PDF_COR.branco);
      doc.roundedRect(cx - qrSize / 2 - 3, py, qrSize + 6, qrSize + 6, 3, 3, 'F');
      try {
        doc.addImage(imgQr, imagemFormato(imgQr) ?? 'PNG', cx - qrSize / 2, py + 3, qrSize, qrSize);
      } catch {
        /* imagem inválida */
      }
      py += qrSize + 6 + 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COR.suave);
      doc.text(qr ? 'Leia no app do banco: o valor já vem preenchido.' : 'Leia o QR Code no app do banco.', cx, py, { align: 'center' });
      py += 3;
    }
    if (input.chavePix?.trim()) {
      py += 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...PDF_COR.texto);
      doc.text(`Chave Pix: ${pixLabel(input.chavePixTipo, input.chavePix)}`, cx, py, { align: 'center' });
    }
    if (cod.length) {
      py += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...PDF_COR.suave);
      doc.text('Pix copia e cola:', cx, py, { align: 'center' });
      py += 3.4;
      doc.text(cod, cx, py, { align: 'center' });
    }
    if (!imgQr && !input.chavePix?.trim()) {
      doc.setFontSize(9);
      doc.setTextColor(...PDF_COR.suave);
      doc.text('Pix ainda não configurado em Dados da casa.', cx, py + 2, { align: 'center' });
    }
  }

  carimbo(doc, { ileNome: ile });

  const safeName = input.clienteNome.replace(/[^\wÀ-ú\- ]+/gi, '').trim().replace(/\s+/g, '-').slice(0, 40);
  doc.save(`recibo-${safeName || 'atendimento'}-${input.data}.pdf`);
}
