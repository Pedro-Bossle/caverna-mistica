import { inferirPixTipo, isPixTipo, normalizarPixChave, type PixKeyTipo } from './pix';

/**
 * Gera o "Pix copia e cola" (BR Code estático do Banco Central) com valor.
 * O mesmo texto vira o QR Code: qualquer app de banco lê e já preenche
 * chave, recebedor e valor.
 */

function campo(id: string, valor: string): string {
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

/** Remove acentos e caracteres fora do padrão (o BR Code aceita só ASCII simples). */
function limparTexto(s: string, max: number): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max)
    .trim();
}

/** CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF), exigido no campo 63. */
function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Chave no formato que o Pix espera (telefone com +55, CPF/CNPJ só números). */
function chaveParaBrCode(chave: string, tipoIn?: string | null): string {
  const tipo: PixKeyTipo = isPixTipo(tipoIn) ? tipoIn : inferirPixTipo(chave);
  const n = normalizarPixChave(tipo, chave);
  if (tipo === 'telefone') return n.startsWith('55') && n.length > 11 ? `+${n}` : `+55${n}`;
  return n;
}

export type PixCobrancaInput = {
  chave: string;
  chaveTipo?: string | null;
  /** Nome do recebedor (até 25 letras, sem acento). */
  nome: string;
  /** Cidade do recebedor (até 15 letras, sem acento). */
  cidade?: string | null;
  /** Valor em reais; sem valor, a pessoa digita no app. */
  valor?: number | null;
  /** Identificador curto (até 25 letras/números). */
  txid?: string | null;
};

export function gerarPixCopiaECola(input: PixCobrancaInput): string | null {
  const chave = chaveParaBrCode(String(input.chave ?? '').trim(), input.chaveTipo);
  if (!chave) return null;

  const nome = limparTexto(input.nome || 'ILE', 25) || 'ILE';
  const cidade = limparTexto(input.cidade || 'BRASIL', 15) || 'BRASIL';
  const txid = (input.txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
  const valor = Number(input.valor);

  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave);
  let payload =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    (Number.isFinite(valor) && valor > 0 ? campo('54', valor.toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    campo('62', campo('05', txid));
  payload += '6304';
  return payload + crc16(payload);
}
