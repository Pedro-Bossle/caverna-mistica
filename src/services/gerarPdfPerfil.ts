import { jsPDF } from 'jspdf';
import { nomeCasa } from '../lib/plataforma';
import autoTable from 'jspdf-autotable';
import { prepararTextoPdf } from '../utils/pdfTexto';
import { PDF_COR, PDF_GAP, PDF_MARGEM, PDF_RODAPE, cabecalho, carimbo, cartao, cartaoNumero, estiloTabela, larguraUtil, tituloSecao } from '../utils/pdfTema';

export interface DadosPdfMembro {
  nome: string;
  nascimento: string;
  cpf?: string;
  entrada?: string;
  signo: string;
  telefone: string;
  email: string;
  observacoes?: string;
  cabeca: { orisa: string; qualidade: string; sobrenome: string; digina: string; reza: string; dataBori?: string };
  corpo: { orisa: string; qualidade: string; sobrenome: string; digina: string; reza: string };
  passagem: { orisa: string; qualidade: string; sobrenome: string; digina: string; reza: string };
  saida: { orisa: string; qualidade: string; sobrenome: string; digina: string; reza: string };
  orunmila: Array<{
    orisa: string;
    qualidade: string;
    sobrenome: string;
    digina: string;
    feitura: string;
    historico: Array<{ data: string; descricao: string }>;
  }>;
  exus: Array<{ nome: string; feitura: string }>;
  entidades: Array<{ nome: string; feitura: string }>;
  cobrancas: Array<{ nome: string; data: string; descricao: string; valor: number }>;
  totalDevido: number;
  logoBase64?: string | null;
}

type Campo = { rotulo: string; valor: string };

