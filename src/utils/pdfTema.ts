import type { jsPDF } from 'jspdf';

/**
 * Tema visual dos PDFs da casa: cartões arredondados ("bento"), bordô,
 * dourado de Oṣun, título e logo ao centro, carimbo de data e hora nos cantos.
 * Todas as medidas em milímetros (documentos criados com unit: 'mm').
 */

type Rgb = [number, number, number];

export const PDF_COR = {
  bordo: [83, 5, 38] as Rgb,
  bordoEscuro: [42, 2, 19] as Rgb,
  ouro: [197, 124, 29] as Rgb,
  ouroClaro: [233, 201, 138] as Rgb,
  creme: [248, 241, 236] as Rgb,
  cremeForte: [240, 228, 218] as Rgb,
  rosa: [251, 236, 240] as Rgb,
  linha: [234, 223, 214] as Rgb,
  texto: [44, 26, 32] as Rgb,
  suave: [110, 92, 98] as Rgb,
  branco: [255, 255, 255] as Rgb,
  verde: [31, 122, 72] as Rgb,
  verdeFundo: [229, 244, 234] as Rgb,
  vermelho: [176, 32, 44] as Rgb,
};

export const PDF_MARGEM = 12;
export const PDF_RAIO = 4;
export const PDF_GAP = 4;
/** Espaço reservado no pé da página para o carimbo. */
export const PDF_RODAPE = 18;

export function imagemFormato(dataUrl: string): 'PNG' | 'JPEG' | null {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  return null;
}

export function larguraUtil(doc: jsPDF): number {
  return doc.internal.pageSize.getWidth() - PDF_MARGEM * 2;
}

/** Cartão arredondado com rótulo opcional no canto. */
export function cartao(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { fundo?: Rgb; borda?: Rgb; rotulo?: string; corRotulo?: Rgb } = {},
): void {
  doc.setFillColor(...(opts.fundo ?? PDF_COR.creme));
  if (opts.borda) {
    doc.setDrawColor(...opts.borda);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, w, h, PDF_RAIO, PDF_RAIO, 'FD');
  } else {
    doc.roundedRect(x, y, w, h, PDF_RAIO, PDF_RAIO, 'F');
  }
  if (opts.rotulo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...(opts.corRotulo ?? PDF_COR.suave));
    doc.text(opts.rotulo, x + 4, y + 6);
  }
}

/** Cartão de número: rótulo pequeno em cima, valor grande embaixo. */
export function cartaoNumero(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  rotulo: string,
  valor: string,
  opts: { destaque?: boolean; corValor?: Rgb; alinhar?: 'left' | 'center' } = {},
): void {
  const destaque = Boolean(opts.destaque);
  cartao(doc, x, y, w, h, {
    fundo: destaque ? PDF_COR.bordo : PDF_COR.creme,
    rotulo,
    corRotulo: destaque ? PDF_COR.ouroClaro : PDF_COR.suave,
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...(destaque ? PDF_COR.branco : opts.corValor ?? PDF_COR.texto));
  // Cabe em uma linha no tamanho grande? Senão reduz e usa até duas linhas.
  let tam = h >= 20 ? 15 : 12;
  doc.setFontSize(tam);
  let linhas = doc.splitTextToSize(valor, w - 8) as string[];
  if (linhas.length > 1) {
    tam = 9.5;
    doc.setFontSize(tam);
    linhas = (doc.splitTextToSize(valor, w - 8) as string[]).slice(0, 2);
  }

  const base = linhas.length > 1 ? y + 11.5 : y + h - 5;
  if (opts.alinhar === 'center') doc.text(linhas, x + w / 2, base, { align: 'center' });
  else doc.text(linhas, x + 4, base);

}

/**
 * Cabeçalho: cartão bordô de largura total com o logo num círculo branco
 * de aro dourado, nome da casa e título do documento, tudo centralizado.
 * Devolve o y logo abaixo do cabeçalho.
 */
export function cabecalho(
  doc: jsPDF,
  opts: { ileNome: string; titulo: string; subtitulo?: string | null; logoBase64?: string | null },
): number {
  const pageW = doc.internal.pageSize.getWidth();
  const cx = pageW / 2;
  const x = PDF_MARGEM;
  const y = PDF_MARGEM;
  const w = larguraUtil(doc);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const nome = doc.splitTextToSize(opts.ileNome, w - 24) as string[];
  const h = 40 + (nome.length - 1) * 5.5 + (opts.subtitulo ? 5.5 : 0);

  doc.setFillColor(...PDF_COR.bordo);
  doc.roundedRect(x, y, w, h, PDF_RAIO + 1, PDF_RAIO + 1, 'F');
  // Aros dourados discretos nos cantos (abebé)
  doc.setDrawColor(...PDF_COR.ouro);
  doc.setLineWidth(0.25);
  doc.roundedRect(x + 2.5, y + 2.5, w - 5, h - 5, PDF_RAIO, PDF_RAIO, 'S');

  // Logo
  const ly = y + 13;
  doc.setFillColor(...PDF_COR.branco);
  doc.circle(cx, ly, 9, 'F');
  doc.setDrawColor(...PDF_COR.ouroClaro);
  doc.setLineWidth(0.6);
  doc.circle(cx, ly, 10.2, 'S');
  if (opts.logoBase64) {
    const fmt = imagemFormato(opts.logoBase64);
    if (fmt) {
      try {
        doc.addImage(opts.logoBase64, fmt, cx - 7.5, ly - 7.5, 15, 15);
      } catch {
        /* logo inválida */
      }
    }
  }

  let ty = y + 30;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...PDF_COR.branco);
  doc.text(nome, cx, ty, { align: 'center' });
  ty += nome.length * 5.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COR.ouroClaro);
  doc.text(opts.titulo, cx, ty, { align: 'center' });

  if (opts.subtitulo) {
    ty += 5.5;
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COR.creme);
    doc.text(opts.subtitulo, cx, ty, { align: 'center' });
  }

  return y + h + PDF_GAP;
}

