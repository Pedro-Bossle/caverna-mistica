import { Link } from 'react-router-dom';
import { PageMeta } from '../components/Seo/PageMeta';
import { asset, dominioPublico, LOGO_PLATAFORMA } from '../lib/plataforma';
import { MODO_TESTE } from '../lib/supabaseClient';
import { LOGINS_TESTE, PORTAL_TESTE, SENHA_TESTE } from '../lib/local/semente';
import './Plataforma.css';

/* ───────────────────────── Conteúdo da documentação ───────────────────────── */

const SECOES = [
  ['visao', 'Visão geral'],
  ['perfis', 'Perfis'],
  ['escopo', 'O que entra'],
  ['fora', 'O que fica de fora'],
  ['situacao', 'Situação atual'],
  ['testar', 'Como testar'],
  ['enderecos', 'Endereços'],
  ['proximos', 'Próximos passos'],
] as const;

const PERFIS = [
  {
    nome: 'Associação',
    entra: 'Login → área da associação',
    faz: 'Cadastra casas, libera o teste grátis de 30 dias, ativa, suspende e acompanha a faixa de plano.',
    ve: 'Ficha da casa e o número de filhos. Não vê fichas, financeiro nem agenda das casas.',
  },
  {
    nome: 'Dirigente',
    entra: 'Login → área restrita da casa',
    faz: 'Usa todas as telas da casa e cria os acessos da equipe, escolhendo o que cada um vê.',
    ve: 'Tudo da própria casa, e só dela.',
  },
  {
    nome: 'Equipe da casa',
    entra: 'Login → área restrita da casa',
    faz: 'Trabalha nas telas liberadas pelo dirigente (permissão por tela: ver, criar, editar, excluir).',
    ve: 'Somente as telas permitidas.',
  },
  {
    nome: 'Filho de santo e cliente',
    entra: 'Endereço da casa, sem login',
    faz: 'Portal do membro com CPF ou e-mail e nascimento, agendamento, ficha de cadastro e Pix.',
    ve: 'Comunicados, calendário e os próprios débitos, dados e horários.',
  },
];

const ESCOPO: Array<{ grupo: string; itens: string[] }> = [
  {
    grupo: 'Área restrita: dia a dia (igual ao Ilê)',
    itens: [
      'Visão geral: próximo compromisso e evento, saldo do mês, valores em aberto, aniversariantes',
      'Agenda: eventos e compromissos, categorias com cor, recorrência e atribuição a zeladores',
      'Membros: ficha completa com orisás, orumalé e histórico, exus e umbanda; PDF e planilha',
      'Cadastros pendentes: ficha enviada pelo próprio filho, aprovada pela casa',
      'Clientes: histórico de visitas, atendimento com comanda, orçamento e recibo',
      'Catálogo em grupos com subitens e valores',
    ],
  },
  {
    grupo: 'Área restrita: financeiro e configurações',
    itens: [
      'Fluxo de caixa com categorias, relatórios e lançamentos automáticos',
      'Mensalidades por filho, baixa em lote, isenção; Atrasados com cobrança pronta para WhatsApp',
      'Cobranças avulsas ou parceladas, pagamentos parciais e link de pagamento Pix',
      'Orixás, qualidades e sobrenomes (cada casa recebe a base e edita a sua cópia)',
      'Dados da casa: nome, logo, WhatsApp, Pix, endereço e valor da mensalidade',
      'Acessos com permissão por tela, auditoria e restauração de excluídos',
    ],
  },
  {
    grupo: 'Páginas públicas de cada casa',
    itens: [
      'Portal do membro: comunicados, calendário, débitos, dados pessoais e agendamento',
      'Agendamento público: serviço, subitem, com quem e horário livre',
      'Agenda de eventos e catálogo públicos',
      'Ficha de cadastro de membro e página de pagamento por Pix',
      'Endereço próprio: /nome-da-casa, além de links com código que a casa pode trocar',
    ],
  },
  {
    grupo: 'Plataforma e associação',
    itens: [
      'Cadastro de casa pelo site, que entra aguardando liberação',
      'Ciclo da casa: aguardando → teste grátis (30 dias) → ativa, com suspensão e reativação',
      'Plano por faixa de filhos (1–25, 26–50, 51 ou mais), com sugestão automática',
      'Isolamento total entre casas no banco (cada casa só enxerga o que é dela)',
      'Casa nova já nasce com categorias, links e a base de orixás pronta',
    ],
  },
  {
    grupo: 'Com o Supabase ligado',
    itens: [
      'Dados no servidor, compartilhados entre aparelhos e pessoas',
      'E-mail de acesso, redefinição de senha e aviso de cadastro pendente',
      'Notificações no celular para a equipe e para os membros',
    ],
  },
];

