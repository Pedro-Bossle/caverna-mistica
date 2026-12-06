-- ════════════════════════════════════════════════════════════════════════════
-- SaaS Terreiros — esquema completo, multi-casa.
--
-- Mesmas tabelas, gatilhos e funções do sistema do Ilê Sàngó Òsun, com uma
-- diferença: toda tabela da casa tem `terreiro_id`, e cada casa só enxerga o
-- que é dela.
--
-- Como o isolamento funciona
--   • Área restrita (usuário logado): a casa vem de profiles.terreiro_id.
--     As políticas RLS comparam `terreiro_id = app_terreiro_id()` e a coluna
--     tem esse mesmo valor como padrão, então o front-end não precisa enviar
--     terreiro_id em nenhum insert.
--   • Páginas públicas (portal, agendar, cadastro, pagar): a casa vem do link
--     (código ou nome da casa no endereço). As funções "_..._terreiro" acham a
--     casa e gravam em `app.terreiro_id` (só nesta transação). As funções
--     públicas pertencem ao papel `tenant_fn`, que NÃO ignora RLS: tudo que
--     elas leem ou gravam passa pelas mesmas políticas, presas à casa do link.
--   • Gatilhos internos (caixa, clientes, push) rodam como dono do banco e
--     copiam o terreiro_id da linha que os disparou.
--   • A associação (associacao_admins) cuida da tabela `terreiros` e não vê
--     os dados internos das casas.
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ─────────────────────────── Papel das funções públicas ───────────────────────────
do $$ begin
  create role tenant_fn nologin nobypassrls;
exception when duplicate_object then null; end $$;
grant tenant_fn to postgres;
grant usage on schema public to tenant_fn;
grant usage on schema extensions to tenant_fn;

-- ─────────────────────────── Associação e casas ───────────────────────────
create table public.terreiros (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  status text not null default 'aguardando'
    check (status in ('aguardando', 'teste', 'ativa', 'suspensa')),
  teste_ate date,
  plano text check (plano is null or plano in ('ate_25', 'ate_50', 'acima_50')),
  linhas text[] not null default '{}',
  dirigente_nome text,
  dirigente_email text,
  dirigente_telefone text,
  cidade text,
  uf text,
  filhos_estimado integer,
  obs text,
  liberado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.terreiros is 'Casas cadastradas na plataforma (controladas pela associação)';
create index terreiros_status_idx on public.terreiros (status);

create table public.associacao_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text,
  email text,
  created_at timestamptz not null default now()
);
comment on table public.associacao_admins is 'Diretoria da associação: cadastra, libera e suspende casas';

create or replace function public._terreiro_liberado(p_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.terreiros t
    where t.id = p_id
      and (t.status = 'ativa' or (t.status = 'teste' and coalesce(t.teste_ate, current_date) >= current_date))
  )
$$;

-- Casa do usuário logado (perfil ativo e casa liberada). Lê profiles sem RLS.
create or replace function public._terreiro_do_usuario()
returns uuid language plpgsql stable security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return null; end if;
  return (select p.terreiro_id from public.profiles p
          where p.user_id = auth.uid() and p.ativo and p.terreiro_id is not null
            and public._terreiro_liberado(p.terreiro_id));
end;
$$;

-- Casa da requisição atual (ver cabeçalho). SECURITY INVOKER de propósito:
-- current_user diz quem está chamando (API direta, função pública ou dono do banco).
create or replace function public.app_terreiro_id()
returns uuid language sql stable
set search_path = public
as $$
  select case
    when current_user in ('authenticated', 'anon') then public._terreiro_do_usuario()
    when current_user = 'tenant_fn' then nullif(current_setting('app.terreiro_id', true), '')::uuid
    else coalesce(nullif(current_setting('app.terreiro_id', true), '')::uuid, public._terreiro_do_usuario())
  end
$$;

-- Usado pelas funções públicas depois de achar a casa pelo link
create or replace function public._usar_terreiro(p_id uuid)
returns uuid language plpgsql volatile
as $$
begin
  if p_id is null then
    raise exception 'Casa não encontrada.' using errcode = 'P0001';
  end if;
  perform set_config('app.terreiro_id', p_id::text, true);
  return p_id;
end;
$$;

create or replace function public.is_associacao()
returns boolean language sql stable security definer
set search_path = public
as $$ select exists (select 1 from public.associacao_admins where user_id = auth.uid()) $$;

-- ─────────────────────────── Tabelas da casa ───────────────────────────
-- Todas com: terreiro_id uuid not null default app_terreiro_id() references terreiros on delete cascade

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  terreiro_id uuid references public.terreiros (id) on delete cascade default public.app_terreiro_id(),
  nome text,
  role text default 'user',
  created_at timestamptz default now(),
  email text,
  nome_exibicao text,
  is_admin boolean not null default false,
  ativo boolean not null default true,
  permissions jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index profiles_terreiro_idx on public.profiles (terreiro_id);

create table public.configuracoes_terreiro (
  terreiro_id uuid primary key default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  -- O app usa .eq('id', 1); com o RLS, "id = 1" é sempre a linha da própria casa.
  id integer not null default 1 check (id = 1),
  endereco_padrao_evento text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  nome_ile text,
  logo_base64 text,
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$'),
  chave_pix text,
  cep text,
  logradouro text,
  numero text,
  bairro text,
  cidade text,
  uf text,
  chave_pix_tipo text,
  pix_qr_base64 text,
  mensalidade_valor numeric(10,2) default 20.00,
  portal_hora_inicio time not null default '09:00',
  portal_hora_fim time not null default '18:00',
  portal_duracao_min integer not null default 60,
  portal_dias integer[] not null default '{1,2,3,4,5,6}',
  portal_antecedencia_horas integer not null default 24,
  portal_janela_dias integer not null default 45,
  portal_agendamento_ativo boolean not null default true,
  portal_slug text not null,
  constraint configuracoes_portal_slug_formato check (
    portal_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(portal_slug) between 3 and 60
    and portal_slug not in ('sobre','eventos','catalogo','contato','cultos','termos-de-uso','politica-de-privacidade','login',
      'redefinir-senha','trocar-senha','cadastrar_membro','cadastro','pagar','portal','dashboard','static','images','icons',
      'api','admin','manifest','robots','sitemap','favicon','agendar','associacao','cadastrar-casa','planos','entrar','sair',
      'prototipo','app','www','suporte','ajuda'))
);
create unique index configuracoes_portal_slug_uniq on public.configuracoes_terreiro (portal_slug);

create table public.pessoas (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  data_nascimento date,
  contato text,
  email text,
  signo text,
  obs text,
  created_at timestamp default now(),
  deleted_at timestamptz,
  data_entrada date,
  cpf text,
  constraint pessoas_cpf_formato check (cpf is null or cpf ~ '^[0-9]{11}$')
);
create index idx_pessoas_terreiro on public.pessoas (terreiro_id);
create index idx_pessoas_deleted_at on public.pessoas (deleted_at);
create unique index pessoas_cpf_uniq on public.pessoas (terreiro_id, cpf) where cpf is not null and deleted_at is null;

create table public.orixas (
  id serial primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  constraint orixas_nome_key unique (terreiro_id, nome)
);

create table public.qualidades (
  id serial primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  orixa_id integer references public.orixas (id) on delete cascade,
  nome text not null,
  constraint qualidades_id_orixa_unique unique (id, orixa_id),
  constraint qualidades_orixa_id_nome_key unique (orixa_id, nome)
);

create table public.sobrenomes_orisa (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  orixa_id integer not null references public.orixas (id),
  qualidade_id integer,
  nome text not null,
  created_at timestamptz not null default now(),
  constraint sobrenomes_orisa_nome_not_blank check (length(trim(nome)) > 0),
  constraint sobrenomes_orisa_qualidade_orixa_fk foreign key (qualidade_id, orixa_id)
    references public.qualidades (id, orixa_id) deferrable
);
create index idx_sobrenomes_orisa_orixa_fallback on public.sobrenomes_orisa (orixa_id) where qualidade_id is null;
create index idx_sobrenomes_orisa_orixa_qualidade on public.sobrenomes_orisa (orixa_id, qualidade_id);
create index idx_sobrenomes_orisa_qualidade_id on public.sobrenomes_orisa (qualidade_id);
create unique index ux_sobrenomes_orisa_orixa_nome_fallback on public.sobrenomes_orisa (orixa_id, lower(nome)) where qualidade_id is null;
create unique index ux_sobrenomes_orisa_qualidade_nome on public.sobrenomes_orisa (qualidade_id, lower(nome)) where qualidade_id is not null;

create table public.cadastro_orixas (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid references public.pessoas (id) on delete cascade,
  orixa_cabeca_id integer references public.orixas (id),
  qualidade_cabeca_id integer references public.qualidades (id),
  orixa_corpo_id integer references public.orixas (id),
  qualidade_corpo_id integer references public.qualidades (id),
  orixa_passagem_id integer references public.orixas (id),
  qualidade_passagem_id integer references public.qualidades (id),
  orixa_saida_id integer references public.orixas (id),
  qualidade_saida_id integer references public.qualidades (id),
  data_iniciacao date,
  data_feitura date,
  orixa_cabeca_reza text,
  orixa_corpo_reza text,
  orixa_passagem_reza text,
  orixa_saida_reza text,
  digina_cabeca text,
  digina_corpo text,
  digina_passagem text,
  digina_saida text,
  sobrenome_orisa_cabeca uuid references public.sobrenomes_orisa (id),
  sobrenome_orisa_corpo uuid references public.sobrenomes_orisa (id),
  sobrenome_orisa_passagem uuid references public.sobrenomes_orisa (id),
  sobrenome_orisa_saida uuid references public.sobrenomes_orisa (id),
  data_feitura_bori date
);
create index idx_cadastro_orixas_pessoa on public.cadastro_orixas (pessoa_id);

create table public.orumale (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid references public.pessoas (id) on delete cascade,
  orixa_id integer references public.orixas (id),
  qualidade_id integer references public.qualidades (id),
  digina text,
  data_feitura date,
  sobrenome_orisa_id uuid references public.sobrenomes_orisa (id)
);
create index idx_orumale_pessoa on public.orumale (pessoa_id);

create table public.historico_orunmila (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  orumale_id uuid not null references public.orumale (id) on delete cascade,
  data date not null,
  descricao text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_historico_orunmila_created_at on public.historico_orunmila (created_at desc);
create index idx_historico_orunmila_data_desc on public.historico_orunmila (data desc);
create index idx_historico_orunmila_orumale_id on public.historico_orunmila (orumale_id);

create table public.exus (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid references public.pessoas (id) on delete cascade,
  data_iniciacao date,
  exu_nome text,
  exu_ordem integer,
  data_feitura date
);
create index idx_exus_pessoa on public.exus (pessoa_id);

create table public.umbanda (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  umbanda_nome text,
  umbanda_ordem integer,
  data_feitura date,
  created_at timestamptz default now()
);
create index idx_umbanda_pessoa on public.umbanda (pessoa_id);

create table public.eventos (
  id bigint generated by default as identity primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  created_at timestamptz not null default now(),
  nome varchar not null default '',
  data date not null,
  hora time not null,
  local varchar not null,
  descricao varchar not null,
  tipo text default 'umbanda' check (tipo in ('umbanda', 'quimbanda', 'nacao', 'outro')),
  icone_customizado text,
  deleted_at timestamptz,
  created_by uuid references auth.users (id) on delete set null
);
create index idx_eventos_terreiro_data on public.eventos (terreiro_id, data);
create index idx_eventos_deleted_at on public.eventos (deleted_at);

create table public.catalogo (
  id bigint generated by default as identity primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  created_at timestamptz not null default now(),
  nome varchar not null,
  categoria varchar not null,
  valor double precision not null,
  descricao varchar not null,
  variacoes varchar not null,
  deleted_at timestamptz,
  ordem integer not null default 0
);
create index idx_catalogo_terreiro on public.catalogo (terreiro_id);
create index idx_catalogo_deleted_at on public.catalogo (deleted_at);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  data_nascimento date,
  whatsapp text,
  email text,
  obs text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pessoa_id uuid references public.pessoas (id) on delete set null
);
create index idx_clientes_terreiro on public.clientes (terreiro_id);
create index idx_clientes_deleted_at on public.clientes (deleted_at);
create index idx_clientes_pessoa_id on public.clientes (pessoa_id) where pessoa_id is not null;
create unique index idx_clientes_pessoa_id_unique on public.clientes (pessoa_id) where pessoa_id is not null and deleted_at is null;

create table public.cliente_visitas (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  data date not null default current_date,
  resumo text,
  valor numeric(12,2),
  pago boolean not null default false,
  obs text,
  created_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  forma_pagamento text
);
create index idx_cliente_visitas_cliente on public.cliente_visitas (cliente_id);

create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  cliente_id uuid references public.clientes (id) on delete set null,
  titulo text,
  mensagem text,
  total numeric(12,2) not null default 0,
  status text not null default 'rascunho' check (status in ('rascunho', 'enviado')),
  created_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_orcamentos_terreiro on public.orcamentos (terreiro_id);

create table public.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  orcamento_id uuid not null references public.orcamentos (id) on delete cascade,
  catalogo_id bigint,
  nome text not null,
  valor numeric(12,2) not null default 0,
  quantidade numeric(10,2) not null default 1
);
create index idx_orcamento_itens_orcamento on public.orcamento_itens (orcamento_id);

create table public.cobrancas (
  id bigint generated by default as identity primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  created_at timestamptz not null default now(),
  valor numeric(12,2),
  vencimento date,
  membro varchar,
  membro_id bigint, -- legado do sistema do Ilê (sem uso)
  descricao varchar,
  pessoa_id uuid references public.pessoas (id) on delete set null,
  tipo text default 'mensalidade',
  valor_total numeric(10,2),
  valor_pago numeric(10,2) default 0,
  valor_saldo numeric(10,2) generated always as (coalesce(valor_total, 0) - coalesce(valor_pago, 0)) stored,
  deleted_at timestamptz,
  orcamento_id uuid references public.orcamentos (id) on delete set null
);
comment on table public.cobrancas is 'Cobranças; pessoa_id referencia pessoas.id (app: services/cobrancas.ts)';
create index idx_cobrancas_terreiro on public.cobrancas (terreiro_id);
create index idx_cobrancas_deleted_at on public.cobrancas (deleted_at);
create index idx_cobrancas_pessoa_id on public.cobrancas (pessoa_id);
create index idx_cobrancas_vencimento on public.cobrancas (vencimento);
create index cobrancas_orcamento_id_idx on public.cobrancas (orcamento_id) where orcamento_id is not null and deleted_at is null;

