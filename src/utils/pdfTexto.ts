import type { jsPDF } from 'jspdf';

/**
 * As fontes padrão do PDF (Helvetica) só têm os caracteres latinos comuns.
 * Letras do iorubá como "ṣ", "ẹ" e "ọ" saíam quebradas ("Àc¹", "Ocun").
 * Aqui tiramos só o ponto embaixo e mantemos acentos que a fonte tem (À, ù, á).
 */
export function textoPdf(s: string): string {
  if (!s) return s;
  const semPonto = s.normalize('NFD').replace(/̣/g, '').normalize('NFC');
  let out = '';
  for (const ch of semPonto) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0xff || '€‘’“”–—•…'.includes(ch)) {
      out += ch;
    } else {
      // Fora do latim básico: fica só a letra base (ex.: "ọ̀" → "ò" ou "o").
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      out += [...base].every((c) => (c.codePointAt(0) ?? 0) <= 0xff) ? base : '';
    }
  }
  return out;
}

type TextoArg = string | string[];
const limpar = (t: TextoArg): TextoArg => (Array.isArray(t) ? t.map((x) => textoPdf(String(x))) : textoPdf(String(t)));

/** Faz todo texto escrito neste PDF passar por textoPdf (inclui tabelas do autoTable). */
export function prepararTextoPdf(doc: jsPDF): jsPDF {
  const d = doc as unknown as {
    text: (...args: unknown[]) => unknown;
    splitTextToSize: (...args: unknown[]) => unknown;
    getTextWidth: (...args: unknown[]) => unknown;
    __textoPdf?: boolean;
  };
  if (d.__textoPdf) return doc;
  const text = d.text.bind(doc);
  const split = d.splitTextToSize.bind(doc);
  const width = d.getTextWidth.bind(doc);
  d.text = (t: unknown, ...rest: unknown[]) => text(typeof t === 'string' || Array.isArray(t) ? limpar(t as TextoArg) : t, ...rest);
  d.splitTextToSize = (t: unknown, ...rest: unknown[]) => split(typeof t === 'string' ? textoPdf(t) : t, ...rest);
  d.getTextWidth = (t: unknown, ...rest: unknown[]) => width(typeof t === 'string' ? textoPdf(t) : t, ...rest);
  d.__textoPdf = true;
  return doc;
}