const FORA: Array<{ item: string; porque: string }> = [
  {
    item: 'Cobrança da mensalidade das casas pela associação',
    porque: 'Os planos têm faixa, mas os valores estão a definir e não há gateway de pagamento. O controle é manual.',
  },
  {
    item: 'Baixa automática de Pix (conciliação bancária)',
    porque: 'O Pix sai com valor e QR Code, mas a baixa continua sendo feita pela casa no painel.',
  },
  {
    item: 'Envio automático de mensagens no WhatsApp',
    porque: 'O sistema monta a mensagem e abre o WhatsApp; quem envia é a pessoa.',
  },
  {
    item: 'Site institucional completo de cada casa',
    porque: 'Sobre, Cultos e Contato com textos e fotos eram do Ilê. Cada casa tem portal, eventos, catálogo e agendamento.',
  },
  {
    item: 'Domínio próprio por casa',
    porque: 'Todas as casas ficam no endereço da plataforma: /nome-da-casa.',
  },
  {
    item: 'Aplicativo nas lojas (Play Store e App Store)',
    porque: 'É um app web: abre no navegador e pode ser instalado na tela de início do celular.',
  },
  {
    item: 'Associação ver o financeiro e as fichas das casas',
    porque: 'Fica de fora por decisão: a associação vê só a ficha da casa e a contagem de filhos.',
  },
  {
    item: 'Nota fiscal e contabilidade',
    porque: 'O caixa é gerencial; não emite nota nem substitui o contador.',
  },
];

const ENDERECOS: Array<[string, string]> = [
  ['/', 'Esta documentação (início da plataforma)'],
  ['/cadastrar-casa', 'Pedido de cadastro de uma casa'],
  ['/login', 'Entrada (a mesma para casas e associação)'],
  ['/dashboard', 'Área restrita da casa'],
  ['/associacao', 'Área da associação'],
  ['/nome-da-casa', 'Portal do membro'],
  ['/nome-da-casa/agendar', 'Agendamento público'],
  ['/nome-da-casa/eventos', 'Agenda pública'],
  ['/nome-da-casa/catalogo', 'Catálogo público'],
  ['/nome-da-casa/cadastro', 'Ficha de cadastro de membro'],
  ['/nome-da-casa/pagar', 'Link de cobrança com QR Pix'],
];

const PROXIMOS: Array<{ titulo: string; texto: string }> = [
  {
    titulo: 'Montar o modelo para a associação',
    texto: 'Definir como a associação vai operar a plataforma: quem da diretoria tem acesso, como as casas são aprovadas e o que é acompanhado em cada uma.',
  },
  {
    titulo: 'Definir valores e honorários',
    texto: 'Fechar o preço de cada faixa de plano para as casas e os honorários de implantação, suporte e manutenção.',
  },
  {
    titulo: 'Montar o escopo em 3 MVPs com desconto',
    texto: 'Dividir a entrega em três etapas, cada uma utilizável por si só, com condição especial para quem entrar já no começo.',
  },
  {
    titulo: 'Pesquisar com quem vai usar',
    texto: 'Ouvir dirigentes, equipes e filhos de santo de algumas casas para validar as telas e ajustar prioridades antes do lançamento.',
  },
  {
    titulo: 'Liberar para uso geral e divulgar',
    texto: 'Abrir o cadastro para todas as casas e divulgar a plataforma pela associação e pelas redes.',
  },
];

/* ───────────────────────── Página ───────────────────────── */