create table public.cobranca_pagamentos (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  cobranca_id bigint not null references public.cobrancas (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  valor numeric(10,2) not null,
  data_pagamento date not null,
  obs text,
  created_at timestamptz default now(),
  forma_pagamento varchar(50)
);
create index idx_cobranca_pagamentos_cobranca on public.cobranca_pagamentos (cobranca_id);
create index idx_cobranca_pagamentos_data_pagamento on public.cobranca_pagamentos (data_pagamento);
create index idx_cobranca_pagamentos_pessoa on public.cobranca_pagamentos (pessoa_id);

create table public.mensalidades (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  ano integer not null check (ano between 2000 and 2100),
  mes integer not null check (mes between 1 and 12),
  status text not null default 'aberto' check (status in ('aberto', 'pago', 'isento', 'desligado')),
  valor numeric(10,2) not null default 20.00,
  data_pagamento date,
  forma_pagamento text,
  obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sem_caixa boolean not null default false,
  aviso_push_em timestamptz,
  constraint mensalidades_pessoa_id_ano_mes_key unique (pessoa_id, ano, mes)
);
comment on table public.mensalidades is 'Célula mensal (1 por pessoa/mês): criada no dia 1 para integrantes ativos; vencida 10 dias após a criação. Status: aberto | pago | isento | desligado';
create index idx_mensalidades_terreiro_ano on public.mensalidades (terreiro_id, ano);
create index idx_mensalidades_pessoa_ano on public.mensalidades (pessoa_id, ano);

create table public.caixa_categorias (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  tipo text not null default 'ambos' check (tipo in ('entrada', 'saida', 'ambos')),
  ativo boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ordem integer not null default 0,
  constraint caixa_categorias_nome_unique unique (terreiro_id, nome)
);

create table public.caixa_lancamentos (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  data date not null default current_date,
  tipo text not null check (tipo in ('entrada', 'saida')),
  categoria text not null default 'Outro',
  descricao text,
  valor numeric(12,2) not null check (valor >= 0),
  forma_pagamento text,
  pessoa_id uuid references public.pessoas (id) on delete set null,
  membro_nome text,
  origem text not null default 'manual' check (origem in ('manual', 'pagamento', 'mensalidade', 'visita')),
  pagamento_id uuid unique references public.cobranca_pagamentos (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  mensalidade_id uuid unique references public.mensalidades (id) on delete cascade,
  visita_id uuid unique references public.cliente_visitas (id) on delete cascade
);
create index idx_caixa_lancamentos_terreiro_data on public.caixa_lancamentos (terreiro_id, data desc);
create index idx_caixa_lancamentos_deleted_at on public.caixa_lancamentos (deleted_at);

create table public.agenda_categorias (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  cor text not null default '#2e5a44',
  ordem integer not null default 0,
  ativo boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agenda_categorias_nome_unique unique (terreiro_id, nome)
);

create table public.agenda_atendentes (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  nome text not null,
  user_id uuid references auth.users (id) on delete set null,
  ativo boolean not null default true,
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$')
);
comment on table public.agenda_atendentes is 'Quem atende pela agenda; aparece para escolha no portal do membro';

create table public.agenda_compromissos (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  titulo text not null,
  inicio timestamptz not null,
  fim timestamptz,
  cliente_id uuid references public.clientes (id) on delete set null,
  local text,
  notas text,
  tipo text not null default 'atendimento',
  created_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  atribuido_user_id uuid references auth.users (id) on delete set null,
  series_id uuid,
  recorrencia_freq text,
  recorrencia_ate date,
  servico_catalogo_id bigint references public.catalogo (id) on delete set null,
  servico_nome text,
  servico_valor numeric(12,2),
  atendente_id uuid references public.agenda_atendentes (id) on delete set null,
  pessoa_id uuid references public.pessoas (id) on delete set null,
  origem text not null default 'painel',
  lembrete_push_em timestamptz
);
create index agenda_compromissos_inicio_idx on public.agenda_compromissos (terreiro_id, inicio) where deleted_at is null;
create index idx_agenda_compromissos_atribuido on public.agenda_compromissos (atribuido_user_id) where deleted_at is null;
create index idx_agenda_compromissos_series on public.agenda_compromissos (series_id) where series_id is not null and deleted_at is null;

create table public.atendimentos (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  compromisso_id uuid references public.agenda_compromissos (id) on delete set null,
  inicio timestamptz not null default now(),
  status text not null default 'em_andamento' check (status in ('em_andamento', 'pago', 'cancelado')),
  total numeric(12,2) not null default 0 check (total >= 0),
  forma_pagamento text,
  visita_id uuid references public.cliente_visitas (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_atendimentos_cliente on public.atendimentos (cliente_id);
create index idx_atendimentos_status on public.atendimentos (status) where deleted_at is null;

create table public.atendimento_itens (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  atendimento_id uuid not null references public.atendimentos (id) on delete cascade,
  catalogo_id bigint,
  nome text not null,
  valor numeric(12,2) not null default 0,
  quantidade numeric(10,2) not null default 1 check (quantidade > 0)
);
create index idx_atendimento_itens_atendimento on public.atendimento_itens (atendimento_id);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  actor_user_id uuid references auth.users (id) on delete set null,
  actor_email text,
  action text not null check (action in ('create', 'update', 'delete', 'restore')),
  entity text not null,
  entity_id text,
  resumo text,
  diff jsonb,
  created_at timestamptz not null default now()
);
create index idx_audit_log_terreiro_created on public.audit_log (terreiro_id, created_at desc);

create table public.membro_cadastro_links (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  token text not null unique,
  label text,
  ativo boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.membro_cadastro_links is 'Links públicos para auto-cadastro de membros';

create table public.membro_cadastro_pendentes (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  link_id uuid not null references public.membro_cadastro_links (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'rejeitado')),
  nome text not null,
  data_nascimento date,
  data_entrada date,
  contato text,
  email text,
  signo text,
  obs text,
  payload jsonb not null default '{}'::jsonb,
  pessoa_id uuid references public.pessoas (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  aviso_email_em timestamptz,
  cpf text
);
create index idx_membro_cadastro_pendentes_status on public.membro_cadastro_pendentes (terreiro_id, status, created_at desc) where deleted_at is null;

create table public.dashboard_notificacoes (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  tipo text not null default 'membro_cadastro'
    check (tipo in ('membro_cadastro', 'portal_agendamento', 'portal_dados', 'agendar')),
  titulo text not null,
  corpo text,
  entity_id uuid,
  lida boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.dashboard_notificacoes is 'Inbox da dashboard (ex.: cadastros pendentes)';
create index idx_dashboard_notificacoes_nao_lidas on public.dashboard_notificacoes (terreiro_id, lida, created_at desc) where deleted_at is null and lida = false;

create table public.comunicados (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  titulo text not null,
  texto text not null default '',
  fixado boolean not null default false,
  publicado boolean not null default true,
  publicado_em timestamptz not null default now(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table public.comunicados is 'Comunicados exibidos no portal do membro';

create table public.portal_links (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  token text not null unique,
  ativo boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.portal_links is 'Link público do portal do membro (token aleatório; só o ativo vale)';

create table public.portal_sessoes (
  token_hash text primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  pessoa_id uuid not null references public.pessoas (id) on delete cascade,
  expira_em timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.portal_tentativas (
  id bigserial primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  chave text not null,
  sucesso boolean not null,
  created_at timestamptz not null default now()
);
create index portal_tentativas_chave_idx on public.portal_tentativas (chave, created_at);
create index portal_tentativas_terreiro_idx on public.portal_tentativas (terreiro_id, created_at);

create table public.agendar_links (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  token text not null unique,
  ativo boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.agendar_links is 'Link público de agendamento (token aleatório; só o ativo vale)';

create table public.agendar_sessoes (
  token_hash text primary key,
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  cliente_id uuid not null references public.clientes (id) on delete cascade,
  expira_em timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.push_assinaturas (
  id uuid primary key default gen_random_uuid(),
  terreiro_id uuid not null default public.app_terreiro_id() references public.terreiros (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  publico text not null check (publico in ('equipe', 'membro')),
  user_id uuid references auth.users (id) on delete cascade,
  pessoa_id uuid references public.pessoas (id) on delete cascade,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((publico = 'equipe' and user_id is not null) or (publico = 'membro' and pessoa_id is not null))
);
create index push_assinaturas_terreiro_publico_idx on public.push_assinaturas (terreiro_id, publico);

-- ─────────────────────────── Tabelas globais (por usuário) ───────────────────────────
create table public.dashboard_tutorials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  screen text not null,
  completed_at timestamptz not null default now(),
  constraint dashboard_tutorials_user_screen_unique unique (user_id, screen)
);

create table public.password_change_required (
  user_id uuid primary key references auth.users (id) on delete cascade,
  required_at timestamptz not null default now(),
  completed_at timestamptz
);

-- Registro de envios de e-mails de autenticação (só a service_role lê e grava)
create table public.auth_email_envios (
  id bigserial primary key,
  email text not null,
  tipo text not null default 'recovery',
  created_at timestamptz not null default now()
);
create index auth_email_envios_email_created_idx on public.auth_email_envios (email, created_at desc);
create index auth_email_envios_created_idx on public.auth_email_envios (created_at desc);

-- Modelo copiado para cada casa nova (dados no arquivo seguinte)
create table public.modelo_orixas (id integer primary key, nome text not null);
create table public.modelo_qualidades (id integer primary key, orixa_id integer not null references public.modelo_orixas (id), nome text not null);
create table public.modelo_sobrenomes_orisa (
  id bigserial primary key,
  orixa_id integer not null references public.modelo_orixas (id),
  qualidade_id integer references public.modelo_qualidades (id),
  nome text not null
);

-- ─────────────────────────── Funções utilitárias ───────────────────────────
create or replace function public.full_permissions_json()
returns jsonb language sql immutable
as $$
  select jsonb_build_object(
    'visao_geral', jsonb_build_object('c', false, 'r', true, 'u', false, 'd', false, 's', false),
    'eventos', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false),
    'catalogo', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false),
    'membros', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false, 'excel', true),
    'cobrancas', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', true, 'pagar', true, 'lote', true, 'sem_caixa', true),
    'caixa', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false),
    'clientes', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', true),
    'orcamentos', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', true),
    'agenda', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', true),
    'dados_ile', jsonb_build_object('c', false, 'r', true, 'u', true, 'd', false, 's', false),
    'orixas', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false),
    'acessos', jsonb_build_object('c', true, 'r', true, 'u', true, 'd', true, 's', false),
    'restaurar', jsonb_build_object('c', false, 'r', true, 'u', true, 'd', false, 's', false)
  )
$$;

-- Admin ativo da própria casa (casa liberada)
create or replace function public.is_profile_admin()
returns boolean language sql stable security definer
set search_path = public
as $$
  select coalesce((
    select p.is_admin and p.ativo
    from public.profiles p
    where p.user_id = auth.uid() and p.terreiro_id is not null and p.terreiro_id = public.app_terreiro_id()
  ), false)
$$;

create or replace function public.complete_password_change_required()
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado';
  end if;
  update public.password_change_required set completed_at = now()
  where user_id = auth.uid() and completed_at is null;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql
as $$ begin new.updated_at = now(); return new; end; $$;

create trigger trg_touch_updated_at_configuracoes_terreiro before update on public.configuracoes_terreiro
  for each row execute function public.touch_updated_at();
create trigger trg_touch_updated_at_historico_orunmila before update on public.historico_orunmila
  for each row execute function public.touch_updated_at();
create trigger trg_touch_updated_at_profiles before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger trg_touch_updated_at_terreiros before update on public.terreiros
  for each row execute function public.touch_updated_at();

-- Quem não é admin da casa não muda casa, admin, ativo nem permissões (nem os próprios).
create or replace function public.proteger_profile()
returns trigger language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.terreiro_id is distinct from public.app_terreiro_id() or not public.is_profile_admin() then
      raise exception 'Só o administrador da casa cria acessos.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.terreiro_id is distinct from old.terreiro_id or new.user_id is distinct from old.user_id then
    raise exception 'Não é possível mudar o acesso de casa.' using errcode = '42501';
  end if;
  if (new.is_admin is distinct from old.is_admin or new.ativo is distinct from old.ativo
      or new.permissions is distinct from old.permissions or new.role is distinct from old.role)
     and not public.is_profile_admin() then
    raise exception 'Só o administrador da casa muda permissões.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trg_proteger_profile before insert or update on public.profiles
  for each row execute function public.proteger_profile();

create or replace function public.validar_qualidade_orixa()
returns trigger language plpgsql
as $$
begin
  if new.qualidade_id is not null then
    if not exists (select 1 from public.qualidades where id = new.qualidade_id and orixa_id = new.orixa_id) then
      raise exception 'Qualidade não pertence ao orixá';
    end if;
  end if;
  return new;
end;
$$;
create trigger trigger_validar_qualidade before insert or update on public.orumale
  for each row execute function public.validar_qualidade_orixa();

create or replace function public.update_valor_pago()
returns trigger language plpgsql
as $$
declare target_id bigint;
begin
  target_id := coalesce(new.cobranca_id, old.cobranca_id);
  update public.cobrancas
  set valor_pago = (select coalesce(sum(valor), 0) from public.cobranca_pagamentos where cobranca_id = target_id)
  where id = target_id;
  return coalesce(new, old);
end;
$$;
create trigger trg_update_valor_pago after insert or delete or update on public.cobranca_pagamentos
  for each row execute function public.update_valor_pago();

-- ─────────────────────────── Sincronizações com o caixa ───────────────────────────
create or replace function public.sync_mensalidade_to_caixa()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_nome text;
  v_mes text;
  v_modalidade text;
  v_desc text;
  v_meses text[] := array['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
begin
  if tg_op = 'DELETE' then
    delete from public.caixa_lancamentos where mensalidade_id = old.id;
    return old;
  end if;
  if new.status is distinct from 'pago' or coalesce(new.sem_caixa, false) then
    delete from public.caixa_lancamentos where mensalidade_id = new.id;
    return new;
  end if;

  select p.nome into v_nome from public.pessoas p where p.id = new.pessoa_id;
  v_mes := v_meses[new.mes];
  v_modalidade := coalesce(nullif(trim(new.forma_pagamento), ''), 'Pix');
  v_desc := coalesce(nullif(trim(v_nome), ''), 'Membro') || ' - Mensalidade ' || v_mes || '/' || new.ano;

  insert into public.caixa_lancamentos (
    terreiro_id, data, tipo, categoria, descricao, valor, forma_pagamento,
    pessoa_id, membro_nome, origem, mensalidade_id, created_by
  ) values (
    new.terreiro_id, coalesce(new.data_pagamento, current_date), 'entrada', 'Mensalidade', v_desc, new.valor, v_modalidade,
    new.pessoa_id, v_nome, 'mensalidade', new.id, auth.uid()
  )
  on conflict (mensalidade_id) do update
  set data = excluded.data, valor = excluded.valor, forma_pagamento = excluded.forma_pagamento,
      membro_nome = excluded.membro_nome, pessoa_id = excluded.pessoa_id, descricao = excluded.descricao,
      categoria = excluded.categoria, updated_at = now(), deleted_at = null;
  return new;
end;
$$;
create trigger trg_sync_mensalidade_to_caixa
after insert or update of status, valor, data_pagamento, forma_pagamento, pessoa_id, ano, mes on public.mensalidades
for each row execute function public.sync_mensalidade_to_caixa();

create or replace function public.sync_pagamento_to_caixa()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_nome text;
  v_cob_desc text;
  v_tipo text;
  v_categoria text;
  v_modalidade text;
  v_desc text;
begin
  if tg_op = 'DELETE' then
    delete from public.caixa_lancamentos where pagamento_id = old.id;
    return old;
  end if;

  select p.nome into v_nome from public.pessoas p where p.id = new.pessoa_id;
  select c.descricao, c.tipo::text into v_cob_desc, v_tipo from public.cobrancas c where c.id = new.cobranca_id;

  v_modalidade := coalesce(nullif(trim(new.forma_pagamento), ''), 'Pix');
  v_desc := coalesce(nullif(trim(v_nome), ''), 'Membro') || ' - ' || coalesce(nullif(trim(v_cob_desc), ''), 'Cobrança');
  v_categoria := case lower(trim(coalesce(v_tipo, '')))
    when 'mensalidade' then 'Mensalidade'
    when 'obrigacao' then 'Cobrança'
    when 'outros' then 'Outro'
    when '' then 'Outro'
    else trim(v_tipo)
  end;

  insert into public.caixa_lancamentos (
    terreiro_id, data, tipo, categoria, descricao, valor, forma_pagamento,
    pessoa_id, membro_nome, origem, pagamento_id, created_by
  ) values (
    new.terreiro_id, coalesce(new.data_pagamento::date, current_date), 'entrada', v_categoria, v_desc, new.valor, v_modalidade,
    new.pessoa_id, v_nome, 'pagamento', new.id, auth.uid()
  )
  on conflict (pagamento_id) do update
  set data = excluded.data, valor = excluded.valor, forma_pagamento = excluded.forma_pagamento,
      membro_nome = excluded.membro_nome, pessoa_id = excluded.pessoa_id, descricao = excluded.descricao,
      categoria = excluded.categoria, updated_at = now(), deleted_at = null;
  return new;
end;
$$;
create trigger trg_sync_pagamento_to_caixa_ins after insert on public.cobranca_pagamentos
  for each row execute function public.sync_pagamento_to_caixa();
create trigger trg_sync_pagamento_to_caixa_upd after update of valor, data_pagamento, forma_pagamento, pessoa_id, cobranca_id on public.cobranca_pagamentos
  for each row execute function public.sync_pagamento_to_caixa();
create trigger trg_sync_pagamento_to_caixa_del after delete on public.cobranca_pagamentos
  for each row execute function public.sync_pagamento_to_caixa();

create or replace function public.sync_visita_to_caixa()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_nome text;
  v_desc text;
  v_modalidade text;
begin
  if tg_op = 'DELETE' then
    delete from public.caixa_lancamentos where visita_id = old.id;
    return old;
  end if;
  if new.deleted_at is not null or new.pago is not true or new.valor is null or new.valor <= 0 then
    delete from public.caixa_lancamentos where visita_id = new.id;
    return new;
  end if;

  select c.nome into v_nome from public.clientes c where c.id = new.cliente_id;
  v_modalidade := coalesce(nullif(trim(new.forma_pagamento), ''), 'Pix');
  v_desc := coalesce(nullif(trim(v_nome), ''), 'Cliente') || ' - ' || coalesce(nullif(trim(new.resumo), ''), 'Atendimento');

  insert into public.caixa_lancamentos (
    terreiro_id, data, tipo, categoria, descricao, valor, forma_pagamento, membro_nome, origem, visita_id, created_by
  ) values (
    new.terreiro_id, coalesce(new.data, current_date), 'entrada', 'Atendimento', v_desc, new.valor, v_modalidade,
    v_nome, 'visita', new.id, coalesce(new.created_by, auth.uid())
  )
  on conflict (visita_id) do update
  set data = excluded.data, valor = excluded.valor, forma_pagamento = excluded.forma_pagamento,
      membro_nome = excluded.membro_nome, descricao = excluded.descricao, categoria = excluded.categoria,
      updated_at = now(), deleted_at = null;
  return new;
end;
$$;
create trigger trg_sync_visita_to_caixa
after insert or update of pago, valor, data, resumo, deleted_at, cliente_id, forma_pagamento on public.cliente_visitas
for each row execute function public.sync_visita_to_caixa();

-- Apagar o lançamento de uma mensalidade no caixa reabre a mensalidade
create or replace function public.sync_caixa_delete_to_mensalidade()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_mid uuid;
  v_tid uuid;
  v_pessoa uuid;
  v_nome text;
  v_desc text;
  v_parts text[];
  v_mes_txt text;
  v_ano int;
  v_mes int;
  v_meses text[] := array['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  i int;
begin
  if tg_op = 'UPDATE' then
    if new.deleted_at is null or old.deleted_at is not null then
      return new;
    end if;
    v_mid := new.mensalidade_id; v_tid := new.terreiro_id; v_pessoa := new.pessoa_id; v_nome := new.membro_nome; v_desc := new.descricao;
  elsif tg_op = 'DELETE' then
    v_mid := old.mensalidade_id; v_tid := old.terreiro_id; v_pessoa := old.pessoa_id; v_nome := old.membro_nome; v_desc := old.descricao;
  else
    return null;
  end if;

  if v_mid is null and v_desc is not null then
    v_parts := regexp_match(v_desc, '^(.*?)[[:space:]]*-[[:space:]]*Mensalidade[[:space:]]+([A-Za-zÇç]{3})/([0-9]{4})[[:space:]]*$', 'i');
    if v_parts is null then
      v_parts := regexp_match(v_desc, 'Mensalidade[[:space:]]+([A-Za-zÇç]{3})/([0-9]{4})', 'i');
      if v_parts is not null then
        v_mes_txt := v_parts[1];
        v_ano := v_parts[2]::int;
      end if;
    else
      if nullif(trim(coalesce(v_nome, '')), '') is null then
        v_nome := nullif(trim(v_parts[1]), '');
      end if;
      v_mes_txt := v_parts[2];
      v_ano := v_parts[3]::int;
    end if;

    if v_mes_txt is not null and v_ano is not null then
      v_mes := null;
      for i in 1..12 loop
        if lower(v_meses[i]) = lower(v_mes_txt) then v_mes := i; exit; end if;
      end loop;
      if v_mes is not null then
        if v_pessoa is not null then
          select m.id into v_mid from public.mensalidades m
          where m.pessoa_id = v_pessoa and m.ano = v_ano and m.mes = v_mes limit 1;
        elsif nullif(trim(coalesce(v_nome, '')), '') is not null then
          select m.id into v_mid from public.mensalidades m
          join public.pessoas p on p.id = m.pessoa_id
          where m.terreiro_id = v_tid and lower(trim(p.nome)) = lower(trim(v_nome)) and m.ano = v_ano and m.mes = v_mes
          limit 1;
        end if;
      end if;
    end if;
  end if;

  if v_mid is not null then
    update public.mensalidades
    set status = 'aberto', data_pagamento = null, forma_pagamento = null, updated_at = now()
    where id = v_mid and terreiro_id = v_tid and status = 'pago';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger trg_sync_caixa_delete_to_mensalidade
after delete or update of deleted_at on public.caixa_lancamentos
for each row execute function public.sync_caixa_delete_to_mensalidade();

-- Todo membro também é cliente (mesma casa)
create or replace function public.sync_cliente_from_pessoa()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_cliente_id uuid;
  v_wa text;
  v_email text;
begin
  if tg_op = 'DELETE' then
    update public.clientes set deleted_at = coalesce(deleted_at, now()), updated_at = now()
    where pessoa_id = old.id and deleted_at is null;
    return old;
  end if;

  if new.deleted_at is not null then
    update public.clientes set deleted_at = coalesce(deleted_at, now()), updated_at = now()
    where pessoa_id = new.id and deleted_at is null;
    return new;
  end if;

  v_wa := nullif(regexp_replace(coalesce(new.contato, ''), '\D', '', 'g'), '');
  v_email := nullif(lower(trim(coalesce(new.email, ''))), '');

  select c.id into v_cliente_id from public.clientes c
  where c.pessoa_id = new.id
  order by c.deleted_at nulls first limit 1;

  if v_cliente_id is not null then
    update public.clientes
    set nome = new.nome, data_nascimento = new.data_nascimento, whatsapp = coalesce(v_wa, whatsapp),
        email = coalesce(new.email, email), deleted_at = null, updated_at = now()
    where id = v_cliente_id;
    return new;
  end if;

  if v_email is not null then
    select c.id into v_cliente_id from public.clientes c
    where c.terreiro_id = new.terreiro_id and c.deleted_at is null and c.pessoa_id is null
      and lower(trim(coalesce(c.email, ''))) = v_email
    limit 1;
  end if;

  if v_cliente_id is null and v_wa is not null and length(v_wa) >= 10 then
    select c.id into v_cliente_id from public.clientes c
    where c.terreiro_id = new.terreiro_id and c.deleted_at is null and c.pessoa_id is null
      and length(regexp_replace(coalesce(c.whatsapp, ''), '\D', '', 'g')) >= 10
      and (regexp_replace(coalesce(c.whatsapp, ''), '\D', '', 'g') = v_wa
           or right(regexp_replace(coalesce(c.whatsapp, ''), '\D', '', 'g'), 9) = right(v_wa, 9))
    limit 1;
  end if;

  if v_cliente_id is not null then
    update public.clientes
    set pessoa_id = new.id, nome = new.nome, data_nascimento = coalesce(new.data_nascimento, data_nascimento),
        whatsapp = coalesce(v_wa, whatsapp), email = coalesce(new.email, email), updated_at = now()
    where id = v_cliente_id;
    return new;
  end if;

  insert into public.clientes (terreiro_id, nome, data_nascimento, whatsapp, email, obs, pessoa_id)
  values (new.terreiro_id, new.nome, new.data_nascimento, v_wa, new.email, nullif(trim(coalesce(new.obs, '')), ''), new.id);
  return new;
end;
$$;
create trigger trg_pessoas_sync_cliente
after insert or update of nome, data_nascimento, contato, email, obs, deleted_at on public.pessoas
for each row execute function public.sync_cliente_from_pessoa();

-- ─────────────────────────── Mensalidades e auditoria ───────────────────────────
create or replace function public.gerar_mensalidades_competencia(p_ano integer default null, p_mes integer default null)
returns integer language plpgsql security definer
set search_path = public
as $$
declare
  v_tid uuid := public.app_terreiro_id();
  v_ano int := coalesce(p_ano, extract(year from current_date)::int);
  v_mes int := coalesce(p_mes, extract(month from current_date)::int);
  v_valor numeric(10,2);
  v_inseridos int := 0;
begin
  if v_tid is null then
    raise exception 'Casa não liberada para este acesso.' using errcode = '42501';
  end if;
  if v_mes < 1 or v_mes > 12 then
    raise exception 'Mês inválido: %', v_mes;
  end if;

  select coalesce(mensalidade_valor, 20) into v_valor from public.configuracoes_terreiro where terreiro_id = v_tid;
  if v_valor is null or v_valor <= 0 then v_valor := 20; end if;

  with candidatos as (
    select p.id as pessoa_id from public.pessoas p
    where p.terreiro_id = v_tid and p.deleted_at is null
      and (p.data_entrada is null
           or extract(year from p.data_entrada)::int < v_ano
           or (extract(year from p.data_entrada)::int = v_ano and extract(month from p.data_entrada)::int <= v_mes))
  ), inserted as (
    insert into public.mensalidades (terreiro_id, pessoa_id, ano, mes, status, valor)
    select v_tid, c.pessoa_id, v_ano, v_mes, 'aberto', v_valor from candidatos c
    on conflict (pessoa_id, ano, mes) do nothing
    returning 1
  )
  select count(*)::int into v_inseridos from inserted;
  return v_inseridos;
end;
$$;

create or replace function public.purge_audit_log_expirado(dias integer default 90)
returns integer language plpgsql security definer
set search_path = public
as $$
declare n integer;
begin
  if dias is null or dias < 1 then raise exception 'dias deve ser >= 1'; end if;
  if not public.is_profile_admin() then raise exception 'somente administrador'; end if;
  delete from public.audit_log
  where terreiro_id = public.app_terreiro_id() and created_at < (now() - make_interval(days => dias));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ─────────────────────────── Funções internas do portal / agendar ───────────────────────────
create or replace function public._portal_hash(p text)
returns text language sql immutable
set search_path = public, extensions
as $$ select encode(extensions.digest(coalesce(p, ''), 'sha256'), 'hex') $$;

create or replace function public._norm_nome(p text)
returns text language sql immutable
as $$
  select trim(regexp_replace(translate(lower(coalesce(p, '')),
    'áàâãäåāăąçćčďéèêëēęěíìîïīñńňóòôõöøōőśšşťúùûüūůűýÿžźżạẹịọụṣ',
    'aaaaaaaaacccdeeeeeeeiiiiinnnoooooooossstuuuuuuuyyzzzaeious'), '\s+', ' ', 'g'))
$$;

create or replace function public._nome_confere(p_digitado text, p_cadastrado text)
returns boolean language sql immutable
as $$
  with d as (select string_to_array(public._norm_nome(p_digitado), ' ') a),
       c as (select string_to_array(public._norm_nome(p_cadastrado), ' ') a)
  select coalesce(
    (select d.a[1] = c.a[1]
        and (select bool_and(t = any (c.a)) from unnest(d.a) t where length(t) >= 2)
     from d, c
     where array_length(d.a, 1) >= 1 and d.a[1] <> ''),
    false)
$$;

create or replace function public._catalogo_variacoes(p_raw text, p_valor double precision)
returns table (nome text, valor double precision) language plpgsql immutable
as $$
declare j jsonb;
begin
  if coalesce(trim(p_raw), '') = '' then return; end if;
  begin
    j := p_raw::jsonb;
  exception when others then
    j := null;
  end;
  if j is not null and jsonb_typeof(j) = 'array' then
    return query
      select trim(coalesce(e->>'nome', e #>> '{}')), coalesce(nullif(e->>'valor', '')::double precision, p_valor)
      from jsonb_array_elements(j) e
      where trim(coalesce(e->>'nome', e #>> '{}')) <> '';
  elsif j is not null and jsonb_typeof(j) = 'object' then
    return query select k, coalesce(nullif(v #>> '{}', '')::double precision, p_valor) from jsonb_each(j) as t(k, v);
  else
    return query select trim(x), p_valor from unnest(string_to_array(p_raw, ',')) x where trim(x) <> '';
  end if;
end;
$$;

-- Casa pelo nome no endereço (slug), só se liberada
create or replace function public._terreiro_por_slug(p_slug text)
returns uuid language sql stable security definer
set search_path = public
as $$
  select c.terreiro_id from public.configuracoes_terreiro c
  where c.portal_slug = lower(trim(coalesce(p_slug, ''))) and public._terreiro_liberado(c.terreiro_id)
$$;

-- Portal: código do link OU nome da casa (este só enquanto a casa tiver link de portal ativo)
create or replace function public._portal_link_terreiro(p_link text)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid;
begin
  select l.terreiro_id into v from public.portal_links l where l.token = p_link and l.ativo;
  if v is null then
    v := public._terreiro_por_slug(p_link);
    if v is not null and not exists (select 1 from public.portal_links l where l.terreiro_id = v and l.ativo) then
      v := null;
    end if;
  end if;
  if v is null or not public._terreiro_liberado(v) then
    return null;
  end if;
  perform public._usar_terreiro(v);
  return v;
end;
$$;

-- Agendar: código do link OU nome da casa (enquanto houver link de agendamento ativo)
create or replace function public._agendar_link_terreiro(p_link text)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid;
begin
  select l.terreiro_id into v from public.agendar_links l where l.token = p_link and l.ativo;
  if v is null then
    v := public._terreiro_por_slug(p_link);
    if v is not null and not exists (select 1 from public.agendar_links l where l.terreiro_id = v and l.ativo) then
      v := null;
    end if;
  end if;
  if v is null or not public._terreiro_liberado(v) then
    return null;
  end if;
  perform public._usar_terreiro(v);
  return v;
end;
$$;

-- Cadastro de membro: código do link OU nome da casa (link ativo mais recente)
create or replace function public._cadastro_link(p_link text)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare v_link uuid; v_tid uuid;
begin
  select l.id, l.terreiro_id into v_link, v_tid from public.membro_cadastro_links l where l.token = p_link and l.ativo;
  if v_link is null then
    v_tid := public._terreiro_por_slug(p_link);
    if v_tid is not null then
      select l.id into v_link from public.membro_cadastro_links l
      where l.terreiro_id = v_tid and l.ativo order by l.created_at desc limit 1;
    end if;
  end if;
  if v_link is null or not public._terreiro_liberado(v_tid) then
    return null;
  end if;
  perform public._usar_terreiro(v_tid);
  return v_link;
end;
$$;

create or replace function public._portal_pessoa(p_sessao text)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid; v_tid uuid;
begin
  select s.pessoa_id, s.terreiro_id into v, v_tid
  from public.portal_sessoes s
  join public.pessoas p on p.id = s.pessoa_id and p.deleted_at is null
  where s.token_hash = public._portal_hash(p_sessao) and s.expira_em > now();
  if v is null or not public._terreiro_liberado(v_tid) then
    raise exception 'Sessão expirada. Entre novamente com CPF ou e-mail e a data de nascimento.' using errcode = 'P0001';
  end if;
  perform public._usar_terreiro(v_tid);
  return v;
end;
$$;

create or replace function public._agendar_cliente(p_sessao text)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare v uuid; v_tid uuid;
begin
  select s.cliente_id, s.terreiro_id into v, v_tid
  from public.agendar_sessoes s
  join public.clientes c on c.id = s.cliente_id and c.deleted_at is null
  where s.token_hash = public._portal_hash(p_sessao) and s.expira_em > now();
  if v is null or not public._terreiro_liberado(v_tid) then
    raise exception 'Sessão expirada. Comece o agendamento de novo.' using errcode = 'P0001';
  end if;
  perform public._usar_terreiro(v_tid);
  return v;
end;
$$;

-- ── A partir daqui, funções que rodam como tenant_fn (presas à casa pelo RLS) ──

create or replace function public._agendar_nova_sessao(p_cliente uuid)
returns text language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.agendar_sessoes where expira_em < now() - interval '1 day';
  insert into public.agendar_sessoes (token_hash, cliente_id, expira_em)
  values (public._portal_hash(v_token), p_cliente, now() + interval '1 hour');
  return v_token;
end;
$$;

-- Horários livres de um atendente entre duas datas (fuso de Brasília).
create or replace function public._portal_slots(p_atendente uuid, p_de date, p_ate date)
returns table (inicio timestamptz, fim timestamptz)
language sql stable security definer
set search_path = public
as $$
  with cfg as (
    select
      coalesce(c.portal_hora_inicio, '09:00'::time) as hi,
      coalesce(c.portal_hora_fim, '18:00'::time) as hf,
      greatest(coalesce(c.portal_duracao_min, 60), 15) as dur,
      coalesce(c.portal_dias, '{1,2,3,4,5,6}'::int[]) as dias,
      coalesce(c.portal_antecedencia_horas, 24) as ant,
      coalesce(c.portal_agendamento_ativo, true) as ativo
    from (select 1) x
    left join lateral (select * from public.configuracoes_terreiro order by id limit 1) c on true
  ),
  atd as (
    select a.id, a.user_id from public.agenda_atendentes a
    where a.id = p_atendente and a.ativo and a.deleted_at is null
  ),
  base as (
    select (ts at time zone 'America/Sao_Paulo') as ini,
           (ts at time zone 'America/Sao_Paulo') + make_interval(mins => cfg.dur) as fi,
           d::date as dia
    from cfg
    cross join generate_series(p_de, p_ate, interval '1 day') d
    cross join lateral generate_series(
      d::date + cfg.hi,
      d::date + cfg.hf - make_interval(mins => cfg.dur),
      make_interval(mins => cfg.dur)
    ) ts
    where cfg.ativo and extract(isodow from d)::int = any (cfg.dias)
  )
  select b.ini, b.fi
  from base b cross join cfg cross join atd
  where b.ini >= now() + make_interval(hours => cfg.ant)
    and not exists (
      select 1 from public.agenda_compromissos c
      where c.deleted_at is null
        and c.inicio < b.fi
        and coalesce(c.fim, c.inicio + interval '1 hour') > b.ini
        and (c.atendente_id = atd.id
             or (c.atendente_id is null and (c.atribuido_user_id is null or c.atribuido_user_id = atd.user_id)))
    )
    and not exists (
      select 1 from public.eventos e
      where e.deleted_at is null and e.data = b.dia
        and (e.hora is null or (b.dia + e.hora - interval '1 hour') at time zone 'America/Sao_Paulo' < b.fi)
    )
  order by b.ini
$$;

create or replace function public._portal_orisa(p_orixa integer, p_qualidade integer, p_sobrenome uuid, p_digina text, p_reza text)
returns jsonb language sql stable security definer
set search_path = public
as $$
  select case when p_orixa is null and coalesce(p_digina, '') = '' then null else jsonb_build_object(
    'orisa', (select nome from public.orixas where id = p_orixa),
    'qualidade', (select nome from public.qualidades where id = p_qualidade),
    'sobrenome', (select nome from public.sobrenomes_orisa where id = p_sobrenome),
    'digina', nullif(trim(coalesce(p_digina, '')), ''),
    'reza', nullif(trim(coalesce(p_reza, '')), '')
  ) end
$$;

create or replace function public._portal_cadastro(v_id uuid)
returns jsonb language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'orisas', (
      select jsonb_build_object(
        'cabeca', public._portal_orisa(c.orixa_cabeca_id, c.qualidade_cabeca_id, c.sobrenome_orisa_cabeca, c.digina_cabeca, c.orixa_cabeca_reza),
        'corpo', public._portal_orisa(c.orixa_corpo_id, c.qualidade_corpo_id, c.sobrenome_orisa_corpo, c.digina_corpo, c.orixa_corpo_reza),
        'passagem', public._portal_orisa(c.orixa_passagem_id, c.qualidade_passagem_id, c.sobrenome_orisa_passagem, c.digina_passagem, c.orixa_passagem_reza),
        'saida', public._portal_orisa(c.orixa_saida_id, c.qualidade_saida_id, c.sobrenome_orisa_saida, c.digina_saida, c.orixa_saida_reza),
        'bori', c.data_feitura_bori,
        'iniciacao', c.data_iniciacao,
        'feitura', c.data_feitura
      )
      from public.cadastro_orixas c where c.pessoa_id = v_id limit 1
    ),
    'orumale', coalesce((
      select jsonb_agg(jsonb_build_object(
        'orisa', (select nome from public.orixas where id = o.orixa_id),
        'qualidade', (select nome from public.qualidades where id = o.qualidade_id),
        'sobrenome', (select nome from public.sobrenomes_orisa where id = o.sobrenome_orisa_id),
        'digina', nullif(trim(coalesce(o.digina, '')), ''),
        'data_feitura', o.data_feitura,
        'historico', coalesce((
          select jsonb_agg(jsonb_build_object('data', h.data, 'descricao', h.descricao) order by h.data)
          from public.historico_orunmila h where h.orumale_id = o.id
        ), '[]'::jsonb)
      ) order by o.data_feitura nulls last)
      from public.orumale o where o.pessoa_id = v_id
    ), '[]'::jsonb),
    'exus', coalesce((
      select jsonb_agg(jsonb_build_object('nome', e.exu_nome, 'data_feitura', e.data_feitura) order by e.exu_ordem nulls last)
      from public.exus e where e.pessoa_id = v_id and coalesce(trim(e.exu_nome), '') <> ''
    ), '[]'::jsonb),
    'umbanda', coalesce((
      select jsonb_agg(jsonb_build_object('nome', u.umbanda_nome, 'data_feitura', u.data_feitura) order by u.umbanda_ordem nulls last)
      from public.umbanda u where u.pessoa_id = v_id and coalesce(trim(u.umbanda_nome), '') <> ''
    ), '[]'::jsonb)
  )
$$;

-- ─────────────────────────── Portal do membro (público) ───────────────────────────
create or replace function public.portal_publico(p_link text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if public._portal_link_terreiro(p_link) is null then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'ile', (
      select jsonb_build_object(
        'nome', c.nome_ile, 'logo', c.logo_base64, 'cidade', c.cidade, 'uf', c.uf, 'slug', c.portal_slug, 'whatsapp', c.whatsapp,
        'endereco', nullif(concat_ws(', ', nullif(c.logradouro, ''), nullif(c.numero, ''), nullif(c.bairro, '')), ''),
        'agendamento_ativo', coalesce(c.portal_agendamento_ativo, true)
      )
      from public.configuracoes_terreiro c order by c.id limit 1
    ),
    'comunicados', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'texto', x.texto, 'fixado', x.fixado, 'publicado_em', x.publicado_em)
                       order by x.fixado desc, x.publicado_em desc)
      from (
        select * from public.comunicados
        where deleted_at is null and publicado and publicado_em <= now()
        order by fixado desc, publicado_em desc limit 30
      ) x
    ), '[]'::jsonb),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'data', e.data, 'hora', e.hora, 'local', e.local, 'descricao', e.descricao, 'tipo', e.tipo)
                       order by e.data, e.hora nulls first)
      from (
        select * from public.eventos
        where deleted_at is null and data >= hoje and data <= hoje + 180
        order by data, hora nulls first limit 60
      ) e
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.portal_entrar(p_link text, p_cpf text, p_nascimento date)
returns jsonb language plpgsql volatile security definer
set search_path = public, extensions
as $$
declare
  v_ident text := lower(trim(coalesce(p_cpf, '')));
  v_email boolean := position('@' in v_ident) > 1;
  v_cpf text := regexp_replace(v_ident, '[^0-9]', '', 'g');
  v_chave text;
  v_falhas int;
  v_pessoa_id uuid;
  v_nome text;
  v_token text;
begin
  if public._portal_link_terreiro(p_link) is null then
    return jsonb_build_object('ok', false, 'erro', 'Este link foi desativado. Peça o link novo à casa.');
  end if;
  if p_nascimento is null or (v_email and length(v_ident) < 5) or (not v_email and length(v_cpf) <> 11) then
    return jsonb_build_object('ok', false, 'erro', 'Informe o CPF (11 números) ou o e-mail, e a data de nascimento.');
  end if;

  delete from public.portal_sessoes where expira_em < now() - interval '1 day';
  delete from public.portal_tentativas where created_at < now() - interval '2 days';

  v_chave := public._portal_hash(case when v_email then 'email:' || v_ident else 'cpf:' || v_cpf end);
  select count(*) into v_falhas from public.portal_tentativas
  where chave = v_chave and not sucesso and created_at > now() - interval '15 minutes';
  if v_falhas >= 5 then
    return jsonb_build_object('ok', false, 'erro', 'Muitas tentativas. Aguarde 15 minutos e tente de novo.');
  end if;
  select count(*) into v_falhas from public.portal_tentativas
  where not sucesso and created_at > now() - interval '10 minutes';
  if v_falhas >= 60 then
    return jsonb_build_object('ok', false, 'erro', 'Acesso temporariamente bloqueado. Tente novamente mais tarde.');
  end if;

  if v_email then
    select id, nome into v_pessoa_id, v_nome from public.pessoas
    where lower(trim(email)) = v_ident and data_nascimento = p_nascimento and deleted_at is null
    order by created_at limit 1;
  else
    select id, nome into v_pessoa_id, v_nome from public.pessoas
    where cpf = v_cpf and data_nascimento = p_nascimento and deleted_at is null
    limit 1;
  end if;

  if v_pessoa_id is null then
    insert into public.portal_tentativas (chave, sucesso) values (v_chave, false);
    return jsonb_build_object('ok', false, 'erro',
      case when v_email
        then 'E-mail ou data de nascimento não conferem com o cadastro. Tente pelo CPF ou fale com a casa.'
        else 'CPF ou data de nascimento não conferem com o cadastro. Tente pelo e-mail ou fale com a casa.' end);
  end if;

  insert into public.portal_tentativas (chave, sucesso) values (v_chave, true);
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.portal_sessoes (token_hash, pessoa_id, expira_em)
  values (public._portal_hash(v_token), v_pessoa_id, now() + interval '2 hours');

  return jsonb_build_object('ok', true, 'sessao', v_token, 'nome', split_part(trim(v_nome), ' ', 1));
end;
$$;

create or replace function public.portal_sair(p_sessao text)
returns void language sql volatile security definer
set search_path = public
as $$ delete from public.portal_sessoes where token_hash = public._portal_hash(p_sessao) $$;

create or replace function public.portal_meus_dados(p_sessao text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  v_ref int := extract(year from now() at time zone 'America/Sao_Paulo')::int * 100
             + extract(month from now() at time zone 'America/Sao_Paulo')::int;
  v_ant int;
begin
  select coalesce(c.portal_antecedencia_horas, 24) into v_ant from public.configuracoes_terreiro c order by id limit 1;
  return jsonb_build_object(
    'pessoa', (
      select jsonb_build_object(
        'nome', p.nome,
        'cpf', case when p.cpf is null then null else '•••.' || substr(p.cpf, 4, 3) || '.' || substr(p.cpf, 7, 3) || '-••' end,
        'tem_cpf', p.cpf is not null,
        'data_nascimento', p.data_nascimento, 'data_entrada', p.data_entrada,
        'contato', p.contato, 'email', p.email, 'signo', p.signo, 'obs', p.obs
      ) from public.pessoas p where p.id = v_id
    ),
    'cadastro', public._portal_cadastro(v_id),
    'mensalidades', coalesce((
      select jsonb_agg(jsonb_build_object('ano', m.ano, 'mes', m.mes, 'valor', m.valor) order by m.ano, m.mes)
      from public.mensalidades m
      join public.pessoas p on p.id = m.pessoa_id
      where m.pessoa_id = v_id and m.status = 'aberto' and coalesce(m.valor, 0) > 0
        and m.ano * 100 + m.mes <= v_ref
        and (p.data_entrada is null or m.ano * 100 + m.mes >= extract(year from p.data_entrada)::int * 100 + extract(month from p.data_entrada)::int)
    ), '[]'::jsonb),
    'cobrancas', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'descricao', x.descricao, 'tipo', x.tipo, 'vencimento', x.vencimento, 'saldo', x.saldo)
                       order by x.vencimento nulls last)
      from (
        select c.id, c.descricao, c.tipo, c.vencimento,
               greatest(coalesce(c.valor_saldo, coalesce(c.valor_total, c.valor, 0) - coalesce(c.valor_pago, 0)), 0) as saldo
        from public.cobrancas c
        where c.pessoa_id = v_id and c.deleted_at is null
      ) x where x.saldo > 0.009
    ), '[]'::jsonb),
    'atendimentos', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'data', a.inicio, 'status', a.status, 'forma_pagamento', a.forma_pagamento,
                                          'valor', a.valor, 'itens', a.itens) order by a.inicio desc)
      from (
        select a.id, a.inicio, a.status, a.forma_pagamento,
               coalesce(nullif(a.total, 0), (select sum(coalesce(i.valor, 0) * coalesce(i.quantidade, 1)) from public.atendimento_itens i where i.atendimento_id = a.id), 0) as valor,
               (select coalesce(jsonb_agg(i.nome), '[]'::jsonb) from public.atendimento_itens i where i.atendimento_id = a.id) as itens
        from public.atendimentos a
        join public.clientes cl on cl.id = a.cliente_id and cl.deleted_at is null
        where cl.pessoa_id = v_id and a.deleted_at is null
        order by a.inicio desc limit 50
      ) a
    ), '[]'::jsonb),
    'visitas', coalesce((
      select jsonb_agg(jsonb_build_object('id', v.id, 'data', v.data, 'resumo', v.resumo, 'valor', v.valor, 'pago', v.pago) order by v.data desc)
      from (
        select v.* from public.cliente_visitas v
        join public.clientes cl on cl.id = v.cliente_id and cl.deleted_at is null
        where cl.pessoa_id = v_id and v.deleted_at is null
        order by v.data desc limit 50
      ) v
    ), '[]'::jsonb),
    'agendamentos', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'inicio', c.inicio, 'fim', c.fim, 'titulo', c.titulo,
                                          'atendente', atd.nome, 'origem', c.origem,
                                          'pode_cancelar', c.origem = 'portal' and c.inicio > now() + make_interval(hours => coalesce(v_ant, 24)))
                       order by c.inicio)
      from public.agenda_compromissos c
      left join public.agenda_atendentes atd on atd.id = c.atendente_id
      where c.deleted_at is null and c.inicio >= now() - interval '1 hour'
        and (c.pessoa_id = v_id or c.cliente_id in (select id from public.clientes where pessoa_id = v_id and deleted_at is null))
    ), '[]'::jsonb),
    'atendentes', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome) order by a.ordem, a.nome)
      from public.agenda_atendentes a where a.ativo and a.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.portal_disponibilidade(p_sessao text, p_atendente uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_janela int;
begin
  perform v_id;
  select least(greatest(coalesce(c.portal_janela_dias, 45), 1), 120) into v_janela from public.configuracoes_terreiro c order by id limit 1;
  return coalesce((
    select jsonb_agg(jsonb_build_object('data', d.dia, 'horarios', d.hs) order by d.dia)
    from (
      select (s.inicio at time zone 'America/Sao_Paulo')::date as dia,
             jsonb_agg(jsonb_build_object('inicio', s.inicio, 'hora', to_char(s.inicio at time zone 'America/Sao_Paulo', 'HH24:MI')) order by s.inicio) as hs
      from public._portal_slots(p_atendente, hoje, hoje + coalesce(v_janela, 45)) s
      group by 1
    ) d
  ), '[]'::jsonb);
end;
$$;

create or replace function public.portal_agendar(p_sessao text, p_atendente uuid, p_inicio timestamptz, p_obs text default null)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  v_dia date := (p_inicio at time zone 'America/Sao_Paulo')::date;
  v_fim timestamptz;
  v_cliente uuid;
  v_nome text;
  v_at record;
  v_novo uuid;
  v_qtd int;
begin
  perform pg_advisory_xact_lock(hashtext('portal_agendar:' || public.app_terreiro_id()));

  select a.id, a.nome, a.user_id, a.whatsapp into v_at from public.agenda_atendentes a
  where a.id = p_atendente and a.ativo and a.deleted_at is null;
  if v_at.id is null then
    raise exception 'Escolha com quem você quer agendar.' using errcode = 'P0001';
  end if;

  select s.fim into v_fim from public._portal_slots(p_atendente, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_fim is null then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.' using errcode = 'P0001';
  end if;

  select count(*) into v_qtd from public.agenda_compromissos
  where deleted_at is null and origem = 'portal' and pessoa_id = v_id and inicio > now();
  if v_qtd >= 2 then
    raise exception 'Você já tem 2 agendamentos marcados. Cancele um ou fale com a casa para marcar outro.' using errcode = 'P0001';
  end if;

  select nome into v_nome from public.pessoas where id = v_id;
  select id into v_cliente from public.clientes where pessoa_id = v_id and deleted_at is null order by created_at limit 1;
  if v_cliente is null then
    insert into public.clientes (nome, data_nascimento, whatsapp, email, pessoa_id)
    select p.nome, p.data_nascimento, p.contato, p.email, p.id from public.pessoas p where p.id = v_id
    returning id into v_cliente;
  end if;

  insert into public.agenda_compromissos (titulo, inicio, fim, cliente_id, pessoa_id, tipo, notas, atendente_id, atribuido_user_id, origem)
  values ('Atendimento — ' || v_nome, p_inicio, v_fim, v_cliente, v_id, 'Atendimento',
          nullif(left(trim(coalesce(p_obs, '')), 500), ''), v_at.id, v_at.user_id, 'portal')
  returning id into v_novo;

  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('portal_agendamento', 'Novo agendamento pelo portal',
          v_nome || ' marcou com ' || v_at.nome || ' em ' || to_char(p_inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') || '.',
          v_novo, false);

  return jsonb_build_object('ok', true, 'id', v_novo, 'inicio', p_inicio, 'fim', v_fim, 'atendente', v_at.nome, 'atendente_whatsapp', v_at.whatsapp);
end;
$$;

create or replace function public.portal_cancelar(p_sessao text, p_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  v_ant int;
  v_c record;
begin
  select coalesce(portal_antecedencia_horas, 24) into v_ant from public.configuracoes_terreiro order by id limit 1;
  select c.id, c.inicio, p.nome into v_c
  from public.agenda_compromissos c join public.pessoas p on p.id = c.pessoa_id
  where c.id = p_id and c.pessoa_id = v_id and c.origem = 'portal' and c.deleted_at is null;
  if v_c.id is null then
    raise exception 'Agendamento não encontrado.' using errcode = 'P0001';
  end if;
  if v_c.inicio <= now() + make_interval(hours => coalesce(v_ant, 24)) then
    raise exception 'Faltam menos de % horas. Para cancelar, fale direto com a casa.', coalesce(v_ant, 24) using errcode = 'P0001';
  end if;
  update public.agenda_compromissos set deleted_at = now(), updated_at = now() where id = v_c.id;
  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('portal_agendamento', 'Agendamento cancelado pelo portal',
          v_c.nome || ' cancelou o horário de ' || to_char(v_c.inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') || '.',
          v_c.id, false);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.portal_atualizar_dados(p_sessao text, p_dados jsonb)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  v_atual public.pessoas%rowtype;
  v_nome text := nullif(trim(coalesce(p_dados->>'nome', '')), '');
  v_nasc date;
  v_cpf text := nullif(regexp_replace(coalesce(p_dados->>'cpf', ''), '[^0-9]', '', 'g'), '');
  v_contato text := nullif(regexp_replace(coalesce(p_dados->>'contato', ''), '[^0-9]', '', 'g'), '');
  v_email text := nullif(lower(trim(coalesce(p_dados->>'email', ''))), '');
  v_signo text := nullif(trim(coalesce(p_dados->>'signo', '')), '');
  v_mudou text[] := '{}';
begin
  select * into v_atual from public.pessoas where id = v_id;

  if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then
    raise exception 'Informe o nome completo.' using errcode = 'P0001';
  end if;
  begin
    v_nasc := nullif(p_dados->>'data_nascimento', '')::date;
  exception when others then
    raise exception 'Data de nascimento inválida.' using errcode = 'P0001';
  end;
  if v_nasc is null or v_nasc > current_date or v_nasc < date '1900-01-01' then
    raise exception 'Data de nascimento inválida.' using errcode = 'P0001';
  end if;
  if v_cpf is not null and length(v_cpf) <> 11 then
    raise exception 'CPF inválido. Confira os 11 números.' using errcode = 'P0001';
  end if;
  if v_cpf is null then v_cpf := v_atual.cpf; end if;
  if v_contato is not null and length(v_contato) not between 10 and 13 then
    raise exception 'Telefone inválido. Use DDD e número.' using errcode = 'P0001';
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'E-mail inválido.' using errcode = 'P0001';
  end if;
  if v_signo is not null and length(v_signo) > 30 then
    raise exception 'Signo inválido.' using errcode = 'P0001';
  end if;

  if v_nome is distinct from v_atual.nome then v_mudou := array_append(v_mudou, 'nome'); end if;
  if v_nasc is distinct from v_atual.data_nascimento then v_mudou := array_append(v_mudou, 'nascimento'); end if;
  if v_cpf is distinct from v_atual.cpf then v_mudou := array_append(v_mudou, 'CPF'); end if;
  if v_contato is distinct from v_atual.contato then v_mudou := array_append(v_mudou, 'telefone'); end if;
  if v_email is distinct from v_atual.email then v_mudou := array_append(v_mudou, 'e-mail'); end if;
  if v_signo is distinct from v_atual.signo then v_mudou := array_append(v_mudou, 'signo'); end if;

  if cardinality(v_mudou) = 0 then
    return jsonb_build_object('ok', true, 'mudou', '[]'::jsonb);
  end if;

  begin
    update public.pessoas
    set nome = v_nome, data_nascimento = v_nasc, cpf = v_cpf, contato = v_contato, email = v_email, signo = v_signo
    where id = v_id;
  exception when unique_violation then
    raise exception 'Este CPF já está cadastrado em outro membro. Fale com a casa.' using errcode = 'P0001';
  end;

  update public.clientes
  set nome = v_nome, data_nascimento = v_nasc, whatsapp = v_contato, email = v_email, updated_at = now()
  where pessoa_id = v_id and deleted_at is null;

  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('portal_dados', 'Dados atualizados pelo membro',
          v_nome || ' atualizou pelo portal: ' || array_to_string(v_mudou, ', ') || '.', v_id, false);

  begin
    insert into public.audit_log (actor_email, action, entity, entity_id, resumo, diff)
    values ('portal do membro', 'update', 'pessoas', v_id::text,
            'Membro atualizou os próprios dados pelo portal: ' || array_to_string(v_mudou, ', '),
            jsonb_build_object(
              'antes', jsonb_build_object('nome', v_atual.nome, 'data_nascimento', v_atual.data_nascimento, 'cpf', v_atual.cpf is not null,
                                          'contato', v_atual.contato, 'email', v_atual.email, 'signo', v_atual.signo),
              'depois', jsonb_build_object('nome', v_nome, 'data_nascimento', v_nasc, 'cpf', v_cpf is not null,
                                           'contato', v_contato, 'email', v_email, 'signo', v_signo)));
  exception when others then
    null; -- auditoria não bloqueia a atualização
  end;

  return jsonb_build_object('ok', true, 'mudou', to_jsonb(v_mudou));
end;
$$;

-- ─────────────────────────── Agendar (link público) ───────────────────────────
create or replace function public.agendar_publico(p_link text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
begin
  if public._agendar_link_terreiro(p_link) is null then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'ile', (
      select jsonb_build_object('nome', c.nome_ile, 'logo', c.logo_base64, 'cidade', c.cidade, 'uf', c.uf, 'slug', c.portal_slug,
        'whatsapp', c.whatsapp,
        'endereco', nullif(concat_ws(', ', nullif(c.logradouro, ''), nullif(c.numero, ''), nullif(c.bairro, '')), ''),
        'agendamento_ativo', coalesce(c.portal_agendamento_ativo, true))
      from public.configuracoes_terreiro c order by c.id limit 1
    ),
    'servicos', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'categoria', s.categoria, 'valor', s.valor, 'descricao', s.descricao,
                                          'opcoes', coalesce((select jsonb_agg(jsonb_build_object('nome', v.nome, 'valor', v.valor))
                                                              from public._catalogo_variacoes(s.variacoes::text, s.valor) v), '[]'::jsonb))
                       order by s.ordem nulls last, s.nome)
      from public.catalogo s where s.deleted_at is null
    ), '[]'::jsonb),
    'atendentes', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome) order by a.ordem, a.nome)
      from public.agenda_atendentes a where a.ativo and a.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.agendar_identificar(p_link text, p_nome text, p_nascimento date)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_chave text;
  v_falhas int;
  v_cliente uuid;
  v_pessoa uuid;
  v_nome text;
