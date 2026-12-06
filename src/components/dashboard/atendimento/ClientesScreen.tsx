import { useEffect, useMemo, useState } from 'react';
import {
  clienteEhFilhoDeSanto,
  emAbertoCliente,
  fetchClientes,
  fetchMembrosParaMatch,
  fetchVisitas,
  restoreCliente,
  saveCliente,
  saveVisita,
  softDeleteCliente,
  softDeleteVisita,
  type Cliente,
  type ClienteVisita,
  type MembroMatch,
} from '../../../services/atendimento';
import { fetchConfigIle } from '../../../services/configIle';
import { enviarEmail } from '../../../services/enviarEmail';
import { buildWaMeLink, openExternal } from '../../../utils/whatsappLink';
import { saudacaoFilhoSanto } from '../../../utils/saudacaoFilhoSanto';
import { matchesSearchFields } from '../../../utils/searchFold';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../../../utils/telefone';
import { formatMoneyBRL, parseValorInput, sanitizeValorInput, valorToMaskedInput } from '../../../utils/money';
import { formatDateBR } from '../../../utils/formatDate';
import { baixarReciboAtendimento } from '../../../utils/reciboAtendimento';
import { writeAuditLog, buildAuditDiff } from '../../../services/auditLog';
import { fetchOrcamentos, softDeleteOrcamento, saveCompromisso, type Orcamento } from '../../../services/orcamentosAgenda';
import { supabase } from '../../../lib/supabaseClient';
import { onModalOverlayClick } from '../../../utils/modalOverlay';
import { useConfirmAction } from '../ConfirmActionModal';
import { OrcamentoModal } from './OrcamentoModal';
import { SearchableSelect, type SearchableSelectOption } from '../SearchableSelect';
import { Toast } from '../Toast';
import { hojeLocalIso } from '../../../utils/dataLocal';
import {
  IconeAgenda,
  IconeAtender,
  IconeWhatsApp,
  PerfilAbas,
  PerfilCabecalho,
  PerfilCartao,
  PerfilDados,
} from '../perfil/Perfil';
import '../perfil/Perfil.css';
import { CampoData } from '../../CampoData/CampoData';

type AbaCliente = 'resumo' | 'atendimentos' | 'vendas';

const VISITA_PAGO_FILTRO_OPTIONS: SearchableSelectOption[] = [
  { value: 'todos', label: 'Todas' },
  { value: 'pago', label: 'Só pagas' },
  { value: 'aberto', label: 'Só em aberto' },
];

const VISITA_ORDEM_OPTIONS: SearchableSelectOption[] = [
  { value: 'recente', label: 'Mais recentes' },
  { value: 'antigo', label: 'Mais antigas' },
];

const CLIENTE_FIELD_LABELS: Record<string, string> = {
  nome: 'Nome',
  data_nascimento: 'Data de nascimento',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  obs: 'Observações',
  pessoa_id: 'Membro (filho de santo)',
};

function FilhoDeSantoTag() {
  return <span className="dash-clientes__tag-fds">Filho de santo</span>;
}

type VisitaPagoFiltro = 'todos' | 'pago' | 'aberto';
type VisitaOrdem = 'recente' | 'antigo';

function valorToInput(n: number | null | undefined): string {
  return valorToMaskedInput(n);
}

type Props = {
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
  canSend?: boolean;
  canRestore?: boolean;
  /** Permissão para criar/enviar vendas a partir da ficha. */
  canOrcamento?: boolean;
  canSendOrcamento?: boolean;
  /** Abre comanda ao vivo para o cliente. */
  onAbrirAtendimento?: (clienteId: string) => void;
};

