/**
 * Dados de exemplo do modo de teste. Logins (todos com a senha "teste123"):
 *   associacao@teste.com  → área da associação
 *   casa@teste.com        → administrador da "Casa de Exemplo" (ativa, com dados)
 *   zelador@teste.com     → equipe da Casa de Exemplo (sem acesso ao financeiro)
 *   teste@teste.com       → administrador de uma casa em teste grátis (termina em 5 dias)
 *   aguardando@teste.com  → casa aguardando liberação
 * Portal do membro (/casa-exemplo): CPF 111.222.333-44 e nascimento 10/05/1990.
 */
import { agoraIso, hojeIso, registrarSemeador, Row, tabela } from './store';
import { completarNova, depoisDeGravar } from './regras';
import { criarUsuario } from './auth';
import { fullPermissions, semearTerreiro } from './funcoesBanco';

export const SENHA_TESTE = 'teste123';

export const LOGINS_TESTE = [
  { email: 'associacao@teste.com', papel: 'Associação' },
  { email: 'casa@teste.com', papel: 'Dirigente da Casa de Exemplo' },
  { email: 'zelador@teste.com', papel: 'Equipe da Casa de Exemplo (sem financeiro)' },
  { email: 'teste@teste.com', papel: 'Casa em teste grátis' },
  { email: 'aguardando@teste.com', papel: 'Casa aguardando liberação' },
];

export const PORTAL_TESTE = { slug: 'casa-exemplo', cpf: '111.222.333-44', nascimento: '10/05/1990' };

/** Atalhos das telas de entrada (portal e agendar) — pessoas que existem nos dados de exemplo. */
export const ENTRADAS_PORTAL_TESTE = [
  { rotulo: 'Maria da Silva (CPF)', ident: '111.222.333-44', nascimento: '1990-05-10' },
  { rotulo: 'João Pereira (e-mail)', ident: 'joao@exemplo.com', nascimento: '1985-11-02' },
];
export const ENTRADAS_AGENDAR_TESTE = {
  ja: [
    { rotulo: 'Roberta Mendes (cliente)', nome: 'Roberta Mendes', nascimento: '1988-07-12' },
    { rotulo: 'Maria da Silva (filha da casa)', nome: 'Maria da Silva', nascimento: '1990-05-10' },
  ],
  novo: { rotulo: 'Cliente novo de exemplo', nome: 'Cliente de Teste Souza', nascimento: '1993-03-03', whatsapp: '51990001234', email: 'cliente.teste@exemplo.com' },
};

function add(t: string, linha: Row, tid: string | null): Row {
  const r = completarNova(t, linha, tid, null);
  tabela(t).push(r);
  depoisDeGravar(t, 'insert', r, null, null);
  return r;
}

function dia(deslocamento: number): string {
  const d = new Date();
  d.setDate(d.getDate() + deslocamento);
  return hojeIso(d);
}

function quando(deslocamentoDias: number, hora: number): string {
  const d = new Date();
  d.setDate(d.getDate() + deslocamentoDias);
  d.setHours(hora, 0, 0, 0);
  return d.toISOString();
}

function casa(nome: string, slug: string, extra: Row): string {
  const t = add('terreiros', { nome, cidade: 'Porto Alegre', uf: 'RS', linhas: ['Nação', 'Umbanda'], ...extra }, null);
  semearTerreiro(t.id, slug);
  return t.id;
}

function dirigente(tid: string, email: string, nome: string, admin = true, permissoes: Row = fullPermissions()): string {
  const id = criarUsuario(email, SENHA_TESTE, nome);
  add('profiles', { user_id: id, terreiro_id: tid, email, nome_exibicao: nome, is_admin: admin, ativo: true, permissions: permissoes }, tid);
  return id;
}

