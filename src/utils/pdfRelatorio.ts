import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FiltroPeriodoCobranca } from '../services/cobrancas';
import { prepararTextoPdf } from './pdfTexto';
import { PDF_COR, PDF_GAP, PDF_MARGEM, cabecalho, carimbo, cartao, cartaoNumero, estiloTabela, larguraUtil } from './pdfTema';

export type LinhaRelatorio = {
  nome: string;
  data: string;
  descricao: string;
  valor: number;
  /** Mensalidade / Cobrança / Outros / entrada / saida — entrada/saida coloridas na variante caixa */
  tipo?: string | null;
  /** Forma de pagamento (Pix, Dinheiro, Cartão) — usada na variante fluxo */
  forma?: string | null;
};

export type PdfRelatorioVariante = 'aberto' | 'fluxo' | 'caixa';

export type PdfRelatorioOpcoes = {
  periodo: FiltroPeriodoCobranca | null;
  linhas: LinhaRelatorio[];
  total: number;
  tituloPrincipal?: string;
  subtitulo?: string;
  ileNome?: string;
  /** Endereço da casa no rodapé */
  ileEndereco?: string | null;
  logoBase64?: string | null;
  /** aberto = saldos pendentes; fluxo = valores pagos; caixa = lançamentos do fluxo */
  variante?: PdfRelatorioVariante;
  totalLabel?: string;
  fileNamePrefix?: string;
};

function dataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function tituloPeriodo(f: FiltroPeriodoCobranca | null): string {
  if (f?.de && f?.ate) return `Período: ${dataBr(f.de)} a ${dataBr(f.ate)}`;
  return 'Período: todos';
}

function labelTipo(t: string | null | undefined): string {
  if (t === 'mensalidade') return 'Mensalidade';
  if (t === 'obrigacao') return 'Cobrança';
  if (t === 'outros') return 'Outro';
  if (t === 'entrada') return 'Entrada';
  if (t === 'saida') return 'Saída';
  return t?.trim() ? String(t) : '—';
}

function money(n: number): string {
  return `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Valor do fluxo: + verde / − vermelho. */
function moneyAssinado(valorAbs: number, tipo: string | null | undefined): string {
  const abs = Math.abs(Number(valorAbs) || 0);
  const base = money(abs);
  if (tipo === 'saida' || (tipo !== 'entrada' && Number(valorAbs) < 0)) return `- ${base}`;
  return `+ ${base}`;
}

const COR_ENTRADA = PDF_COR.verde;
const COR_SAIDA = PDF_COR.vermelho;

/**
 * Gera PDF de relatório (cobranças em aberto, valores pagos ou fluxo de caixa)
 * no tema da casa: cabeçalho bordô, cartões de resumo e tabela arredondada.
 */
export function gerarPdfRelatorio(opcoes: PdfRelatorioOpcoes): void {
  const {
    periodo,
    linhas,
    total,
    tituloPrincipal,
    subtitulo,
    ileNome = 'Casa',
    ileEndereco,
    logoBase64,
    variante = 'aberto',
    totalLabel,
    fileNamePrefix,
  } = opcoes;

  const doc = prepararTextoPdf(new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }));
  const isFluxo = variante === 'fluxo';
  const isCaixa = variante === 'caixa';
  const titulo =
    tituloPrincipal ??
    (isCaixa ? 'Fluxo de caixa' : isFluxo ? 'Valores pagos' : 'Cobranças em aberto');

  let y = cabecalho(doc, { ileNome, logoBase64, titulo });

  // Cartões de resumo (bento): período, registros e total
  const W = larguraUtil(doc);
  const label = totalLabel ?? (isCaixa ? 'Resultado' : isFluxo ? 'Total recebido' : 'Total em aberto');
  const negativo = isCaixa && total < 0;
  const wTotal = W * 0.4;
  const wMenor = (W - wTotal - PDF_GAP * 2) / 2;
  const h = 20;
  cartaoNumero(doc, PDF_MARGEM, y, wMenor, h, 'Período', tituloPeriodo(periodo).replace(/^Período: /, ''));
  cartaoNumero(doc, PDF_MARGEM + wMenor + PDF_GAP, y, wMenor, h, 'Registros', String(linhas.length));
  cartaoNumero(
    doc,
    PDF_MARGEM + (wMenor + PDF_GAP) * 2,
    y,
    wTotal,
    h,
    label,
    isCaixa ? moneyAssinado(total, negativo ? 'saida' : 'entrada') : money(total),
    { destaque: true },
  );
  y += h + PDF_GAP;

  if (subtitulo) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(subtitulo, W - 8) as string[];
    const hs = 6 + lines.length * 4;
    cartao(doc, PDF_MARGEM, y, W, hs, { fundo: PDF_COR.rosa });
    doc.setTextColor(...PDF_COR.texto);
    doc.text(lines, PDF_MARGEM + 4, y + 6);
    y += hs + PDF_GAP;
  }

  const body = linhas.map((l) => {
    if (isCaixa) return [l.data, l.nome, l.descricao || '—', l.forma?.trim() || '—', moneyAssinado(l.valor, l.tipo)];
    if (isFluxo) return [l.data, l.nome, l.descricao, l.forma?.trim() || labelTipo(l.tipo), money(l.valor)];
    return [l.nome, money(l.valor)];
  });

  const head = isCaixa
    ? [['Data', 'Categoria', 'Descrição', 'Pgto', 'Valor']]
    : isFluxo
      ? [['Data', 'Membro / categoria', 'Descrição', 'Forma', 'Valor']]
      : [['Nome', 'Total devido']];

  const ultima = head[0].length - 1;
  autoTable(doc, {
    ...(estiloTabela() as object),
    startY: y + 1,
    head,
    body,
    columnStyles: isCaixa
      ? { 0: { cellWidth: 22 }, 1: { cellWidth: 36 }, 3: { cellWidth: 22 }, 4: { cellWidth: 32, halign: 'right', fontStyle: 'bold' } }
      : isFluxo
        ? { 0: { cellWidth: 22 }, 4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' } }
        : { 1: { cellWidth: 45, halign: 'right', fontStyle: 'bold' } },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index === ultima) data.cell.styles.halign = 'right';
      if (!isCaixa || data.section !== 'body' || data.column.index !== 4) return;
      const row = linhas[data.row.index];
      if (!row) return;
      const saida = row.tipo === 'saida' || (row.tipo !== 'entrada' && Number(row.valor) < 0);
      data.cell.styles.textColor = saida ? COR_SAIDA : COR_ENTRADA;
    },
  } as Parameters<typeof autoTable>[1]);

  if (!linhas.length) {
    const d = doc as jsPDF & { lastAutoTable?: { finalY: number } };
    const fy = (d.lastAutoTable?.finalY ?? y) + PDF_GAP;
    cartao(doc, PDF_MARGEM, fy, W, 14, { fundo: PDF_COR.creme });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...PDF_COR.suave);
    doc.text('Nenhum registro no período.', PDF_MARGEM + W / 2, fy + 8.5, { align: 'center' });
  }

  carimbo(doc, { ileNome, endereco: ileEndereco });

  const prefix =
    fileNamePrefix ?? (isCaixa ? 'fluxo-caixa' : isFluxo ? 'fluxo-valores-pagos' : 'relatorio-cobrancas');
  doc.save(`${prefix}-${Date.now()}.pdf`);
}
