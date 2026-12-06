import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { fetchClientes, type Cliente } from '../../../services/atendimento';
import {
  fetchAgenda,
  saveCompromisso,
  softDeleteCompromisso,
  type AgendaCompromisso,
  type RecorrenciaFreq,
} from '../../../services/orcamentosAgenda';
import { fetchCatalogoAtivo, type CatalogoAtivoItem } from '../../../services/atendimentos';
import { fetchProfiles, type Profile } from '../../../services/profiles';
import { fetchConfigIle, formatarEnderecoIle, localOuEnderecoIle, type ConfigIle } from '../../../services/configIle';
import {
  createAgendaCategoria,
  corCategoriaPorTipo,
  defaultAgendaCategorias,
  fetchAgendaCategorias,
  reorderAgendaCategorias,
  softDeleteAgendaCategoria,
  updateAgendaCategoria,
  type AgendaCategoria,
} from '../../../services/agendaCategorias';
import { writeAuditLog } from '../../../services/auditLog';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import { ENDERECO_EVENTO_PADRAO } from '../../../utils/enderecosPadrao';
import { buildWaMeLink, openExternal } from '../../../utils/whatsappLink';
import { downloadIcs, googleCalendarUrl } from '../../../utils/ics';
import { parseDataBusca, toIsoDateLocal } from '../../../utils/parseDataBusca';
import { matchesSearchFields } from '../../../utils/searchFold';
import { buildCopiaRapidaAgenda, COPIA_RAPIDA_EVENTOS_KEY } from '../../../utils/copiaRapidaAgenda';
import { hojeLocalIso } from '../../../utils/dataLocal';
import { formatMoneyBRL } from '../../../utils/money';
import { useConfirmAction } from '../ConfirmActionModal';
import { SortableCategoryList } from '../SortableCategoryList';
import { EventosCalendar, type CalendarioItem } from '../eventos/EventosCalendar';
import { SearchableSelect, type SearchableSelectOption } from '../SearchableSelect';
import { Toast } from '../Toast';
import { fetchAtendentes, type Atendente } from '../../../services/portal';
import {
  AgendaLista,
  AgendaMesCompacto,
  AgendaSemana,
  addDays,
  isoLocal,
  parseIso,
  rotuloDia,
  rotuloMes,
  rotuloSemana,
  startOfWeek,
  type AgendaItemVisao,
} from '../agenda/AgendaViews';
import '../agenda/Agenda.css';
import { CampoData } from '../../CampoData/CampoData';

/** Traduz erros do banco ao salvar evento público em mensagens que a equipe entende. */
function mensagemErroEvento(mensagem: string): string {
  if (/null value in column "descricao"/i.test(mensagem)) {
    return 'Preencha a descrição do evento para publicá-lo no site.';
  }
  return mensagem;
}

const EVENTO_TIPO_OPTIONS: SearchableSelectOption[] = [
  { value: 'umbanda', label: 'Umbanda' },
  { value: 'quimbanda', label: 'Quimbanda' },
  { value: 'nacao', label: 'Nação' },
  { value: 'outro', label: 'Outro' },
];

const RECORRENCIA_OPTIONS: SearchableSelectOption[] = [
  { value: 'diaria', label: 'Todos os dias' },
  { value: 'semanal', label: 'Toda semana' },
  { value: 'quinzenal', label: 'A cada 15 dias' },
  { value: 'mensal', label: 'Todo mês' },
  { value: 'anual', label: 'Todo ano' },
];

const DURACOES = [30, 60, 90, 120];

export type EventoRow = {
  id: string | number;
  nome: string;
  data: string;
  hora?: string | null;
  local?: string | null;
  descricao?: string | null;
  tipo?: string | null;
  icone_customizado?: string | null;
  created_by?: string | null;
};

type Visao = 'lista' | 'semana' | 'mes';
type FiltroCategoria = 'todos' | 'atendimento' | 'compromisso' | 'evento';
type Modo = 'atendimento' | 'compromisso' | 'evento';

type AgendaForm = {
  modo: Modo;
  titulo: string;
  evento_tipo: string;
  dia: string;
  hora: string;
  duracaoMin: number;
  /** Compromisso que termina em outro dia: usa `fim` (datetime-local) */
  fimOutroDia: boolean;
  fim: string;
  local: string;
  notas: string;
  cliente_id: string;
  atribuido_user_id: string;
  atendente_id: string;
  tipo: string;
  servico_key: string;
  repetir: boolean;
  recorrencia_freq: RecorrenciaFreq;
  recorrencia_ate: string;
};

type Props = {
  eventos: EventoRow[];
  onRefresh: () => void;
  /** @deprecated fluxo unificado no modal da Agenda */
  onNovoEvento?: (isoDate?: string) => void;
  /** @deprecated */
  onEditEvento?: (evento: EventoRow) => void;
  canCreateEvento?: boolean;
  canCreateCompromisso?: boolean;
  canSend?: boolean;
  initialClienteId?: string | null;
  onInitialClienteConsumed?: () => void;
  /** Abre comanda ao vivo (cliente + opcional compromisso). */
  onAbrirAtendimento?: (clienteId: string, compromissoId?: string) => void;
};

const VISAO_KEY = 'dash_agenda_visao';

function lerVisaoSalva(): Visao {
  try {
    const v = localStorage.getItem(VISAO_KEY);
    if (v === 'lista' || v === 'semana' || v === 'mes') return v;
  } catch {
    /* sem armazenamento: usa o padrão */
  }
  return window.matchMedia('(max-width: 680px)').matches ? 'lista' : 'semana';
}