begin
  if public._agendar_link_terreiro(p_link) is null then
    return jsonb_build_object('ok', false, 'erro', 'Este link foi desativado. Peça o link novo à casa.');
  end if;
  if length(public._norm_nome(p_nome)) < 2 or p_nascimento is null then
    return jsonb_build_object('ok', false, 'erro', 'Informe seu nome e a data de nascimento.');
  end if;

  delete from public.portal_tentativas where created_at < now() - interval '2 days';
  v_chave := public._portal_hash('agendar:' || public._norm_nome(p_nome) || ':' || p_nascimento::text);
  select count(*) into v_falhas from public.portal_tentativas
  where chave = v_chave and not sucesso and created_at > now() - interval '15 minutes';
  if v_falhas >= 5 then
    return jsonb_build_object('ok', false, 'erro', 'Muitas tentativas. Aguarde 15 minutos ou crie um cadastro novo.');
  end if;
  select count(*) into v_falhas from public.portal_tentativas
  where not sucesso and created_at > now() - interval '10 minutes';
  if v_falhas >= 60 then
    return jsonb_build_object('ok', false, 'erro', 'Acesso temporariamente bloqueado. Tente mais tarde.');
  end if;

  select c.id, c.nome, c.pessoa_id into v_cliente, v_nome, v_pessoa
  from public.clientes c
  where c.deleted_at is null and c.data_nascimento = p_nascimento and public._nome_confere(p_nome, c.nome)
  order by (c.pessoa_id is not null) desc, c.created_at
  limit 1;

  if v_cliente is null then
    select p.id, p.nome into v_pessoa, v_nome
    from public.pessoas p
    where p.deleted_at is null and p.data_nascimento = p_nascimento and public._nome_confere(p_nome, p.nome)
    order by p.created_at limit 1;
    if v_pessoa is not null then
      select id into v_cliente from public.clientes where pessoa_id = v_pessoa and deleted_at is null order by created_at limit 1;
      if v_cliente is null then
        insert into public.clientes (nome, data_nascimento, whatsapp, email, pessoa_id)
        select p.nome, p.data_nascimento, p.contato, p.email, p.id from public.pessoas p where p.id = v_pessoa
        returning id into v_cliente;
      end if;
    end if;
  end if;

  if v_cliente is null then
    insert into public.portal_tentativas (chave, sucesso) values (v_chave, false);
    return jsonb_build_object('ok', false, 'nao_encontrado', true,
      'erro', 'Não achamos cadastro com esse nome e data de nascimento. Confira ou crie seu cadastro.');
  end if;

  insert into public.portal_tentativas (chave, sucesso) values (v_chave, true);
  return jsonb_build_object('ok', true, 'sessao', public._agendar_nova_sessao(v_cliente),
    'nome', split_part(trim(v_nome), ' ', 1), 'filho', v_pessoa is not null);
