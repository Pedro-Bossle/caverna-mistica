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
/** Fotos de exemplo (Unsplash) até a loja mandar as fotos dela: ficam em public/img/produtos/<id>.webp. */
const foto = (id: string) => `${process.env.PUBLIC_URL}/img/produtos/${id}.webp`;

export const VITRINE: Array<{ id: string; nome: string; icone: string; foto: string }> = [
  { id: 'cristais', nome: 'Cristais', icone: 'cristal', foto: foto('cristais') },
  { id: 'incensos', nome: 'Incensos', icone: 'incenso', foto: foto('incensos') },
  { id: 'incensarios', nome: 'Incensários', icone: 'incensario', foto: foto('incensarios') },
  { id: 'amuletos', nome: 'Amuletos', icone: 'amuleto', foto: foto('amuletos') },
  { id: 'banhos', nome: 'Banhos', icone: 'banho', foto: foto('banhos') },
  { id: 'sprays', nome: 'Sprays', icone: 'spray', foto: foto('sprays') },
  { id: 'kits', nome: 'Kits', icone: 'kit', foto: foto('kits') },
  { id: 'pendulos', nome: 'Pêndulos', icone: 'pendulo', foto: foto('pendulos') },
];

export function linkWhatsLoja(texto: string): string {
  return `https://wa.me/${LOJA.whatsapp}?text=${encodeURIComponent(texto)}`;
}
