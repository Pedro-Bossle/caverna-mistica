# SaaS Terreiros

Plataforma de gestão para casas de religião de matriz africana, pensada para associações de terreiros. Cada casa tem a sua área restrita e o seu endereço próprio, os filhos de santo acompanham tudo pelo portal, e a associação controla o cadastro e a liberação das casas.

É o **mesmo sistema do Ilê Sàngó Òsun** (mesmas telas e funcionalidades, mesmo código React e mesmas regras no banco), adaptado para atender várias casas ao mesmo tempo.

> O protótipo navegável antigo (só front-end, dados fictícios) continua em [`prototipo/index.html`](prototipo/index.html), publicado em https://pedro-bossle.github.io/SAAS-Terreiros/prototipo/.

## Modo de teste (agora)

Enquanto o projeto Supabase não existe, o sistema roda **inteiro no navegador**: sem as variáveis `REACT_APP_SUPABASE_URL` e `REACT_APP_SUPABASE_ANON_KEY`, o app usa um banco local no `localStorage` com dados de exemplo. É só publicar o build (ou rodar `npm start`) e mandar o link para o pessoal testar.

- Cada navegador tem os próprios dados; o botão **Modo de teste** (canto inferior esquerdo) lista os logins e tem **Restaurar dados de exemplo**.
- Logins (senha `teste123`): `associacao@teste.com`, `casa@teste.com` (dirigente), `zelador@teste.com` (equipe sem financeiro), `teste@teste.com` (casa em teste grátis) e `aguardando@teste.com` (casa aguardando liberação).
- Portal do membro: `/casa-exemplo`, CPF `111.222.333-44`, nascimento `10/05/1990`.
- Valem as mesmas regras do banco real: cada casa só vê os próprios dados, o caixa recebe as baixas automaticamente, casa aguardando ou suspensa fica bloqueada, etc. (código em `src/lib/local/`).
- E-mails e notificações push não são enviados; quando um acesso é criado, a senha provisória aparece na tela.

**Site de teste no GitHub Pages:** https://pedro-bossle.github.io/SAAS-Terreiros/ (a branch `main` guarda só o site gerado). Para publicar uma versão nova: `npm run build:pages` e copiar o conteúdo de `build/` para a raiz da `main`.

**Quando o Supabase for criado**, siga "Como colocar no ar" abaixo e preencha o `.env.local`: o mesmo código passa a usar o banco real, sem mudar nada nas telas. Para forçar o modo de teste mesmo com as variáveis preenchidas, use `REACT_APP_MODO_TESTE=true`.

## Perfis

| Perfil | Entra por | O que faz |
| --- | --- | --- |
| **Associação** | `/login` → `/associacao` | Cadastra casas, libera o teste grátis, ativa, suspende e acompanha a faixa de plano. Vê a ficha e o número de filhos de cada casa, não os dados internos |
| **Administrador da casa** (dirigente) | `/login` → `/dashboard` | Usa a área restrita completa da própria casa e cria os acessos da equipe |
| **Equipe da casa** | `/login` → `/dashboard` | Usa as telas que o administrador liberou (permissão por tela, como no Ilê) |
| **Filho de santo / cliente** | Endereço da casa | Portal do membro, agendamento, cadastro e pagamento por Pix, sem login |

## Telas e funcionalidades

As telas da área restrita são as do Ilê, com o nome e o logo de cada casa:

- **Visão geral:** próximo compromisso e evento, saldo do mês, valores em aberto, membros, clientes, aniversariantes e catálogo
- **Agenda:** eventos e compromissos, categorias com cor, recorrência, atribuição a zeladores e copiar para o WhatsApp
- **Membros:** ficha completa (dados pessoais, orisás, orumalé com histórico, exus, umbanda), PDF da ficha, planilha e cadastros pendentes
- **Portal do membro:** endereço da casa, link com código, comunicados, horários abertos para agendamento, zeladores e link de agendamento
- **Clientes:** histórico de visitas, atendimento com comanda, orçamento e recibo com o Pix da casa
- **Catálogo:** grupos com subitens e valores
- **Caixa:** entradas e saídas, categorias, exportação para planilha e lançamentos automáticos
- **Mensalidades e Atrasados:** grade anual por filho, baixa em lote, isenção e cobrança por WhatsApp
- **Cobranças:** valores avulsos ou parcelados, pagamentos parciais e link de pagamento Pix
- **Orixás:** orixás, qualidades e sobrenomes (cada casa recebe a base do Ilê e edita a sua cópia)
- **Dados da casa:** nome, logo, WhatsApp, Pix, endereço e valor da mensalidade
- **Acessos:** contas da equipe com permissão por tela, auditoria e restauração de excluídos
- **Notificações push** para a equipe e para os membros

## Endereços

