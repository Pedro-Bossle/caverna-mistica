import { formatarCpf } from '../../../utils/cpf';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { useMemberForm } from '../../../hooks/useMemberForm';
import type { CobrancaComMembro } from '../../../services/cobrancas';
import { isCobrancaPendente, valorSaldoCobranca } from '../../../services/cobrancas';
import type { PessoaListaItem } from '../../../services/membros';
import type { HistoricoOrumaleItem } from '../../../services/orumaleHistorico';
import {
  fetchMensalidadesAno,
  fetchValorMensalidadePadrao,
  mensalidadeEstaAtrasada,
  montarGradeMembro,
  setMensalidadeStatus,
  MESES_LABEL,
  type CelulaMensalidade,
} from '../../../services/mensalidades';
import { formatDateBR } from '../../../utils/formatDate';
import { formatarTelefoneMascara } from '../../../utils/telefone';
import { buildWaMeLink, openExternal } from '../../../utils/whatsappLink';
import { formatMoneyBRL } from '../../../utils/money';
import { hojeLocalIso } from '../../../utils/dataLocal';
import { FORMAS_PAGAMENTO, FORMA_PAGAMENTO_PADRAO, type FormaPagamento } from '../../../lib/formasPagamento';
import { writeAuditLog } from '../../../services/auditLog';
import { CobrancasReadOnlySummary } from './CobrancasReadOnlySummary';
import {
  IconeEditar,
  IconePdf,
  IconeWhatsApp,
  PerfilAbas,
  PerfilCabecalho,
  PerfilCartao,
  PerfilDados,
  PerfilFolhaEdicao,
  PerfilLinhaTempo,
  type LinhaTempoItem,
  type PerfilTag,
} from '../perfil/Perfil';
import { CampoData } from '../../CampoData/CampoData';

export type SecaoMembro = 'pessoais' | 'orisas' | 'orumale' | 'exus' | 'umbanda';

type Aba = 'resumo' | 'espiritual' | 'financeiro' | 'historico';

const TITULO_SECAO: Record<SecaoMembro, string> = {
  pessoais: 'Dados pessoais',
  orisas: 'Orisás',
  orumale: 'Orumalé',
  exus: 'Exus',
  umbanda: 'Umbanda',
};

type Props = {
  form: ReturnType<typeof useMemberForm>;
  membro?: PessoaListaItem;
  qualidadeNomeById: Record<string, string>;
  sobrenomeNomeById: Record<string, string>;
  historicoOrumaleById: Record<string, HistoricoOrumaleItem[]>;
  cobrancas: CobrancaComMembro[];
  pdfLoading: boolean;
  secaoAberta: SecaoMembro | null;
  onAbrirSecao: (s: SecaoMembro | null) => void;
  renderSecao: (s: SecaoMembro) => ReactNode;
  onVoltar: () => void;
  onPdf: () => void;
  onInativar?: () => void;
  onRestaurar?: () => void;
  onEditarCobranca: (c: CobrancaComMembro) => void;
  onExcluirCobranca: (c: CobrancaComMembro) => void;
  /** Pode registrar pagamento de mensalidade (mesma permissão da tela Mensalidades). */
  canPagarMensalidade?: boolean;
  /** Pode baixar sem lançar no caixa. */
  canSemCaixa?: boolean;
  onToast?: (msg: string, variant: 'success' | 'error') => void;
};

function idade(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const hoje = new Date();
  let anos = hoje.getFullYear() - Number(m[1]);
  if (hoje.getMonth() + 1 < Number(m[2]) || (hoje.getMonth() + 1 === Number(m[2]) && hoje.getDate() < Number(m[3]))) anos -= 1;
  return anos;
}

function tempoDeCasa(iso: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const hoje = new Date();
  let meses = (hoje.getFullYear() - Number(m[1])) * 12 + (hoje.getMonth() + 1 - Number(m[2]));
  if (hoje.getDate() < Number(m[3])) meses -= 1;
  if (meses < 0) return null;
  if (meses < 12) return meses <= 1 ? 'Chegou há pouco' : `${meses} meses de casa`;
  const anos = Math.floor(meses / 12);
  return `${anos} ${anos === 1 ? 'ano' : 'anos'} de casa`;
}

