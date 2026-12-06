/**
 * Edge Functions (supabase.functions.invoke) no modo de teste.
 * Mesmas regras de supabase/functions/*, sem envio de e-mail: a senha provisória volta na resposta.
 */
import { agoraIso, hojeIso, Row, salvar, tabela } from './store';
import { completarNova, depoisDeGravar } from './regras';
import { ehAssociacao, perfilDe, usuarioLogadoId } from './contexto';
import { apagarUsuario, criarUsuario, emailJaUsado } from './auth';
import { fullPermissions, semearTerreiro } from './funcoesBanco';

type Resposta = { data: unknown; error: unknown };

function falha(status: number, mensagem: string): Resposta {
  const corpo = { error: mensagem };
  return {
    data: corpo,
    error: {
      name: 'FunctionsHttpError',
      message: mensagem,
      context: { status, json: async () => corpo, text: async () => JSON.stringify(corpo) },
    },
  };
}

const ok = (data: Row): Resposta => ({ data, error: null });

function senhaProvisoria(): string {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => a[x % a.length]).join('');
}

function gravar(t: string, linha: Row, tid: string | null): Row {
  const r = completarNova(t, linha, tid, usuarioLogadoId());
  tabela(t).push(r);
  depoisDeGravar(t, 'insert', r, null, usuarioLogadoId());
  return r;
}

const FUNCOES: Record<string, (b: Row) => Resposta> = {
  'criar-acesso'(body) {
    const ator = perfilDe(usuarioLogadoId());
    if (!ator?.is_admin || ator.ativo === false || !ator.terreiro_id) return falha(403, 'Apenas administradores podem criar acessos.');
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return falha(400, 'Informe um e-mail válido.');
    if (emailJaUsado(email)) return falha(409, 'Já existe um acesso com este e-mail (nesta ou em outra casa).');
    const nome = String(body.nome_exibicao ?? '').trim() || null;
    const isAdmin = body.is_admin !== false;
    const senha = senhaProvisoria();
    const userId = criarUsuario(email, senha, nome);
    gravar('profiles', { user_id: userId, terreiro_id: ator.terreiro_id, email, nome_exibicao: nome, is_admin: isAdmin, ativo: true, permissions: isAdmin ? fullPermissions() : {} }, ator.terreiro_id);
    tabela('password_change_required').push({ user_id: userId, required_at: agoraIso(), completed_at: null });
    salvar();
    return ok({ ok: true, user_id: userId, email, email_enviado: false, email_erro: 'Modo de teste: e-mails não são enviados.', senha_temporaria: senha });
  },

  'excluir-acesso'(body) {
    const uid = usuarioLogadoId();
    const ator = perfilDe(uid);
    if (!ator?.is_admin || ator.ativo === false || !ator.terreiro_id) return falha(403, 'Apenas administradores podem excluir acessos.');
    const alvoId = String(body.user_id ?? '');
    if (!alvoId) return falha(400, 'Informe o utilizador a excluir.');
    if (alvoId === uid) return falha(400, 'Não é possível excluir o próprio acesso.');
    const perfis = tabela('profiles');
    const alvo = perfis.find((p) => p.user_id === alvoId);
    if (!alvo || alvo.terreiro_id !== ator.terreiro_id) return falha(404, 'Acesso não encontrado.');
    if (alvo.is_admin && !perfis.some((p) => p.user_id !== alvoId && p.terreiro_id === ator.terreiro_id && p.is_admin && p.ativo !== false)) {
      return falha(400, 'Não é possível excluir o único administrador ativo.');
    }
    perfis.splice(perfis.indexOf(alvo), 1);
    apagarUsuario(alvoId);
    return ok({ ok: true, user_id: alvoId, email: alvo.email, nome_exibicao: alvo.nome_exibicao });
  },

  'criar-terreiro'(body) {
    const daAssociacao = ehAssociacao();
    const texto = (v: unknown, max: number) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);
    const nome = texto(body.nome, 120);
    const dirigente = texto(body.dirigente_nome, 120);
    const email = texto(body.dirigente_email, 160).toLowerCase();
    const telefone = String(body.dirigente_telefone ?? '').replace(/\D/g, '').slice(0, 13);
    if (nome.length < 3) return falha(400, 'Informe o nome da casa.');
    if (dirigente.split(/\s+/).length < 2) return falha(400, 'Informe nome e sobrenome do dirigente.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return falha(400, 'Informe um e-mail válido.');
    if (telefone.length < 10) return falha(400, 'Informe o WhatsApp com DDD.');
    if (emailJaUsado(email)) return falha(409, 'Este e-mail já tem acesso na plataforma. Use outro e-mail para o dirigente.');
    const status = daAssociacao && ['aguardando', 'teste', 'ativa'].includes(String(body.status)) ? String(body.status) : 'aguardando';
    const fimTeste = new Date();
    fimTeste.setDate(fimTeste.getDate() + 30);
    const casa = gravar('terreiros', {
      nome, status, teste_ate: status === 'teste' ? hojeIso(fimTeste) : null, liberado_em: status === 'aguardando' ? null : agoraIso(),
      linhas: Array.isArray(body.linhas) ? body.linhas : [], dirigente_nome: dirigente, dirigente_email: email, dirigente_telefone: telefone,
      cidade: texto(body.cidade, 80) || null, uf: texto(body.uf, 2).toUpperCase() || null,
      filhos_estimado: body.filhos_estimado == null ? null : Number(body.filhos_estimado), obs: daAssociacao ? texto(body.obs, 1000) || null : null,
    }, null);
    semearTerreiro(casa.id);
    const senha = senhaProvisoria();
    const userId = criarUsuario(email, senha, dirigente);
    gravar('profiles', { user_id: userId, terreiro_id: casa.id, email, nome_exibicao: dirigente, is_admin: true, ativo: true, permissions: fullPermissions() }, casa.id);
    tabela('password_change_required').push({ user_id: userId, required_at: agoraIso(), completed_at: null });
    const cfg = tabela('configuracoes_terreiro').find((c) => c.terreiro_id === casa.id)!;
    cfg.whatsapp = telefone;
    gravar('agenda_atendentes', { nome: dirigente, user_id: userId, ordem: 1, whatsapp: telefone }, casa.id);
    salvar();
    return ok({ ok: true, id: casa.id, slug: cfg.portal_slug, email_enviado: false, senha_temporaria: senha });
  },

  'enviar-email'() {
    return falha(503, 'Modo de teste: os e-mails não são enviados. Use o botão de WhatsApp ou copie a mensagem.');
  },

  'avisar-cadastro-membro'() {
    return ok({ ok: true, skipped: true, reason: 'modo_teste' });
  },

  'enviar-redefinicao-senha'() {
    return ok({ ok: true });
  },
};

export async function invocarFuncao(nome: string, opcoes?: { body?: Row }): Promise<Resposta> {
  await Promise.resolve();
  const fn = FUNCOES[nome];
  if (!fn) return falha(404, `Função ${nome} não existe no modo de teste`);
  try {
    return fn(opcoes?.body ?? {});
  } catch (e) {
    return falha(500, e instanceof Error ? e.message : 'Erro inesperado');
  }
}