/** Início da plataforma: documentação do projeto (escopo, o que fica de fora e como testar). */
export default function Plataforma() {
  const total = ESCOPO.reduce((s, g) => s + g.itens.length, 0);
  return (
    <div className="plat doc">
      <PageMeta title="Documentação do projeto" path="/" />

      <section className="doc-banner">
        <div className="doc-banner__conteudo">
          <div>
            <span className="doc-eyebrow">Documentação do projeto</span>
            <h1 className="doc-banner__titulo">
              Plataforma <em>Terreiros</em>
            </h1>
            <p className="doc-banner__sub">
              O sistema de gestão do Ilê Sàngó Òsun, adaptado para várias casas de religião de matriz africana. Cada casa
              tem a sua área restrita e o seu endereço; a associação cadastra e libera as casas.
            </p>
            <div className="doc-banner__acoes">
              <Link className="doc-btn doc-btn--ouro" to="/login">
                Entrar no sistema
              </Link>
              <Link className="doc-btn doc-btn--linha" to={`/${PORTAL_TESTE.slug}`}>
                Ver casa de exemplo
              </Link>
              <Link className="doc-btn doc-btn--linha" to="/cadastrar-casa">
                Cadastrar minha casa
              </Link>
            </div>
          </div>
          <div className="doc-banner__selo">
            <img src={LOGO_PLATAFORMA} alt="" />
          </div>
        </div>
        <div className="doc-faixa">
          <div>
            <strong>{total}</strong>
            <span>funções no escopo</span>
          </div>
          <div>
            <strong>{FORA.length}</strong>
            <span>itens fora do escopo</span>
          </div>
          <div>
            <strong>{MODO_TESTE ? 'Teste' : 'Produção'}</strong>
            <span>{MODO_TESTE ? 'dados no navegador' : 'dados no servidor'}</span>
          </div>
        </div>
      </section>

      <nav className="doc-sumario" aria-label="Sumário">
        {SECOES.map(([id, rotulo]) => (
          <a key={id} href={`#${id}`}>
            {rotulo}
          </a>
        ))}
      </nav>

      <section id="visao" className="doc-secao doc-intro">
        <img className="doc-intro__logo" src={asset('/logo512.png')} alt="" />
        <div>
          <h2>Visão geral</h2>
          <p>
            A plataforma reaproveita o mesmo código e as mesmas regras do sistema que o Ilê já usa no dia a dia: as telas, os
            campos e os fluxos são os mesmos. A diferença é que o banco agora guarda várias casas, cada uma isolada das
            outras, e existe uma área para a associação.
          </p>
          <p className="doc-destaque">
            Uma entrada só, uma casa por acesso, e os filhos de santo acompanham tudo pelo endereço da casa, sem precisar de
            senha.
          </p>
        </div>
      </section>

      <section id="perfis" className="doc-secao">
        <h2>Perfis</h2>
        <div className="doc-grade">
          {PERFIS.map((p) => (
            <article key={p.nome} className="doc-cartao">
              <h3>{p.nome}</h3>
              <p className="doc-cartao__meta">{p.entra}</p>
              <p>{p.faz}</p>
              <p className="doc-cartao__ve">
                <strong>Vê:</strong> {p.ve}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section id="escopo" className="doc-secao">
        <h2>O que entra no escopo</h2>
        <div className="doc-escopo">
          {ESCOPO.map((g) => (
            <article key={g.grupo} className="doc-cartao">
              <h3>{g.grupo}</h3>
              <ul className="doc-lista doc-lista--sim">
                {g.itens.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section id="fora" className="doc-secao doc-secao--escura">
        <h2>O que fica de fora</h2>
        <p className="doc-secao__lead">Itens conversados que não fazem parte desta versão, e o motivo de cada um.</p>
        <div className="doc-fora">
          {FORA.map((f) => (
            <article key={f.item} className="doc-fora__item">
              <h3>{f.item}</h3>
              <p>{f.porque}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="situacao" className="doc-secao">
        <h2>Situação atual</h2>
        <div className="doc-grade doc-grade--2">
          <article className="doc-cartao">
            <h3>Funcionando agora (versão de teste)</h3>
            <ul className="doc-lista doc-lista--sim">
              <li>Todas as telas e fluxos, com dados de exemplo</li>
              <li>Regras do banco: casas separadas, caixa automático, bloqueio de casa suspensa</li>
              <li>Portal do membro, agendamento, cadastro de casa e área da associação</li>
            </ul>
          </article>
          <article className="doc-cartao">
            <h3>Depende do Supabase</h3>
            <ul className="doc-lista doc-lista--espera">
              <li>Dados compartilhados entre pessoas e aparelhos (hoje cada navegador tem os seus)</li>
              <li>E-mails de acesso e de senha (hoje a senha provisória aparece na tela)</li>
              <li>Notificações no celular</li>
            </ul>
          </article>
        </div>
      </section>

      {MODO_TESTE ? (
        <section id="testar" className="doc-secao">
          <h2>Como testar</h2>
          <p className="doc-secao__lead">
            Na tela de entrada há atalhos que preenchem o login. A senha de todos é <code>{SENHA_TESTE}</code>. O botão{' '}
            <strong>Modo de teste</strong>, no canto da tela, restaura os dados de exemplo.
          </p>
          <div className="doc-tabela" role="table" aria-label="Logins de teste">
            {LOGINS_TESTE.map((l) => (
              <div key={l.email} className="doc-tabela__linha" role="row">
                <span role="cell">{l.papel}</span>
                <code role="cell">{l.email}</code>
              </div>
            ))}
            <div className="doc-tabela__linha" role="row">
              <span role="cell">Portal do membro</span>
              <code role="cell">
                CPF {PORTAL_TESTE.cpf} · {PORTAL_TESTE.nascimento}
              </code>
            </div>
          </div>
          <div className="doc-banner__acoes doc-acoes-claras">
            <Link className="doc-btn doc-btn--bordo" to="/login">
              Ir para a entrada
            </Link>
            <Link className="doc-btn doc-btn--sec" to={`/${PORTAL_TESTE.slug}/agendar`}>
              Testar o agendamento
            </Link>
          </div>
        </section>
      ) : null}

      <section id="enderecos" className="doc-secao">
        <h2>Endereços</h2>
        <p className="doc-secao__lead">
          Todos começam por <code>{dominioPublico()}</code>. Na casa de exemplo, <code>nome-da-casa</code> é{' '}
          <Link to={`/${PORTAL_TESTE.slug}`}>{PORTAL_TESTE.slug}</Link>.
        </p>
        <div className="doc-tabela" role="table" aria-label="Endereços">
          {ENDERECOS.map(([caminho, pagina]) => (
            <div key={caminho} className="doc-tabela__linha" role="row">
              <code role="cell">{caminho}</code>
              <span role="cell">{pagina}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="proximos" className="doc-secao">
        <h2>Próximos passos</h2>
        <ol className="doc-passos">
          {PROXIMOS.map((p, n) => (
            <li key={p.titulo}>
              <span aria-hidden="true">{n + 1}</span>
              <div>
                <strong>{p.titulo}</strong>
                <p>{p.texto}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