end;
$$;

create or replace function public.agendar_cadastrar(p_link text, p_dados jsonb)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_nome text := nullif(regexp_replace(trim(coalesce(p_dados->>'nome', '')), '\s+', ' ', 'g'), '');
  v_nasc date;
  v_whats text := nullif(regexp_replace(coalesce(p_dados->>'whatsapp', ''), '[^0-9]', '', 'g'), '');
  v_email text := nullif(lower(trim(coalesce(p_dados->>'email', ''))), '');
  v_existente jsonb;
  v_cliente uuid;
  v_qtd int;
begin
  if public._agendar_link_terreiro(p_link) is null then
    return jsonb_build_object('ok', false, 'erro', 'Este link foi desativado. Peça o link novo à casa.');
  end if;
  if v_nome is null or length(v_nome) < 5 or position(' ' in v_nome) = 0 or length(v_nome) > 120 then
    return jsonb_build_object('ok', false, 'erro', 'Informe nome e sobrenome.');
  end if;
  begin
    v_nasc := nullif(p_dados->>'data_nascimento', '')::date;
  exception when others then v_nasc := null;
  end;
  if v_nasc is null or v_nasc > current_date or v_nasc < date '1900-01-01' then
    return jsonb_build_object('ok', false, 'erro', 'Informe uma data de nascimento válida.');
  end if;
  if v_whats is null or length(v_whats) not between 10 and 13 then
    return jsonb_build_object('ok', false, 'erro', 'Informe o WhatsApp com DDD.');
  end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    return jsonb_build_object('ok', false, 'erro', 'E-mail inválido.');
  end if;

  v_existente := public.agendar_identificar(p_link, v_nome, v_nasc);
  if (v_existente->>'ok')::boolean then
    return v_existente || jsonb_build_object('ja_tinha', true);
  end if;

  select count(*) into v_qtd from public.dashboard_notificacoes
  where tipo = 'agendar' and titulo = 'Novo cliente pelo link de agendamento' and created_at > now() - interval '1 hour';
  if v_qtd >= 30 then
    return jsonb_build_object('ok', false, 'erro', 'Muitos cadastros agora. Tente de novo em alguns minutos ou fale com a casa.');
  end if;

  insert into public.clientes (nome, data_nascimento, whatsapp, email, obs)
  values (v_nome, v_nasc, v_whats, v_email, 'Cadastro feito pelo link de agendamento.')
  returning id into v_cliente;

  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('agendar', 'Novo cliente pelo link de agendamento', v_nome || ' criou o cadastro pelo link de agendamento.', v_cliente, false);

  return jsonb_build_object('ok', true, 'sessao', public._agendar_nova_sessao(v_cliente),
    'nome', split_part(v_nome, ' ', 1), 'filho', false, 'novo', true);