export const gerarPdfPerfil = (dados: DadosPdfMembro): void => {
  const doc = prepararTextoPdf(new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }));
  const pageH = doc.internal.pageSize.getHeight();
  const W = larguraUtil(doc);
  const X = PDF_MARGEM;
  const LIMITE = pageH - PDF_RODAPE - 4;
  const ROTULO_W = 24;
  let y = cabecalho(doc, {
    ileNome: nomeCasa(),
    titulo: 'Ficha do membro',
    subtitulo: dados.nome,
    logoBase64: dados.logoBase64,
  });

  const garantir = (h: number) => {
    if (y + h <= LIMITE) return;
    doc.addPage();
    y = PDF_MARGEM + 2;
  };

  const vazio = (v?: string | null) => !v || v === '—' || v === '-';

  /** Mede (ou desenha) um cartão com título e linhas "rótulo  valor". */
  const cartaoCampos = (x: number, cy: number, w: number, titulo: string, campos: Campo[], desenhar: boolean): number => {
    const validos = campos.filter((c) => !vazio(c.valor));
    const linhas = validos.map((c) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      return { ...c, partes: doc.splitTextToSize(c.valor, w - 8 - ROTULO_W) as string[] };
    });
    const corpoH = linhas.length ? linhas.reduce((s, l) => s + l.partes.length * 4.2 + 1.4, 0) : 5;
    const h = 11 + corpoH + 2;
    if (!desenhar) return h;

    cartao(doc, x, cy, w, h, { fundo: PDF_COR.creme });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...PDF_COR.bordo);
    doc.text(titulo, x + 4, cy + 7);

    let ly = cy + 12.5;
    if (!linhas.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...PDF_COR.suave);
      doc.text('Sem registro', x + 4, ly);
      return h;
    }
    for (const l of linhas) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...PDF_COR.suave);
      doc.text(l.rotulo, x + 4, ly);
      doc.setFontSize(9);
      doc.setTextColor(...PDF_COR.texto);
      doc.text(l.partes, x + 4 + ROTULO_W, ly);
      ly += l.partes.length * 4.2 + 1.4;
    }
    return h;
  };

  /** Coloca cartões em grade de N colunas, quebrando página quando preciso. */
  const grade = (itens: Array<{ titulo: string; campos: Campo[] }>, colunas: number) => {
    const w = (W - PDF_GAP * (colunas - 1)) / colunas;
    for (let i = 0; i < itens.length; i += colunas) {
      const linha = itens.slice(i, i + colunas);
      const h = Math.max(...linha.map((it) => cartaoCampos(0, 0, w, it.titulo, it.campos, false)));
      garantir(h);
      const topo = y;
      linha.forEach((it, j) => {
        const x = X + j * (w + PDF_GAP);
        // Cartões da mesma linha com a mesma altura
        cartao(doc, x, topo, w, h, { fundo: PDF_COR.creme });
        cartaoCampos(x, topo, w, it.titulo, it.campos, true);
      });
      y = topo + h + PDF_GAP;
    }
  };

  const secao = (texto: string) => {
    garantir(14);
    y = tituloSecao(doc, texto, y + 3) + 1;
  };

  // Dados pessoais (bento: nome largo + cartões menores)
  grade(
    [
      {
        titulo: 'Dados pessoais',
        campos: [
          { rotulo: 'CPF', valor: dados.cpf || '—' },
          { rotulo: 'Nascimento', valor: dados.nascimento },
          { rotulo: 'Signo', valor: dados.signo },
          { rotulo: 'Entrada', valor: dados.entrada || '—' },
        ],
      },
      {
        titulo: 'Contato',
        campos: [
          { rotulo: 'Telefone', valor: dados.telefone },
          { rotulo: 'E-mail', valor: dados.email },
        ],
      },
    ],
    2,
  );
  if (!vazio(dados.observacoes)) grade([{ titulo: 'Observações', campos: [{ rotulo: '', valor: dados.observacoes || '' }] }], 1);

  secao('Orisás');
  const bloco = (titulo: string, b: DadosPdfMembro['corpo'], extra: Campo[] = []) => ({
    titulo,
    campos: [
      { rotulo: 'Orisá', valor: b.orisa },
      { rotulo: 'Qualidade', valor: b.qualidade },
      { rotulo: 'Sobrenome', valor: b.sobrenome },
      { rotulo: 'Digina', valor: b.digina },
      ...extra,
      { rotulo: 'Reza', valor: b.reza },
    ],
  });
  grade(
    [
      bloco('Cabeça', dados.cabeca, [{ rotulo: 'Bori', valor: dados.cabeca.dataBori || '—' }]),
      bloco('Corpo', dados.corpo),
      bloco('Passagem', dados.passagem),
      bloco('Saída', dados.saida),
    ],
    2,
  );

  if (dados.orunmila.length > 0) {
    secao('Orumalé');
    grade(
      dados.orunmila.map((e, i) => ({
        titulo: e.orisa && !vazio(e.orisa) ? e.orisa : `Entrada ${i + 1}`,
        campos: [
          { rotulo: 'Qualidade', valor: e.qualidade },
          { rotulo: 'Sobrenome', valor: e.sobrenome },
          { rotulo: 'Digina', valor: e.digina },
          { rotulo: 'Feitura', valor: e.feitura },
          ...e.historico.map((h) => ({ rotulo: h.data, valor: h.descricao })),
        ],
      })),
      2,
    );
  }

  if (dados.exus.length > 0 || dados.entidades.length > 0) {
    secao('Quimbanda e Umbanda');
    grade(
      [
        { titulo: 'Quimbanda', campos: dados.exus.map((e) => ({ rotulo: e.feitura || '', valor: e.nome })) },
        { titulo: 'Umbanda', campos: dados.entidades.map((e) => ({ rotulo: e.feitura || '', valor: e.nome })) },
      ],
      2,
    );
  }

  secao('Cobranças');
  if (dados.cobrancas.length) {
    autoTable(doc, {
      ...(estiloTabela() as object),
      startY: y,
      head: [['Data', 'Descrição', 'Valor']],
      body: dados.cobrancas.map((c) => [c.data, c.descricao || c.nome, `R$ ${c.valor.toFixed(2).replace('.', ',')}`]),
      columnStyles: { 0: { cellWidth: 26 }, 2: { cellWidth: 32, halign: 'right', fontStyle: 'bold' } },
      didParseCell: (data) => {
        if (data.section === 'head' && data.column.index === 2) data.cell.styles.halign = 'right';
      },
    } as Parameters<typeof autoTable>[1]);
    y = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + PDF_GAP;
  }
  garantir(20);
  cartaoNumero(
    doc,
    X,
    y,
    W,
    20,
    'Total devido',
    `R$ ${dados.totalDevido.toFixed(2).replace('.', ',')}`,
    { destaque: dados.totalDevido > 0, corValor: PDF_COR.verde },
  );

  carimbo(doc, { ileNome: nomeCasa() });

  const valorArquivo = (dados.nome || 'perfil_membro').replace(/\s+/g, '_');
  const dataHoje = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
  doc.save(`perfil_${valorArquivo}_${dataHoje}.pdf`);
};