/** Título de seção: barrinha dourada + texto bordô. */
export function tituloSecao(doc: jsPDF, texto: string, y: number): number {
  doc.setFillColor(...PDF_COR.ouro);
  doc.roundedRect(PDF_MARGEM, y - 3.6, 1.6, 5, 0.8, 0.8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...PDF_COR.bordo);
  doc.text(texto, PDF_MARGEM + 4, y);
  return y + 4;
}

/**
 * Carimbo em todas as páginas: data no canto esquerdo, hora no direito,
 * nome da casa (e endereço) ao centro, entre filetes dourados.
 */
export function carimbo(doc: jsPDF, opts: { ileNome: string; endereco?: string | null }): void {
  const total = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const agora = new Date();
  const data = agora.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const endereco = String(opts.endereco ?? '').trim();

  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    const y = pageH - 9;
    doc.setDrawColor(...PDF_COR.ouroClaro);
    doc.setLineWidth(0.3);
    doc.line(PDF_MARGEM, y - 5, pageW - PDF_MARGEM, y - 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COR.bordo);
    doc.text(`Emitido em ${data}`, PDF_MARGEM, y);
    doc.text(total > 1 ? `às ${hora} · pág. ${i}/${total}` : `às ${hora}`, pageW - PDF_MARGEM, y, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COR.suave);
    doc.text(opts.ileNome, pageW / 2, y, { align: 'center' });
    if (endereco) {
      doc.setFontSize(6.5);
      const e = (doc.splitTextToSize(endereco, pageW - PDF_MARGEM * 2 - 90) as string[])[0];
      doc.text(e, pageW / 2, y + 3.2, { align: 'center' });
    }
  }
}

/** Estilo de tabela (autoTable) no tema: cabeçalho em pílula creme, linhas finas. */
export function estiloTabela(): Record<string, unknown> {
  return {
    theme: 'plain',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: PDF_COR.texto,
      cellPadding: { top: 2.4, bottom: 2.4, left: 3, right: 3 },
      lineColor: PDF_COR.linha,
      lineWidth: { bottom: 0.2 },
    },
    headStyles: {
      fontStyle: 'bold',
      fontSize: 8,
      textColor: PDF_COR.bordo,
      fillColor: false,
      lineWidth: 0,
    },
    margin: { left: PDF_MARGEM, right: PDF_MARGEM, top: PDF_MARGEM + 4, bottom: PDF_RODAPE + 4 },
    // Fundo arredondado do cabeçalho da tabela (desenhado antes do texto)
    willDrawCell: (data: {
      section: string;
      column: { index: number };
      row: { height: number };
      cell: { y: number };
      table: { columns: unknown[] };
      doc: jsPDF;
    }) => {
      if (data.section !== 'head' || data.column.index !== 0) return;
      const w = data.doc.internal.pageSize.getWidth() - PDF_MARGEM * 2;
      data.doc.setFillColor(...PDF_COR.cremeForte);
      data.doc.roundedRect(PDF_MARGEM, data.cell.y, w, data.row.height, 3, 3, 'F');
    },
  };
}