export function ClientesScreen({
  canCreate = true,
  canUpdate = true,
  canDelete = true,
  canSend = true,
  canRestore = false,
  canOrcamento = true,
  canSendOrcamento = true,
  onAbrirAtendimento,
}: Props) {
  const [lista, setLista] = useState<Cliente[]>([]);
  const [membros, setMembros] = useState<MembroMatch[]>([]);
  const [busca, setBusca] = useState('');
  const [soEmAberto, setSoEmAberto] = useState(false);
  const [verExcluidos, setVerExcluidos] = useState(false);
  const [abertos, setAbertos] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<Cliente | null>(null);
  const [abaCliente, setAbaCliente] = useState<AbaCliente>('resumo');
  const [proximoCompromisso, setProximoCompromisso] = useState<{ titulo: string; inicio: string } | null>(null);
  const [visitas, setVisitas] = useState<ClienteVisita[]>([]);
  const [visitaBusca, setVisitaBusca] = useState('');
  const [visitaPagoFiltro, setVisitaPagoFiltro] = useState<VisitaPagoFiltro>('todos');
  const [visitaOrdem, setVisitaOrdem] = useState<VisitaOrdem>('recente');
  const [editVisitaId, setEditVisitaId] = useState<string | null>(null);
  const [deleteVisita, setDeleteVisita] = useState<ClienteVisita | null>(null);
  const [deletingVisita, setDeletingVisita] = useState(false);
  const [toast, setToast] = useState<{ msg: string; variant: 'success' | 'error' } | null>(null);
  const [sheet, setSheet] = useState<'cliente' | 'visita' | null>(null);
  const [orcamentoOpen, setOrcamentoOpen] = useState(false);
  const [orcamentosCliente, setOrcamentosCliente] = useState<Orcamento[]>([]);
  const [pix, setPix] = useState('');
  const [pixTipo, setPixTipo] = useState<string | null>(null);
  const [pixQr, setPixQr] = useState<string | null>(null);
  const [ileNome, setIleNome] = useState('');
  const [ileLogo, setIleLogo] = useState<string | null>(null);
  const [form, setForm] = useState({
    nome: '',
    data_nascimento: '',
    whatsapp: '',
    email: '',
    obs: '',
    pessoa_id: '',
  });
  const [visitaForm, setVisitaForm] = useState({
    data: hojeLocalIso(),
    hora: '09:00',
    resumo: '',
    valor: '',
    pago: false,
  });
  const { ask: askConfirm, modal: confirmModal } = useConfirmAction();

  useEffect(() => {
    if (!sel) {
      document.body.removeAttribute('data-ficha-cliente');
      return;
    }
    document.body.setAttribute('data-ficha-cliente', '1');
    return () => document.body.removeAttribute('data-ficha-cliente');
  }, [sel]);

  const reload = async () => {
    const [rows, mems] = await Promise.all([fetchClientes(verExcluidos), fetchMembrosParaMatch()]);
    setLista(rows);
    setMembros(mems);
    const map: Record<string, number> = {};
    await Promise.all(
      rows
        .filter((c) => !c.deleted_at)
        .map(async (c) => {
          map[c.id] = await emAbertoCliente(c.id);
        }),
    );
    setAbertos(map);
  };

  useEffect(() => {
    void reload().catch((e) => setToast({ msg: e.message, variant: 'error' }));
    fetchConfigIle()
      .then((c) => {
        setPix(c.chave_pix ?? '');
        setPixTipo(c.chave_pix_tipo ?? null);
        setPixQr(c.pix_qr_base64 ?? null);
        setIleNome(c.nome_ile ?? '');
        setIleLogo(c.logo_base64 ?? null);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega ao mudar filtro de inativados
  }, [verExcluidos]);

  const filtrados = useMemo(() => {
    const q = busca.trim();
    const qDigits = somenteDigitosTelefone(busca);
    return lista.filter((c) => {
      if (soEmAberto && !(abertos[c.id] > 0)) return false;
      if (!q && !qDigits) return true;
      const wa = somenteDigitosTelefone(c.whatsapp);
      return (
        matchesSearchFields(q, c.nome, c.whatsapp, c.email) ||
        (qDigits.length > 0 && wa.includes(qDigits))
      );
    });
  }, [lista, busca, soEmAberto, abertos]);

  const membroOptions = useMemo(
    (): SearchableSelectOption[] => [
      { value: '', label: '— Não vinculado —' },
      ...membros.map((m) => ({ value: m.id, label: m.nome })),
    ],
    [membros],
  );

  const isFilhoDeSanto = (c: Cliente) => Boolean(clienteEhFilhoDeSanto(c, membros));

  const visitasFiltradas = useMemo(() => {
    const q = visitaBusca.trim();
    const rows = visitas.filter((v) => {
      if (visitaPagoFiltro === 'pago' && !v.pago) return false;
      if (visitaPagoFiltro === 'aberto' && v.pago) return false;
      if (!q) return true;
      return matchesSearchFields(
        q,
        v.resumo,
        v.data,
        String(v.valor ?? ''),
        v.pago ? 'pago' : 'aberto',
        formatDateBR(v.data),
      );
    });
    rows.sort((a, b) => {
      const cmp = String(a.data).localeCompare(String(b.data));
      return visitaOrdem === 'recente' ? -cmp : cmp;
    });
    return rows;
  }, [visitas, visitaBusca, visitaPagoFiltro, visitaOrdem]);

  const backToList = () => {
    setSel(null);
    setVisitas([]);
    setOrcamentosCliente([]);
    setOrcamentoOpen(false);
    setSheet(null);
    setEditVisitaId(null);
    setDeleteVisita(null);
    setVisitaBusca('');
    setVisitaPagoFiltro('todos');
    setVisitaOrdem('recente');
  };

  const openCliente = async (c: Cliente) => {
    setSel(c);
    setVisitaBusca('');
    setVisitaPagoFiltro('todos');
    setVisitaOrdem('recente');
    setEditVisitaId(null);
    setDeleteVisita(null);
    setOrcamentoOpen(false);
    setAbaCliente('resumo');
    setProximoCompromisso(null);
    const [vs, orcs] = await Promise.all([fetchVisitas(c.id), fetchOrcamentos()]);
    setVisitas(vs);
    setOrcamentosCliente(orcs.filter((o) => o.cliente_id === c.id));
    // Próximo horário marcado na Agenda para este cliente.
    const { data: prox } = await supabase
      .from('agenda_compromissos')
      .select('titulo, inicio')
      .eq('cliente_id', c.id)
      .is('deleted_at', null)
      .gte('inicio', new Date().toISOString())
      .order('inicio', { ascending: true })
      .limit(1);
    setProximoCompromisso((prox?.[0] as { titulo: string; inicio: string } | undefined) ?? null);
  };

  const reloadOrcamentosCliente = async (clienteId: string) => {
    const orcs = await fetchOrcamentos();
    setOrcamentosCliente(orcs.filter((o) => o.cliente_id === clienteId));
  };

  const abrirNovaVisita = () => {
    setEditVisitaId(null);
    setVisitaForm({
      data: hojeLocalIso(),
      hora: '09:00',
      resumo: '',
      valor: '',
      pago: false,
    });
    setSheet('visita');
  };

  const abrirEditarVisita = (v: ClienteVisita) => {
    setEditVisitaId(v.id);
    setVisitaForm({
      data: v.data.slice(0, 10),
      hora: '09:00',
      resumo: v.resumo ?? '',
      valor: valorToInput(v.valor),
      pago: v.pago,
    });
    setSheet('visita');
  };

  const salvarCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isUpdate = Boolean(sel && sheet === 'cliente' && sel.id);
      const before = isUpdate
        ? {
            nome: sel!.nome,
            data_nascimento: sel!.data_nascimento || '',
            whatsapp: somenteDigitosTelefone(sel!.whatsapp) || '',
            email: sel!.email || '',
            obs: sel!.obs || '',
            pessoa_id: sel!.pessoa_id || '',
          }
        : null;
      const after = {
        nome: form.nome,
        data_nascimento: form.data_nascimento || '',
        whatsapp: somenteDigitosTelefone(form.whatsapp) || '',
        email: form.email || '',
        obs: form.obs || '',
        pessoa_id: form.pessoa_id || '',
      };
      // Se não vinculou manualmente, tenta casar por e-mail/WhatsApp com um membro
      let pessoaId = form.pessoa_id || null;
      if (!pessoaId) {
        const match = clienteEhFilhoDeSanto(
          { pessoa_id: null, whatsapp: form.whatsapp, email: form.email },
          membros,
        );
        if (match) pessoaId = match.id;
      }
      const id = await saveCliente({
        id: isUpdate ? sel!.id : undefined,
        nome: form.nome,
        data_nascimento: form.data_nascimento || null,
        whatsapp: somenteDigitosTelefone(form.whatsapp) || null,
        email: form.email || null,
        obs: form.obs || null,
        pessoa_id: pessoaId,
      });
      await writeAuditLog({
        action: isUpdate ? 'update' : 'create',
        entity: 'clientes',
        entity_id: id,
        resumo: form.nome,
        diff: buildAuditDiff('Clientes', before, after, CLIENTE_FIELD_LABELS),
      });
      setSheet(null);
      await reload();
      const again = (await fetchClientes(verExcluidos)).find((x) => x.id === id);
      if (again) await openCliente(again);
      setToast({ msg: 'Cliente salvo.', variant: 'success' });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
    }
  };

  const salvarVisita = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sel) return;
    const wasEdit = Boolean(editVisitaId);
    try {
      await saveVisita({
        id: editVisitaId ?? undefined,
        cliente_id: sel.id,
        data: visitaForm.data,
        resumo: visitaForm.resumo,
        valor: parseValorInput(visitaForm.valor),
        pago: visitaForm.pago,
      });

      if (!wasEdit) {
        const { data: sessao } = await supabase.auth.getSession();
        const userId = sessao?.session?.user?.id ?? null;
        const hora = (visitaForm.hora || '09:00').slice(0, 5);
        const inicioLocal = new Date(`${visitaForm.data}T${hora}:00`);
        await saveCompromisso({
          titulo: visitaForm.resumo.trim() || `Atendimento — ${sel.nome}`,
          inicio: inicioLocal.toISOString(),
          cliente_id: sel.id,
          tipo: 'Atendimento',
          atribuido_user_id: userId,
          notas: visitaForm.resumo.trim() || null,
        });
      }

      setSheet(null);
      setEditVisitaId(null);
      setVisitaForm({
        data: hojeLocalIso(),
        hora: '09:00',
        resumo: '',
        valor: '',
        pago: false,
      });
      setVisitas(await fetchVisitas(sel.id));
      await reload();
      setToast({
        msg: wasEdit ? 'Visita atualizada.' : 'Visita agendada na agenda.',
        variant: 'success',
      });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
    }
  };

  const confirmarExcluirVisita = async () => {
    if (!sel || !deleteVisita) return;
    setDeletingVisita(true);
    const visitaId = deleteVisita.id;
    try {
      setVisitas((prev) => prev.filter((v) => v.id !== visitaId));
      setDeleteVisita(null);
      await softDeleteVisita(visitaId);
      await writeAuditLog({
        action: 'delete',
        entity: 'cliente_visitas',
        entity_id: visitaId,
        resumo: `${sel.nome} — ${formatDateBR(deleteVisita.data)}`,
      });
      setToast({ msg: 'Visita excluída.', variant: 'success' });
      void reload();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
      if (sel) setVisitas(await fetchVisitas(sel.id));
    } finally {
      setDeletingVisita(false);
    }
  };

  const marcarVisitaPaga = async (v: ClienteVisita) => {
    if (!sel) return;
    try {
      await saveVisita({ ...v, cliente_id: sel.id, data: v.data, pago: true, forma_pagamento: v.forma_pagamento || 'Pix' });
      setVisitas(await fetchVisitas(sel.id));
      await reload();
      setToast({ msg: 'Visita marcada como paga.', variant: 'success' });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
    }
  };

  const excluirCliente = async (c: Cliente) => {
    const ok = await askConfirm({
      title: 'Confirmar exclusão',
      message: (
        <>
          Excluir o cliente <strong>{c.nome}</strong>?
        </>
      ),
      confirmLabel: 'Excluir',
    });
    if (!ok) return;
    try {
      setLista((prev) => prev.filter((x) => x.id !== c.id));
      if (sel?.id === c.id) backToList();
      await softDeleteCliente(c.id);
      await writeAuditLog({
        action: 'delete',
        entity: 'clientes',
        entity_id: c.id,
        resumo: c.nome,
        diff: buildAuditDiff(
          'Clientes',
          {
            nome: c.nome,
            data_nascimento: c.data_nascimento || '',
            whatsapp: somenteDigitosTelefone(c.whatsapp) || '',
            email: c.email || '',
            obs: c.obs || '',
          },
          null,
          CLIENTE_FIELD_LABELS,
        ),
      });
      setToast({ msg: 'Cliente excluído.', variant: 'success' });
      void reload();
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro', variant: 'error' });
      void reload();
    }
  };

  const emitirRecibo = (v: ClienteVisita, cliente: Cliente) => {
    try {
      void baixarReciboAtendimento({
        ileNome,
        logoBase64: ileLogo,
        chavePix: pix,
        chavePixTipo: pixTipo,
        pixQrBase64: pixQr,
        clienteNome: cliente.nome,
        data: v.data,
        resumo: v.resumo,
        valor: v.valor != null ? Number(v.valor) : null,
        pago: v.pago,
      });
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : 'Erro ao gerar recibo.', variant: 'error' });
    }
  };

  const msgCobranca = (c: Cliente, valor: number) => {
    const filho = clienteEhFilhoDeSanto(c, membros);
    const saudacao = filho
      ? saudacaoFilhoSanto({
          nome: c.nome,
          orixaCabeca: filho.orixa_cabeca_nome,
          qualidadeCabeca: filho.orixa_cabeca_qualidade_nome,
          fim: ',',
        })
      : `Olá ${c.nome},`;
    return [
      saudacao,
      '',
      `Lembramos o valor em aberto de ${formatMoneyBRL(valor)} referente a atendimentos em ${ileNome || 'nossa casa'}.`,
      pix ? `Pix: ${pix}` : '',
      '',
      'Obrigado!',
    ]
      .filter(Boolean)
      .join('\n');
  };

  if (sel) {
    const emAberto = abertos[sel.id] || 0;
    const abrirEdicaoCliente = () => {
      const match = clienteEhFilhoDeSanto(sel, membros);
      setForm({
        nome: sel.nome,
        data_nascimento: sel.data_nascimento ?? '',
        whatsapp: somenteDigitosTelefone(sel.whatsapp),
        email: sel.email ?? '',
        obs: sel.obs ?? '',
        pessoa_id: sel.pessoa_id || match?.id || '',
      });
      setSheet('cliente');
    };

    return (
      <div className="dash-clientes" data-tour="atendimento-clientes">
        <Toast message={toast?.msg ?? null} variant={toast?.variant} onDismiss={() => setToast(null)} />
        {confirmModal}

        <div className="dash-perfil" data-tour="atendimento-clientes-ficha">
          <PerfilCabecalho
            tipo={isFilhoDeSanto(sel) ? 'Cliente · filho de santo' : 'Cliente'}
            nome={sel.nome}
            avatarTom="marca"
            linha={
              [
                visitas.length ? `${visitas.length} ${visitas.length === 1 ? 'visita' : 'visitas'}` : 'Ainda sem visitas',
                orcamentosCliente.length ? `${orcamentosCliente.length} ${orcamentosCliente.length === 1 ? 'venda' : 'vendas'}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
            }
            tags={[
              ...(sel.deleted_at ? [{ texto: 'Inativado', tom: 'neutro' as const }] : []),
              emAberto > 0
                ? { texto: `Em aberto: ${formatMoneyBRL(emAberto)}`, tom: 'aviso' as const }
                : { texto: 'Nada em aberto', tom: 'ok' as const },
            ]}
            destaque={
              proximoCompromisso ? (
                <div className="dash-pf-destaque">
                  <span>
                    Próximo: {new Date(proximoCompromisso.inicio).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                    {' · '}
                    {proximoCompromisso.titulo}
                  </span>
                </div>
              ) : null
            }
            onVoltar={backToList}
            acoes={
              sel.deleted_at
                ? []
                : [
                    ...(canUpdate && onAbrirAtendimento
                      ? [{ rotulo: 'Atender agora', icone: IconeAtender, onClick: () => onAbrirAtendimento(sel.id) }]
                      : []),
                    ...(sel.whatsapp
                      ? [
                          {
                            rotulo: 'WhatsApp',
                            icone: IconeWhatsApp,
                            onClick: () => openExternal(buildWaMeLink(sel.whatsapp, `Olá, ${sel.nome.split(/\s+/)[0]}!`)),
                          },
                        ]
                      : []),
                    { rotulo: 'Agendar visita', icone: IconeAgenda, onClick: abrirNovaVisita },
                  ]
            }
            menu={
              !sel.deleted_at && (canUpdate || canDelete) ? (
                <>
                  {canUpdate && (
                    <button type="button" onClick={abrirEdicaoCliente}>
                      Editar
                    </button>
                  )}
                  {canDelete && (
                    <button type="button" className="is-danger" onClick={() => void excluirCliente(sel)}>
                      Excluir
                    </button>
                  )}
                </>
              ) : null
            }
          />

          <PerfilAbas<AbaCliente>
            abas={[
              { id: 'resumo', rotulo: 'Resumo' },
              { id: 'atendimentos', rotulo: `Visitas${visitas.length ? ` (${visitas.length})` : ''}` },
              ...(canOrcamento ? [{ id: 'vendas' as const, rotulo: `Vendas${orcamentosCliente.length ? ` (${orcamentosCliente.length})` : ''}` }] : []),
            ]}
            ativa={abaCliente}
            onChange={setAbaCliente}
          />

          {sel.deleted_at && (
            <PerfilCartao titulo="Cliente inativado">
              <p className="dash-pf-vazio">O histórico fica oculto até restaurar.</p>
              {canRestore && (
                <button
                  type="button"
                  className="dash-btn-primary"
                  onClick={() =>
                    void restoreCliente(sel.id)
                      .then(reload)
                      .then(async () => {
                        const again = (await fetchClientes(false)).find((x) => x.id === sel.id);
                        if (again) await openCliente(again);
                      })
                  }
                >
                  Restaurar
                </button>
              )}
            </PerfilCartao>
          )}

          {!sel.deleted_at && abaCliente === 'resumo' && (
            <div className="dash-pf-resumo">
              <PerfilCartao titulo="Contato" acao={canUpdate ? { rotulo: 'Editar', onClick: abrirEdicaoCliente } : undefined}>
                <PerfilDados
                  itens={[
                    { rotulo: 'WhatsApp', valor: sel.whatsapp ? formatarTelefoneMascara(sel.whatsapp) : '—' },
                    { rotulo: 'E-mail', valor: sel.email || '—' },
                    { rotulo: 'Nascimento', valor: sel.data_nascimento ? formatDateBR(sel.data_nascimento) : '—' },
                  ]}
                />
                {sel.obs && <p className="dash-pf-reza" style={{ fontStyle: 'normal' }}>{sel.obs}</p>}
              </PerfilCartao>

              {emAberto > 0 && canSend ? (
                <div data-tour="atendimento-clientes-cobranca">
                  <PerfilCartao titulo="Cobrança em aberto">
                    <span className="dash-pf-orisa">{formatMoneyBRL(emAberto)}</span>
                    <div className="dash-clientes__acoes-grid">
                      <button
                        type="button"
                        className="dash-btn-secondary"
                        onClick={() => openExternal(buildWaMeLink(sel.whatsapp, msgCobranca(sel, emAberto)))}
                      >
                        Cobrar no WhatsApp
                      </button>
                      <button
                        type="button"
                        className="dash-btn-secondary"
                        onClick={() =>
                          void (async () => {
                            if (!sel.email) {
                              setToast({ msg: 'Cliente sem e-mail cadastrado.', variant: 'error' });
                              return;
                            }
                            try {
                              await enviarEmail({
                                to: sel.email,
                                subject: `Atendimento — ${ileNome || 'Casa'}`,
                                title: 'Lembrete de atendimento',
                                text: msgCobranca(sel, emAberto),
                              });
                              setToast({ msg: 'E-mail enviado pelo No-reply.', variant: 'success' });
                            } catch (e) {
                              setToast({
                                msg: e instanceof Error ? e.message : 'Não foi possível enviar o e-mail.',
                                variant: 'error',
                              });
                            }
                          })()
                        }
                      >
                        Cobrar por e-mail
                      </button>
                    </div>
                  </PerfilCartao>
                </div>
              ) : null}

              <PerfilCartao titulo="Últimas visitas" acao={{ rotulo: 'Ver todas', onClick: () => setAbaCliente('atendimentos') }}>
                {visitas.length ? (
                  <ul className="dash-pf-lista">
                    {[...visitas]
                      .sort((a, b) => String(b.data).localeCompare(String(a.data)))
                      .slice(0, 3)
                      .map((v) => (
                        <li key={v.id}>
                          <strong>{formatDateBR(v.data)}</strong>
                          <span>
                            {v.resumo?.trim() || 'Visita'}
                            {v.valor != null ? ` · ${formatMoneyBRL(Number(v.valor))}` : ''}
                            {v.pago ? '' : ' · em aberto'}
                          </span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="dash-pf-vazio">Nenhuma visita registrada ainda.</p>
                )}
              </PerfilCartao>
            </div>
          )}

          {!sel.deleted_at && abaCliente === 'atendimentos' && (
            <section className="dash-pf-card" data-tour="atendimento-clientes-visitas">
              {visitas.length > 0 ? (
                <>
                  <div className="dash-toolbar dash-clientes__visita-filters">
                    <input
                      className="dash-clientes__busca"
                      placeholder="Buscar por data ou descrição…"
                      value={visitaBusca}
                      onChange={(e) => setVisitaBusca(e.target.value)}
                      aria-label="Buscar visitas"
                    />
                    <SearchableSelect
                      options={VISITA_PAGO_FILTRO_OPTIONS}
                      value={visitaPagoFiltro}
                      onChange={(v) => setVisitaPagoFiltro(v as VisitaPagoFiltro)}
                      aria-label="Filtrar por pagamento"
                    />
                    <SearchableSelect
                      options={VISITA_ORDEM_OPTIONS}
                      value={visitaOrdem}
                      onChange={(v) => setVisitaOrdem(v as VisitaOrdem)}
                      aria-label="Ordenar visitas"
                    />
                  </div>
                  <ol className="dash-cli-visitas">
                    {visitasFiltradas.map((v) => (
                      <li key={v.id} className="dash-cli-visita">
                        <div className="dash-cli-visita__topo">
                          <strong>{formatDateBR(v.data)}</strong>
                          <span className={`dash-pf__tag dash-pf__tag--${v.pago ? 'ok' : 'aviso'}`}>{v.pago ? 'Pago' : 'Em aberto'}</span>
                        </div>
                        <p>
                          {v.resumo?.trim() || 'Visita'}
                          {v.valor != null ? <b> · {formatMoneyBRL(Number(v.valor))}</b> : null}
                        </p>
                        <div className="dash-cli-visita__acoes">
                          {!v.pago && (
                            <button type="button" className="is-main" onClick={() => void marcarVisitaPaga(v)}>
                              Marcar pago
                            </button>
                          )}
                          <button type="button" onClick={() => emitirRecibo(v, sel)}>
                            Recibo
                          </button>
                          <button type="button" onClick={() => abrirEditarVisita(v)}>
                            Editar
                          </button>
                          <button type="button" className="is-danger" onClick={() => setDeleteVisita(v)}>
                            Excluir
                          </button>
                        </div>
                      </li>
                    ))}
                    {!visitasFiltradas.length && <li className="dash-pf-vazio">Nenhuma visita com estes filtros.</li>}
                  </ol>
                </>
              ) : (
                <p className="dash-pf-vazio">Nenhuma visita registrada ainda. Use “Atender agora” ou “Agendar visita”.</p>
              )}
            </section>
          )}

          {!sel.deleted_at && abaCliente === 'vendas' && canOrcamento && (
            <div data-tour="atendimento-clientes-orcamentos">
              <PerfilCartao titulo="Vendas" acao={{ rotulo: '+ Nova venda', onClick: () => setOrcamentoOpen(true) }}>
                {orcamentosCliente.length === 0 ? (
                  <p className="dash-pf-vazio">
                    Nenhuma venda ainda. O cliente desta ficha já fica vinculado
                    {sel.pessoa_id ? ' e, por ser filho de santo, a venda gera cobrança ao guardar' : ''}.
                  </p>
                ) : (
                  <ul className="dash-pf-lista">
                    {orcamentosCliente.map((o) => (
                      <li key={o.id}>
                        <strong>{o.titulo || 'Venda'}</strong>
                        <span>
                          {o.status === 'enviado' ? 'Enviado' : o.status === 'rascunho' ? 'Rascunho' : o.status} · {formatMoneyBRL(Number(o.total))}{' '}
                          <button
                            type="button"
                            className="dash-cli-link-danger"
                            onClick={() =>
                              void (async () => {
                                const ok = await askConfirm({
                                  title: 'Confirmar exclusão',
                                  message: (
                                    <>
                                      Excluir a venda <strong>{o.titulo || 'sem título'}</strong>?
                                      {sel.pessoa_id ? ' Cobranças em aberto desta venda também serão removidas.' : ''}
                                    </>
                                  ),
                                  confirmLabel: 'Excluir',
                                });
                                if (!ok) return;
                                const vendaId = o.id;
                                setOrcamentosCliente((prev) => prev.filter((x) => x.id !== vendaId));
                                void softDeleteOrcamento(vendaId)
                                  .then(() => setToast({ msg: 'Venda excluída.', variant: 'success' }))
                                  .catch((e) => {
                                    setToast({ msg: e instanceof Error ? e.message : 'Erro ao excluir.', variant: 'error' });
                                    void reloadOrcamentosCliente(sel.id);
                                  });
                              })()
                            }
                          >
                            Excluir
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </PerfilCartao>
            </div>
          )}
        </div>

        {sheet === 'cliente' && renderClienteSheet()}
        {sheet === 'visita' && renderVisitaSheet()}
        <OrcamentoModal
          open={orcamentoOpen}
          onClose={() => setOrcamentoOpen(false)}
          initialClienteId={sel.id}
          clienteNome={sel.nome}
          clientePessoaId={sel.pessoa_id}
          lockCliente
          canSend={canSendOrcamento}
          onSaved={() => void reloadOrcamentosCliente(sel.id)}
          onToast={(msg, variant) => setToast({ msg, variant })}
        />

        {deleteVisita && (
          <div
            className="dash-modal-overlay"
            role="presentation"
            onClick={onModalOverlayClick(() => !deletingVisita && setDeleteVisita(null))}
          >
            <div
              className="dash-modal dash-modal--narrow"
              role="dialog"
              aria-modal="true"
              aria-labelledby="visita-delete-title"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="dash-modal__head">
                <h2 id="visita-delete-title">Confirmar exclusão</h2>
                <button
                  type="button"
                  className="dash-modal__close"
                  aria-label="Fechar"
                  disabled={deletingVisita}
                  onClick={() => setDeleteVisita(null)}
                >
                  ×
                </button>
              </div>
              <p>
                Excluir a visita de <strong>{formatDateBR(deleteVisita.data)}</strong>
                {deleteVisita.resumo?.trim() ? (
                  <>
                    {' '}
                    (<em>{deleteVisita.resumo.trim()}</em>)
                  </>
                ) : null}
                {deleteVisita.valor != null ? <> — {formatMoneyBRL(Number(deleteVisita.valor))}</> : null}?
              </p>
              <div className="dash-form-actions dash-form-actions--modal-end">
                <button
                  type="button"
                  className="dash-btn-secondary"
                  disabled={deletingVisita}
                  onClick={() => setDeleteVisita(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="dash-btn-danger"
                  disabled={deletingVisita}
                  onClick={() => void confirmarExcluirVisita()}
                >
                  {deletingVisita ? 'Excluindo…' : 'Excluir'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderClienteSheet() {
    return (
      <div
        className="dash-modal-overlay dash-modal-overlay--event-sheet"
        onClick={onModalOverlayClick(() => setSheet(null))}
      >
        <div className="dash-modal dash-event-sheet">
          <form className="dash-event-sheet__form" onSubmit={salvarCliente}>
            <header className="dash-event-sheet__bar">
              <button type="button" className="dash-event-sheet__bar-btn" onClick={() => setSheet(null)}>
                Cancelar
              </button>
              <h2 className="dash-event-sheet__bar-title">{sel?.id ? 'Editar' : 'Novo'} cliente</h2>
              <button type="submit" className="dash-event-sheet__bar-btn dash-event-sheet__bar-btn--primary">
                Salvar
              </button>
            </header>
            <div className="dash-event-sheet__body">
              <input
                className="dash-event-sheet__title-input"
                required
                placeholder="Nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
              <div className="dash-event-sheet__row">
                <label className="dash-event-sheet__field">
                  <span>Nascimento</span>
                  <CampoData
                    value={form.data_nascimento}
                    onChange={(e) => setForm({ ...form, data_nascimento: e.target.value })}
                  />
                </label>
                <label className="dash-event-sheet__field">
                  <span>WhatsApp</span>
                  <input
                    value={formatarTelefoneMascara(form.whatsapp)}
                    onChange={(e) => setForm({ ...form, whatsapp: somenteDigitosTelefone(e.target.value) })}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(00)0.0000-0000"
                  />
                </label>
              </div>
              <label className="dash-event-sheet__field">
                <span>E-mail</span>
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </label>
              <label className="dash-event-sheet__field">
                <span>Membro do terreiro</span>
                <SearchableSelect
                  options={membroOptions}
                  value={form.pessoa_id}
                  onChange={(v) => setForm({ ...form, pessoa_id: v })}
                  placeholder="— Não vinculado —"
                  searchPlaceholder="Buscar membro…"
                  allowClear
                  aria-label="Vincular a membro do terreiro"
                />
                <span className="dash-field-hint">Se for filho de santo, vincule ao cadastro de Membros</span>
              </label>
              <label className="dash-event-sheet__field">
                <span>Observações</span>
                <textarea
                  className="dash-event-sheet__textarea"
                  value={form.obs}
                  onChange={(e) => setForm({ ...form, obs: e.target.value })}
                />
              </label>
            </div>
          </form>
        </div>
      </div>
    );
  }

  function renderVisitaSheet() {
    if (!sel) return null;
    return (
      <div
        className="dash-modal-overlay dash-modal-overlay--event-sheet"
        onClick={onModalOverlayClick(() => {
          setSheet(null);
          setEditVisitaId(null);
        })}
      >
        <div className="dash-modal dash-event-sheet">
          <form className="dash-event-sheet__form" onSubmit={salvarVisita}>
            <header className="dash-event-sheet__bar">
              <button type="button" className="dash-event-sheet__bar-btn" onClick={() => { setSheet(null); setEditVisitaId(null); }}>
                Cancelar
              </button>
              <h2 className="dash-event-sheet__bar-title">{editVisitaId ? 'Editar visita' : 'Agendar visita'}</h2>
              <button type="submit" className="dash-event-sheet__bar-btn dash-event-sheet__bar-btn--primary">
                Salvar
              </button>
            </header>
            <div className="dash-event-sheet__body">
              <div className="dash-event-sheet__row">
                <label className="dash-event-sheet__field">
                  <span>Data</span>
                  <CampoData
                    required
                    value={visitaForm.data}
                    onChange={(e) => setVisitaForm({ ...visitaForm, data: e.target.value })}
                  />
                </label>
                <label className="dash-event-sheet__field">
                  <span>Hora</span>
                  <input
                    type="time"
                    required
                    value={visitaForm.hora}
                    onChange={(e) => setVisitaForm({ ...visitaForm, hora: e.target.value })}
                    disabled={Boolean(editVisitaId)}
                  />
                </label>
              </div>
              <label className="dash-event-sheet__field">
                <span>O que foi feito / assunto</span>
                <textarea
                  className="dash-event-sheet__textarea"
                  value={visitaForm.resumo}
                  onChange={(e) => setVisitaForm({ ...visitaForm, resumo: e.target.value })}
                />
              </label>
              <label className="dash-event-sheet__field">
                <span>Valor</span>
                <input
                  inputMode="decimal"
                  value={visitaForm.valor}
                  onChange={(e) => setVisitaForm({ ...visitaForm, valor: sanitizeValorInput(e.target.value) })}
                  placeholder="R$ 0,00"
                />
              </label>
              <label className="dash-field dash-field--inline">
                <input
                  type="checkbox"
                  checked={visitaForm.pago}
                  onChange={(e) => setVisitaForm({ ...visitaForm, pago: e.target.checked })}
                />
                <span>Já pago</span>
              </label>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="dash-clientes" data-tour="atendimento-clientes">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} onDismiss={() => setToast(null)} />
      {confirmModal}
      <header className="dash-page-head" data-tour="atendimento-clientes-header">
        <div className="dash-page-head__titles">
          <h1>Clientes</h1>
          <p className="dash-muted">Atendimento e histórico de visitas.</p>
        </div>
        <div className="dash-page-head__actions dash-clientes__toolbar">
          {canCreate && (
            <button
              type="button"
              className="dash-add-button"
              onClick={() => {
                setSel(null);
                setForm({ nome: '', data_nascimento: '', whatsapp: '', email: '', obs: '', pessoa_id: '' });
                setSheet('cliente');
              }}
            >
              + Cliente
            </button>
          )}
        </div>
      </header>

      <div className="dash-toolbar dash-clientes__filters" data-tour="atendimento-clientes-filtros">
        <input
          className="dash-clientes__busca"
          placeholder="Buscar nome, WhatsApp, e-mail"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <label className="dash-toggle-paid dash-toggle-paid--compact">
          <input type="checkbox" checked={soEmAberto} onChange={(e) => setSoEmAberto(e.target.checked)} />
          <span>Só em aberto</span>
        </label>
        {canRestore && (
          <label className="dash-toggle-paid dash-toggle-paid--compact">
            <input type="checkbox" checked={verExcluidos} onChange={(e) => setVerExcluidos(e.target.checked)} />
            <span>Ver inativados</span>
          </label>
        )}
      </div>

      <div className="dash-table-scroll" data-tour="atendimento-clientes-lista">
        <table className="dash-table dash-clientes__table">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">WhatsApp</th>
              <th scope="col">E-mail</th>
              <th scope="col">Em aberto</th>
              <th scope="col" className="dash-th-static">
                Ações
              </th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((c) => {
              const aberto = abertos[c.id] || 0;
              return (
                <tr
                  key={c.id}
                  className="dash-row-clickable"
                  onClick={() => void openCliente(c)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openCliente(c);
                    }
                  }}
                  tabIndex={0}
                >
                  <td>
                    <span className="dash-clientes__nome-cell">
                      <strong>{c.nome}</strong>
                      {isFilhoDeSanto(c) && <FilhoDeSantoTag />}
                      {c.deleted_at && <em className="dash-muted"> · inativado</em>}
                    </span>
                  </td>
                  <td>{c.whatsapp ? formatarTelefoneMascara(c.whatsapp) : '—'}</td>
                  <td>{c.email || '—'}</td>
                  <td className={aberto > 0 ? 'dash-clientes__warn' : undefined}>
                    {aberto > 0 ? formatMoneyBRL(aberto) : '—'}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div className="dash-clientes__row-actions">
                      {!c.deleted_at && onAbrirAtendimento && canUpdate && (
                        <button
                          type="button"
                          className="dash-btn-min"
                          onClick={() => onAbrirAtendimento(c.id)}
                        >
                          Atender
                        </button>
                      )}
                      {c.deleted_at && canRestore && (
                        <button
                          type="button"
                          className="dash-btn-min"
                          onClick={() => void restoreCliente(c.id).then(reload)}
                        >
                          Restaurar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filtrados.length && (
              <tr>
                <td colSpan={5} className="dash-muted">
                  Nenhum cliente encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {sheet === 'cliente' && renderClienteSheet()}
    </div>
  );
}
