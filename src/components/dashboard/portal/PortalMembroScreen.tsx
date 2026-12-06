import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  excluirAtendente,
  excluirComunicado,
  fetchAtendentes,
  fetchComunicados,
  fetchConfigPortal,
  fetchPortalLink,
  fetchPortalSlug,
  gerarSlug,
  mascararToken,
  portalUrl,
  portalUrlSlug,
  salvarPortalSlug,
  validarSlug,
  vincularAtendente,
  salvarWhatsappAtendente,
  regenerarPortalLink,
  salvarAtendente,
  salvarComunicado,
  salvarConfigPortal,
  type Atendente,
  type Comunicado,
  type ConfigPortal,
  type PortalLink,
} from '../../../services/portal';
import { agendarUrlCurta, fetchAgendarLink, regenerarAgendarLink, type AgendarLink } from '../../../services/agendar';
import { fetchProfiles, type Profile } from '../../../services/profiles';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../../../utils/telefone';
import { useConfirmAction } from '../ConfirmActionModal';
import { Toast } from '../Toast';
import './PortalMembro.css';

type Aba = 'comunicados' | 'agendamento' | 'link';
type ToastState = { msg: string; variant: 'success' | 'error' } | null;

const DIAS: Array<[number, string]> = [
  [1, 'Seg'],
  [2, 'Ter'],
  [3, 'Qua'],
  [4, 'Qui'],
  [5, 'Sex'],
  [6, 'Sáb'],
  [7, 'Dom'],
];

type Props = { canEdit: boolean };

/** Portal do membro: comunicados, horários de agendamento, atendentes e link público. */
export function PortalMembroScreen({ canEdit }: Props) {
  const [aba, setAba] = useState<Aba>('comunicados');
  const [toast, setToast] = useState<ToastState>(null);
  const { ask, modal } = useConfirmAction();

  return (
    <div className="dash-portal">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} onDismiss={() => setToast(null)} />
      {modal}
      <header className="dash-page-head">
        <div className="dash-page-head__titles">
          <h1>Portal do membro</h1>
          <p className="dash-muted">
            Página pública onde o membro vê comunicados e o calendário e, entrando com CPF ou e-mail e a data de nascimento, confere débitos,
            dados, atendimentos e agenda um horário.
          </p>
        </div>
      </header>

      <div className="dash-tabs">
        <button type="button" className={aba === 'comunicados' ? 'active' : ''} onClick={() => setAba('comunicados')}>
          Comunicados
        </button>
        <button type="button" className={aba === 'agendamento' ? 'active' : ''} onClick={() => setAba('agendamento')}>
          Agendamento
        </button>
        <button type="button" className={aba === 'link' ? 'active' : ''} onClick={() => setAba('link')}>
          Link
        </button>
      </div>

      {aba === 'comunicados' && <ComunicadosAba canEdit={canEdit} setToast={setToast} ask={ask} />}
      {aba === 'agendamento' && <AgendamentoAba canEdit={canEdit} setToast={setToast} ask={ask} />}
      {aba === 'link' && <LinkAba canEdit={canEdit} setToast={setToast} ask={ask} />}
    </div>
  );
}

type AbaProps = {
  canEdit: boolean;
  setToast: (t: ToastState) => void;
  ask: ReturnType<typeof useConfirmAction>['ask'];
};

/* ───────────── Comunicados ───────────── */

const VAZIO = { id: null as string | null, titulo: '', texto: '', fixado: false, publicado: true };