end;
$$;

create or replace function public.agendar_disponibilidade(p_sessao text, p_atendente uuid)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_id uuid := public._agendar_cliente(p_sessao);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_janela int;
begin
  perform v_id;
  select least(greatest(coalesce(c.portal_janela_dias, 45), 1), 120) into v_janela from public.configuracoes_terreiro c order by id limit 1;
  return coalesce((
    select jsonb_agg(jsonb_build_object('data', d.dia, 'horarios', d.hs) order by d.dia)
    from (
      select (s.inicio at time zone 'America/Sao_Paulo')::date as dia,
             jsonb_agg(jsonb_build_object('inicio', s.inicio, 'hora', to_char(s.inicio at time zone 'America/Sao_Paulo', 'HH24:MI')) order by s.inicio) as hs
      from public._portal_slots(p_atendente, hoje, hoje + coalesce(v_janela, 45)) s
      group by 1
    ) d
  ), '[]'::jsonb);
end;
$$;

create or replace function public.agendar_confirmar(p_sessao text, p_atendente uuid, p_inicio timestamptz,
  p_servico bigint default null, p_obs text default null, p_opcao text default null)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_cliente uuid := public._agendar_cliente(p_sessao);
  v_dia date := (p_inicio at time zone 'America/Sao_Paulo')::date;
  v_fim timestamptz;
  v_cli record;
  v_at record;
  v_serv record;
  v_opc record;
  v_nome_serv text;
  v_valor_serv double precision;
  v_obs text := nullif(left(trim(coalesce(p_obs, '')), 500), '');
  v_novo uuid;
  v_qtd int;
