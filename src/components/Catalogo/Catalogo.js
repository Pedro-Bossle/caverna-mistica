import './Catalogo.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchVitrine } from '../../services/casa';
import { buildWaMeLink } from '../../utils/whatsappLink';
import { parseCatalogoVariacoes } from '../../utils/catalogoVariacoes.ts';
import PageHero from '../PageHero/PageHero';
import { matchesSearchFields } from '../../utils/searchFold';

function formatValorBRL(value) {
    if (value == null || value === '') return '';
    const n = Number(value);
    if (Number.isNaN(n)) return String(value);
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const PAGE_SIZE_HOME = 3;
const PAGE_SIZE_CATALOGO = 12;

const Catalogo = ({ modo = 'home', slug = '' }) => {
    const [whatsapp, setWhatsapp] = useState(null);
    const pageChunk = modo === 'catalogo' ? PAGE_SIZE_CATALOGO : PAGE_SIZE_HOME;
    const [itens, setItens] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [filtroCategoria, setFiltroCategoria] = useState('todas');
    const [visibleCount, setVisibleCount] = useState(pageChunk);
    // Grupos abertos (o toque no grupo mostra os subitens)
    const [abertos, setAbertos] = useState(() => new Set());
    const alternarGrupo = (nome) =>
        setAbertos((prev) => {
            const next = new Set(prev);
            if (next.has(nome)) next.delete(nome);
            else next.add(nome);
            return next;
        });

    useEffect(() => {
        async function loadCatalogo() {
            setLoading(true);
            setError('');

            try {
                const v = await fetchVitrine(slug);
                if (!v.ok) setError('Casa não encontrada.');
                else {
                    setItens(v.catalogo ?? []);
                    setWhatsapp(v.casa?.whatsapp ?? null);
                }
            } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
            }

            setLoading(false);
        }

        loadCatalogo();
    }, [slug]);

    const mostrarFiltros = modo === 'catalogo';
    const mostrarVerTodos = modo === 'home';
    const isHome = modo === 'home';
    const sectionClass = `catalogo-section${mostrarFiltros ? ' catalogo-section--page' : ''}${isHome ? ' catalogo-section--home' : ''}`;

    if (loading) {
        return (
            <section className={sectionClass}>
                <div className="catalogo-state catalogo-state--loading" aria-busy="true" aria-live="polite">
                    <span className="catalogo-state__spinner" aria-hidden="true" />
                    <p className="catalogo-state__text">Carregando catálogo…</p>
                </div>
            </section>
        );
    }

    if (error) {
        return (
            <section className={sectionClass}>
                <div className="catalogo-state catalogo-state--error" role="alert">
                    <p className="catalogo-state__text">Não foi possível carregar o catálogo.</p>
                    <p className="catalogo-state__detail">{error}</p>
                </div>
            </section>
        );
    }

    const categorias = [...new Set(itens.map((item) => item.categoria).filter(Boolean))];
    const itensFiltrados = itens.filter((item) => {
        const subcats = parseCatalogoVariacoes(item.variacoes, item.valor)
            .map((v) => v.nome)
            .join(' ');
        const bateBusca = matchesSearchFields(search, item.nome, item.descricao, item.categoria, subcats);
        const bateCategoria = filtroCategoria === 'todas' || item.categoria === filtroCategoria;
        return bateBusca && bateCategoria;
    });

    /** Grupos (categoria do catálogo) com seus subitens: item → opções com preço. */
    const termo = search.trim();
    const grupos = [];
    for (const item of itensFiltrados) {
        const nomeGrupo = item.categoria?.trim() || 'Outros';
        let g = grupos.find((x) => x.nome === nomeGrupo);
        if (!g) {
            g = { nome: nomeGrupo, itens: [] };
            grupos.push(g);
        }
        const subcats = parseCatalogoVariacoes(item.variacoes, item.valor);
        let opcoes = subcats.length
            ? subcats.map((v) => ({ key: `${item.id}:${v.nome}`, nome: v.nome, valor: v.valor }))
            : [{ key: String(item.id), nome: null, valor: Number(item.valor) || 0 }];
        // Com busca, mostra só as opções cujo nome bate (se nenhuma bater, o item bateu pelo nome/descrição: mostra todas)
        if (termo && subcats.length) {
            const filtradas = opcoes.filter((o) => matchesSearchFields(search, o.nome));
            if (filtradas.length) opcoes = filtradas;
        }
        g.itens.push({ id: item.id, nome: item.nome, descricao: item.descricao || '', opcoes });
    }
    for (const g of grupos) {
        const valores = g.itens.flatMap((i) => i.opcoes.map((o) => Number(o.valor) || 0)).filter((v) => v > 0);
        g.qtd = g.itens.reduce((a, i) => a + i.opcoes.length, 0);
        g.minimo = valores.length ? Math.min(...valores) : 0;
        g.unicoPreco = valores.length > 0 && valores.every((v) => v === valores[0]);
    }
    const totalOpcoes = grupos.reduce((a, g) => a + g.qtd, 0);
    const grupoAberto = (nome) => Boolean(termo) || abertos.has(nome) || (mostrarFiltros && grupos.length === 1);

    const gruposVisiveis = isHome ? grupos.slice(0, PAGE_SIZE_HOME) : grupos.slice(0, visibleCount);
    const hasMore = !isHome && visibleCount < grupos.length;

    return (
        <>
        {mostrarFiltros && (
            <PageHero
                eyebrow="Serviços e produtos"
                title="Catálogo"
                lead={whatsapp ? "Cada opção do catálogo com seu valor. Consulte e peça pelo WhatsApp." : "Cada opção do catálogo com seu valor. Para marcar, use a página Agendar."}
            />
        )}
        <section className={sectionClass}>
            {!mostrarFiltros && <h2 className="catalogo-title">Catálogo</h2>}

            {mostrarFiltros && (
                <div className="catalogo-filtros-card">
                    <div className="catalogo-filtros">
                        <label className="catalogo-filtro-label">
                            <span className="catalogo-filtro-label__text">Buscar</span>
                            <input
                                className="catalogo-filtro-input"
                                type="search"
                                placeholder="Nome, opção ou descrição"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setVisibleCount(pageChunk);
                                }}
                                autoComplete="off"
                            />
                        </label>
                        <label className="catalogo-filtro-label">
                            <span className="catalogo-filtro-label__text">Grupo</span>
                            <select
                                className="catalogo-filtro-select"
                                value={filtroCategoria}
                                onChange={(e) => {
                                    setFiltroCategoria(e.target.value);
                                    setVisibleCount(pageChunk);
                                }}
                            >
                                <option value="todas">Todos os grupos</option>
                                {categorias.map((categoria) => (
                                    <option key={categoria} value={categoria}>
                                        {categoria}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    {itens.length > 0 && (
                        <p className="catalogo-resultados" role="status">
                            {totalOpcoes === 0
                                ? 'Nenhuma opção com os filtros atuais'
                                : `${grupos.length} ${grupos.length === 1 ? 'grupo' : 'grupos'} · ${totalOpcoes} ${
                                      totalOpcoes === 1 ? 'opção' : 'opções'
                                  }`}
                        </p>
                    )}
                </div>
            )}

            {itens.length === 0 ? (
                <p className="catalogo-empty">Nenhum item no catálogo no momento.</p>
            ) : grupos.length === 0 ? (
                <p className="catalogo-empty">
                    Nenhum produto corresponde à sua busca. Tente outros termos ou escolha outro grupo.
                </p>
            ) : (
                <>
                    <div className={`catalogo-grid catalogo-grid--grupos${mostrarFiltros ? ' catalogo-grid--page' : ''}`}>
                        {gruposVisiveis.map((g) => {
                            const aberto = grupoAberto(g.nome);
                            const idLista = `catalogo-grupo-${g.nome.replace(/[^a-z0-9]+/gi, '-')}`;
                            const unicoItem = g.itens.length === 1 ? g.itens[0] : null;
                            return (
                                <article key={g.nome} className={`catalogo-card catalogo-grupo${aberto ? ' is-aberto' : ''}`}>
                                    <button
                                        type="button"
                                        className="catalogo-grupo__topo"
                                        aria-expanded={aberto}
                                        aria-controls={idLista}
                                        onClick={() => alternarGrupo(g.nome)}
                                    >
                                        <span className="catalogo-categoria-badge">
                                            {g.qtd} {g.qtd === 1 ? 'opção' : 'opções'}
                                        </span>
                                        <h3 className="catalogo-nome">{g.nome}</h3>
                                        {unicoItem?.descricao ? <p className="catalogo-descricao">{unicoItem.descricao}</p> : null}
                                        <span className="catalogo-grupo__rodape">
                                            {g.minimo > 0 && (
                                                <span className="catalogo-valor">
                                                    {g.unicoPreco ? null : <small className="catalogo-grupo__de">a partir de</small>}
                                                    {formatValorBRL(g.minimo)}
                                                </span>
                                            )}
                                            <span className="catalogo-grupo__abrir">
                                                {aberto ? 'Fechar' : 'Ver opções'}
                                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                                    <path d="m6 9 6 6 6-6" />
                                                </svg>
                                            </span>
                                        </span>
                                    </button>

                                    {aberto && (
                                        <div id={idLista} className="catalogo-grupo__lista">
                                            {g.itens.map((item) => (
                                                <div key={item.id} className="catalogo-grupo__item">
                                                    {!unicoItem && (
                                                        <div className="catalogo-grupo__item-topo">
                                                            <strong>{item.nome}</strong>
                                                            {item.descricao ? <span>{item.descricao}</span> : null}
                                                        </div>
                                                    )}
                                                    <ul>
                                                        {item.opcoes.map((o) => {
                                                            const titulo = o.nome ? `${item.nome} — ${o.nome}` : item.nome;
                                                            const waText = `Olá! Tenho interesse em "${titulo}"${
                                                                o.valor > 0 ? ` (${formatValorBRL(o.valor)})` : ''
                                                            }.`;
                                                            return (
                                                                <li key={o.key} className="catalogo-grupo__opcao">
                                                                    <span className="catalogo-grupo__opcao-nome">{o.nome || item.nome}</span>
                                                                    {o.valor > 0 && <span className="catalogo-valor">{formatValorBRL(o.valor)}</span>}
                                                                    {whatsapp ? (
                                                                    <a
                                                                        className="catalogo-whatsapp-button catalogo-grupo__pedir"
                                                                        href={buildWaMeLink(whatsapp, waText) || undefined}
                                                                        target="_blank"
                                                                        rel="noreferrer"
                                                                        aria-label={`Pedir ${titulo} no WhatsApp`}
                                                                    >
                                                                        Pedir
                                                                    </a>
                                                                    ) : (
                                                                    <Link
                                                                        className="catalogo-whatsapp-button catalogo-grupo__pedir"
                                                                        to={`/${slug}/agendar`}
                                                                        aria-label={`Agendar ${titulo}`}
                                                                    >
                                                                        Agendar
                                                                    </Link>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ul>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                    {hasMore && (
                        <button
                            type="button"
                            className="catalogo-showmore"
                            onClick={() => setVisibleCount((prev) => prev + pageChunk)}
                        >
                            Mostrar mais
                        </button>
                    )}
                    {mostrarVerTodos && (
                        <Link className="catalogo-showmore catalogo-link-button" to={`/${slug}/catalogo`}>
                            Ver catálogo completo
                        </Link>
                    )}
                </>
            )}
        </section>
        </>
    );
};

export default Catalogo;