function useCelular(): boolean {
  const [cel, setCel] = useState(() => window.matchMedia('(max-width: 680px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 680px)');
    const on = () => setCel(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return cel;
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function rangeIso(cursor: Date) {
  const from = new Date(cursor.getFullYear(), cursor.getMonth(), 1, 0, 0, 0, 0);
  const to = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999);
  from.setDate(from.getDate() - 7);
  to.setDate(to.getDate() + 7);
  return { from: from.toISOString(), to: to.toISOString() };
}

function profileLabel(p: Profile): string {
  return (p.nome_exibicao || p.email || p.user_id).trim();
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function toDatetimeLocalValue(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function horaAtualArredondada(): string {
  const d = new Date();
  const min = d.getMinutes() < 30 ? 30 : 0;
  const h = d.getMinutes() < 30 ? d.getHours() : d.getHours() + 1;
  return `${pad(Math.min(23, h))}:${pad(min)}`;
}

function somarMinutos(dia: string, hora: string, min: number): Date {
  const [h, m] = hora.split(':').map(Number);
  const d = parseIso(dia);
  d.setHours(h || 0, (m || 0) + min, 0, 0);
  return d;
}

function emptyForm(modo: Modo, dia?: string, hora?: string): AgendaForm {
  return {
    modo,
    titulo: '',
    evento_tipo: 'umbanda',
    dia: dia || hojeLocalIso(),
    hora: hora || (modo === 'evento' ? '19:00' : horaAtualArredondada()),
    duracaoMin: 60,
    fimOutroDia: false,
    fim: '',
    local: '',
    notas: '',
    cliente_id: '',
    atribuido_user_id: '',
    atendente_id: '',
    tipo: '',
    servico_key: '',
    repetir: false,
    recorrencia_freq: 'semanal',
    recorrencia_ate: '',
  };
}

const ehAtendimentoTipo = (tipo: string | null | undefined) => /atend/i.test(String(tipo ?? ''));

const chaveServico = (c: Pick<CatalogoAtivoItem, 'id' | 'nome' | 'valor'>) => `${c.id}|${c.nome}|${c.valor}`;

export function CalendarioUnificadoScreen({
  eventos,
  onRefresh,
  canCreateEvento = true,
  canCreateCompromisso = true,
  canSend = true,
  initialClienteId = null,
  onInitialClienteConsumed,
  onAbrirAtendimento,
}: Props) {
  const celular = useCelular();
  const [visao, setVisao] = useState<Visao>(lerVisaoSalva);
  const [cursor, setCursor] = useState(() => new Date());
  const [diaSelecionado, setDiaSelecionado] = useState(() => hojeLocalIso());
  const [compromissos, setCompromissos] = useState<AgendaCompromisso[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [catalogo, setCatalogo] = useState<CatalogoAtivoItem[]>([]);
  const [meuId, setMeuId] = useState<string>('');
  const [toast, setToast] = useState<{ msg: string; variant: 'success' | 'error' } | null>(null);
  const [filtroCat, setFiltroCat] = useState<FiltroCategoria>('todos');
  const [filtroUser, setFiltroUser] = useState('');
  const [busca, setBusca] = useState('');
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [escolhaAberta, setEscolhaAberta] = useState<{ dia?: string; hora?: string } | null>(null);
  const [detalhe, setDetalhe] = useState<AgendaItemVisao | null>(null);
  const [sheet, setSheet] = useState(false);
  const [editComp, setEditComp] = useState<AgendaCompromisso | null>(null);
  const [editEvento, setEditEvento] = useState<EventoRow | null>(null);
  const [form, setForm] = useState<AgendaForm>(() => emptyForm('compromisso'));
  const [salvando, setSalvando] = useState(false);
  const [configIle, setConfigIle] = useState<ConfigIle | null>(null);
  const [categorias, setCategorias] = useState<AgendaCategoria[]>(() => defaultAgendaCategorias());
  const [bootReady, setBootReady] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  const [novaCatNome, setNovaCatNome] = useState('');
  const [novaCatCor, setNovaCatCor] = useState('#2e5a44');
  const [catsSaving, setCatsSaving] = useState(false);
  const [copiaRapidaOpen, setCopiaRapidaOpen] = useState(false);
  const [copiaCats, setCopiaCats] = useState<Set<string>>(() => new Set());
  const { ask: askConfirm, modal: confirmModal } = useConfirmAction();

  const hojeIso = hojeLocalIso();
  const viewMonth = useMemo(() => startOfMonth(cursor), [cursor]);
  const inicioSemana = useMemo(() => startOfWeek(cursor), [cursor]);

  useEffect(() => {
    try {
      localStorage.setItem(VISAO_KEY, visao);
    } catch {
      /* preferência só nesta sessão */
    }
  }, [visao]);

  const enderecoIle = useMemo(() => (configIle ? formatarEnderecoIle(configIle) : ''), [configIle]);

  const editando = Boolean(editComp || editEvento);

  const nomePorUser = useMemo(() => {
    const map = new Map<string, string>();
    profiles.forEach((p) => map.set(p.user_id, profileLabel(p)));
    return map;
  }, [profiles]);

  const nomeCliente = useMemo(() => {
    const map = new Map<string, Cliente>();
    clientes.forEach((c) => map.set(c.id, c));
    return map;
  }, [clientes]);

  const filtroUserOptions = useMemo(
    (): SearchableSelectOption[] => profiles.map((p) => ({ value: p.user_id, label: profileLabel(p) })),
    [profiles],
  );

  const atribuidoOptions = useMemo(
    (): SearchableSelectOption[] => [
      { value: '', label: 'Toda a equipe' },
      ...profiles.map((p) => ({ value: p.user_id, label: p.user_id === meuId ? `${profileLabel(p)} (você)` : profileLabel(p) })),
    ],
    [profiles, meuId],
  );

  const [atendentes, setAtendentes] = useState<Atendente[]>([]);
  useEffect(() => {
    fetchAtendentes()
      .then(setAtendentes)
      .catch(() => setAtendentes([]));
  }, []);
  const atendenteOptions = useMemo(
    (): SearchableSelectOption[] => [{ value: '', label: 'Nenhum' }, ...atendentes.map((a) => ({ value: a.id, label: a.nome }))],
    [atendentes],
  );
  const nomeAtendente = useMemo(() => new Map(atendentes.map((a) => [a.id, a.nome])), [atendentes]);

  const clienteOptions = useMemo(
    (): SearchableSelectOption[] => [{ value: '', label: '—' }, ...clientes.filter((c) => !c.deleted_at).map((c) => ({ value: c.id, label: c.nome }))],
    [clientes],
  );

  const servicoOptions = useMemo((): SearchableSelectOption[] => {
    const opts = [{ value: '', label: 'Definir na hora' }];
    catalogo.forEach((c) =>
      opts.push({ value: chaveServico(c), label: `${c.nome} · ${formatMoneyBRL(c.valor)}` }),
    );
    // Serviço salvo que não está mais no catálogo continua visível na edição.
    if (editComp?.servico_nome && !catalogo.some((c) => chaveServico(c) === form.servico_key)) {
      const k = `${editComp.servico_catalogo_id ?? ''}|${editComp.servico_nome}|${editComp.servico_valor ?? 0}`;
      if (form.servico_key === k) opts.push({ value: k, label: `${editComp.servico_nome} (salvo)` });
    }
    return opts;
  }, [catalogo, editComp, form.servico_key]);

  const categoriasCompromisso = useMemo(() => {
    const semAtend = categorias.filter((c) => !ehAtendimentoTipo(c.nome));
    return semAtend.length ? semAtend : categorias;
  }, [categorias]);

  const tipoAtendimento = useMemo(
    () => categorias.find((c) => ehAtendimentoTipo(c.nome))?.nome || 'Atendimento',
    [categorias],
  );

  const reloadCompromissos = useCallback(async () => {
    const { from, to } = rangeIso(viewMonth);
    const rows = await fetchAgenda(from, to);
    setCompromissos(rows);
  }, [viewMonth]);

  useEffect(() => {
    void reloadCompromissos()
      .catch((e) => setToast({ msg: e.message, variant: 'error' }))
      .finally(() => setBootReady(true));
  }, [reloadCompromissos]);

  const reloadCategorias = useCallback(async () => {
    const rows = await fetchAgendaCategorias();
    setCategorias(rows);
  }, []);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setMeuId(data.session?.user?.id ?? ''));
    void Promise.all([fetchProfiles(), fetchClientes(), fetchConfigIle(), fetchAgendaCategorias()])
      .then(([p, c, cfg, cats]) => {
        setProfiles(p.filter((x) => x.ativo));
        setClientes(c);
        setConfigIle(cfg);
        setCategorias(cats);
      })
      .catch((e) => setToast({ msg: e.message, variant: 'error' }));
    void fetchCatalogoAtivo()
      .then(setCatalogo)
      .catch(() => setCatalogo([]));
  }, []);

  /* ---------------- Itens ---------------- */

  const itemsAll: AgendaItemVisao[] = useMemo(() => {
    const evItems: AgendaItemVisao[] = eventos.map((e) => ({
      id: String(e.id),
      kind: 'evento',
      categoria: 'evento',
      nome: e.nome,
      data: String(e.data).slice(0, 10),
      hora: e.hora ? String(e.hora).slice(0, 5) : null,
      inicioMin: e.hora ? Number(String(e.hora).slice(0, 2)) * 60 + Number(String(e.hora).slice(3, 5)) : null,
      duracaoMin: 120,
      local: configIle ? localOuEnderecoIle(e.local, configIle) : e.local,
      descricao: e.descricao,
      tipo: e.tipo,
      createdBy: e.created_by ?? null,
      createdByNome: e.created_by ? nomePorUser.get(e.created_by) ?? null : null,
      apoio: 'no site',
      raw: e,
    }));

    const compItems: AgendaItemVisao[] = compromissos.map((c) => {
      const inicio = new Date(c.inicio);
      const fim = c.fim ? new Date(c.fim) : null;
      const valido = !Number.isNaN(inicio.getTime());
      const data = valido ? isoLocal(inicio) : String(c.inicio).slice(0, 10);
      const dataFim = fim && !Number.isNaN(fim.getTime()) ? isoLocal(fim) : null;
      const hora = valido ? `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}` : null;
      const duracao = fim && valido ? Math.max(15, Math.round((fim.getTime() - inicio.getTime()) / 60000)) : 60;
      const atendimento = ehAtendimentoTipo(c.tipo) || Boolean(c.cliente_id);
      const cli = c.cliente_id ? nomeCliente.get(c.cliente_id)?.nome : null;
      const resp = c.atribuido_user_id ? nomePorUser.get(c.atribuido_user_id) : null;
      return {
        id: c.id,
        kind: 'compromisso' as const,
        categoria: atendimento ? ('atendimento' as const) : ('compromisso' as const),
        nome: c.titulo,
        data,
        dataFim: dataFim && dataFim > data ? dataFim : null,
        hora,
        inicioMin: valido ? inicio.getHours() * 60 + inicio.getMinutes() : null,
        duracaoMin: dataFim && dataFim > data ? 60 : duracao,
        local: configIle ? localOuEnderecoIle(c.local, configIle) : c.local,
        descricao: c.notas,
        tipo: c.tipo,
        cor: corCategoriaPorTipo(c.tipo, categorias),
        createdBy: c.created_by,
        createdByNome: c.created_by ? nomePorUser.get(c.created_by) ?? null : null,
        apoio: [cli, resp].filter(Boolean).join(' · ') || null,
        raw: c,
      };
    });

    return [...evItems, ...compItems];
  }, [eventos, compromissos, nomePorUser, nomeCliente, configIle, categorias]);

  const dataBuscada = useMemo(() => parseDataBusca(busca), [busca]);

  const itemsFiltrados = useMemo(() => {
    const q = dataBuscada ? '' : busca.trim();
    const diaIso = dataBuscada ? toIsoDateLocal(dataBuscada) : null;
    return itemsAll.filter((it) => {
      if (filtroCat !== 'todos' && it.categoria !== filtroCat) return false;
      if (filtroUser) {
        if (it.kind === 'compromisso') {
          const atr = (it.raw as AgendaCompromisso).atribuido_user_id;
          if (atr && atr !== filtroUser) return false;
        } else if (it.createdBy !== filtroUser) {
          return false;
        }
      }
      if (diaIso) {
        const end = it.dataFim && it.dataFim > it.data ? it.dataFim : it.data;
        if (diaIso < it.data || diaIso > end) return false;
      }
      if (!q) return true;
      return matchesSearchFields(q, it.nome, it.local, it.descricao, it.createdByNome, it.tipo, it.apoio);
    });
  }, [itemsAll, filtroCat, filtroUser, busca, dataBuscada]);

  const onBuscaChange = (value: string) => {
    setBusca(value);
    const parsed = parseDataBusca(value);
    if (parsed) {
      setCursor(parsed);
      setDiaSelecionado(isoLocal(parsed));
    }
  };

  /* ---------------- Navegação ---------------- */

  const navegar = (dir: -1 | 1) => {
    if (visao === 'semana') setCursor((c) => addDays(c, 7 * dir));
    else setCursor((c) => new Date(c.getFullYear(), c.getMonth() + dir, 1));
  };

  const irHoje = () => {
    setCursor(new Date());
    setDiaSelecionado(hojeIso);
  };

  const tituloPeriodo = visao === 'semana' ? rotuloSemana(inicioSemana) : rotuloMes(viewMonth);

  const diasLista = useMemo(() => {
    if (visao === 'semana') return Array.from({ length: 7 }, (_, i) => isoLocal(addDays(inicioSemana, i)));
    const ultimo = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
    return Array.from({ length: ultimo }, (_, i) => isoLocal(new Date(viewMonth.getFullYear(), viewMonth.getMonth(), i + 1)));
  }, [visao, inicioSemana, viewMonth]);

  /* ---------------- Cópia rápida ---------------- */

  const opcoesCopiaRapida = useMemo(() => {
    const cats = categorias.map((c) => ({ key: c.nome, label: c.nome }));
    return [{ key: COPIA_RAPIDA_EVENTOS_KEY, label: 'Eventos (site)' }, ...cats];
  }, [categorias]);

  const abrirCopiaRapida = () => {
    setCopiaCats(new Set(opcoesCopiaRapida.map((o) => o.key)));
    setCopiaRapidaOpen(true);
  };

  const previewCopiaRapida = useMemo(
    () => buildCopiaRapidaAgenda(itemsFiltrados, viewMonth, copiaCats),
    [itemsFiltrados, viewMonth, copiaCats],
  );

  const copiarAgendaRapida = async () => {
    const texto = buildCopiaRapidaAgenda(itemsFiltrados, viewMonth, copiaCats);
    try {
      await navigator.clipboard.writeText(texto);
      setCopiaRapidaOpen(false);
      setToast({ msg: 'Mensagem copiada para a área de transferência.', variant: 'success' });
    } catch {
      setToast({ msg: 'Não foi possível copiar. Tente novamente.', variant: 'error' });
    }
  };

  /* ---------------- Abrir formulários ---------------- */

  const podeAlgo = canCreateCompromisso || canCreateEvento;

  const fecharSheet = () => {
    setSheet(false);
    setEditComp(null);
    setEditEvento(null);
  };

  const abrirEscolha = (dia?: string, hora?: string) => {
    if (!podeAlgo) return;
    // Só uma opção disponível: vai direto ao formulário.
    if (!canCreateCompromisso) {
      abrirNovo('evento', dia, hora);
      return;
    }
    setEscolhaAberta({ dia, hora });
  };

  const abrirNovo = (modo: Modo, dia?: string, hora?: string, clienteId = '') => {
    setEscolhaAberta(null);
    setEditComp(null);
    setEditEvento(null);
    const base = emptyForm(modo, dia, hora);
    setForm({
      ...base,
      cliente_id: clienteId,
      atribuido_user_id: modo === 'evento' ? '' : meuId,
      tipo: modo === 'atendimento' ? tipoAtendimento : categoriasCompromisso[0]?.nome || 'Compromisso',
    });
    setSheet(true);
  };

  useEffect(() => {
    if (!initialClienteId) return;
    abrirNovo('atendimento', undefined, undefined, initialClienteId);
    onInitialClienteConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage a initialClienteId
  }, [initialClienteId]);

  // Se o formulário abriu antes de sabermos quem está logado (ex.: vindo da ficha do cliente),
  // o responsável passa a ser a própria pessoa assim que a sessão carrega.
  useEffect(() => {
    if (!meuId || !sheet || editComp || editEvento) return;
    setForm((f) => (f.modo !== 'evento' && !f.atribuido_user_id ? { ...f, atribuido_user_id: meuId } : f));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só quando a sessão chega
  }, [meuId]);

  const openEditCompromisso = (c: AgendaCompromisso) => {
    const inicio = new Date(c.inicio);
    const fim = c.fim ? new Date(c.fim) : null;
    const outroDia = Boolean(fim && isoLocal(fim) !== isoLocal(inicio));
    const duracao = fim ? Math.max(15, Math.round((fim.getTime() - inicio.getTime()) / 60000)) : 60;
    const modo: Modo = ehAtendimentoTipo(c.tipo) || c.cliente_id ? 'atendimento' : 'compromisso';
    setEditEvento(null);
    setEditComp(c);
    setForm({
      ...emptyForm(modo),
      titulo: c.titulo,
      dia: isoLocal(inicio),
      hora: `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`,
      duracaoMin: outroDia ? 60 : duracao,
      fimOutroDia: outroDia,
      fim: fim ? toDatetimeLocalValue(fim) : '',
      cliente_id: c.cliente_id ?? '',
      local: c.local ?? '',
      notas: c.notas ?? '',
      tipo: c.tipo || (modo === 'atendimento' ? tipoAtendimento : categoriasCompromisso[0]?.nome || 'Compromisso'),
      atribuido_user_id: c.atribuido_user_id ?? '',
      atendente_id: c.atendente_id ?? '',
      servico_key: c.servico_nome ? `${c.servico_catalogo_id ?? ''}|${c.servico_nome}|${c.servico_valor ?? 0}` : '',
      recorrencia_freq: (c.recorrencia_freq as RecorrenciaFreq) || 'semanal',
      recorrencia_ate: c.recorrencia_ate ?? '',
    });
    setDetalhe(null);
    setSheet(true);
  };

  const openEditEvento = (e: EventoRow) => {
    setEditComp(null);
    setEditEvento(e);
    setForm({
      ...emptyForm('evento'),
      titulo: e.nome,
      evento_tipo: e.tipo || 'umbanda',
      dia: String(e.data).slice(0, 10),
      hora: String(e.hora ?? '19:00').slice(0, 5),
      local: e.local ?? '',
      notas: e.descricao ?? '',
    });
    setDetalhe(null);
    setSheet(true);
  };

  const editarItem = (it: AgendaItemVisao) => {
    if (it.kind === 'evento') openEditEvento(it.raw as EventoRow);
    else openEditCompromisso(it.raw as AgendaCompromisso);
  };

  /* ---------------- Salvar ---------------- */

  const servicoEscolhido = useMemo(() => {
    if (!form.servico_key) return null;
    const [id, nome, valor] = form.servico_key.split('|');
    return { catalogo_id: id ? Number(id) : null, nome, valor: Number(valor) || 0 };
  }, [form.servico_key]);

  const salvarAgenda = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (salvando) return;
    setSalvando(true);
    try {
      if (form.modo === 'evento') {
        if (!canCreateEvento && !editEvento) {
          setToast({ msg: 'Sem permissão para publicar no site.', variant: 'error' });
          return;
        }
        const local = String(form.local ?? '').trim() || enderecoIle || ENDERECO_EVENTO_PADRAO;
        const payload = {
          nome: form.titulo.trim(),
          data: form.dia,
          hora: form.hora || '19:00',
          local,
          descricao: form.notas.trim(),
          tipo: form.evento_tipo || 'umbanda',
          icone_customizado: (editEvento?.icone_customizado ?? null) as string | null,
        };
        const { data: sessao } = await supabase.auth.getSession();
        if (editEvento?.id) {
          const { error } = await supabase.from('eventos').update(payload).eq('id', editEvento.id);
          if (error) throw new Error(mensagemErroEvento(error.message));
          await writeAuditLog({ action: 'update', entity: 'eventos', entity_id: editEvento.id, resumo: payload.nome });
        } else {
          const { data: inserted, error } = await supabase
            .from('eventos')
            .insert({ ...payload, created_by: sessao?.session?.user?.id ?? null })
            .select('id')
            .maybeSingle();
          if (error) throw new Error(mensagemErroEvento(error.message));
          await writeAuditLog({ action: 'create', entity: 'eventos', entity_id: inserted?.id, resumo: payload.nome });
        }
        fecharSheet();
        onRefresh();
        setToast({ msg: 'Evento salvo. Ele aparece no site.', variant: 'success' });
        return;
      }

      if (!canCreateCompromisso && !editComp) {
        setToast({ msg: 'Sem permissão para criar na agenda.', variant: 'error' });
        return;
      }
      if (form.modo === 'atendimento' && !form.cliente_id) {
        setToast({ msg: 'Escolha o cliente do atendimento.', variant: 'error' });
        return;
      }
      const inicio = somarMinutos(form.dia, form.hora || '09:00', 0);
      const fim = form.fimOutroDia && form.fim ? new Date(form.fim) : somarMinutos(form.dia, form.hora || '09:00', form.duracaoMin);
      if (fim.getTime() <= inicio.getTime()) {
        setToast({ msg: 'O fim precisa ser depois do início.', variant: 'error' });
        return;
      }
      if (form.repetir && !editComp) {
        if (!form.recorrencia_ate) {
          setToast({ msg: 'Informe até quando repetir.', variant: 'error' });
          return;
        }
        const ate = parseDataBusca(form.recorrencia_ate) || new Date(`${form.recorrencia_ate}T12:00:00`);
        if (Number.isNaN(ate.getTime()) || ate.getTime() < inicio.getTime()) {
          setToast({ msg: 'A data “até” precisa ser igual ou depois do início.', variant: 'error' });
          return;
        }
      }
      const cliente = form.cliente_id ? nomeCliente.get(form.cliente_id) : null;
      const tituloFinal =
        form.titulo.trim() ||
        (form.modo === 'atendimento'
          ? [servicoEscolhido?.nome || 'Atendimento', cliente?.nome].filter(Boolean).join(' · ')
          : 'Compromisso');
      const id = await saveCompromisso({
        id: editComp?.id,
        titulo: tituloFinal,
        inicio: inicio.toISOString(),
        fim: fim.toISOString(),
        cliente_id: form.cliente_id || null,
        local: configIle ? localOuEnderecoIle(form.local, configIle) : form.local.trim() || null,
        notas: form.notas || null,
        tipo: form.tipo || (form.modo === 'atendimento' ? tipoAtendimento : 'Compromisso'),
        atribuido_user_id: form.atribuido_user_id || null,
        atendente_id: form.atendente_id || null,
        ...(form.modo === 'atendimento'
          ? {
              servico_catalogo_id: servicoEscolhido?.catalogo_id ?? null,
              servico_nome: servicoEscolhido?.nome ?? null,
              servico_valor: servicoEscolhido?.valor ?? null,
            }
          : {}),
        repetir: !editComp && form.repetir,
        recorrencia_freq: !editComp && form.repetir ? form.recorrencia_freq : null,
        recorrencia_ate:
          !editComp && form.repetir
            ? toIsoDateLocal(parseDataBusca(form.recorrencia_ate) || new Date(`${form.recorrencia_ate}T12:00:00`))
            : null,
      });
      await writeAuditLog({ action: editComp?.id ? 'update' : 'create', entity: 'agenda', entity_id: id, resumo: tituloFinal });
      fecharSheet();
      await reloadCompromissos();
      onRefresh();
      setToast({
        msg:
          form.repetir && !editComp
            ? 'Série criada na agenda.'
            : form.modo === 'atendimento'
              ? 'Atendimento marcado.'
              : 'Compromisso salvo.',
        variant: 'success',
      });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao salvar.', variant: 'error' });
    } finally {
      setSalvando(false);
    }
  };

  /* ---------------- Excluir ---------------- */

  const excluirItem = async (it: AgendaItemVisao) => {
    if (it.kind === 'compromisso') {
      const c = it.raw as AgendaCompromisso;
      const ok = await askConfirm({
        title: 'Confirmar exclusão',
        message: (
          <>
            Excluir <strong>{c.titulo || 'sem título'}</strong> da agenda?
          </>
        ),
        confirmLabel: 'Excluir',
      });
      if (!ok) return;
      try {
        await softDeleteCompromisso(c.id);
        await writeAuditLog({ action: 'delete', entity: 'agenda', entity_id: c.id, resumo: c.titulo });
        setDetalhe(null);
        fecharSheet();
        await reloadCompromissos();
        setToast({ msg: 'Excluído da agenda.', variant: 'success' });
      } catch (err) {
        setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
      }
      return;
    }
    const e = it.raw as EventoRow;
    const ok = await askConfirm({
      title: 'Confirmar exclusão',
      message: (
        <>
          Excluir o evento <strong>{e.nome || 'sem nome'}</strong>? Ele sai do site.
        </>
      ),
      confirmLabel: 'Excluir',
    });
    if (!ok) return;
    try {
      const { error } = await supabase.from('eventos').update({ deleted_at: new Date().toISOString() }).eq('id', e.id);
      if (error) throw new Error(error.message);
      await writeAuditLog({ action: 'delete', entity: 'eventos', entity_id: e.id, resumo: e.nome });
      setDetalhe(null);
      fecharSheet();
      onRefresh();
      setToast({ msg: 'Evento excluído.', variant: 'success' });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
    }
  };

  const confirmarWa = (c: AgendaCompromisso) => {
    const cli = c.cliente_id ? nomeCliente.get(c.cliente_id) : undefined;
    const when = new Date(c.inicio).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const local = configIle ? localOuEnderecoIle(c.local, configIle) : String(c.local ?? '').trim();
    const text = `Olá${cli ? ` ${cli.nome}` : ''}! Confirmamos o seu horário: ${when}${local ? ` — ${local}` : ''}.`;
    openExternal(buildWaMeLink(cli?.whatsapp, text));
  };

  const itemEditavel = (it: AgendaItemVisao) =>
    it.kind === 'evento' ? canCreateEvento : canCreateCompromisso;

  /* ---------------- Render ---------------- */

  const diaRapido = [
    { iso: hojeIso, label: 'Hoje' },
    { iso: isoLocal(addDays(parseIso(hojeIso), 1)), label: 'Amanhã' },
    (() => {
      const d = parseIso(hojeIso);
      const sab = addDays(d, ((6 - d.getDay() + 7) % 7) || 7);
      return { iso: isoLocal(sab), label: `Sáb ${sab.getDate()}` };
    })(),
  ];

  const tituloForm = `${editando ? 'Editar' : 'Novo'} ${
    form.modo === 'evento' ? 'evento da casa' : form.modo === 'atendimento' ? 'atendimento' : 'compromisso'
  }`;

  return (
    <div className="dash-calendario-unificado dash-ag" data-tour="calendario-unificado">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} onDismiss={() => setToast(null)} />
      {confirmModal}

      <header className="dash-page-head dash-ag__head">
        <div className="dash-page-head__titles">
          <h1>Agenda</h1>
          <p className="dash-muted">{tituloPeriodo}</p>
        </div>
        <div className="dash-page-head__actions dash-ag__head-actions">
          <button
            type="button"
            className="dash-ag__icon"
            aria-label="Pesquisar na agenda"
            aria-pressed={buscaAberta}
            title="Pesquisar"
            onClick={() => setBuscaAberta((v) => !v)}
          >
            <svg viewBox="0 0 24 24" aria-hidden><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" /></svg>
          </button>
          <button type="button" className="dash-ag__icon" aria-label="Cópia rápida do mês" title="Cópia rápida" onClick={abrirCopiaRapida}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>
          </button>
          <button type="button" className="dash-ag__icon" aria-label="Categorias da agenda" title="Categorias" onClick={() => setCatsOpen(true)}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          </button>
          {podeAlgo && (
            <button type="button" className="dash-btn-primary dash-ag__novo-desk" onClick={() => abrirEscolha(visao === 'mes' ? diaSelecionado : undefined)}>
              + Novo
            </button>
          )}
        </div>
      </header>

      {buscaAberta && (
        <input
          className="dash-ag__busca"
          placeholder="Título, cliente, local ou data (ex.: 20/10/2026)"
          value={busca}
          onChange={(e) => onBuscaChange(e.target.value)}
          aria-label="Pesquisar na agenda"
          autoFocus
        />
      )}

      <div className="dash-ag__filtros" data-tour="calendario-filtros">
      <div className="dash-ag__controles">
        <div className="dash-ag__seg" role="tablist" aria-label="Visão da agenda">
          {(
            [
              ['lista', 'Lista'],
              ['semana', 'Semana'],
              ['mes', 'Mês'],
            ] as Array<[Visao, string]>
          ).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={visao === v} className={visao === v ? 'is-on' : ''} onClick={() => setVisao(v)}>
              {label}
            </button>
          ))}
        </div>
        <div className="dash-ag__nav">
          <button type="button" className="dash-ag__navbtn" onClick={() => navegar(-1)} aria-label="Período anterior">
            ‹
          </button>
          <button type="button" className="dash-ag__hoje" onClick={irHoje}>
            Hoje
          </button>
          <button type="button" className="dash-ag__navbtn" onClick={() => navegar(1)} aria-label="Próximo período">
            ›
          </button>
        </div>
      </div>

      <div className="dash-ag__chips" role="group" aria-label="Filtrar agenda">
        {(
          [
            ['todos', 'Tudo', null],
            ['atendimento', 'Atendimentos', 'atendimento'],
            ['compromisso', 'Compromissos', 'compromisso'],
            ['evento', 'Eventos do site', 'evento'],
          ] as Array<[FiltroCategoria, string, string | null]>
        ).map(([v, label, dot]) => (
          <button key={v} type="button" aria-pressed={filtroCat === v} className={`dash-ag__chip${filtroCat === v ? ' is-on' : ''}`} onClick={() => setFiltroCat(v)}>
            {dot && <i className={`dash-ag__dot dash-ag__dot--${dot}`} aria-hidden />}
            {label}
          </button>
        ))}
        {meuId && (
          <button
            type="button"
            aria-pressed={filtroUser === meuId}
            className={`dash-ag__chip${filtroUser === meuId ? ' is-on' : ''}`}
            onClick={() => setFiltroUser((u) => (u === meuId ? '' : meuId))}
          >
            Só os meus
          </button>
        )}
        {filtroUserOptions.length > 1 && (
          <div className="dash-ag__pessoa">
            <SearchableSelect
              options={filtroUserOptions}
              value={filtroUser}
              onChange={setFiltroUser}
              placeholder="Toda a equipe"
              allowClear
              aria-label="Filtrar por pessoa"
            />
          </div>
        )}
      </div>

      </div>

      {!bootReady ? (
        <p className="dash-muted">Carregando agenda…</p>
      ) : (
        <div className="dash-ag__corpo" data-tour="eventos-calendario">
          {visao === 'lista' && (
            <AgendaLista
              items={itemsFiltrados}
              dias={diasLista}
              hojeIso={hojeIso}
              onItemClick={setDetalhe}
              onNovoNoDia={podeAlgo ? (iso) => abrirEscolha(iso) : undefined}
              vazio={`Nada marcado em ${rotuloMes(viewMonth).toLowerCase()}.`}
            />
          )}
          {visao === 'semana' &&
            (celular ? (
              <AgendaLista
                items={itemsFiltrados}
                dias={diasLista}
                hojeIso={hojeIso}
                onItemClick={setDetalhe}
                onNovoNoDia={podeAlgo ? (iso) => abrirEscolha(iso) : undefined}
                vazio="Semana livre."
              />
            ) : (
              <AgendaSemana
                items={itemsFiltrados}
                inicioSemana={inicioSemana}
                hojeIso={hojeIso}
                onItemClick={setDetalhe}
                onNovoNoDia={podeAlgo ? (iso, hora) => abrirEscolha(iso, hora) : undefined}
              />
            ))}
          {visao === 'mes' &&
            (celular ? (
              <>
                <AgendaMesCompacto
                  items={itemsFiltrados}
                  mes={viewMonth}
                  diaSelecionado={diaSelecionado}
                  hojeIso={hojeIso}
                  onSelecionarDia={(iso) => {
                    setDiaSelecionado(iso);
                    const d = parseIso(iso);
                    if (d.getMonth() !== viewMonth.getMonth()) setCursor(d);
                  }}
                />
                <AgendaLista
                  items={itemsFiltrados}
                  dias={[diaSelecionado]}
                  hojeIso={diaSelecionado}
                  onItemClick={setDetalhe}
                  onNovoNoDia={podeAlgo ? (iso) => abrirEscolha(iso) : undefined}
                  vazio={`${rotuloDia(diaSelecionado, hojeIso)}: nada marcado.`}
                />
              </>
            ) : (
              <EventosCalendar
                items={itemsFiltrados as CalendarioItem[]}
                viewMonth={viewMonth}
                onViewMonthChange={(d) => setCursor(d)}
                onDayClick={(iso) => abrirEscolha(iso)}
                onItemClick={(it) => setDetalhe(it as AgendaItemVisao)}
              />
            ))}
        </div>
      )}

      {podeAlgo && (
        <button type="button" className="dash-ag__fab" onClick={() => abrirEscolha(visao === 'mes' ? diaSelecionado : undefined)}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
          Novo
        </button>
      )}

      {/* ---------- Escolha do tipo ---------- */}
      {escolhaAberta && (
        <div className="dash-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ag-escolha-titulo" onClick={onModalOverlayClick(() => setEscolhaAberta(null))}>
          <div className="dash-modal dash-modal--narrow dash-ag-escolha" onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal__head">
              <div>
                <h2 id="ag-escolha-titulo">O que você quer marcar?</h2>
                {escolhaAberta.dia && (
                  <p className="dash-muted">
                    {rotuloDia(escolhaAberta.dia, hojeIso)}
                    {escolhaAberta.hora ? ` · ${escolhaAberta.hora}` : ''}
                  </p>
                )}
              </div>
              <button type="button" className="dash-modal__close" aria-label="Fechar" onClick={() => setEscolhaAberta(null)}>
                ×
              </button>
            </div>
            <div className="dash-ag-escolha__lista">
              {canCreateCompromisso && (
                <button type="button" className="dash-ag-escolha__op" onClick={() => abrirNovo('atendimento', escolhaAberta.dia, escolhaAberta.hora)}>
                  <span className="dash-ag-escolha__ic dash-ag-escolha__ic--atendimento" aria-hidden>
                    <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" /></svg>
                  </span>
                  <span>
                    <strong>Atendimento</strong>
                    <small>Cliente, serviço, horário e quem atende</small>
                  </span>
                </button>
              )}
              {canCreateCompromisso && (
                <button type="button" className="dash-ag-escolha__op" onClick={() => abrirNovo('compromisso', escolhaAberta.dia, escolhaAberta.hora)}>
                  <span className="dash-ag-escolha__ic dash-ag-escolha__ic--compromisso" aria-hidden>
                    <svg viewBox="0 0 24 24"><path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /></svg>
                  </span>
                  <span>
                    <strong>Compromisso</strong>
                    <small>Interno: só a equipe vê</small>
                  </span>
                </button>
              )}
              {canCreateEvento && (
                <button type="button" className="dash-ag-escolha__op" onClick={() => abrirNovo('evento', escolhaAberta.dia, escolhaAberta.hora)}>
                  <span className="dash-ag-escolha__ic dash-ag-escolha__ic--evento" aria-hidden>
                    <svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9L12 3Z" /></svg>
                  </span>
                  <span>
                    <strong>Evento da casa</strong>
                    <small>Festa, toque, obrigação: aparece no site</small>
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------- Detalhes ---------- */}
      {detalhe && (() => {
        const it = detalhe;
        const comp = it.kind === 'compromisso' ? (it.raw as AgendaCompromisso) : null;
        const cli = comp?.cliente_id ? nomeCliente.get(comp.cliente_id) : null;
        const resp = comp?.atendente_id && nomeAtendente.get(comp.atendente_id)
          ? nomeAtendente.get(comp.atendente_id)
          : comp?.atribuido_user_id
            ? nomePorUser.get(comp.atribuido_user_id)
            : comp
              ? 'Toda a equipe'
              : null;
        const fimTxt = (() => {
          if (!comp?.fim) return '';
          const f = new Date(comp.fim);
          if (isoLocal(f) !== it.data) return ` até ${f.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
          return ` às ${pad(f.getHours())}:${pad(f.getMinutes())}`;
        })();
        const rotulo = it.categoria === 'evento' ? 'Evento no site' : it.tipo || (it.categoria === 'atendimento' ? 'Atendimento' : 'Compromisso');
        return (
          <div className="dash-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="ag-det-titulo" onClick={onModalOverlayClick(() => setDetalhe(null))}>
            <div className="dash-modal dash-modal--narrow dash-ag-det" onClick={(e) => e.stopPropagation()}>
              <div className="dash-modal__head">
                <span className={`dash-ag-det__pill dash-ag-det__pill--${it.categoria}`}>{rotulo}</span>
                <button type="button" className="dash-modal__close" aria-label="Fechar" onClick={() => setDetalhe(null)}>
                  ×
                </button>
              </div>
              <h2 id="ag-det-titulo" className="dash-ag-det__titulo">
                {it.nome || 'Sem título'}
              </h2>
              <ul className="dash-ag-det__info">
                <li>
                  <svg viewBox="0 0 24 24" aria-hidden><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2" /></svg>
                  {rotuloDia(it.data, hojeIso)}
                  {it.hora ? ` · ${it.hora}${fimTxt}` : ''}
                </li>
                {it.local && (
                  <li>
                    <svg viewBox="0 0 24 24" aria-hidden><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /></svg>
                    {it.local}
                  </li>
                )}
                {cli && (
                  <li>
                    <svg viewBox="0 0 24 24" aria-hidden><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" /></svg>
                    Cliente: {cli.nome}
                  </li>
                )}
                {comp?.servico_nome && (
                  <li>
                    <svg viewBox="0 0 24 24" aria-hidden><path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2ZM9 7h6M9 11h6" /></svg>
                    Serviço: {comp.servico_nome}
                    {comp.servico_valor != null ? ` · ${formatMoneyBRL(Number(comp.servico_valor))}` : ''}
                  </li>
                )}
                {resp && (
                  <li>
                    <svg viewBox="0 0 24 24" aria-hidden><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" /></svg>
                    Com {resp}
                  </li>
                )}
                {comp?.origem === 'portal' ? (
                  <li className="dash-ag-det__fraco">Marcado pelo membro no portal</li>
                ) : (
                  it.createdByNome && <li className="dash-ag-det__fraco">Marcado por {it.createdByNome}</li>
                )}
              </ul>
              {it.descricao && <p className="dash-ag-det__notas">{it.descricao}</p>}

              <div className="dash-ag-det__acoes">
                {comp && cli && onAbrirAtendimento && (
                  <button
                    type="button"
                    className="dash-btn-primary"
                    onClick={() => {
                      onAbrirAtendimento(comp.cliente_id!, comp.id);
                      setDetalhe(null);
                    }}
                  >
                    Atender agora
                  </button>
                )}
                {comp && cli && canSend && (
                  <button type="button" className="dash-btn-secondary" onClick={() => confirmarWa(comp)}>
                    Confirmar no WhatsApp
                  </button>
                )}
                {itemEditavel(it) && (
                  <button type="button" className="dash-btn-secondary" onClick={() => editarItem(it)}>
                    {comp ? 'Editar ou remarcar' : 'Editar'}
                  </button>
                )}
              </div>
              <div className="dash-ag-det__extras">
                {comp && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        downloadIcs({
                          titulo: comp.titulo,
                          inicio: new Date(comp.inicio),
                          fim: comp.fim ? new Date(comp.fim) : null,
                          descricao: comp.notas ?? undefined,
                          local: it.local ?? undefined,
                          uid: comp.id,
                        })
                      }
                    >
                      Baixar .ics
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        openExternal(
                          googleCalendarUrl({
                            titulo: comp.titulo,
                            inicio: new Date(comp.inicio),
                            fim: comp.fim ? new Date(comp.fim) : null,
                            descricao: comp.notas ?? undefined,
                            local: it.local ?? undefined,
                          }),
                        )
                      }
                    >
                      Google Agenda
                    </button>
                  </>
                )}
                {itemEditavel(it) && (
                  <button type="button" className="is-danger" onClick={() => void excluirItem(it)}>
                    Excluir
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ---------- Formulário ---------- */}
      {sheet && (
        <div className="dash-modal-overlay dash-modal-overlay--event-sheet" onClick={onModalOverlayClick(fecharSheet)}>
          <div className="dash-modal dash-event-sheet dash-ag-form">
            <form className="dash-event-sheet__form" onSubmit={(e) => void salvarAgenda(e)}>
              <header className="dash-event-sheet__bar">
                <button type="button" className="dash-event-sheet__bar-btn" onClick={fecharSheet}>
                  Cancelar
                </button>
                <h2 className="dash-event-sheet__bar-title">{tituloForm}</h2>
                <button type="submit" className="dash-event-sheet__bar-btn dash-event-sheet__bar-btn--primary" disabled={salvando}>
                  {salvando ? 'Salvando…' : 'Salvar'}
                </button>
              </header>
              <div className="dash-ag-form__body">
                {form.modo === 'atendimento' && (
                  <>
                    <label className="dash-field">
                      <span>Cliente *</span>
                      <SearchableSelect
                        options={clienteOptions}
                        value={form.cliente_id}
                        onChange={(v) => setForm({ ...form, cliente_id: v })}
                        searchPlaceholder="Buscar cliente…"
                        aria-label="Cliente"
                      />
                    </label>
                    <label className="dash-field">
                      <span>Serviço</span>
                      <SearchableSelect
                        options={servicoOptions}
                        value={form.servico_key}
                        onChange={(v) => setForm({ ...form, servico_key: v })}
                        searchPlaceholder="Buscar no catálogo…"
                        aria-label="Serviço do catálogo"
                      />
                      <small className="dash-field-hint">Entra na comanda ao atender; dá para trocar lá.</small>
                    </label>
                  </>
                )}

                <label className="dash-field">
                  <span>{form.modo === 'evento' ? 'Nome do evento *' : form.modo === 'atendimento' ? 'Título (opcional)' : 'Título *'}</span>
                  <input
                    required={form.modo !== 'atendimento'}
                    value={form.titulo}
                    placeholder={
                      form.modo === 'atendimento'
                        ? [servicoEscolhido?.nome || 'Atendimento', form.cliente_id ? nomeCliente.get(form.cliente_id)?.nome : ''].filter(Boolean).join(' · ')
                        : form.modo === 'evento'
                          ? 'Ex.: Festa de Xangô'
                          : 'Ex.: Comprar velas e ervas'
                    }
                    onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                  />
                </label>

                {form.modo === 'evento' && (
                  <label className="dash-field">
                    <span>Tipo</span>
                    <SearchableSelect
                      options={EVENTO_TIPO_OPTIONS}
                      value={form.evento_tipo}
                      onChange={(v) => setForm({ ...form, evento_tipo: v })}
                      aria-label="Tipo de evento no site"
                    />
                  </label>
                )}

                {form.modo === 'compromisso' && categoriasCompromisso.length > 1 && (
                  <div className="dash-field">
                    <span>Categoria</span>
                    <div className="dash-ag-qk" role="radiogroup" aria-label="Categoria">
                      {categoriasCompromisso.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          role="radio"
                          aria-checked={form.tipo === c.nome}
                          className={form.tipo === c.nome ? 'is-on' : ''}
                          onClick={() => setForm({ ...form, tipo: c.nome })}
                        >
                          <i style={{ background: c.cor }} aria-hidden />
                          {c.nome}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="dash-field">
                  <span>Dia</span>
                  <div className="dash-ag-qk" role="group" aria-label="Atalhos de dia">
                    {diaRapido.map((d) => (
                      <button key={d.iso} type="button" className={form.dia === d.iso ? 'is-on' : ''} onClick={() => setForm({ ...form, dia: d.iso })}>
                        {d.label}
                      </button>
                    ))}
                    <CampoData
                      className="dash-ag-qk__data"
                      value={form.dia}
                      required
                      onChange={(e) => setForm({ ...form, dia: e.target.value })}
                      aria-label="Escolher dia"
                    />
                  </div>
                </div>

                <div className="dash-ag-form__row">
                  <label className="dash-field">
                    <span>{form.modo === 'evento' ? 'Horário' : 'Começa'}</span>
                    <input type="time" required value={form.hora} onChange={(e) => setForm({ ...form, hora: e.target.value })} />
                  </label>
                  {form.modo !== 'evento' && !form.fimOutroDia && (
                    <label className="dash-field">
                      <span>Termina</span>
                      <input
                        type="time"
                        value={(() => {
                          const f = somarMinutos(form.dia, form.hora || '00:00', form.duracaoMin);
                          return `${pad(f.getHours())}:${pad(f.getMinutes())}`;
                        })()}
                        onChange={(e) => {
                          const [h, m] = e.target.value.split(':').map(Number);
                          const [hi, mi] = (form.hora || '00:00').split(':').map(Number);
                          const dur = h * 60 + m - (hi * 60 + mi);
                          if (dur > 0) setForm({ ...form, duracaoMin: dur });
                        }}
                      />
                    </label>
                  )}
                </div>

                {form.modo !== 'evento' && (
                  <div className="dash-field">
                    <span>Duração</span>
                    <div className="dash-ag-qk" role="radiogroup" aria-label="Duração">
                      {DURACOES.map((m) => (
                        <button
                          key={m}
                          type="button"
                          role="radio"
                          aria-checked={!form.fimOutroDia && form.duracaoMin === m}
                          className={!form.fimOutroDia && form.duracaoMin === m ? 'is-on' : ''}
                          onClick={() => setForm({ ...form, duracaoMin: m, fimOutroDia: false })}
                        >
                          {m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`}
                        </button>
                      ))}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={form.fimOutroDia}
                        className={form.fimOutroDia ? 'is-on' : ''}
                        onClick={() =>
                          setForm({
                            ...form,
                            fimOutroDia: !form.fimOutroDia,
                            fim: form.fim || toDatetimeLocalValue(somarMinutos(form.dia, form.hora || '09:00', 24 * 60)),
                          })
                        }
                      >
                        Vários dias
                      </button>
                    </div>
                    {form.fimOutroDia && (
                      <input
                        type="datetime-local"
                        value={form.fim}
                        onChange={(e) => setForm({ ...form, fim: e.target.value })}
                        aria-label="Termina em"
                        required
                      />
                    )}
                  </div>
                )}

                {form.modo !== 'evento' && (
                  <label className="dash-field">
                    <span>{form.modo === 'atendimento' ? 'Quem atende' : 'Responsável'}</span>
                    <SearchableSelect
                      options={atribuidoOptions}
                      value={form.atribuido_user_id}
                      onChange={(v) => {
                        // Responsável que é zelador já marca o zelador
                        const at = atendentes.find((x) => x.user_id && x.user_id === v);
                        setForm({ ...form, atribuido_user_id: v, ...(at ? { atendente_id: at.id } : {}) });
                      }}
                      searchPlaceholder="Buscar pessoa…"
                      aria-label="Responsável"
                    />
                  </label>
                )}

                {form.modo !== 'evento' && atendentes.length > 0 && (
                  <label className="dash-field">
                    <span>Zelador(a)</span>
                    <SearchableSelect
                      options={atendenteOptions}
                      value={form.atendente_id}
                      onChange={(v) => {
                        // Zelador com acesso vinculado vira também o responsável
                        const uid = atendentes.find((x) => x.id === v)?.user_id;
                        setForm({ ...form, atendente_id: v, ...(uid ? { atribuido_user_id: uid } : {}) });
                      }}
                      searchPlaceholder="Buscar…"
                      aria-label="Zelador(a)"
                    />
                    <small className="dash-field-hint">Ocupa o horário dele(a) no agendamento do portal do membro.</small>
                  </label>
                )}

                {form.modo === 'compromisso' && (
                  <label className="dash-field">
                    <span>Cliente (opcional)</span>
                    <SearchableSelect
                      options={clienteOptions}
                      value={form.cliente_id}
                      onChange={(v) => setForm({ ...form, cliente_id: v })}
                      searchPlaceholder="Buscar cliente…"
                      aria-label="Cliente"
                    />
                  </label>
                )}

                <label className="dash-field">
                  <span>Local</span>
                  <input
                    value={form.local}
                    onChange={(e) => setForm({ ...form, local: e.target.value })}
                    placeholder={enderecoIle || 'Vazio = endereço da casa'}
                  />
                </label>

                <label className="dash-field">
                  <span>{form.modo === 'evento' ? 'Descrição (aparece no site) *' : 'Observações'}</span>
                  <textarea
                    rows={3}
                    required={form.modo === 'evento'}
                    value={form.notas}
                    onChange={(e) => setForm({ ...form, notas: e.target.value })}
                    placeholder={form.modo === 'atendimento' ? 'Ex.: primeira consulta' : ''}
                  />
                </label>

                {form.modo !== 'evento' && !editComp && (
                  <div className="dash-ag-form__repetir">
                    <label className="dash-field--inline">
                      <input type="checkbox" checked={form.repetir} onChange={(e) => setForm({ ...form, repetir: e.target.checked })} />
                      <span>Repetir</span>
                    </label>
                    {form.repetir && (
                      <div className="dash-ag-form__row">
                        <label className="dash-field">
                          <span>Frequência</span>
                          <SearchableSelect
                            options={RECORRENCIA_OPTIONS}
                            value={form.recorrencia_freq}
                            onChange={(v) => setForm({ ...form, recorrencia_freq: v as RecorrenciaFreq })}
                            aria-label="Frequência de repetição"
                          />
                        </label>
                        <label className="dash-field">
                          <span>Até</span>
                          <CampoData required value={form.recorrencia_ate} onChange={(e) => setForm({ ...form, recorrencia_ate: e.target.value })} />
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {editando && (
                  <button
                    type="button"
                    className="dash-event-sheet__delete"
                    onClick={() => {
                      const alvo = itemsAll.find((x) =>
                        editComp ? x.kind === 'compromisso' && x.id === editComp.id : x.kind === 'evento' && x.id === String(editEvento?.id),
                      );
                      if (alvo) void excluirItem(alvo);
                    }}
                  >
                    Excluir
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {copiaRapidaOpen && (
        <div
          className="dash-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="copia-rapida-title"
          onClick={onModalOverlayClick(() => setCopiaRapidaOpen(false))}
        >
          <div className="dash-modal dash-modal--narrow" onClick={(e) => e.stopPropagation()}>
            <header className="dash-modal__head">
              <div>
                <h2 id="copia-rapida-title">Cópia rápida</h2>
                <p className="dash-muted">Selecione as categorias do mês em exibição para a mensagem.</p>
              </div>
              <button
                type="button"
                className="dash-modal__close"
                onClick={() => setCopiaRapidaOpen(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </header>

            <div className="dash-copia-rapida-cats">
              {opcoesCopiaRapida.map((o) => (
                <label key={o.key}>
                  <input
                    type="checkbox"
                    checked={copiaCats.has(o.key)}
                    onChange={(e) => {
                      setCopiaCats((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(o.key);
                        else next.delete(o.key);
                        return next;
                      });
                    }}
                  />
                  {o.label}
                </label>
              ))}
            </div>

            <pre className="dash-copia-rapida-preview" aria-label="Pré-visualização da mensagem">
              {previewCopiaRapida}
            </pre>

            <div className="dash-form-actions">
              <button type="button" className="dash-btn-secondary" onClick={() => setCopiaRapidaOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="dash-btn-primary"
                disabled={copiaCats.size === 0}
                onClick={() => void copiarAgendaRapida()}
              >
                Copiar
              </button>
            </div>
          </div>
        </div>
      )}

      {catsOpen && (
        <div
          className="dash-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="agenda-cats-title"
          onClick={onModalOverlayClick(() => !catsSaving && setCatsOpen(false))}
        >
          <div className="dash-modal dash-modal--narrow" onClick={(e) => e.stopPropagation()}>
            <div className="dash-modal__head">
              <h2 id="agenda-cats-title">Categorias da Agenda</h2>
              <button
                type="button"
                className="dash-modal__close"
                aria-label="Fechar"
                disabled={catsSaving}
                onClick={() => setCatsOpen(false)}
              >
                ×
              </button>
            </div>
            <p className="dash-muted">Nome e cor usados nas barras do calendário. Arraste para reordenar.</p>
            <SortableCategoryList
              className="dash-agenda-cats"
              items={categorias}
              disabled={catsSaving}
              onItemsChange={setCategorias}
              onReorder={(ids) =>
                reorderAgendaCategorias(ids).catch((err) => {
                  setToast({ msg: err instanceof Error ? err.message : 'Erro ao reordenar.', variant: 'error' });
                  void reloadCategorias();
                })
              }
              itemClassName="dash-agenda-cats__row"
              renderItem={(c) => (
                <>
                  <input
                    type="color"
                    className="dash-agenda-cats__color"
                    value={/^#[0-9a-fA-F]{6}$/.test(c.cor) ? c.cor : '#2e5a44'}
                    aria-label={`Cor de ${c.nome}`}
                    disabled={catsSaving}
                    onChange={(e) => {
                      const cor = e.target.value;
                      setCategorias((prev) => prev.map((x) => (x.id === c.id ? { ...x, cor } : x)));
                      void updateAgendaCategoria(c.id, { cor })
                        .then(() => setToast({ msg: 'Cor atualizada.', variant: 'success' }))
                        .catch((err) => {
                          setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
                          void reloadCategorias();
                        });
                    }}
                  />
                  <input
                    className="dash-agenda-cats__nome"
                    value={c.nome}
                    aria-label={`Nome de ${c.nome}`}
                    disabled={catsSaving}
                    onFocus={(e) => {
                      e.currentTarget.dataset.baseline = e.currentTarget.value;
                    }}
                    onChange={(e) => {
                      const nome = e.target.value;
                      setCategorias((prev) => prev.map((x) => (x.id === c.id ? { ...x, nome } : x)));
                    }}
                    onBlur={(e) => {
                      const input = e.currentTarget;
                      const nome = input.value.trim();
                      const baseline = (input.dataset.baseline ?? '').trim();
                      if (!nome) {
                        void reloadCategorias();
                        return;
                      }
                      if (nome === baseline) {
                        if (input.value !== nome) {
                          setCategorias((prev) => prev.map((x) => (x.id === c.id ? { ...x, nome } : x)));
                        }
                        return;
                      }
                      void updateAgendaCategoria(c.id, { nome })
                        .then(() => {
                          setCategorias((prev) => prev.map((x) => (x.id === c.id ? { ...x, nome } : x)));
                          if (input.isConnected) input.dataset.baseline = nome;
                          setToast({ msg: 'Nome atualizado.', variant: 'success' });
                        })
                        .catch((err) => {
                          setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
                          void reloadCategorias();
                        });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.currentTarget.blur();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="dash-btn-min"
                    disabled={catsSaving || categorias.length <= 1}
                    onClick={() => {
                      void (async () => {
                        const ok = await askConfirm({
                          title: 'Confirmar exclusão',
                          message: (
                            <>
                              Remover a categoria <strong>{c.nome}</strong>?
                            </>
                          ),
                          confirmLabel: 'Remover',
                          confirmingLabel: 'Removendo…',
                        });
                        if (!ok) return;
                        setCatsSaving(true);
                        void softDeleteAgendaCategoria(c.id)
                          .then(() => reloadCategorias())
                          .then(() => setToast({ msg: 'Categoria removida.', variant: 'success' }))
                          .catch((err) => setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' }))
                          .finally(() => setCatsSaving(false));
                      })();
                    }}
                  >
                    Remover
                  </button>
                </>
              )}
            />
            <form
              className="dash-agenda-cats__add"
              onSubmit={(e) => {
                e.preventDefault();
                setCatsSaving(true);
                void createAgendaCategoria({ nome: novaCatNome, cor: novaCatCor })
                  .then(() => {
                    setNovaCatNome('');
                    setNovaCatCor('#2e5a44');
                    return reloadCategorias();
                  })
                  .then(() => setToast({ msg: 'Categoria criada.', variant: 'success' }))
                  .catch((err) => setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' }))
                  .finally(() => setCatsSaving(false));
              }}
            >
              <input
                type="color"
                className="dash-agenda-cats__color"
                value={novaCatCor}
                onChange={(e) => setNovaCatCor(e.target.value)}
                aria-label="Cor da nova categoria"
              />
              <input
                placeholder="Nova categoria"
                value={novaCatNome}
                onChange={(e) => setNovaCatNome(e.target.value)}
                required
                disabled={catsSaving}
              />
              <button type="submit" className="dash-btn-primary" disabled={catsSaving}>
                Adicionar
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