begin
  perform pg_advisory_xact_lock(hashtext('portal_agendar:' || public.app_terreiro_id()));
  select null::bigint as id, null::text as nome, null::double precision as valor, null::text as variacoes into v_serv;

  select c.id, c.nome, c.pessoa_id into v_cli from public.clientes c where c.id = v_cliente;
  select a.id, a.nome, a.user_id, a.whatsapp into v_at from public.agenda_atendentes a
  where a.id = p_atendente and a.ativo and a.deleted_at is null;
  if v_at.id is null then
    raise exception 'Escolha com quem você quer agendar.' using errcode = 'P0001';
  end if;
  if p_servico is not null then
    select s.id, s.nome, s.valor, s.variacoes::text as variacoes into v_serv from public.catalogo s where s.id = p_servico and s.deleted_at is null;
  end if;
  if v_serv.id is null and v_obs is null then
    raise exception 'Escolha um serviço ou descreva o que precisa.' using errcode = 'P0001';
  end if;

  v_nome_serv := v_serv.nome;
  v_valor_serv := v_serv.valor;
  if v_serv.id is not null and nullif(trim(coalesce(p_opcao, '')), '') is not null then
    select o.nome, o.valor into v_opc from public._catalogo_variacoes(v_serv.variacoes, v_serv.valor) o
    where lower(o.nome) = lower(trim(p_opcao)) limit 1;
    if v_opc.nome is null then
      raise exception 'Essa opção não está mais no catálogo. Escolha outra.' using errcode = 'P0001';
    end if;
    v_nome_serv := v_serv.nome || ' — ' || v_opc.nome;
    v_valor_serv := v_opc.valor;
  end if;

  select s.fim into v_fim from public._portal_slots(p_atendente, v_dia, v_dia) s where s.inicio = p_inicio;
  if v_fim is null then
    raise exception 'Esse horário acabou de ser ocupado. Escolha outro.' using errcode = 'P0001';
  end if;

  select count(*) into v_qtd from public.agenda_compromissos
  where deleted_at is null and cliente_id = v_cliente and origem in ('agendar', 'portal') and inicio > now();
  if v_qtd >= 2 then
    raise exception 'Você já tem 2 horários marcados. Para marcar outro, fale com a casa.' using errcode = 'P0001';
  end if;

  insert into public.agenda_compromissos (titulo, inicio, fim, cliente_id, pessoa_id, tipo, notas, atendente_id, atribuido_user_id, origem,
                                          servico_catalogo_id, servico_nome, servico_valor)
  values (coalesce(v_nome_serv, 'Atendimento') || ' · ' || v_cli.nome, p_inicio, v_fim, v_cliente, v_cli.pessoa_id, 'Atendimento', v_obs,
          v_at.id, v_at.user_id, 'agendar', v_serv.id, v_nome_serv, v_valor_serv)
  returning id into v_novo;

  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('agendar', 'Novo agendamento pelo link',
          v_cli.nome || case when v_cli.pessoa_id is not null then ' (filho da casa)' else '' end
          || ' marcou ' || coalesce(v_nome_serv, 'atendimento') || ' com ' || v_at.nome || ' em '
          || to_char(p_inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI') || '.',
          v_novo, false);

  return jsonb_build_object('ok', true, 'id', v_novo, 'inicio', p_inicio, 'fim', v_fim, 'atendente', v_at.nome,
                            'atendente_whatsapp', v_at.whatsapp, 'servico', coalesce(v_nome_serv, 'Atendimento'), 'nome', v_cli.nome);
end;
$$;

-- ─────────────────────────── Cadastro público de membro ───────────────────────────
create or replace function public.validar_link_cadastro_membro(p_token text)
returns boolean language plpgsql volatile security definer
set search_path = public
as $$ begin return public._cadastro_link(p_token) is not null; end; $$;

create or replace function public.submeter_cadastro_membro(p_token text, p_payload jsonb)
returns uuid language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_link_id uuid := public._cadastro_link(p_token);
  v_pendente_id uuid;
  v_nome text;
  v_pessoa jsonb;
  v_resto jsonb;
  v_cpf text;
begin
  if v_link_id is null then
    raise exception 'Link de cadastro inválido ou inativo';
  end if;

  v_pessoa := coalesce(p_payload->'pessoa', '{}'::jsonb);
  v_nome := nullif(trim(coalesce(v_pessoa->>'nome', '')), '');
  if v_nome is null then
    raise exception 'Nome é obrigatório';
  end if;
  v_cpf := nullif(regexp_replace(coalesce(v_pessoa->>'cpf', ''), '[^0-9]', '', 'g'), '');
  if v_cpf is not null and length(v_cpf) <> 11 then
    raise exception 'CPF inválido';
  end if;

  v_resto := jsonb_build_object(
    'cadastro', coalesce(p_payload->'cadastro', '{}'::jsonb),
    'orumale', coalesce(p_payload->'orumale', '[]'::jsonb),
    'exus', coalesce(p_payload->'exus', '[]'::jsonb),
    'umbanda', coalesce(p_payload->'umbanda', '[]'::jsonb)
  );

  insert into public.membro_cadastro_pendentes (
    link_id, nome, data_nascimento, data_entrada, contato, email, signo, obs, cpf, payload, status
  ) values (
    v_link_id, v_nome,
    nullif(v_pessoa->>'data_nascimento', '')::date,
    nullif(v_pessoa->>'data_entrada', '')::date,
    nullif(trim(coalesce(v_pessoa->>'contato', '')), ''),
    nullif(trim(coalesce(v_pessoa->>'email', '')), ''),
    nullif(trim(coalesce(v_pessoa->>'signo', '')), ''),
    nullif(trim(coalesce(v_pessoa->>'obs', '')), ''),
    v_cpf, v_resto, 'pendente'
  )
  returning id into v_pendente_id;

  insert into public.dashboard_notificacoes (tipo, titulo, corpo, entity_id, lida)
  values ('membro_cadastro', 'Novo cadastro de membro', 'Ficha enviada por ' || v_nome || ' — aguardando aprovação.', v_pendente_id, false);

  return v_pendente_id;
end;
$$;

-- Orixás, qualidades e sobrenomes da casa para a ficha pública de cadastro
create or replace function public.orixas_publicos(p_link text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
begin
  if public._cadastro_link(p_link) is null then
    return jsonb_build_object('ok', false);
  end if;
  return jsonb_build_object(
    'ok', true,
    'orixas', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'nome', o.nome) order by o.nome) from public.orixas o), '[]'::jsonb),
    'qualidades', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'nome', q.nome, 'orixa_id', q.orixa_id) order by q.nome)
                            from public.qualidades q), '[]'::jsonb),
    'sobrenomes', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'orixa_id', s.orixa_id, 'qualidade_id', s.qualidade_id)
                                             order by s.nome) from public.sobrenomes_orisa s), '[]'::jsonb)
  );