function ComunicadosAba({ canEdit, setToast, ask }: AbaProps) {
  const [itens, setItens] = useState<Comunicado[] | null>(null);
  const [form, setForm] = useState<typeof VAZIO | null>(null);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setItens(await fetchComunicados());
    } catch (e) {
      setItens([]);
      setToast({ msg: e instanceof Error ? e.message : 'Erro ao carregar comunicados.', variant: 'error' });
    }
  }, [setToast]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || !form.titulo.trim()) return;
    setSalvando(true);
    try {
      await salvarComunicado(form);
      setToast({ msg: form.id ? 'Comunicado atualizado.' : 'Comunicado publicado.', variant: 'success' });
      setForm(null);
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao salvar.', variant: 'error' });
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (c: Comunicado) => {
    const ok = await ask({
      title: 'Excluir comunicado',
      message: `Excluir “${c.titulo}”? Ele some do portal.`,
      confirmLabel: 'Excluir',
      confirmingLabel: 'Excluindo…',
    });
    if (!ok) return;
    try {
      await excluirComunicado(c.id);
      setToast({ msg: 'Comunicado excluído.', variant: 'success' });
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao excluir.', variant: 'error' });
    }
  };

  return (
    <section className="dash-form-section">
      <div className="dash-portal__barra">
        <h2 className="dash-form-section__title">Comunicados publicados</h2>
        {canEdit && (
          <button type="button" className="dash-btn-primary" onClick={() => setForm({ ...VAZIO })}>
            Novo comunicado
          </button>
        )}
      </div>

      {itens === null && <p className="dash-muted">Carregando…</p>}
      {itens && itens.length === 0 && (
        <p className="dash-muted">Nenhum comunicado ainda. Publique avisos de giras, mudanças de horário ou recados da casa.</p>
      )}
      {itens && itens.length > 0 && (
        <ul className="dash-portal__comunicados">
          {itens.map((c) => (
            <li key={c.id} className={`dash-portal__comunicado${c.publicado ? '' : ' is-rascunho'}`}>
              <div className="dash-portal__comunicado-corpo">
                <strong>{c.titulo}</strong>
                <span className="dash-portal__meta">
                  {new Date(c.publicado_em).toLocaleDateString('pt-BR')}
                  {c.fixado && <span className="dash-portal__selo">Fixado</span>}
                  {!c.publicado && <span className="dash-portal__selo dash-portal__selo--cinza">Oculto</span>}
                </span>
                {c.texto && <p>{c.texto}</p>}
              </div>
              {canEdit && (
                <div className="dash-portal__acoes">
                  <button
                    type="button"
                    className="dash-add-button dash-add-button--secondary"
                    onClick={() =>
                      setForm({ id: c.id, titulo: c.titulo, texto: c.texto, fixado: c.fixado, publicado: c.publicado })
                    }
                  >
                    Editar
                  </button>
                  <button type="button" className="dash-add-button dash-add-button--secondary" onClick={() => void excluir(c)}>
                    Excluir
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div className="dash-modal-overlay dash-modal-overlay--event-sheet" onClick={onModalOverlayClick(() => !salvando && setForm(null))}>
          <div className="dash-modal dash-event-sheet">
            <form className="dash-event-sheet__form" onSubmit={(e) => void salvar(e)}>
              <header className="dash-event-sheet__bar">
                <button type="button" className="dash-event-sheet__bar-btn" onClick={() => setForm(null)}>
                  Cancelar
                </button>
                <h2 className="dash-event-sheet__bar-title">{form.id ? 'Editar comunicado' : 'Novo comunicado'}</h2>
                <button
                  type="submit"
                  className="dash-event-sheet__bar-btn dash-event-sheet__bar-btn--primary"
                  disabled={salvando || !form.titulo.trim()}
                >
                  {salvando ? 'Salvando…' : 'Salvar'}
                </button>
              </header>
              <div className="dash-event-sheet__body">
                <label className="dash-event-sheet__field">
                  <span>Título</span>
                  <input
                    required
                    maxLength={120}
                    value={form.titulo}
                    onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                    placeholder="Ex.: Gira de Exu remarcada para sábado"
                  />
                </label>
                <label className="dash-event-sheet__field">
                  <span>Texto</span>
                  <textarea
                    className="dash-event-sheet__textarea"
                    rows={6}
                    maxLength={3000}
                    value={form.texto}
                    onChange={(e) => setForm({ ...form, texto: e.target.value })}
                  />
                </label>
                <label className="dash-portal__check">
                  <input type="checkbox" checked={form.fixado} onChange={(e) => setForm({ ...form, fixado: e.target.checked })} />
                  Fixar no topo
                </label>
                <label className="dash-portal__check">
                  <input
                    type="checkbox"
                    checked={form.publicado}
                    onChange={(e) => setForm({ ...form, publicado: e.target.checked })}
                  />
                  Visível no portal
                </label>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

/* ───────────── Agendamento: horários e atendentes ───────────── */

function AgendamentoAba({ canEdit, setToast, ask }: AbaProps) {
  const [cfg, setCfg] = useState<(ConfigPortal & { id: number }) | null>(null);
  const [atendentes, setAtendentes] = useState<Atendente[]>([]);
  const [acessos, setAcessos] = useState<Profile[]>([]);
  const [novoNome, setNovoNome] = useState('');

  useEffect(() => {
    fetchProfiles()
      .then((p) => setAcessos(p.filter((x) => x.ativo)))
      .catch(() => setAcessos([]));
  }, []);

  const vincular = async (a: Atendente, userId: string) => {
    try {
      await vincularAtendente(a.id, userId || null);
      setToast({ msg: userId ? 'Acesso vinculado.' : 'Vínculo removido.', variant: 'success' });
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao vincular.', variant: 'error' });
    }
  };
  const nomeAcesso = (id: string | null) => {
    const p = acessos.find((x) => x.user_id === id);
    return p ? p.nome_exibicao || p.email : null;
  };
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const [c, a] = await Promise.all([fetchConfigPortal(), fetchAtendentes(true)]);
      setCfg(c);
      setAtendentes(a);
    } catch (e) {
      setToast({ msg: e instanceof Error ? e.message : 'Erro ao carregar.', variant: 'error' });
    }
  }, [setToast]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!cfg) return <p className="dash-muted">Carregando…</p>;

  const alternarDia = (d: number) => {
    const set = new Set(cfg.portal_dias);
    if (set.has(d)) set.delete(d);
    else set.add(d);
    setCfg({ ...cfg, portal_dias: [...set].sort((a, b) => a - b) });
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (cfg.portal_hora_fim <= cfg.portal_hora_inicio) {
      setToast({ msg: 'O horário final precisa ser depois do inicial.', variant: 'error' });
      return;
    }
    setSalvando(true);
    try {
      const { id, ...resto } = cfg;
      await salvarConfigPortal(id, resto);
      setToast({ msg: 'Horários do portal salvos.', variant: 'success' });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao salvar.', variant: 'error' });
    } finally {
      setSalvando(false);
    }
  };

  const adicionar = async () => {
    if (!novoNome.trim()) return;
    try {
      await salvarAtendente({ nome: novoNome, ativo: true, ordem: atendentes.length + 1 });
      setNovoNome('');
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao adicionar.', variant: 'error' });
    }
  };

  const alternarAtivo = async (a: Atendente) => {
    try {
      await salvarAtendente({ ...a, ativo: !a.ativo });
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao salvar.', variant: 'error' });
    }
  };

  const remover = async (a: Atendente) => {
    const ok = await ask({
      title: 'Remover atendente',
      message: `Remover ${a.nome} da lista de agendamento? Os horários já marcados continuam na agenda.`,
      confirmLabel: 'Remover',
      confirmingLabel: 'Removendo…',
    });
    if (!ok) return;
    try {
      await excluirAtendente(a.id);
      await carregar();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao remover.', variant: 'error' });
    }
  };

  return (
    <>
      <form className="dash-form-section" onSubmit={(e) => void salvar(e)}>
        <h2 className="dash-form-section__title">Horários abertos para agendamento</h2>
        <p className="dash-muted" style={{ marginBottom: '0.75rem' }}>
          O portal oferece só horários livres: some qualquer horário com compromisso do atendente, compromisso sem
          responsável (agenda da casa) ou dia de evento a partir de 1h antes do evento.
        </p>
        <label className="dash-portal__check">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={cfg.portal_agendamento_ativo}
            onChange={(e) => setCfg({ ...cfg, portal_agendamento_ativo: e.target.checked })}
          />
          Permitir agendamento pelo portal
        </label>

        <p className="dash-portal__rotulo">Dias da semana</p>
        <div className="dash-portal__dias">
          {DIAS.map(([n, r]) => (
            <button
              key={n}
              type="button"
              disabled={!canEdit}
              aria-pressed={cfg.portal_dias.includes(n)}
              className={`dash-portal__dia${cfg.portal_dias.includes(n) ? ' is-ativo' : ''}`}
              onClick={() => alternarDia(n)}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="dash-portal__grade">
          <label className="dash-field">
            <span>Das</span>
            <input
              type="time"
              disabled={!canEdit}
              value={cfg.portal_hora_inicio}
              onChange={(e) => setCfg({ ...cfg, portal_hora_inicio: e.target.value })}
            />
          </label>
          <label className="dash-field">
            <span>Até</span>
            <input
              type="time"
              disabled={!canEdit}
              value={cfg.portal_hora_fim}
              onChange={(e) => setCfg({ ...cfg, portal_hora_fim: e.target.value })}
            />
          </label>
          <label className="dash-field">
            <span>Duração de cada horário</span>
            <select
              disabled={!canEdit}
              value={cfg.portal_duracao_min}
              onChange={(e) => setCfg({ ...cfg, portal_duracao_min: Number(e.target.value) })}
            >
              {[30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60}h${m % 60 ? ` ${m % 60}min` : ''}`.replace('.5h', 'h30')}
                </option>
              ))}
            </select>
          </label>
          <label className="dash-field">
            <span>Antecedência mínima</span>
            <select
              disabled={!canEdit}
              value={cfg.portal_antecedencia_horas}
              onChange={(e) => setCfg({ ...cfg, portal_antecedencia_horas: Number(e.target.value) })}
            >
              {[2, 6, 12, 24, 48, 72].map((h) => (
                <option key={h} value={h}>
                  {h < 24 ? `${h} horas` : `${h / 24} dia${h > 24 ? 's' : ''}`}
                </option>
              ))}
            </select>
          </label>
          <label className="dash-field">
            <span>Mostrar até</span>
            <select
              disabled={!canEdit}
              value={cfg.portal_janela_dias}
              onChange={(e) => setCfg({ ...cfg, portal_janela_dias: Number(e.target.value) })}
            >
              {[14, 30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} dias à frente
                </option>
              ))}
            </select>
          </label>
        </div>
        {canEdit && (
          <div className="dash-form-actions" style={{ marginTop: '0.75rem' }}>
            <button type="submit" className="dash-btn-primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar horários'}
            </button>
          </div>
        )}
      </form>

      <section className="dash-form-section" style={{ marginTop: '1.25rem' }}>
        <h2 className="dash-form-section__title">Quem atende</h2>
        <p className="dash-muted" style={{ marginBottom: '0.75rem' }}>
          O membro escolhe com quem quer agendar. Compromissos na agenda com esse zelador, ou do acesso vinculado a ele, bloqueiam
          os horários dele. Quem ainda não tem acesso é vinculado sozinho quando o acesso for criado com o mesmo nome.
        </p>
        <ul className="dash-portal__atendentes">
          {atendentes.map((a) => (
            <li key={a.id} className={a.ativo ? '' : 'is-inativo'}>
              <span>
                <strong>{a.nome}</strong>
                <small>
                  {a.ativo ? 'Aparece no portal' : 'Fora do portal'} ·{' '}
                  {a.user_id ? `acesso: ${nomeAcesso(a.user_id) ?? 'vinculado'}` : 'sem acesso vinculado'}
                </small>
                {canEdit && (
                  <WhatsappAtendente
                    a={a}
                    onSalvo={() => void carregar()}
                    onErro={(m) => setToast({ msg: m, variant: 'error' })}
                    onOk={() => setToast({ msg: 'WhatsApp salvo.', variant: 'success' })}
                  />
                )}
                {!canEdit && a.whatsapp && <small>WhatsApp: {formatarTelefoneMascara(a.whatsapp)}</small>}
                {canEdit && (
                  <select
                    className="dash-portal__vinculo"
                    aria-label={`Acesso de ${a.nome}`}
                    value={a.user_id ?? ''}
                    onChange={(e) => void vincular(a, e.target.value)}
                  >
                    <option value="">Sem acesso vinculado</option>
                    {acessos.map((p) => (
                      <option key={p.user_id} value={p.user_id}>
                        {p.nome_exibicao || p.email}
                      </option>
                    ))}
                  </select>
                )}
              </span>
              {canEdit && (
                <span className="dash-portal__acoes">
                  <button type="button" className="dash-add-button dash-add-button--secondary" onClick={() => void alternarAtivo(a)}>
                    {a.ativo ? 'Tirar do portal' : 'Mostrar no portal'}
                  </button>
                  <button type="button" className="dash-add-button dash-add-button--secondary" onClick={() => void remover(a)}>
                    Remover
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {canEdit && (
          <div className="dash-portal__novo">
            <input
              className="dash-portal__input"
              placeholder="Nome de quem atende"
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void adicionar();
                }
              }}
            />
            <button type="button" className="dash-btn-primary" disabled={!novoNome.trim()} onClick={() => void adicionar()}>
              Adicionar
            </button>
          </div>
        )}
      </section>
    </>
  );
}

/* ───────────── Link ───────────── */

function LinkAba({ canEdit, setToast, ask }: AbaProps) {
  const [link, setLink] = useState<PortalLink | null | undefined>(undefined);
  const [cfg, setCfg] = useState<{ id: number; slug: string | null; nome: string | null } | null>(null);
  const [slug, setSlug] = useState('');
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [mostrar, setMostrar] = useState(false);

  useEffect(() => {
    fetchPortalLink()
      .then(setLink)
      .catch(() => setLink(null));
    fetchPortalSlug()
      .then((c) => {
        setCfg(c);
        setSlug(c?.slug ?? gerarSlug(c?.nome ?? ''));
      })
      .catch(() => setCfg(null));
  }, []);

  const urlNome = cfg?.slug ? portalUrlSlug(cfg.slug) : '';
  const urlCodigo = link ? portalUrl(link.token) : '';
  const urlPrincipal = urlNome || urlCodigo;
  const erroSlug = editando ? validarSlug(slug) : null;

  const copiar = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setToast({ msg: 'Link do portal copiado.', variant: 'success' });
    } catch {
      setToast({ msg: 'Não foi possível copiar.', variant: 'error' });
    }
  };

  const salvarSlug = async () => {
    if (!cfg || erroSlug) return;
    setOcupado(true);
    try {
      await salvarPortalSlug(cfg.id, slug);
      setCfg({ ...cfg, slug });
      setEditando(false);
      setToast({ msg: 'Endereço do portal atualizado. O endereço anterior deixa de funcionar.', variant: 'success' });
    } catch (e) {
      setToast({ msg: e instanceof Error ? e.message : 'Erro ao salvar.', variant: 'error' });
    } finally {
      setOcupado(false);
    }
  };

  const regenerar = async () => {
    const ok = await ask({
      title: link ? 'Gerar código novo' : 'Ativar portal',
      message: link
        ? 'O link com código atual para de funcionar e quem estiver logado com ele sai. O endereço com o nome do terreiro continua igual. Continuar?'
        : 'Ativar o portal do membro?',
      confirmLabel: link ? 'Gerar' : 'Ativar',
      confirmingLabel: 'Gerando…',
    });
    if (!ok) return;
    setOcupado(true);
    try {
      setLink(await regenerarPortalLink());
      setMostrar(false);
      setToast({ msg: link ? 'Código novo gerado.' : 'Portal ativado.', variant: 'success' });
    } catch (e) {
      setToast({ msg: e instanceof Error ? e.message : 'Erro ao gerar link.', variant: 'error' });
    } finally {
      setOcupado(false);
    }
  };

  const msgWhats = urlPrincipal
    ? `Axé! Este é o portal do membro da casa: comunicados, calendário e, entrando com seu CPF ou e-mail e a data de nascimento, seus débitos, seus dados e agendamento com os zeladores.\n${urlPrincipal}`
    : '';

  if (link === undefined) return <p className="dash-muted">Carregando…</p>;

  return (
    <>
      <section className="dash-form-section">
        <h2 className="dash-form-section__title">Endereço do portal</h2>
        <p className="dash-muted" style={{ marginBottom: '0.75rem' }}>
          É este o link para mandar aos membros. Qualquer pessoa vê comunicados e calendário; débitos, dados e agendamento
          só com CPF ou e-mail e a data de nascimento.
        </p>
        {!link && <p className="dash-muted">O portal está desativado. Ative para o endereço funcionar.</p>}

        {link && !editando && (
          <div className="dash-portal__url">
            <code>{urlNome ? urlNome.replace(/^https?:\/\//, '') : 'Sem endereço com nome'}</code>
            {canEdit && cfg && (
              <button type="button" className="dash-portal__mini" onClick={() => setEditando(true)}>
                Alterar
              </button>
            )}
          </div>
        )}

        {link && editando && (
          <div className="dash-portal__slug">
            <label className="dash-field">
              <span>Nome no endereço</span>
              <div className="dash-portal__slug-campo">
                <span className="dash-portal__slug-base">{portalUrlSlug('').replace(/^https?:\/\//, '')}</span>
                <input
                  value={slug}
                  maxLength={60}
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(e) => setSlug(gerarSlug(e.target.value.replace(/\s/g, '-')) + (/[-\s]$/.test(e.target.value) ? '-' : ''))}
                  aria-invalid={Boolean(erroSlug) || undefined}
                />
              </div>
              {erroSlug ? (
                <small className="dash-field__erro">{erroSlug}</small>
              ) : (
                <small className="dash-field-hint">Ex.: {gerarSlug(cfg?.nome ?? 'ile')}. Letras sem acento, números e hífen.</small>
              )}
            </label>
            <div className="dash-portal__acoes">
              <button type="button" className="dash-btn-primary" disabled={ocupado || Boolean(erroSlug)} onClick={() => void salvarSlug()}>
                {ocupado ? 'Salvando…' : 'Salvar endereço'}
              </button>
              <button
                type="button"
                className="dash-add-button dash-add-button--secondary"
                onClick={() => {
                  setEditando(false);
                  setSlug(cfg?.slug ?? '');
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {link && !editando && (
          <div className="dash-form-actions dash-portal__acoes" style={{ marginTop: '0.75rem' }}>
            <button type="button" className="dash-btn-primary" onClick={() => void copiar(urlPrincipal)}>
              Copiar link
            </button>
            <a
              className="dash-add-button dash-add-button--secondary"
              href={`https://wa.me/?text=${encodeURIComponent(msgWhats)}`}
              target="_blank"
              rel="noreferrer"
            >
              Enviar no WhatsApp
            </a>
            <a className="dash-add-button dash-add-button--secondary" href={urlPrincipal} target="_blank" rel="noreferrer">
              Abrir portal
            </a>
          </div>
        )}
        {canEdit && !link && (
          <div className="dash-form-actions" style={{ marginTop: '0.75rem' }}>
            <button type="button" className="dash-btn-primary" disabled={ocupado} onClick={() => void regenerar()}>
              Ativar portal
            </button>
          </div>
        )}
      </section>

      {link && (
        <section className="dash-form-section" style={{ marginTop: '1.25rem' }}>
          <h2 className="dash-form-section__title">Link com código</h2>
          <p className="dash-muted" style={{ marginBottom: '0.75rem' }}>
            Endereço alternativo com código aleatório. Também abre o portal.
          </p>
          <div className="dash-portal__url">
            <code>{mostrar ? urlCodigo : portalUrl(mascararToken(link.token))}</code>
            <button type="button" className="dash-portal__mini" onClick={() => setMostrar((v) => !v)}>
              {mostrar ? 'Ocultar' : 'Mostrar'}
            </button>
            <button type="button" className="dash-portal__mini" onClick={() => void copiar(urlCodigo)}>
              Copiar
            </button>
          </div>
          {canEdit && (
            <div className="dash-form-actions" style={{ marginTop: '0.75rem' }}>
              <button type="button" className="dash-add-button dash-add-button--secondary" disabled={ocupado} onClick={() => void regenerar()}>
                {ocupado ? 'Gerando…' : 'Gerar código novo'}
              </button>
            </div>
          )}
          <p className="dash-field-hint" style={{ marginTop: '1rem' }}>
            Depois de 5 tentativas de entrada erradas, aquele CPF ou e-mail fica bloqueado por 15 minutos.
          </p>
        </section>
      )}
      <AgendarLinkSecao canEdit={canEdit} setToast={setToast} ask={ask} />
    </>
  );
}

/* ───────────── Link de agendamento (clientes e filhos) ───────────── */

function AgendarLinkSecao({ canEdit, setToast, ask }: AbaProps) {
  const [link, setLink] = useState<AgendarLink | null | undefined>(undefined);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    fetchAgendarLink()
      .then(setLink)
      .catch(() => setLink(null));
  }, []);

  const url = agendarUrlCurta();
  const msg = `Axé! Para agendar seu atendimento na casa, é só escolher o serviço, com quem e o horário por aqui:\n${url}`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setToast({ msg: 'Link de agendamento copiado.', variant: 'success' });
    } catch {
      setToast({ msg: 'Não foi possível copiar.', variant: 'error' });
    }
  };

  const ativar = async () => {
    const ok = await ask({
      title: 'Ativar agendamento online',
      message: `Liberar o agendamento online em ${agendarUrlCurta().replace(/^https?:\/\//, '')}?`,
      confirmLabel: 'Ativar',
      confirmingLabel: 'Ativando…',
    });
    if (!ok) return;
    setOcupado(true);
    try {
      setLink(await regenerarAgendarLink());
      setToast({ msg: 'Agendamento online ativado.', variant: 'success' });
    } catch (e) {
      setToast({ msg: e instanceof Error ? e.message : 'Erro ao ativar.', variant: 'error' });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="dash-form-section" style={{ marginTop: '1.25rem' }}>
      <h2 className="dash-form-section__title">Link de agendamento</h2>
      <p className="dash-muted" style={{ marginBottom: '0.75rem' }}>
        Link público para clientes e filhos da casa, aberto para compartilhar e encontrado no Google. Também está no
        menu do site (Agendar) e no botão “Agendar atendimento” do início. Quem é novo cria o cadastro; quem já tem
        informa nome e data de nascimento.
      </p>
      {link === undefined && <p className="dash-muted">Carregando…</p>}
      {link === null && <p className="dash-muted">O agendamento online está desativado.</p>}
      {link && (
        <>
          <div className="dash-portal__url">
            <code>{url.replace(/^https?:\/\//, '')}</code>
          </div>
          <div className="dash-form-actions dash-portal__acoes" style={{ marginTop: '0.75rem' }}>
            <button type="button" className="dash-btn-primary" onClick={() => void copiar()}>
              Copiar link
            </button>
            <a
              className="dash-add-button dash-add-button--secondary"
              href={`https://wa.me/?text=${encodeURIComponent(msg)}`}
              target="_blank"
              rel="noreferrer"
            >
              Enviar no WhatsApp
            </a>
            <a className="dash-add-button dash-add-button--secondary" href={url} target="_blank" rel="noreferrer">
              Abrir
            </a>
          </div>
        </>
      )}
      {canEdit && link === null && (
        <div className="dash-form-actions" style={{ marginTop: '0.75rem' }}>
          <button type="button" className="dash-btn-primary" disabled={ocupado} onClick={() => void ativar()}>
            Ativar agendamento online
          </button>
        </div>
      )}
      <p className="dash-field-hint" style={{ marginTop: '0.75rem' }}>
        Para pausar o agendamento online, desmarque “Permitir agendamento pelo portal” na aba Agendamento. Os horários
        livres seguem essa aba (dias, horário, duração e quem atende).
      </p>
    </section>
  );
}

/** WhatsApp do zelador: o membro/cliente é levado a avisar este número depois de agendar. */
function WhatsappAtendente({
  a,
  onSalvo,
  onErro,
  onOk,
}: {
  a: Atendente;
  onSalvo: () => void;
  onErro: (m: string) => void;
  onOk: () => void;
}) {
  const [valor, setValor] = useState(somenteDigitosTelefone(a.whatsapp ?? ''));
  const [salvando, setSalvando] = useState(false);
  const original = somenteDigitosTelefone(a.whatsapp ?? '');
  const mudou = valor !== original;

  const salvar = async () => {
    if (valor && (valor.length < 10 || valor.length > 11)) {
      onErro('WhatsApp com DDD, ex.: (54) 99999-9999.');
      return;
    }
    setSalvando(true);
    try {
      await salvarWhatsappAtendente(a.id, valor);
      onOk();
      onSalvo();
    } catch (e) {
      onErro(e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <span className="dash-portal__whats">
      <input
        className="dash-portal__input"
        inputMode="tel"
        placeholder="WhatsApp (54) 99999-9999"
        aria-label={`WhatsApp de ${a.nome}`}
        value={formatarTelefoneMascara(valor)}
        onChange={(e) => setValor(somenteDigitosTelefone(e.target.value).slice(0, 11))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (mudou) void salvar();
          }
        }}
      />
      {mudou && (
        <button type="button" className="dash-btn-primary" disabled={salvando} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      )}
    </span>
  );
}
