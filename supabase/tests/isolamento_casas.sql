-- Teste de isolamento entre casas (rodar com supabase/tests/rodar.sh).
-- Cada bloco "ok: ..." confirma uma proteção; "FALHOU" indica vazamento entre casas.
\set ON_ERROR_STOP 1
\pset pager off
-- Casas e usuários
insert into auth.users values ('00000000-0000-0000-0000-00000000000a','a@x'),('00000000-0000-0000-0000-00000000000b','b@x'),('00000000-0000-0000-0000-0000000000a5','assoc@x'),('00000000-0000-0000-0000-0000000000a2','a2@x');
insert into terreiros (id, nome, status, teste_ate) values
 ('10000000-0000-0000-0000-00000000000a','Casa Alfa de Oxum','teste', current_date + 30),
 ('10000000-0000-0000-0000-00000000000b','Casa Beta','ativa', null);
insert into profiles (user_id, terreiro_id, email, is_admin, permissions) values
 ('00000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a','a@x',true, full_permissions_json()),
 ('00000000-0000-0000-0000-00000000000b','10000000-0000-0000-0000-00000000000b','b@x',true, full_permissions_json()),
 ('00000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','a2@x',false, '{}');
insert into associacao_admins (user_id) values ('00000000-0000-0000-0000-0000000000a5');
select terreiro_id, portal_slug from configuracoes_terreiro order by portal_slug;
select t.nome, (select count(*) from orixas o where o.terreiro_id=t.id) orixas, (select count(*) from qualidades q where q.terreiro_id=t.id) qual, (select count(*) from sobrenomes_orisa s where s.terreiro_id=t.id) sobr from terreiros t;

-- ── Usuário A
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'A vê casa' as t, app_terreiro_id();
insert into pessoas (nome, data_nascimento, cpf, contato, email) values ('Maria da Silva','1990-05-10','12345678901','51999990000','maria@x.com');
insert into eventos (nome, data, hora, local, descricao) values ('Festa', current_date + 3, '20:00','Casa','x');
insert into catalogo (nome, categoria, valor, descricao, variacoes) values ('Búzios','Jogo',150,'d','[{"nome":"Amor","valor":120}]');
insert into agenda_atendentes (nome, ordem) values ('Pai Tiago', 1);
insert into comunicados (titulo, texto) values ('Aviso A','oi');
-- upsert de configuração do jeito do app
insert into configuracoes_terreiro (id, nome_ile, chave_pix, portal_slug) values (1, 'Ilê Alfa', 'pix-a', 'casa-alfa-de-oxum')
  on conflict (terreiro_id) do update set nome_ile = excluded.nome_ile, chave_pix = excluded.chave_pix;
select 'cfg A' t, id, nome_ile, chave_pix from configuracoes_terreiro where id = 1;
select 'gerou mensalidades' t, gerar_mensalidades_competencia();
update mensalidades set status='pago', data_pagamento=current_date, forma_pagamento='Pix';
select 'caixa A' t, terreiro_id = app_terreiro_id() mesma_casa, descricao, valor from caixa_lancamentos;
select 'clientes A (gatilho)' t, count(*) from clientes;
insert into cobrancas (pessoa_id, descricao, valor_total, tipo) select id, 'Obrigação', 300, 'obrigacao' from pessoas;
insert into cobranca_pagamentos (cobranca_id, pessoa_id, valor, data_pagamento) select c.id, c.pessoa_id, 100, current_date from cobrancas c;
select 'cobranca saldo' t, valor_pago, valor_saldo from cobrancas;
select 'caixa A total' t, count(*) from caixa_lancamentos;
-- apagar lançamento da mensalidade reabre
update caixa_lancamentos set deleted_at = now() where origem='mensalidade';
select 'mensalidade reaberta' t, status from mensalidades;
reset role;

-- ── Usuário B não vê nada de A
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 'B pessoas' t, count(*) from pessoas;
select 'B caixa' t, count(*) from caixa_lancamentos;
select 'B cfg' t, nome_ile, portal_slug from configuracoes_terreiro;
select 'B orixas' t, count(*) from orixas;
select 'B profiles' t, count(*) from profiles;
do $$ begin
  insert into pessoas (terreiro_id, nome) values ('10000000-0000-0000-0000-00000000000a','Intruso');
  raise exception 'FALHOU: B gravou na casa A';
exception when insufficient_privilege then raise notice 'ok: B não grava na casa A';
end $$;
do $$ begin
  update profiles set terreiro_id = '10000000-0000-0000-0000-00000000000a' where user_id = auth.uid();
  raise exception 'FALHOU: trocou de casa';
exception when insufficient_privilege then raise notice 'ok: não troca de casa';
end $$;
do $$ begin perform set_config('app.terreiro_id','10000000-0000-0000-0000-00000000000a', false);
  if (select count(*) from pessoas) > 0 then raise exception 'FALHOU: app.terreiro_id vazou'; end if;
  raise notice 'ok: app.terreiro_id ignorado para usuário logado';
end $$;
reset role; reset app.terreiro_id;

-- ── Não-admin de A não se promove
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  update profiles set is_admin = true where user_id = auth.uid();
  raise exception 'FALHOU: virou admin';
exception when insufficient_privilege then raise notice 'ok: não vira admin';
end $$;
update profiles set nome_exibicao = 'Fulano' where user_id = auth.uid();
select 'a2 profiles visiveis' t, count(*) from profiles;
reset role;