end;
$$;

-- Dados públicos da casa para as páginas abertas (/<casa>/cadastro, /<casa>/pagar)
create or replace function public.casa_publica(p_slug text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare v_tid uuid := public._terreiro_por_slug(p_slug);
begin
  if v_tid is null then
    return jsonb_build_object('ok', false);
  end if;
  perform public._usar_terreiro(v_tid);
  return (
    select jsonb_build_object('ok', true, 'nome', c.nome_ile, 'logo', c.logo_base64, 'slug', c.portal_slug,
      'cidade', c.cidade, 'uf', c.uf, 'whatsapp', c.whatsapp,
      'cadastro_ativo', exists (select 1 from public.membro_cadastro_links l where l.ativo))
    from public.configuracoes_terreiro c order by c.id limit 1
  );
end;
$$;

-- Dados mínimos para a página pública de pagamento (/<casa>/pagar)
create or replace function public.pix_publico(p_slug text)
returns table (nome_ile text, chave_pix text, chave_pix_tipo text, cidade text)
language plpgsql volatile security definer
set search_path = public
as $$
declare v_tid uuid := public._terreiro_por_slug(p_slug);
begin
  if v_tid is null then return; end if;
  perform public._usar_terreiro(v_tid);
  return query
    select c.nome_ile::text, c.chave_pix::text, c.chave_pix_tipo::text, c.cidade::text
    from public.configuracoes_terreiro c order by c.id limit 1;
end;
$$;

-- Agenda pública e catálogo público da casa (/<casa>/eventos, /<casa>/catalogo)
create or replace function public.vitrine_publica(p_slug text)
returns jsonb language plpgsql volatile security definer
set search_path = public
as $$
declare
  v_tid uuid := public._terreiro_por_slug(p_slug);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_tid is null then
    return jsonb_build_object('ok', false);
  end if;
  perform public._usar_terreiro(v_tid);
  return jsonb_build_object(
    'ok', true,
    'casa', (select jsonb_build_object('nome', c.nome_ile, 'logo', c.logo_base64, 'slug', c.portal_slug, 'cidade', c.cidade, 'uf', c.uf,
                                       'whatsapp', c.whatsapp,
                                       'endereco', nullif(concat_ws(', ', nullif(c.logradouro, ''), nullif(c.numero, ''), nullif(c.bairro, '')), ''))
             from public.configuracoes_terreiro c order by c.id limit 1),
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'data', e.data, 'hora', e.hora, 'local', e.local,
                                          'descricao', e.descricao, 'tipo', e.tipo, 'icone_customizado', e.icone_customizado)
                       order by e.data, e.hora)
      from public.eventos e where e.deleted_at is null and e.data >= hoje
    ), '[]'::jsonb),
    'catalogo', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'categoria', s.categoria, 'valor', s.valor,
                                          'descricao', s.descricao, 'variacoes', s.variacoes, 'ordem', s.ordem)
                       order by s.ordem, s.nome)
      from public.catalogo s where s.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- ─────────────────────────── Notificações push ───────────────────────────
-- Chaves VAPID, segredo e URL da Edge Function ficam no Supabase Vault:
--   push_vapid_public, push_vapid_private, push_segredo_envio, push_funcao_url
create or replace function public.push_chave_publica()
returns text language sql stable security definer
set search_path = public, vault
as $$ select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public' limit 1 $$;

create or replace function public.push_config_envio()
returns jsonb language sql stable security definer
set search_path = public, vault
as $$
  select jsonb_build_object(
    'publica', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public'),
    'privada', (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_private'),
    'segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'push_segredo_envio')
  )
$$;

create or replace function public._push_enviar(p_corpo jsonb)
returns void language plpgsql security definer
set search_path = public, vault, extensions
as $$
declare v_segredo text; v_url text;
begin
  select decrypted_secret into v_segredo from vault.decrypted_secrets where name = 'push_segredo_envio';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_funcao_url';
  if v_segredo is null or v_url is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := p_corpo,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-segredo', v_segredo),
    timeout_milliseconds := 10000
  );
exception when others then
  null;
end;
$$;

create or replace function public.push_assinar_equipe(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer
set search_path = public
as $$
declare v_tid uuid := public.app_terreiro_id();
begin
  if auth.uid() is null or v_tid is null then
    raise exception 'Entre na área restrita para ativar.' using errcode = 'P0001';
  end if;
  insert into public.push_assinaturas (terreiro_id, endpoint, p256dh, auth, publico, user_id, user_agent)
  values (v_tid, p_endpoint, p_p256dh, p_auth, 'equipe', auth.uid(), left(p_user_agent, 300))
  on conflict (endpoint) do update
    set terreiro_id = v_tid, p256dh = excluded.p256dh, auth = excluded.auth, publico = 'equipe', user_id = auth.uid(),
        pessoa_id = null, user_agent = excluded.user_agent, updated_at = now();
end;
$$;

create or replace function public.portal_push_assinar(p_sessao text, p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer
set search_path = public
as $$
declare
  v_id uuid := public._portal_pessoa(p_sessao);
  v_tid uuid := nullif(current_setting('app.terreiro_id', true), '')::uuid;
begin
  -- roda como dono: a casa vem da sessão do portal (_portal_pessoa)
  insert into public.push_assinaturas (terreiro_id, endpoint, p256dh, auth, publico, pessoa_id, user_agent)
  values (v_tid, p_endpoint, p_p256dh, p_auth, 'membro', v_id, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth,
        terreiro_id = case when push_assinaturas.publico = 'equipe' then push_assinaturas.terreiro_id else v_tid end,
        publico = case when push_assinaturas.publico = 'equipe' then 'equipe' else 'membro' end,
        pessoa_id = case when push_assinaturas.publico = 'equipe' then push_assinaturas.pessoa_id else v_id end,
        user_agent = excluded.user_agent, updated_at = now();
end;
$$;

create or replace function public.push_desassinar(p_endpoint text)
returns void language sql security definer
set search_path = public
as $$ delete from public.push_assinaturas where endpoint = p_endpoint $$;

create or replace function public.push_status(p_endpoint text)
returns text language sql stable security definer
set search_path = public
as $$ select publico from public.push_assinaturas where endpoint = p_endpoint $$;

create or replace function public._push_notificacao_equipe()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.push_assinaturas where publico = 'equipe' and terreiro_id = new.terreiro_id) then
    perform public._push_enviar(jsonb_build_object(
      'terreiro_id', new.terreiro_id,
      'publico', 'equipe',
      'titulo', new.titulo,
      'corpo', coalesce(new.corpo, ''),
      'url', '/dashboard',
      'tag', 'casa-' || new.tipo || '-' || new.id
    ));
  end if;
  return new;
end;
$$;
create trigger trg_push_notificacao_equipe after insert on public.dashboard_notificacoes
  for each row execute function public._push_notificacao_equipe();

create or replace function public._push_comunicado()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare v_slug text;
begin
  if new.deleted_at is not null or not new.publicado then return new; end if;
  if tg_op = 'UPDATE' and old.publicado and old.deleted_at is null then return new; end if;
  if not exists (select 1 from public.push_assinaturas where publico = 'membro' and terreiro_id = new.terreiro_id) then return new; end if;
  select portal_slug into v_slug from public.configuracoes_terreiro where terreiro_id = new.terreiro_id;
  perform public._push_enviar(jsonb_build_object(
    'terreiro_id', new.terreiro_id,
    'publico', 'membro',
    'titulo', 'Comunicado: ' || new.titulo,
    'corpo', left(regexp_replace(coalesce(new.texto, ''), '\s+', ' ', 'g'), 160),
    'url', '/' || coalesce(v_slug, ''),
    'tag', 'casa-comunicado-' || new.id
  ));
  return new;
end;
$$;
create trigger trg_push_comunicado after insert or update of publicado, deleted_at on public.comunicados
  for each row execute function public._push_comunicado();

-- Lembrete de horário (pg_cron): todas as casas liberadas
create or replace function public.push_lembretes_agenda()
returns integer language plpgsql security definer
set search_path = public
as $$
declare r record; v_n int := 0;
begin
  for r in
    select c.id, c.terreiro_id, c.inicio, coalesce(c.servico_nome, 'Atendimento') as servico, atd.nome as atendente,
           coalesce(c.pessoa_id, cl.pessoa_id) as pessoa_id, cfg.portal_slug
    from public.agenda_compromissos c
    join public.configuracoes_terreiro cfg on cfg.terreiro_id = c.terreiro_id
    left join public.clientes cl on cl.id = c.cliente_id
    left join public.agenda_atendentes atd on atd.id = c.atendente_id
    where c.deleted_at is null and c.lembrete_push_em is null
      and c.inicio between now() + interval '12 hours' and now() + interval '30 hours'
      and coalesce(c.pessoa_id, cl.pessoa_id) is not null
      and public._terreiro_liberado(c.terreiro_id)
      and exists (select 1 from public.push_assinaturas p
                  where p.publico = 'membro' and p.pessoa_id = coalesce(c.pessoa_id, cl.pessoa_id))
  loop
    perform public._push_enviar(jsonb_build_object(
      'terreiro_id', r.terreiro_id,
      'publico', 'pessoa', 'pessoa_id', r.pessoa_id,
      'titulo', 'Lembrete: ' || r.servico,
      'corpo', 'Seu horário' || coalesce(' com ' || r.atendente, '') || ' é ' ||
               to_char(r.inicio at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI') || '.',
      'url', '/' || coalesce(r.portal_slug, ''),
      'tag', 'casa-lembrete-' || r.id
    ));
    update public.agenda_compromissos set lembrete_push_em = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function public.push_mensalidades_abertas()
returns integer language plpgsql security definer
set search_path = public
as $$
declare r record; v_n int := 0;
  v_ano int := extract(year from now() at time zone 'America/Sao_Paulo')::int;
  v_mes int := extract(month from now() at time zone 'America/Sao_Paulo')::int;
  nomes text[] := array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
begin
  for r in
    select m.terreiro_id, m.pessoa_id, array_agg(m.id) as ids, sum(m.valor) as total, max(cfg.portal_slug) as portal_slug
    from public.mensalidades m
    join public.pessoas p on p.id = m.pessoa_id and p.deleted_at is null
    join public.configuracoes_terreiro cfg on cfg.terreiro_id = m.terreiro_id
    where m.status = 'aberto' and coalesce(m.valor, 0) > 0 and m.aviso_push_em is null
      and m.ano = v_ano and m.mes = v_mes
      and public._terreiro_liberado(m.terreiro_id)
      and exists (select 1 from public.push_assinaturas s where s.publico = 'membro' and s.pessoa_id = m.pessoa_id)
    group by m.terreiro_id, m.pessoa_id
  loop
    perform public._push_enviar(jsonb_build_object(
      'terreiro_id', r.terreiro_id,
      'publico', 'pessoa', 'pessoa_id', r.pessoa_id,
      'titulo', 'Mensalidade de ' || nomes[v_mes] || ' em aberto',
      'corpo', 'Valor: R$ ' || replace(to_char(r.total, 'FM999990.00'), '.', ',') || '. Toque para ver e pagar com Pix.',
      'url', '/' || coalesce(r.portal_slug, ''),
      'tag', 'casa-mensalidade-' || v_ano || '-' || v_mes
    ));
    update public.mensalidades set aviso_push_em = now() where id = any (r.ids);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Ao criar/editar um acesso, vincula o zelador sem acesso cujo nome confere (mesma casa)
create or replace function public.vincular_atendente_ao_acesso()
returns trigger language plpgsql security definer
set search_path = public
as $$
declare
  v_tokens text[] := string_to_array(public._norm_nome(coalesce(new.nome_exibicao, '') || ' ' || coalesce(new.nome, '')), ' ');
begin
  if coalesce(new.ativo, true) is false or new.terreiro_id is null then
    return new;
  end if;
  if exists (select 1 from public.agenda_atendentes where user_id = new.user_id and deleted_at is null) then
    return new;
  end if;
  update public.agenda_atendentes a
  set user_id = new.user_id
  where a.id = (
    select a2.id from public.agenda_atendentes a2
    where a2.terreiro_id = new.terreiro_id and a2.user_id is null and a2.deleted_at is null
      and split_part(public._norm_nome(a2.nome), ' ', 1) = any (v_tokens)
      and length(split_part(public._norm_nome(a2.nome), ' ', 1)) >= 3
    order by a2.ordem limit 1
  );
  return new;
end;
$$;
create trigger trg_vincular_atendente_ao_acesso
after insert or update of nome_exibicao, nome, ativo on public.profiles
for each row execute function public.vincular_atendente_ao_acesso();

-- ─────────────────────────── Casa nova: dados iniciais ───────────────────────────
create or replace function public._slug_de(p text)
returns text language sql immutable
as $$
  select left(trim(both '-' from regexp_replace(public._norm_nome(p), '[^a-z0-9]+', '-', 'g')), 60)
$$;

-- Cria configuração, links, categorias e a cópia dos orixás para a casa.
create or replace function public.semear_terreiro(p_terreiro uuid, p_slug text default null)
returns void language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_nome text;
  v_cidade text;
  v_uf text;
  v_base text;
  v_slug text;
  v_n int := 1;
  r record;
  v_novo int;
begin
  select nome, cidade, uf into v_nome, v_cidade, v_uf from public.terreiros where id = p_terreiro;
  if v_nome is null then
    raise exception 'Casa não encontrada';
  end if;
  if exists (select 1 from public.configuracoes_terreiro where terreiro_id = p_terreiro) then
    return;
  end if;

  v_base := public._slug_de(coalesce(nullif(trim(p_slug), ''), v_nome));
  if length(v_base) < 3 then v_base := 'casa-' || v_base; end if;
  v_slug := v_base;
  while exists (select 1 from public.configuracoes_terreiro where portal_slug = v_slug)
        or v_slug in ('sobre','eventos','catalogo','contato','cultos','login','cadastro','pagar','portal','dashboard','agendar',
                      'associacao','cadastrar-casa','planos','entrar','sair','prototipo','admin','api','app','www','suporte','ajuda') loop
    v_n := v_n + 1;
    v_slug := left(v_base, 56) || '-' || v_n;
  end loop;

  insert into public.configuracoes_terreiro (terreiro_id, nome_ile, cidade, uf, portal_slug)
  values (p_terreiro, v_nome, v_cidade, v_uf, v_slug);

  insert into public.portal_links (terreiro_id, token, created_by) values (p_terreiro, encode(gen_random_bytes(18), 'hex'), null);
  insert into public.agendar_links (terreiro_id, token, created_by) values (p_terreiro, encode(gen_random_bytes(18), 'hex'), null);
  insert into public.membro_cadastro_links (terreiro_id, token, label)
  values (p_terreiro, encode(gen_random_bytes(18), 'hex'), 'Cadastro de membros');

  insert into public.caixa_categorias (terreiro_id, nome, tipo, ordem) values
    (p_terreiro, 'Atendimento', 'entrada', 1), (p_terreiro, 'Despesa', 'saida', 2), (p_terreiro, 'Mensalidade', 'entrada', 3),
    (p_terreiro, 'Obrigação', 'entrada', 4), (p_terreiro, 'Outro', 'ambos', 5), (p_terreiro, 'Tambor', 'ambos', 6),
    (p_terreiro, 'Venda', 'ambos', 7);
  insert into public.agenda_categorias (terreiro_id, nome, cor, ordem) values
    (p_terreiro, 'Atendimento', '#849cf0', 1), (p_terreiro, 'Compromisso', '#4e0e53', 2), (p_terreiro, 'Obrigação', '#c57c1d', 3);

  -- Orixás, qualidades e sobrenomes: cópia do modelo com ids novos
  create temp table if not exists _map_orixa (velho int primary key, novo int) on commit drop;
  create temp table if not exists _map_qualidade (velho int primary key, novo int) on commit drop;
  delete from _map_orixa;
  delete from _map_qualidade;
  for r in select * from public.modelo_orixas order by id loop
    insert into public.orixas (terreiro_id, nome) values (p_terreiro, r.nome) returning id into v_novo;
    insert into _map_orixa values (r.id, v_novo);
  end loop;
  for r in select * from public.modelo_qualidades order by id loop
    insert into public.qualidades (terreiro_id, orixa_id, nome)
    values (p_terreiro, (select novo from _map_orixa where velho = r.orixa_id), r.nome) returning id into v_novo;
    insert into _map_qualidade values (r.id, v_novo);
  end loop;
  insert into public.sobrenomes_orisa (terreiro_id, orixa_id, qualidade_id, nome)
  select p_terreiro, mo.novo, mq.novo, s.nome
  from public.modelo_sobrenomes_orisa s
  join _map_orixa mo on mo.velho = s.orixa_id
  left join _map_qualidade mq on mq.velho = s.qualidade_id;
end;
$$;

-- Ao criar uma casa, já semeia
create or replace function public._terreiro_novo()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  perform public.semear_terreiro(new.id, null);
  return new;
end;
$$;
create trigger trg_terreiro_novo after insert on public.terreiros
  for each row execute function public._terreiro_novo();

-- ─────────────────────────── Associação: RPCs ───────────────────────────
-- Casa do usuário logado (mesmo bloqueada) e se é da associação.
create or replace function public.minha_casa()
returns jsonb language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'associacao', public.is_associacao(),
    'terreiro', (
      select jsonb_build_object('id', t.id, 'nome', t.nome, 'status', t.status, 'teste_ate', t.teste_ate,
                                'liberada', public._terreiro_liberado(t.id), 'slug', c.portal_slug)
      from public.profiles p
      join public.terreiros t on t.id = p.terreiro_id
      left join public.configuracoes_terreiro c on c.terreiro_id = t.id
      where p.user_id = auth.uid() and p.ativo
    )
  )
$$;

-- Lista de casas para a associação (sem dados financeiros)
create or replace function public.associacao_terreiros()
returns jsonb language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_associacao() then
    raise exception 'Somente a associação.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'nome', t.nome, 'status', t.status, 'teste_ate', t.teste_ate, 'plano', t.plano,
      'linhas', t.linhas, 'dirigente_nome', t.dirigente_nome, 'dirigente_email', t.dirigente_email,
      'dirigente_telefone', t.dirigente_telefone, 'cidade', t.cidade, 'uf', t.uf, 'obs', t.obs,
      'filhos_estimado', t.filhos_estimado, 'liberado_em', t.liberado_em, 'created_at', t.created_at,
      'slug', c.portal_slug, 'logo', c.logo_base64,
      'filhos', (select count(*) from public.pessoas p where p.terreiro_id = t.id and p.deleted_at is null),
      'acessos', (select count(*) from public.profiles pr where pr.terreiro_id = t.id and pr.ativo)
    ) order by t.created_at desc)
    from public.terreiros t
    left join public.configuracoes_terreiro c on c.terreiro_id = t.id
  ), '[]'::jsonb);
