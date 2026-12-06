/**
 * Dados públicos da Caverna Mística usados no site.
 * Tudo o que ainda não foi confirmado com a loja aparece como "[a confirmar]".
 */
export const A_CONFIRMAR = '[a confirmar]';

export const LOJA = {
  nome: 'Caverna Mística',
  bio: 'Cristais, rituais e aromaterapia. Produtos para equilíbrio e proteção energética.',
  endereco: 'Av. Júlio de Castilhos, 2729, térreo',
  bairro: 'São Pelegrino',
  cidade: 'Caxias do Sul/RS',
  cep: '95010-005',
  telefone: '(54) 3220-4605',
  whatsapp: '555432204605',
  instagram: '@caverna_mistica',
  instagramUrl: 'https://www.instagram.com/caverna_mistica/',
  linktree: 'linktr.ee/caverna.mistica',
  linktreeUrl: 'https://linktr.ee/caverna.mistica',
  mapaUrl:
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent('Av. Júlio de Castilhos, 2729, São Pelegrino, Caxias do Sul - RS, 95010-005'),
  email: A_CONFIRMAR,
  horarios: A_CONFIRMAR,
};

/** Itens que a loja divulga publicamente (sem preço: valores a confirmar). */
export const VITRINE: Array<{ id: string; nome: string; icone: string }> = [
  { id: 'cristais', nome: 'Cristais', icone: 'cristal' },
  { id: 'incensos', nome: 'Incensos', icone: 'incenso' },
  { id: 'incensarios', nome: 'Incensários', icone: 'incensario' },
  { id: 'amuletos', nome: 'Amuletos', icone: 'amuleto' },
  { id: 'banhos', nome: 'Banhos', icone: 'banho' },
  { id: 'sprays', nome: 'Sprays', icone: 'spray' },
  { id: 'kits', nome: 'Kits', icone: 'kit' },
  { id: 'pendulos', nome: 'Pêndulos', icone: 'pendulo' },
];

export function linkWhatsLoja(texto: string): string {
  return `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(texto)}`;
}
