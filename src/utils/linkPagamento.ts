/**
 * Link de cobrança da própria casa: abre /<casa>/pagar com QR Pix e copia e cola
 * já com o valor. Funciona com qualquer banco (a chave vem de Dados da casa,
 * nunca do link), então o link só serve para pagar a casa.
 */
import { urlCasa } from '../lib/plataforma';

const LIMITE_VALOR = 100000;

export type DadosLinkPagamento = {
  valor: number;
  descricao?: string | null;
  /** Primeiro nome de quem paga (aparece na página). */
  nome?: string | null;
};

export function montarLinkPagamento({ valor, descricao, nome }: DadosLinkPagamento): string {
  const p = new URLSearchParams();
  p.set('v', (Math.round(Number(valor) * 100) / 100).toFixed(2));
  if (descricao?.trim()) p.set('d', descricao.trim().slice(0, 80));
  if (nome?.trim()) p.set('n', nome.trim().split(/\s+/)[0].slice(0, 30));
  return `${urlCasa('pagar')}?${p.toString()}`;
}

/** Lê e valida os parâmetros da página /pagar. */
export function lerLinkPagamento(search: string): DadosLinkPagamento | null {
  const p = new URLSearchParams(search);
  const valor = Number(String(p.get('v') ?? '').replace(',', '.'));
  if (!Number.isFinite(valor) || valor <= 0 || valor > LIMITE_VALOR) return null;
  const limpa = (s: string | null, max: number) =>
    String(s ?? '')
      .split('')
      .filter((c) => c.charCodeAt(0) >= 32 && c !== '<' && c !== '>')
      .join('')
      .trim()
      .slice(0, max) || null;
  return { valor: Math.round(valor * 100) / 100, descricao: limpa(p.get('d'), 80), nome: limpa(p.get('n'), 30) };
}