end;
$$;

-- Mudar situação: liberar (teste de 30 dias), ativar, suspender, reativar
create or replace function public.associacao_mudar_status(p_terreiro uuid, p_status text, p_dias_teste integer default 30)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_associacao() then
    raise exception 'Somente a associação.' using errcode = '42501';
  end if;
  if p_status not in ('aguardando', 'teste', 'ativa', 'suspensa') then
    raise exception 'Situação inválida';
  end if;
  update public.terreiros
  set status = p_status,
      teste_ate = case when p_status = 'teste' then current_date + greatest(coalesce(p_dias_teste, 30), 1) else teste_ate end,
      liberado_em = case when p_status in ('teste', 'ativa') then coalesce(liberado_em, now()) else liberado_em end
  where id = p_terreiro;
end;
$$;

-- ─────────────────────────── RLS ───────────────────────────
do $$
declare t text;
begin
  foreach t in array array[
    'pessoas','orixas','qualidades','sobrenomes_orisa','cadastro_orixas','orumale','historico_orunmila','exus','umbanda',
    'eventos','catalogo','clientes','cliente_visitas','orcamentos','orcamento_itens','cobrancas','cobranca_pagamentos',
    'mensalidades','caixa_categorias','caixa_lancamentos','agenda_categorias','agenda_atendentes','agenda_compromissos',
    'atendimentos','atendimento_itens','membro_cadastro_links','membro_cadastro_pendentes','dashboard_notificacoes',
    'comunicados','portal_links','agendar_links','configuracoes_terreiro'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated, tenant_fn using (terreiro_id = public.app_terreiro_id()) with check (terreiro_id = public.app_terreiro_id())', t || '_casa', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, tenant_fn', t);
  end loop;

  -- Só as funções do portal/agendar acessam sessões e tentativas
  foreach t in array array['portal_sessoes', 'portal_tentativas', 'agendar_sessoes', 'push_assinaturas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to tenant_fn using (terreiro_id = public.app_terreiro_id()) with check (terreiro_id = public.app_terreiro_id())', t || '_casa', t);
    execute format('grant select, insert, update, delete on public.%I to tenant_fn', t);
  end loop;
end $$;

grant usage on all sequences in schema public to authenticated, tenant_fn;

-- Auditoria: admins da casa leem; todos da casa gravam
alter table public.audit_log enable row level security;
create policy audit_log_insert on public.audit_log for insert to authenticated, tenant_fn
  with check (terreiro_id = public.app_terreiro_id());
create policy audit_log_select_admin on public.audit_log for select to authenticated
  using (terreiro_id = public.app_terreiro_id() and public.is_profile_admin());
grant select, insert on public.audit_log to authenticated, tenant_fn;

-- Perfis: cada um lê o próprio; o admin da casa lê e muda os da casa
alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (auth.uid() = user_id or (terreiro_id = public.app_terreiro_id() and public.is_profile_admin()));
create policy profiles_insert_admin on public.profiles for insert to authenticated
  with check (terreiro_id = public.app_terreiro_id() and public.is_profile_admin());
create policy profiles_update on public.profiles for update to authenticated
  using (auth.uid() = user_id or (terreiro_id = public.app_terreiro_id() and public.is_profile_admin()))
  with check (auth.uid() = user_id or (terreiro_id = public.app_terreiro_id() and public.is_profile_admin()));
grant select, insert, update on public.profiles to authenticated;

alter table public.dashboard_tutorials enable row level security;
create policy dashboard_tutorials_own on public.dashboard_tutorials for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.dashboard_tutorials to authenticated;

alter table public.password_change_required enable row level security;
create policy password_change_required_select_own on public.password_change_required for select to authenticated using (auth.uid() = user_id);
create policy password_change_required_update_own on public.password_change_required for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy password_change_required_delete_own on public.password_change_required for delete to authenticated using (auth.uid() = user_id);
grant select, update, delete on public.password_change_required to authenticated;

alter table public.auth_email_envios enable row level security;
revoke all on public.auth_email_envios from anon, authenticated;

-- Associação: vê e edita as casas; a casa vê a própria ficha
alter table public.terreiros enable row level security;
create policy terreiros_associacao on public.terreiros for all to authenticated
  using (public.is_associacao()) with check (public.is_associacao());
create policy terreiros_propria on public.terreiros for select to authenticated
  using (id = (select p.terreiro_id from public.profiles p where p.user_id = auth.uid()));
grant select, insert, update, delete on public.terreiros to authenticated;

alter table public.associacao_admins enable row level security;
create policy associacao_admins_select on public.associacao_admins for select to authenticated using (public.is_associacao());
grant select on public.associacao_admins to authenticated;

alter table public.modelo_orixas enable row level security;
alter table public.modelo_qualidades enable row level security;
alter table public.modelo_sobrenomes_orisa enable row level security;

-- ─────────────────────────── Permissões das funções ───────────────────────────
revoke execute on all functions in schema public from public, anon, authenticated;

-- Funções públicas presas à casa pelo RLS: pertencem a tenant_fn
-- (mudar o dono exige CREATE no schema; concedido só durante a troca)
grant create on schema public to tenant_fn;
do $$
declare f text;
begin
  foreach f in array array[
    'public._agendar_nova_sessao(uuid)',
    'public._portal_slots(uuid, date, date)',
    'public._portal_orisa(integer, integer, uuid, text, text)',
    'public._portal_cadastro(uuid)',
    'public.portal_publico(text)',
    'public.portal_entrar(text, text, date)',
    'public.portal_meus_dados(text)',
    'public.portal_disponibilidade(text, uuid)',
    'public.portal_agendar(text, uuid, timestamptz, text)',
    'public.portal_cancelar(text, uuid)',
    'public.portal_atualizar_dados(text, jsonb)',
    'public.agendar_publico(text)',
    'public.agendar_identificar(text, text, date)',
    'public.agendar_cadastrar(text, jsonb)',
    'public.agendar_disponibilidade(text, uuid)',
    'public.agendar_confirmar(text, uuid, timestamptz, bigint, text, text)',
    'public.validar_link_cadastro_membro(text)',
    'public.submeter_cadastro_membro(text, jsonb)',
    'public.orixas_publicos(text)',
    'public.casa_publica(text)',
    'public.pix_publico(text)',
    'public.vitrine_publica(text)'
  ] loop
    execute format('alter function %s owner to tenant_fn', f);
  end loop;
end $$;
revoke create on schema public from tenant_fn;

-- O que tenant_fn chama por dentro
grant execute on function
  public.app_terreiro_id(), public._terreiro_do_usuario(), public._terreiro_liberado(uuid), public._usar_terreiro(uuid), public._terreiro_por_slug(text),
  public._portal_link_terreiro(text), public._agendar_link_terreiro(text), public._cadastro_link(text),
  public._portal_pessoa(text), public._agendar_cliente(text), public._portal_hash(text), public._norm_nome(text),
  public._nome_confere(text, text), public._catalogo_variacoes(text, double precision),
  public._agendar_nova_sessao(uuid), public._portal_slots(uuid, date, date),
  public._portal_orisa(integer, integer, uuid, text, text), public._portal_cadastro(uuid),
  public.agendar_identificar(text, text, date), public.is_profile_admin()
to tenant_fn;
grant execute on function extensions.digest(text, text), extensions.gen_random_bytes(integer) to tenant_fn;

-- Usadas pelas políticas e pelos padrões de coluna
grant execute on function public.app_terreiro_id(), public._terreiro_do_usuario(), public._terreiro_liberado(uuid),
  public.is_profile_admin(), public.is_associacao(), public._norm_nome(text) to authenticated;

-- Páginas públicas
grant execute on function
  public.portal_publico(text), public.portal_entrar(text, text, date), public.portal_sair(text),
  public.portal_meus_dados(text), public.portal_disponibilidade(text, uuid), public.portal_agendar(text, uuid, timestamptz, text),
  public.portal_cancelar(text, uuid), public.portal_atualizar_dados(text, jsonb), public.portal_push_assinar(text, text, text, text, text),
  public.agendar_publico(text), public.agendar_identificar(text, text, date), public.agendar_cadastrar(text, jsonb),
  public.agendar_disponibilidade(text, uuid), public.agendar_confirmar(text, uuid, timestamptz, bigint, text, text),
  public.validar_link_cadastro_membro(text), public.submeter_cadastro_membro(text, jsonb), public.orixas_publicos(text),
  public.casa_publica(text), public.pix_publico(text), public.vitrine_publica(text),
  public.push_chave_publica(), public.push_desassinar(text), public.push_status(text)
to anon, authenticated;

-- Área restrita
grant execute on function
  public.full_permissions_json(), public.complete_password_change_required(), public.gerar_mensalidades_competencia(integer, integer),
  public.purge_audit_log_expirado(integer), public.push_assinar_equipe(text, text, text, text),
  public.minha_casa(), public.associacao_terreiros(), public.associacao_mudar_status(uuid, text, integer)
to authenticated;

-- Só o servidor
grant execute on function public.push_config_envio(), public.semear_terreiro(uuid, text) to service_role;

-- ─────────────────────────── Tarefas agendadas ───────────────────────────
select cron.schedule('push-lembretes-agenda', '7 11-23 * * *', $$select public.push_lembretes_agenda()$$);
select cron.schedule('push-mensalidades', '17 13 11 * *', $$select public.push_mensalidades_abertas()$$);