-- ── Anônimo: portal e agendar por nome da casa
set role anon; reset request.jwt.claim.sub;
select 'portal_publico' t, (r->>'ok') ok, r->'ile'->>'nome' nome, jsonb_array_length(r->'comunicados') com, jsonb_array_length(r->'eventos') ev from (select portal_publico('casa-alfa-de-oxum') r) x;
select 'portal casa B' t, r->'ile'->>'nome', jsonb_array_length(r->'comunicados') from (select portal_publico('casa-beta') r) x;
select 'link inexistente' t, portal_publico('nao-existe');
select 'entrar' t, (r->>'ok') ok, r->>'nome' nome from (select portal_entrar('casa-alfa-de-oxum','123.456.789-01','1990-05-10') r) x;
select 'entrar na casa errada' t, portal_entrar('casa-beta','12345678901','1990-05-10')->>'ok';
select portal_entrar('casa-alfa-de-oxum','12345678901','1990-05-10')->>'sessao' as sessao \gset
select 'meus dados' t, d->'pessoa'->>'nome', jsonb_array_length(d->'mensalidades') mens, jsonb_array_length(d->'cobrancas') cob, jsonb_array_length(d->'atendentes') atd from (select portal_meus_dados(:'sessao') d) x;
select 'agendar publico' t, r->'ile'->>'nome', r->'servicos'->0->'opcoes' from (select agendar_publico('casa-alfa-de-oxum') r) x;
select agendar_cadastrar('casa-alfa-de-oxum', '{"nome":"João Pereira","data_nascimento":"1985-01-02","whatsapp":"51988887777"}')->>'sessao' as asessao \gset
select 'disponibilidade' t, jsonb_array_length(agendar_disponibilidade(:'asessao', (select id from agenda_atendentes limit 1))) dias;
select 'pix' t, * from pix_publico('casa-alfa-de-oxum');
select 'casa_publica' t, casa_publica('casa-alfa-de-oxum');
select 'vitrine' t, jsonb_array_length(v->'eventos'), jsonb_array_length(v->'catalogo') from (select vitrine_publica('casa-alfa-de-oxum') v) x;
select 'valida cadastro' t, validar_link_cadastro_membro('casa-alfa-de-oxum'), validar_link_cadastro_membro('xxx');
select 'submete cadastro' t, submeter_cadastro_membro('casa-alfa-de-oxum', '{"pessoa":{"nome":"Novo Filho"}}') is not null;
do $$ begin perform count(*) from pessoas; raise notice 'anon pessoas=%', (select count(*) from pessoas); end $$;
reset role;
select 'agenda_atendentes é de A?' t, terreiro_id from agenda_atendentes;
select 'notificações por casa' t, terreiro_id, tipo, titulo from dashboard_notificacoes order by created_at;
select 'clientes por casa' t, terreiro_id, nome from clientes order by nome;
select 'sessoes' t, terreiro_id from agendar_sessoes union all select 'psessoes', terreiro_id from portal_sessoes;

-- ── Casa suspensa some
update terreiros set status='suspensa' where id='10000000-0000-0000-0000-00000000000a';
set role anon;
select 'portal suspensa' t, portal_publico('casa-alfa-de-oxum')->>'ok';
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'A suspensa pessoas' t, count(*) from pessoas;
select 'minha_casa' t, minha_casa();
reset role;

-- ── Associação
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a5';
select 'assoc lista' t, jsonb_array_length(associacao_terreiros());
select associacao_mudar_status('10000000-0000-0000-0000-00000000000a','teste',30);
select 'assoc status' t, nome, status, teste_ate - current_date dias from terreiros order by nome;
select 'assoc pessoas' t, count(*) from pessoas;
insert into terreiros (nome) values ('Casa Gama');
reset role;
select 'gama semeada' t, portal_slug from configuracoes_terreiro c join terreiros t on t.id=c.terreiro_id where t.nome='Casa Gama';
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin perform associacao_terreiros(); raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok: casa não usa RPC da associação'; end $$;
select 'B vê terreiros' t, count(*) from terreiros;
reset role;
-- ── Extras: orixás públicos e WhatsApp
update terreiros set status='ativa';
update configuracoes_terreiro set whatsapp='54999990000' where portal_slug='casa-alfa-de-oxum';
set role anon;
select 'orixas_publicos' t, (r->>'ok') ok, jsonb_array_length(r->'orixas') ox, jsonb_array_length(r->'qualidades') q, jsonb_array_length(r->'sobrenomes') s from (select orixas_publicos('casa-alfa-de-oxum') r) x;
select 'orixas_publicos invalido' t, orixas_publicos('nada');
select 'whatsapp agendar' t, agendar_publico('casa-alfa-de-oxum')->'ile'->>'whatsapp', vitrine_publica('casa-alfa-de-oxum')->'casa'->>'whatsapp';
do $$ begin perform semear_terreiro(gen_random_uuid(), null); raise exception 'FALHOU: anon semeou'; exception when insufficient_privilege then raise notice 'ok: anon não semeia'; end $$;
do $$ begin perform push_lembretes_agenda(); raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok: anon não dispara push'; end $$;
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin perform _push_enviar('{}'); raise exception 'FALHOU'; exception when insufficient_privilege then raise notice 'ok: logado não chama _push_enviar'; end $$;
do $$ begin update configuracoes_terreiro set portal_slug='casa-alfa-de-oxum'; raise exception 'FALHOU slug dup'; exception when unique_violation then raise notice 'ok: slug único'; end $$;
reset role;