| Endereço | Página |
| --- | --- |
| `/` | Início da plataforma |
| `/cadastrar-casa` | Pedido de cadastro de uma casa (entra como "aguardando liberação") |
| `/login`, `/redefinir-senha`, `/trocar-senha` | Entrada (a mesma para todas as casas e para a associação) |
| `/dashboard` | Área restrita da casa do acesso logado |
| `/associacao` | Área da associação |
| `/<casa>` | Portal do membro da casa |
| `/<casa>/agendar` | Agendamento público |
| `/<casa>/eventos`, `/<casa>/catalogo` | Agenda e catálogo públicos da casa |
| `/<casa>/cadastro` | Ficha de cadastro de membro |
| `/<casa>/pagar?v=…` | Link de cobrança com QR Pix |
| `/portal/<código>`, `/agendar/<código>`, `/cadastro/<código>` | Links com código (a casa pode trocar a qualquer momento) |

`<casa>` é o endereço escolhido em **Portal do membro** (gerado do nome da casa no cadastro).

## Como as casas ficam separadas

O esquema está em [`supabase/migrations/20261201120000_esquema_multicasa.sql`](supabase/migrations/20261201120000_esquema_multicasa.sql):

- Toda tabela da casa tem `terreiro_id`, preenchido automaticamente; o front-end não envia esse campo.
- **Área restrita:** a casa vem de `profiles.terreiro_id`, e as políticas RLS só mostram linhas dessa casa. Casa aguardando, suspensa ou com o teste vencido não acessa nada.
- **Páginas públicas:** a casa vem do link (código ou endereço). As funções públicas rodam com o papel `tenant_fn`, que não ignora o RLS, então tudo o que leem e gravam fica preso à casa do link.
- **Associação:** tabela `associacao_admins`. Gerencia a tabela `terreiros` e chama `associacao_terreiros()` / `associacao_mudar_status()`.
- **Casa nova:** o gatilho de `terreiros` cria a configuração, os links do portal, do agendamento e do cadastro, as categorias de caixa e de agenda, e a cópia dos orixás, qualidades e sobrenomes ([`20261201120100_modelo_orixas.sql`](supabase/migrations/20261201120100_modelo_orixas.sql)).

Os testes de isolamento rodam num Postgres local, sem Supabase:

```bash
bash supabase/tests/rodar.sh
```

## Como colocar no ar

1. **Supabase:** crie um projeto novo (não use o do Ilê) e aplique as migrations:

   ```bash
   supabase link --project-ref <ref-do-projeto>
   ```

   ```bash
   supabase db push
   ```

2. **Primeiro acesso da associação:** crie o usuário em Authentication → Users e rode no SQL Editor:

   ```sql
   insert into public.associacao_admins (user_id, nome, email)
   select id, 'Diretoria', email from auth.users where email = 'diretoria@exemplo.com';
   ```

3. **Edge Functions:** defina os secrets e publique as funções:

   ```bash
   supabase secrets set SITE_URL=https://seudominio.com.br RESEND_API_KEY=re_... EMAIL_FROM="noreply@seudominio.com.br" PLATAFORMA_NOME="Plataforma Terreiros"
   ```

   ```bash
   supabase functions deploy criar-acesso excluir-acesso enviar-email avisar-cadastro-membro
   ```

   ```bash
   supabase functions deploy criar-terreiro enviar-redefinicao-senha enviar-push --no-verify-jwt
   ```

4. **Notificações push (opcional):** no Vault do projeto, crie `push_vapid_public`, `push_vapid_private`, `push_segredo_envio` e `push_funcao_url` (a URL da função `enviar-push`).

5. **Front-end:** copie `.env.example` para `.env.local`, preencha a URL e a chave pública do Supabase, e faça o build:

   ```bash
   npm ci
   ```

   ```bash
   npm run build
   ```

   O deploy na Cloudflare usa o `wrangler.jsonc` (pasta `build`, com fallback de SPA).

## Diferenças em relação ao Ilê

- O site institucional do Ilê (Início, Sobre, Cultos, Contato) virou o início da plataforma; cada casa tem as próprias páginas de portal, agenda, catálogo, agendamento, cadastro e pagamento.
- "Dados do Ilê" virou **Dados da casa**, com o campo **WhatsApp da casa** (no Ilê o número ficava fixo no código).
- Nome, logo e assinatura de PDFs, recibos e e-mails vêm de Dados da casa.
- Telas e regras novas da plataforma: início, cadastro de casa, área da associação e o aviso de casa aguardando liberação ou suspensa.

## Stack

- **Front-end:** React (Create React App), o mesmo código do sistema do Ilê
- **Banco e autenticação:** Supabase (Postgres com isolamento por casa via RLS)
- **E-mails:** Resend (Edge Functions)
- **Hospedagem:** Cloudflare

---

Desenvolvido por [devbossle](https://github.com/Pedro-Bossle).
