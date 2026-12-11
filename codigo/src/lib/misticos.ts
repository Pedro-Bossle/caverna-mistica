/**
 * Conteúdo das partes interativas do site: cristal de cada signo e as cartas do "Tire uma carta".
 * As associações signo → cristal seguem a tradição mais comum; a loja pode trocar qualquer uma aqui.
 */

export type Signo = {
  id: string;
  nome: string;
  simbolo: string;
  datas: string;
  cristal: string;
  frase: string;
  /** cor do cristal no desenho */
  cor: string;
};

export const SIGNOS: Signo[] = [
  { id: 'aries', nome: 'Áries', simbolo: '♈', datas: '21/3 a 19/4', cristal: 'Cornalina', frase: 'Coragem e energia para começar o que você quer.', cor: '#d9531e' },
  { id: 'touro', nome: 'Touro', simbolo: '♉', datas: '20/4 a 20/5', cristal: 'Quartzo rosa', frase: 'Amor-próprio, calma e carinho com quem está perto.', cor: '#e58fa6' },
  { id: 'gemeos', nome: 'Gêmeos', simbolo: '♊', datas: '21/5 a 20/6', cristal: 'Citrino', frase: 'Clareza nas ideias e boa conversa.', cor: '#e8a817' },
  { id: 'cancer', nome: 'Câncer', simbolo: '♋', datas: '21/6 a 22/7', cristal: 'Pedra da lua', frase: 'Acolhimento, intuição e equilíbrio das emoções.', cor: '#b9c4d8' },
  { id: 'leao', nome: 'Leão', simbolo: '♌', datas: '23/7 a 22/8', cristal: 'Olho de tigre', frase: 'Confiança em si e proteção.', cor: '#b47a1f' },
  { id: 'virgem', nome: 'Virgem', simbolo: '♍', datas: '23/8 a 22/9', cristal: 'Amazonita', frase: 'Foco, equilíbrio e menos ansiedade.', cor: '#3fb3a2' },
  { id: 'libra', nome: 'Libra', simbolo: '♎', datas: '23/9 a 22/10', cristal: 'Lepidolita', frase: 'Harmonia e paz nas relações.', cor: '#a07ac2' },
  { id: 'escorpiao', nome: 'Escorpião', simbolo: '♏', datas: '23/10 a 21/11', cristal: 'Obsidiana', frase: 'Proteção e força para transformar.', cor: '#3b3446' },
  { id: 'sagitario', nome: 'Sagitário', simbolo: '♐', datas: '22/11 a 21/12', cristal: 'Turquesa', frase: 'Sorte, alegria e vontade de ir além.', cor: '#22b2bd' },
  { id: 'capricornio', nome: 'Capricórnio', simbolo: '♑', datas: '22/12 a 19/1', cristal: 'Ônix', frase: 'Firmeza, disciplina e pés no chão.', cor: '#2c2a33' },
  { id: 'aquario', nome: 'Aquário', simbolo: '♒', datas: '20/1 a 18/2', cristal: 'Ametista', frase: 'Intuição, serenidade e boas noites de sono.', cor: '#7a2c9f' },
  { id: 'peixes', nome: 'Peixes', simbolo: '♓', datas: '19/2 a 20/3', cristal: 'Água-marinha', frase: 'Sensibilidade com tranquilidade.', cor: '#69c3dc' },
];

export type Arcano = { numero: string; nome: string; frase: string };

/** Os 22 arcanos maiores, com uma frase curta de cada (texto próprio). */
export const ARCANOS: Arcano[] = [
  { numero: '0', nome: 'O Louco', frase: 'Um começo novo pede coragem e leveza.' },
  { numero: 'I', nome: 'O Mago', frase: 'Você já tem o que precisa para começar.' },
  { numero: 'II', nome: 'A Sacerdotisa', frase: 'Escute a sua intuição antes de decidir.' },
  { numero: 'III', nome: 'A Imperatriz', frase: 'Tempo de cuidar, criar e florescer.' },
  { numero: 'IV', nome: 'O Imperador', frase: 'Organize a base, e o resto se firma.' },
  { numero: 'V', nome: 'O Hierofante', frase: 'Um bom conselho pode abrir caminhos.' },
  { numero: 'VI', nome: 'Os Enamorados', frase: 'Uma escolha do coração está diante de você.' },
  { numero: 'VII', nome: 'O Carro', frase: 'Siga em frente com foco e direção.' },
  { numero: 'VIII', nome: 'A Força', frase: 'Paciência também é uma forma de força.' },
  { numero: 'IX', nome: 'O Eremita', frase: 'Um momento de silêncio traz respostas.' },
  { numero: 'X', nome: 'A Roda da Fortuna', frase: 'As coisas estão se movendo a seu favor.' },
  { numero: 'XI', nome: 'A Justiça', frase: 'Equilíbrio e verdade guiam o próximo passo.' },
  { numero: 'XII', nome: 'O Enforcado', frase: 'Olhar por outro ângulo muda tudo.' },
  { numero: 'XIII', nome: 'A Morte', frase: 'Algo termina para dar espaço ao novo.' },
  { numero: 'XIV', nome: 'A Temperança', frase: 'Misture calma e constância.' },
  { numero: 'XV', nome: 'O Diabo', frase: 'Repare no que prende você, e solte.' },
  { numero: 'XVI', nome: 'A Torre', frase: 'Uma mudança rápida limpa o caminho.' },
  { numero: 'XVII', nome: 'A Estrela', frase: 'Esperança e renovação estão por perto.' },
  { numero: 'XVIII', nome: 'A Lua', frase: 'Nem tudo está claro ainda: vá com calma.' },
  { numero: 'XIX', nome: 'O Sol', frase: 'Alegria, clareza e energia boa.' },
  { numero: 'XX', nome: 'O Julgamento', frase: 'Hora de despertar para um novo ciclo.' },
  { numero: 'XXI', nome: 'O Mundo', frase: 'Um ciclo se completa, e bem.' },
];