export function semear(): void {
  const assoc = criarUsuario('associacao@teste.com', SENHA_TESTE, 'Diretoria da Associação');
  tabela('associacao_admins').push({ user_id: assoc, nome: 'Diretoria da Associação', email: 'associacao@teste.com', created_at: agoraIso() });

  /* ── Casa de Exemplo (ativa, com movimento) ── */
  const tid = casa('Casa de Exemplo de Oxum e Xangô', 'casa-exemplo', {
    status: 'ativa', liberado_em: agoraIso(), plano: 'ate_25', filhos_estimado: 20,
    dirigente_nome: 'Mãe Joana de Oxum', dirigente_email: 'casa@teste.com', dirigente_telefone: '51999990000',
  });
  const cfg = tabela('configuracoes_terreiro').find((c) => c.terreiro_id === tid)!;
  Object.assign(cfg, {
    whatsapp: '51999990000', chave_pix: 'casa@teste.com', chave_pix_tipo: 'email', mensalidade_valor: 30,
    cep: '90010000', logradouro: 'Rua dos Andradas', numero: '100', bairro: 'Centro', cidade: 'Porto Alegre', uf: 'RS',
  });
  const mae = dirigente(tid, 'casa@teste.com', 'Mãe Joana de Oxum');
  const permZelador = fullPermissions();
  for (const k of ['caixa', 'cobrancas', 'acessos', 'dados_ile', 'restaurar']) permZelador[k] = { c: false, r: false, u: false, d: false, s: false };
  const zel = dirigente(tid, 'zelador@teste.com', 'Pai Carlos de Ogum', false, permZelador);
  add('agenda_atendentes', { nome: 'Mãe Joana de Oxum', user_id: mae, ordem: 1, whatsapp: '51999990000' }, tid);
  add('agenda_atendentes', { nome: 'Pai Carlos de Ogum', user_id: zel, ordem: 2, whatsapp: '51988880000' }, tid);

  const ano = new Date().getFullYear();
  const mesAtual = new Date().getMonth() + 1;
  const membros = [
    { nome: 'Maria da Silva', cpf: '11122233344', data_nascimento: '1990-05-10', contato: '51991110001', email: 'maria@exemplo.com', signo: 'Touro' },
    { nome: 'João Pereira Santos', cpf: '22233344455', data_nascimento: '1985-11-02', contato: '51991110002', email: 'joao@exemplo.com', signo: 'Escorpião' },
    { nome: 'Ana Beatriz Costa', cpf: '33344455566', data_nascimento: hojeIso().replace(/^\d{4}/, '1995'), contato: '51991110003', email: null, signo: null },
    { nome: 'Carlos Eduardo Lima', cpf: null, data_nascimento: '1978-03-21', contato: '51991110004', email: null, signo: 'Áries' },
    { nome: 'Fernanda Rocha', cpf: '55566677788', data_nascimento: '2000-08-15', contato: '51991110005', email: 'fernanda@exemplo.com', signo: 'Leão' },
  ];
  const orixa = (nome: string) => tabela('orixas').find((o) => o.terreiro_id === tid && o.nome === nome)?.id;
  const pessoas = membros.map((m, i) => add('pessoas', { ...m, data_entrada: `${ano}-01-0${i + 1}`, obs: null }, tid));
  add('cadastro_orixas', { pessoa_id: pessoas[0].id, orixa_cabeca_id: orixa('Oxum'), orixa_corpo_id: orixa('Xangô'), data_feitura: `${ano - 3}-02-02` }, tid);
  add('cadastro_orixas', { pessoa_id: pessoas[1].id, orixa_cabeca_id: orixa('Ogum'), orixa_corpo_id: orixa('Iemanjá') }, tid);
  add('exus', { pessoa_id: pessoas[0].id, exu_nome: 'Exu Tranca Rua', exu_ordem: 1 }, tid);
  add('umbanda', { pessoa_id: pessoas[1].id, umbanda_nome: 'Caboclo Sete Flechas', umbanda_ordem: 1 }, tid);

  // Mensalidades do ano: pagas até dois meses atrás (menos a da Ana), em aberto depois
  pessoas.forEach((p, i) => {
    for (let mes = 1; mes <= mesAtual; mes += 1) {
      const paga = mes <= mesAtual - 2 && !(i === 2 && mes >= mesAtual - 4);
      add('mensalidades', {
        pessoa_id: p.id, ano, mes, valor: 30, status: paga ? 'pago' : 'aberto',
        data_pagamento: paga ? `${ano}-${String(mes).padStart(2, '0')}-10` : null, forma_pagamento: paga ? 'Pix' : null,
      }, tid);
    }
  });

  const obrig = add('cobrancas', { pessoa_id: pessoas[1].id, membro: pessoas[1].nome, descricao: 'Obrigação de Ogum', tipo: 'obrigacao', valor_total: 600, vencimento: dia(20) }, tid);
  add('cobranca_pagamentos', { cobranca_id: obrig.id, pessoa_id: pessoas[1].id, valor: 200, data_pagamento: dia(-15), forma_pagamento: 'Pix' }, tid);
  add('cobrancas', { pessoa_id: pessoas[3].id, membro: pessoas[3].nome, descricao: 'Feitura (parcela 1/3)', tipo: 'obrigacao', valor_total: 400, vencimento: dia(-5) }, tid);

  add('caixa_lancamentos', { data: dia(-10), tipo: 'saida', categoria: 'Despesa', descricao: 'Velas e flores', valor: 85, forma_pagamento: 'Dinheiro' }, tid);
  add('caixa_lancamentos', { data: dia(-3), tipo: 'entrada', categoria: 'Tambor', descricao: 'Contribuição do tambor', valor: 150, forma_pagamento: 'Pix' }, tid);

  add('eventos', { nome: 'Festa de Oxum', data: dia(8), hora: '20:00:00', local: 'Salão da casa', descricao: 'Festa anual com tambor.', tipo: 'nacao' }, tid);
  add('eventos', { nome: 'Gira de Umbanda', data: dia(3), hora: '19:30:00', local: 'Salão da casa', descricao: 'Gira aberta com atendimento.', tipo: 'umbanda' }, tid);

  add('catalogo', { nome: 'Jogo de búzios', categoria: 'Jogos', valor: 150, descricao: 'Consulta com o sacerdote', variacoes: JSON.stringify([{ nome: 'Completo', valor: 150 }, { nome: 'Pergunta única', valor: 60 }]), ordem: 1 }, tid);
  add('catalogo', { nome: 'Banho de ervas', categoria: 'Banhos', valor: 40, descricao: 'Preparado na casa', variacoes: JSON.stringify([{ nome: 'Descarrego', valor: 40 }, { nome: 'Prosperidade', valor: 50 }]), ordem: 2 }, tid);
  add('catalogo', { nome: 'Velas', categoria: 'Produtos', valor: 15, descricao: 'Vela de 7 dias', variacoes: '[]', ordem: 3 }, tid);

  add('comunicados', { titulo: 'Bem-vindos ao portal', texto: 'Aqui vocês acompanham comunicados, calendário, mensalidades e podem agendar atendimentos.', fixado: true }, tid);
  add('comunicados', { titulo: 'Festa de Oxum', texto: 'Contamos com todos para ajudar na arrumação a partir das 14h.' }, tid);

  const cliente = add('clientes', { nome: 'Roberta Mendes', data_nascimento: '1988-07-12', whatsapp: '51997770000', email: null, obs: 'Prefere atendimento à tarde.' }, tid);
  add('cliente_visitas', { cliente_id: cliente.id, data: dia(-20), resumo: 'Jogo de búzios', valor: 150, pago: true, forma_pagamento: 'Pix' }, tid);
  add('agenda_compromissos', { titulo: 'Jogo de búzios · Roberta Mendes', inicio: quando(1, 15), fim: quando(1, 16), cliente_id: cliente.id, tipo: 'Atendimento', origem: 'painel' }, tid);
  add('agenda_compromissos', { titulo: 'Reunião da diretoria', inicio: quando(2, 19), fim: quando(2, 20), tipo: 'Compromisso', origem: 'painel' }, tid);

  add('membro_cadastro_pendentes', {
    link_id: tabela('membro_cadastro_links').find((l) => l.terreiro_id === tid)!.id, nome: 'Paulo Henrique Souza',
    data_nascimento: '1999-01-30', contato: '51991110009', email: 'paulo@exemplo.com', payload: {}, status: 'pendente',
  }, tid);
  add('dashboard_notificacoes', { tipo: 'membro_cadastro', titulo: 'Novo cadastro de membro', corpo: 'Ficha enviada por Paulo Henrique Souza — aguardando aprovação.' }, tid);

  /* ── Casa em teste grátis (termina em 5 dias) ── */
  const tTeste = casa('Terreiro Caboclo Sete Flechas', 'sete-flechas', {
    status: 'teste', teste_ate: dia(5), liberado_em: agoraIso(), filhos_estimado: 40,
    dirigente_nome: 'Pai Roberto de Xangô', dirigente_email: 'teste@teste.com', dirigente_telefone: '51977770000', cidade: 'Canoas',
  });
  dirigente(tTeste, 'teste@teste.com', 'Pai Roberto de Xangô');

  /* ── Casa aguardando liberação ── */
  const tAg = casa('Ilê Axé Iemanjá Bomi', 'ile-iemanja-bomi', {
    status: 'aguardando', filhos_estimado: 12,
    dirigente_nome: 'Mãe Sandra de Iemanjá', dirigente_email: 'aguardando@teste.com', dirigente_telefone: '51966660000', cidade: 'Pelotas',
  });
  dirigente(tAg, 'aguardando@teste.com', 'Mãe Sandra de Iemanjá');
}

registrarSemeador(() => semear());