export function MembroPerfil({
  form,
  membro,
  qualidadeNomeById,
  sobrenomeNomeById,
  historicoOrumaleById,
  cobrancas,
  pdfLoading,
  secaoAberta,
  onAbrirSecao,
  renderSecao,
  onVoltar,
  onPdf,
  onInativar,
  onRestaurar,
  onEditarCobranca,
  onExcluirCobranca,
  canPagarMensalidade = false,
  canSemCaixa = false,
  onToast,
}: Props) {
  const [aba, setAba] = useState<Aba>('resumo');
  const ano = new Date().getFullYear();
  const [grade, setGrade] = useState<CelulaMensalidade[] | null>(null);
  const [gradeNonce, setGradeNonce] = useState(0);
  const [mesesSel, setMesesSel] = useState<Set<number>>(() => new Set());
  const [pagamentoAberto, setPagamentoAberto] = useState(false);
  const [pagData, setPagData] = useState(() => hojeLocalIso());
  const [pagForma, setPagForma] = useState<FormaPagamento>(FORMA_PAGAMENTO_PADRAO);
  const [pagSemCaixa, setPagSemCaixa] = useState(false);
  const [pagSalvando, setPagSalvando] = useState(false);

  const orixaNome = useMemo(() => new Map(form.orixas.map((o) => [String(o.id), o.nome])), [form.orixas]);
  const nomeOrisa = (orixaId: string, qualidadeId: string) =>
    [orixaNome.get(String(orixaId)), qualidadeNomeById[String(qualidadeId)]].filter(Boolean).join(' ');

  const pessoaId = membro?.id;
  useEffect(() => {
    if (!pessoaId) return;
    let cancel = false;
    void Promise.all([fetchMensalidadesAno(ano), fetchValorMensalidadePadrao()])
      .then(([rows, valor]) => {
        if (cancel) return;
        setGrade(
          montarGradeMembro(
            {
              id: String(pessoaId),
              nome: membro?.nome ?? '',
              contato: membro?.contato ?? null,
              email: membro?.email ?? null,
              deleted_at: membro?.deleted_at ?? null,
              data_entrada: form.dataEntrada || membro?.data_entrada || null,
            },
            ano,
            rows,
            valor,
          ),
        );
      })
      .catch(() => !cancel && setGrade([]));
    return () => {
      cancel = true;
    };
  }, [gradeNonce, pessoaId, ano, form.dataEntrada, membro?.nome, membro?.contato, membro?.email, membro?.deleted_at, membro?.data_entrada]);

  const mensAbertas = useMemo(() => (grade ?? []).filter((c) => c.status === 'aberto' && !c.bloqueado), [grade]);
  const mensAtrasadas = useMemo(() => mensAbertas.filter((c) => mensalidadeEstaAtrasada(ano, c.mes)), [mensAbertas, ano]);
  const cobrancasAbertas = useMemo(() => cobrancas.filter((c) => isCobrancaPendente(c)), [cobrancas]);
  const totalCobrancas = cobrancasAbertas.reduce((a, c) => a + valorSaldoCobranca(c), 0);

  const cabeca = form.cadastro.orixa_cabeca_id ? nomeOrisa(form.cadastro.orixa_cabeca_id, form.cadastro.qualidade_cabeca_id) : '';
  const casa = form.dataEntrada ? tempoDeCasa(form.dataEntrada) : null;
  const inativo = Boolean(membro?.deleted_at);

  const tags: PerfilTag[] = [];
  tags.push(inativo ? { texto: 'Inativo', tom: 'neutro' } : { texto: 'Ativo', tom: 'ok' });
  if (grade) {
    if (mensAtrasadas.length) tags.push({ texto: `${mensAtrasadas.length} ${mensAtrasadas.length === 1 ? 'mensalidade atrasada' : 'mensalidades atrasadas'}`, tom: 'erro' });
    else if (mensAbertas.length) tags.push({ texto: `${mensAbertas.length} ${mensAbertas.length === 1 ? 'mensalidade em aberto' : 'mensalidades em aberto'}`, tom: 'aviso' });
    else if (!inativo) tags.push({ texto: 'Mensalidades em dia', tom: 'ok' });
  }
  if (cobrancasAbertas.length) tags.push({ texto: `Cobranças: ${formatMoneyBRL(totalCobrancas)}`, tom: 'aviso' });
  if (form.dataNascimento) {
    const hoje = hojeLocalIso();
    if (form.dataNascimento.slice(5, 10) === hoje.slice(5, 10)) tags.push({ texto: 'Aniversário hoje', tom: 'ouro' });
    else if (form.dataNascimento.slice(5, 7) === hoje.slice(5, 7)) tags.push({ texto: `Aniversário ${formatDateBR(form.dataNascimento).slice(0, 5)}`, tom: 'ouro' });
  }

  const wa = buildWaMeLink(form.contato, `Olá, ${form.nome.split(/\s+/)[0] || ''}!`);

  /* ---------- Espiritual ---------- */
  const posicoes = [
    { k: 'cabeca', titulo: 'Orisá de cabeça' },
    { k: 'corpo', titulo: 'Orisá de corpo' },
    { k: 'passagem', titulo: 'Orisá de passagem' },
    { k: 'saida', titulo: 'Orisá de saída' },
  ] as const;

  const cad = form.cadastro as unknown as Record<string, string>;

  /* ---------- Histórico ---------- */
  const linhaTempo = useMemo((): LinhaTempoItem[] => {
    const itens: Array<LinhaTempoItem & { iso: string }> = [];
    if (form.dataEntrada) itens.push({ id: 'entrada', iso: form.dataEntrada, data: formatDateBR(form.dataEntrada), titulo: 'Entrou na casa', tom: 'ouro' });
    if (form.cadastro.data_feitura_bori)
      itens.push({ id: 'bori', iso: form.cadastro.data_feitura_bori, data: formatDateBR(form.cadastro.data_feitura_bori), titulo: 'Bori', tom: 'marca' });
    form.orumale.forEach((r) => {
      const nome = nomeOrisa(r.orixa_id, r.qualidade_id) || 'Orisá';
      if (r.data_feitura) itens.push({ id: `or-${r.key}`, iso: r.data_feitura, data: formatDateBR(r.data_feitura), titulo: `Feitura de ${nome}`, tom: 'marca' });
      (historicoOrumaleById[String(r.id ?? '')] ?? []).forEach((h) =>
        itens.push({ id: `oh-${h.id}`, iso: h.data, data: formatDateBR(h.data), titulo: h.descricao || `Obrigação de ${nome}`, detalhe: nome, tom: 'marca' }),
      );
    });
    form.exus.forEach((r) => {
      if (r.data_feitura) itens.push({ id: `ex-${r.key}`, iso: r.data_feitura, data: formatDateBR(r.data_feitura), titulo: `Exu: ${r.exu_nome || 'sem nome'}`, tom: 'azul' });
    });
    form.umbanda.forEach((r) => {
      if (r.data_feitura) itens.push({ id: `um-${r.key}`, iso: r.data_feitura, data: formatDateBR(r.data_feitura), titulo: `Umbanda: ${r.umbanda_nome || 'sem nome'}`, tom: 'ok' });
    });
    cobrancas.forEach((c) => {
      const iso = String(c.vencimento ?? c.created_at ?? '').slice(0, 10);
      if (!iso) return;
      itens.push({
        id: `cb-${c.id}`,
        iso,
        data: formatDateBR(iso),
        titulo: c.descricao || 'Cobrança',
        detalhe: isCobrancaPendente(c) ? `em aberto: ${formatMoneyBRL(valorSaldoCobranca(c))}` : 'quitada',
        tom: isCobrancaPendente(c) ? 'aviso' : 'ok',
      });
    });
    return itens.sort((a, b) => b.iso.localeCompare(a.iso));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nomeOrisa deriva de orixaNome/qualidadeNomeById
  }, [form.dataEntrada, form.cadastro, form.orumale, form.exus, form.umbanda, cobrancas, historicoOrumaleById, orixaNome, qualidadeNomeById]);

  const statusMes = (c: CelulaMensalidade) => {
    if (c.bloqueado) return { cls: 'vazio', txt: '—' };
    if (c.status === 'aberto') return mensalidadeEstaAtrasada(ano, c.mes) ? { cls: 'atrasado', txt: 'Atrasado' } : { cls: 'aberto', txt: 'Em aberto' };
    if (c.status === 'pago') return { cls: 'pago', txt: 'Pago' };
    if (c.status === 'isento') return { cls: 'isento', txt: 'Isento' };
    if (c.status === 'desligado') return { cls: 'desligado', txt: 'Desligado' };
    return { cls: 'vazio', txt: 'A vencer' };
  };

  return (
    <div className="dash-perfil">
      <PerfilCabecalho
        tipo="Membro"
        nome={form.nome}
        linha={[cabeca, casa].filter(Boolean).join(' · ') || 'Sem orisá de cabeça cadastrado'}
        tags={tags}
        onVoltar={onVoltar}
        acoes={[
          ...(wa ? [{ rotulo: 'WhatsApp', icone: IconeWhatsApp, onClick: () => openExternal(wa) }] : []),
          { rotulo: 'Editar dados', icone: IconeEditar, onClick: () => onAbrirSecao('pessoais') },
          { rotulo: pdfLoading ? 'Gerando…' : 'Ficha em PDF', icone: IconePdf, onClick: onPdf, disabled: pdfLoading },
        ]}
        menu={
          inativo
            ? onRestaurar && (
                <button type="button" onClick={onRestaurar}>
                  Reativar
                </button>
              )
            : onInativar && (
                <button type="button" className="is-danger" onClick={onInativar}>
                  Inativar
                </button>
              )
        }
      />

      <PerfilAbas<Aba>
        abas={[
          { id: 'resumo', rotulo: 'Resumo' },
          { id: 'espiritual', rotulo: 'Espiritual' },
          { id: 'financeiro', rotulo: 'Financeiro' },
          { id: 'historico', rotulo: 'Histórico' },
        ]}
        ativa={aba}
        onChange={setAba}
      />

      {aba === 'resumo' && (
        <div className="dash-pf-resumo">
          <PerfilCartao titulo="Dados pessoais" acao={{ rotulo: 'Editar', onClick: () => onAbrirSecao('pessoais') }}>
            <PerfilDados
              itens={[
                { rotulo: 'Telefone', valor: form.contato ? formatarTelefoneMascara(form.contato) : '—' },
                { rotulo: 'CPF', valor: form.cpf ? formatarCpf(form.cpf) : '—' },
                { rotulo: 'E-mail', valor: form.email || '—' },
                {
                  rotulo: 'Nascimento',
                  valor: form.dataNascimento ? `${formatDateBR(form.dataNascimento)}${idade(form.dataNascimento) != null ? ` · ${idade(form.dataNascimento)} anos` : ''}` : '—',
                },
                { rotulo: 'Signo', valor: form.signo || '—' },
                { rotulo: 'Entrada na casa', valor: form.dataEntrada ? `${formatDateBR(form.dataEntrada)}${casa ? ` · ${casa}` : ''}` : '—' },
              ]}
            />
            {form.obs && <p className="dash-pf-reza" style={{ fontStyle: 'normal' }}>{form.obs}</p>}
          </PerfilCartao>
          {form.cadastro.orixa_cabeca_id ? (
            <PerfilCartao titulo="Orisá de cabeça" acao={{ rotulo: 'Ver espiritual', onClick: () => setAba('espiritual') }}>
              <span className="dash-pf-orisa">{cabeca}</span>
              <span className="dash-pf-sub">
                {[
                  form.cadastro.digina_cabeca && `Digina: ${form.cadastro.digina_cabeca}`,
                  form.cadastro.data_feitura_bori && `Bori em ${formatDateBR(form.cadastro.data_feitura_bori)}`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Sem digina registrada'}
              </span>
            </PerfilCartao>
          ) : (
            <PerfilCartao titulo="" vazio={{ rotulo: 'Cadastrar orisá de cabeça', onClick: () => onAbrirSecao('orisas') }} />
          )}
          <PerfilCartao titulo={`Mensalidades ${ano}`} acao={{ rotulo: 'Ver financeiro', onClick: () => setAba('financeiro') }}>
            {grade == null ? (
              <p className="dash-pf-vazio">Carregando…</p>
            ) : (
              <span className="dash-pf-sub">
                {mensAbertas.length
                  ? `${mensAbertas.length} em aberto (${formatMoneyBRL(mensAbertas.reduce((a, c) => a + c.valor, 0))})${mensAtrasadas.length ? `, ${mensAtrasadas.length} atrasada(s)` : ''}.`
                  : 'Tudo em dia neste ano.'}
              </span>
            )}
          </PerfilCartao>
        </div>
      )}

      {aba === 'espiritual' && (
        <div className="dash-pf-col">
          <PerfilCartao titulo="Orisás" acao={{ rotulo: 'Editar', onClick: () => onAbrirSecao('orisas') }}>
            <ul className="dash-pf-orisas">
              {posicoes.map((p) => {
                const oid = cad[`orixa_${p.k}_id`];
                const rotulo = p.titulo.replace('Orisá de ', '');
                if (!oid) {
                  return (
                    <li key={p.k} className="is-vazio">
                      <span className="dash-pf-orisas__pos">{rotulo}</span>
                      <span className="dash-pf-orisas__nome">Não informado</span>
                      <button type="button" onClick={() => onAbrirSecao('orisas')}>
                        Adicionar
                      </button>
                    </li>
                  );
                }
                const sobrenome = sobrenomeNomeById[String(cad[`sobrenome_orisa_${p.k}_id`] ?? '')];
                const digina = cad[`digina_${p.k}`];
                const reza = cad[`orixa_${p.k}_reza`];
                const det = [
                  sobrenome && `Sobrenome: ${sobrenome}`,
                  digina && `Digina: ${digina}`,
                  p.k === 'cabeca' && form.cadastro.data_feitura_bori && `Bori em ${formatDateBR(form.cadastro.data_feitura_bori)}`,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <li key={p.k}>
                    <span className="dash-pf-orisas__pos">{rotulo}</span>
                    <span className="dash-pf-orisas__nome">
                      <strong>{nomeOrisa(oid, cad[`qualidade_${p.k}_id`])}</strong>
                      {det && <small>{det}</small>}
                      {reza && <em>{reza}</em>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </PerfilCartao>

          <div className="dash-pf-grade dash-pf-grade--3">
            <PerfilCartao
              titulo={`Orumalé${form.orumale.length ? ` · ${form.orumale.length}` : ''}`}
              acao={{ rotulo: form.orumale.length ? 'Editar' : 'Adicionar', onClick: () => onAbrirSecao('orumale') }}
            >
              {form.orumale.length ? (
                <ul className="dash-pf-lista">
                  {form.orumale.map((r) => (
                    <li key={r.key}>
                      <strong>{nomeOrisa(r.orixa_id, r.qualidade_id) || 'Orisá'}</strong>
                      <span>{[r.digina, r.data_feitura && formatDateBR(r.data_feitura)].filter(Boolean).join(' · ') || '—'}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dash-pf-vazio">Nenhum registro.</p>
              )}
            </PerfilCartao>
            <PerfilCartao
              titulo={`Exus${form.exus.length ? ` · ${form.exus.length}` : ''}`}
              acao={{ rotulo: form.exus.length ? 'Editar' : 'Adicionar', onClick: () => onAbrirSecao('exus') }}
            >
              {form.exus.length ? (
                <ul className="dash-pf-lista">
                  {form.exus.map((r) => (
                    <li key={r.key}>
                      <strong>{r.exu_nome || 'Sem nome'}</strong>
                      {r.data_feitura && <span>{formatDateBR(r.data_feitura)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dash-pf-vazio">Nenhum registro.</p>
              )}
            </PerfilCartao>
            <PerfilCartao
              titulo={`Umbanda${form.umbanda.length ? ` · ${form.umbanda.length}` : ''}`}
              acao={{ rotulo: form.umbanda.length ? 'Editar' : 'Adicionar', onClick: () => onAbrirSecao('umbanda') }}
            >
              {form.umbanda.length ? (
                <ul className="dash-pf-lista">
                  {form.umbanda.map((r) => (
                    <li key={r.key}>
                      <strong>{r.umbanda_nome || 'Sem nome'}</strong>
                      {r.data_feitura && <span>{formatDateBR(r.data_feitura)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="dash-pf-vazio">Nenhum registro.</p>
              )}
            </PerfilCartao>
          </div>
        </div>
      )}

      {aba === 'financeiro' && (
        <div className="dash-pf-grade">
          <PerfilCartao titulo={`Mensalidades ${ano}`}>
            {grade == null ? (
              <p className="dash-pf-vazio">Carregando…</p>
            ) : (
              <>
                <div className="dash-pf-meses" role="group" aria-label={`Mensalidades de ${ano}`}>
                  {grade.map((c) => {
                    const st = statusMes(c);
                    const pagavel = canPagarMensalidade && !inativo && c.status === 'aberto' && !c.bloqueado;
                    const marcado = mesesSel.has(c.mes);
                    const rotulo = `${MESES_LABEL[c.mes - 1]}: ${st.txt}`;
                    return pagavel ? (
                      <button
                        key={c.mes}
                        type="button"
                        className={`dash-pf-mes--${st.cls} is-pagavel${marcado ? ' is-sel' : ''}`}
                        aria-pressed={marcado}
                        aria-label={`${rotulo}. ${marcado ? 'Selecionado' : 'Toque para selecionar'}`}
                        onClick={() =>
                          setMesesSel((prev) => {
                            const next = new Set(prev);
                            if (next.has(c.mes)) next.delete(c.mes);
                            else next.add(c.mes);
                            return next;
                          })
                        }
                      >
                        {MESES_LABEL[c.mes - 1]}
                        <small>{marcado ? '✓ pagar' : st.txt}</small>
                      </button>
                    ) : (
                      <span key={c.mes} className={`dash-pf-mes--${st.cls}`} title={rotulo}>
                        {MESES_LABEL[c.mes - 1]}
                        <small>{st.txt}</small>
                      </span>
                    );
                  })}
                </div>
                {canPagarMensalidade && !inativo && mensAbertas.length > 0 ? (
                  <div className="dash-pf-pagar">
                    <span className="dash-pf-sub">
                      {mesesSel.size
                        ? `${mesesSel.size} ${mesesSel.size === 1 ? 'mês selecionado' : 'meses selecionados'} · ${formatMoneyBRL(
                            grade.filter((c) => mesesSel.has(c.mes)).reduce((a, c) => a + c.valor, 0),
                          )}`
                        : 'Toque nos meses em aberto para selecionar.'}
                    </span>
                    <div className="dash-pf-pagar__botoes">
                      {!mesesSel.size && (
                        <button type="button" className="dash-btn-secondary" onClick={() => setMesesSel(new Set(mensAbertas.map((c) => c.mes)))}>
                          Selecionar todos
                        </button>
                      )}
                      <button type="button" className="dash-btn-primary" disabled={!mesesSel.size} onClick={() => setPagamentoAberto(true)}>
                        Registrar pagamento
                      </button>
                    </div>
                  </div>
                ) : (
                  !canPagarMensalidade && <p className="dash-pf-sub">Seu acesso não permite registrar pagamentos.</p>
                )}
              </>
            )}
          </PerfilCartao>
          <PerfilCartao titulo="Cobranças">
            {cobrancas.length ? (
              <CobrancasReadOnlySummary cobrancas={cobrancas} onEdit={onEditarCobranca} onDelete={onExcluirCobranca} />
            ) : (
              <p className="dash-pf-vazio">Nenhuma cobrança para esta pessoa.</p>
            )}
          </PerfilCartao>
        </div>
      )}

      {aba === 'historico' && (
        <PerfilCartao titulo="Linha do tempo">
          <PerfilLinhaTempo itens={linhaTempo} vazio="Ainda não há datas registradas (entrada, bori, feituras ou cobranças)." />
        </PerfilCartao>
      )}

      {pagamentoAberto && grade && (
        <PerfilFolhaEdicao
          titulo="Registrar pagamento"
          salvando={pagSalvando}
          onCancelar={() => setPagamentoAberto(false)}
          onSalvar={() =>
            void (async () => {
              if (!pessoaId) return;
              setPagSalvando(true);
              const meses = grade.filter((c) => mesesSel.has(c.mes));
              const semCaixa = canSemCaixa && pagSemCaixa;
              try {
                for (const c of meses) {
                  // Caixa: o gatilho sync_mensalidade_to_caixa lança no fluxo (exceto sem caixa).
                  const rowId = await setMensalidadeStatus({
                    pessoa_id: String(pessoaId),
                    ano,
                    mes: c.mes,
                    status: 'pago',
                    valor: c.valor,
                    data_pagamento: pagData,
                    forma_pagamento: pagForma,
                    sem_caixa: semCaixa,
                  });
                  await writeAuditLog({
                    action: 'update',
                    entity: 'mensalidades',
                    entity_id: rowId,
                    resumo: `${form.nome} — ${MESES_LABEL[c.mes - 1]}/${ano}: pago${semCaixa ? ' (sem caixa)' : ''}`,
                  });
                }
                setPagamentoAberto(false);
                setMesesSel(new Set());
                setGradeNonce((n) => n + 1);
                onToast?.(
                  meses.length === 1 ? `Mensalidade de ${MESES_LABEL[meses[0].mes - 1]} paga.` : `${meses.length} mensalidades pagas.`,
                  'success',
                );
              } catch (e) {
                setGradeNonce((n) => n + 1);
                onToast?.(e instanceof Error ? e.message : 'Não foi possível registrar o pagamento.', 'error');
              } finally {
                setPagSalvando(false);
              }
            })()
          }
        >
          <ul className="dash-pf-lista">
            {grade
              .filter((c) => mesesSel.has(c.mes))
              .map((c) => (
                <li key={c.mes}>
                  <strong>
                    {MESES_LABEL[c.mes - 1]}/{ano}
                  </strong>
                  <span>{formatMoneyBRL(c.valor)}</span>
                </li>
              ))}
            <li>
              <strong>Total</strong>
              <span>
                <b>{formatMoneyBRL(grade.filter((c) => mesesSel.has(c.mes)).reduce((a, c) => a + c.valor, 0))}</b>
              </span>
            </li>
          </ul>
          <div className="dash-ag-form__row">
            <label className="dash-field">
              <span>Data do pagamento</span>
              <CampoData required value={pagData} onChange={(e) => setPagData(e.target.value)} />
            </label>
            <label className="dash-field">
              <span>Forma</span>
              <select value={pagForma} onChange={(e) => setPagForma(e.target.value as FormaPagamento)}>
                {FORMAS_PAGAMENTO.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {canSemCaixa && (
            <label className="dash-field--inline">
              <input type="checkbox" checked={pagSemCaixa} onChange={(e) => setPagSemCaixa(e.target.checked)} />
              <span>Não lançar no fluxo de caixa</span>
            </label>
          )}
        </PerfilFolhaEdicao>
      )}

      {secaoAberta && (
        <PerfilFolhaEdicao
          titulo={TITULO_SECAO[secaoAberta]}
          salvando={form.saving}
          erro={form.error}
          onCancelar={() => onAbrirSecao(null)}
          onSalvar={() => void form.submit()}
        >
          {renderSecao(secaoAberta)}
        </PerfilFolhaEdicao>
      )}
    </div>
  );
}
