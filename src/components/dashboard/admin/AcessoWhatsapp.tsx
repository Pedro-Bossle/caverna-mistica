import { useCallback, useEffect, useState } from 'react';
import {
  fetchAtendentes,
  salvarWhatsappAtendente,
  vincularAtendente,
  type Atendente,
} from '../../../services/portal';
import { formatarTelefoneMascara, somenteDigitosTelefone } from '../../../utils/telefone';

type Props = {
  userId: string;
  nome: string;
  onToast: (t: { msg: string; variant: 'success' | 'error' }) => void;
};

/**
 * WhatsApp do acesso para o agendamento: grava no zelador vinculado a este acesso
 * (o mesmo número do botão "Avisar no WhatsApp" do /agendar e do portal).
 */
export function AcessoWhatsapp({ userId, nome, onToast }: Props) {
  const [atendentes, setAtendentes] = useState<Atendente[] | null>(null);
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [vinculoEscolhido, setVinculoEscolhido] = useState('');

  const carregar = useCallback(async () => {
    try {
      const a = await fetchAtendentes(true);
      setAtendentes(a);
      const meu = a.find((x) => x.user_id === userId);
      setValor(somenteDigitosTelefone(meu?.whatsapp ?? ''));
    } catch {
      setAtendentes([]);
    }
  }, [userId]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!atendentes) return <p className="dash-muted">Carregando…</p>;
  const meu = atendentes.find((x) => x.user_id === userId) ?? null;
  const livres = atendentes.filter((x) => !x.user_id);
  const original = somenteDigitosTelefone(meu?.whatsapp ?? '');

  const salvar = async () => {
    if (!meu) return;
    if (valor && (valor.length < 10 || valor.length > 11)) {
      onToast({ msg: 'WhatsApp com DDD, ex.: (54) 99999-9999.', variant: 'error' });
      return;
    }
    setSalvando(true);
    try {
      await salvarWhatsappAtendente(meu.id, valor);
      onToast({ msg: valor ? 'WhatsApp salvo.' : 'WhatsApp removido.', variant: 'success' });
      await carregar();
    } catch (e) {
      onToast({ msg: e instanceof Error ? e.message : 'Erro ao salvar.', variant: 'error' });
    } finally {
      setSalvando(false);
    }
  };

  const vincular = async () => {
    if (!vinculoEscolhido) return;
    setSalvando(true);
    try {
      await vincularAtendente(vinculoEscolhido, userId);
      onToast({ msg: 'Acesso vinculado ao zelador.', variant: 'success' });
      setVinculoEscolhido('');
      await carregar();
    } catch (e) {
      onToast({ msg: e instanceof Error ? e.message : 'Erro ao vincular.', variant: 'error' });
    } finally {
      setSalvando(false);
    }
  };

  if (!meu) {
    return (
      <>
        <p className="dash-muted dash-acessos__block-hint">
          {nome} não está ligado(a) a nenhum zelador do agendamento. Ligue para cadastrar o WhatsApp que recebe os avisos.
        </p>
        {livres.length > 0 ? (
          <div className="dash-acessos__whats">
            <select value={vinculoEscolhido} onChange={(e) => setVinculoEscolhido(e.target.value)} aria-label="Zelador">
              <option value="">Escolha o zelador…</option>
              {livres.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
            <button type="button" className="dash-btn-primary" disabled={!vinculoEscolhido || salvando} onClick={() => void vincular()}>
              Ligar
            </button>
          </div>
        ) : (
          <p className="dash-muted">Todos os zeladores já estão ligados a outros acessos (Portal do membro → Agendamento).</p>
        )}
      </>
    );
  }

  return (
    <>
      <p className="dash-muted dash-acessos__block-hint">
        Zelador(a) no agendamento: <strong>{meu.nome}</strong>. Quem agendar com {meu.nome.split(' ')[0]} pelo site ou pelo
        portal é levado a avisar neste número.
      </p>
      <div className="dash-acessos__whats">
        <input
          inputMode="tel"
          placeholder="(54) 99999-9999"
          aria-label="WhatsApp"
          value={formatarTelefoneMascara(valor)}
          onChange={(e) => setValor(somenteDigitosTelefone(e.target.value).slice(0, 11))}
        />
        <button type="button" className="dash-btn-primary" disabled={salvando || valor === original} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : 'Salvar WhatsApp'}
        </button>
      </div>
    </>
  );
}
