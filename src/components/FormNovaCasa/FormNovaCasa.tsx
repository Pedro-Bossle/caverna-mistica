import { FormEvent, useState } from 'react';
import { criarCasa, LINHAS, STATUS_LABEL, type CasaCriada, type NovaCasaInput } from '../../services/associacao';
import type { StatusCasa } from '../../services/casa';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

type Props = {
  /** Na área da associação: escolhe a situação inicial. */
  associacao?: boolean;
  onCriada: (r: CasaCriada) => void;
  onCancelar?: () => void;
};

/** Ficha da casa nova: dados da casa e do dirigente (que recebe o acesso por e-mail). */
export function FormNovaCasa({ associacao = false, onCriada, onCancelar }: Props) {
  const [form, setForm] = useState<NovaCasaInput>({
    nome: '',
    linhas: [],
    cidade: '',
    uf: 'RS',
    filhos_estimado: null,
    dirigente_nome: '',
    dirigente_email: '',
    dirigente_telefone: '',
    obs: '',
    status: associacao ? 'teste' : undefined,
  });
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const set = <K extends keyof NovaCasaInput>(k: K, v: NovaCasaInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const alternarLinha = (l: string) =>
    set('linhas', form.linhas.includes(l) ? form.linhas.filter((x) => x !== l) : [...form.linhas, l]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (form.nome.trim().length < 3) return setErro('Informe o nome da casa.');
    if (form.dirigente_nome.trim().split(/\s+/).length < 2) return setErro('Informe nome e sobrenome do dirigente.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.dirigente_email.trim())) return setErro('Informe um e-mail válido.');
    const tel = form.dirigente_telefone.replace(/\D/g, '');
    if (tel.length < 10 || tel.length > 13) return setErro('Informe o WhatsApp com DDD.');
    setEnviando(true);
    try {
      const r = await criarCasa({
        ...form,
        nome: form.nome.trim(),
        cidade: form.cidade.trim(),
        dirigente_nome: form.dirigente_nome.trim(),
        dirigente_email: form.dirigente_email.trim().toLowerCase(),
        dirigente_telefone: tel,
      });
      onCriada(r);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível cadastrar a casa.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="plat-form" onSubmit={(e) => void enviar(e)}>
      <label className="plat-campo">
        Nome da casa
        <input value={form.nome} onChange={(e) => set('nome', e.target.value)} maxLength={120} required />
        <small>Vira o endereço público da casa (dá para mudar depois em Portal do membro).</small>
      </label>
      <div className="plat-campo">
        Linhas trabalhadas
        <div className="plat-checks">
          {LINHAS.map((l) => (
            <label key={l}>
              <input type="checkbox" checked={form.linhas.includes(l)} onChange={() => alternarLinha(l)} /> {l}
            </label>
          ))}
        </div>
      </div>
      <div className="plat-form__duas">
        <label className="plat-campo">
          Cidade
          <input value={form.cidade} onChange={(e) => set('cidade', e.target.value)} maxLength={80} />
        </label>
        <label className="plat-campo">
          UF
          <select value={form.uf} onChange={(e) => set('uf', e.target.value)}>
            {UFS.map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
        </label>
        <label className="plat-campo">
          Número de filhos (aprox.)
          <input
            inputMode="numeric"
            value={form.filhos_estimado ?? ''}
            onChange={(e) => {
              const n = parseInt(e.target.value.replace(/\D/g, ''), 10);
              set('filhos_estimado', Number.isFinite(n) ? n : null);
            }}
          />
        </label>
      </div>
      <div className="plat-form__duas">
        <label className="plat-campo">
          Dirigente (nome completo)
          <input value={form.dirigente_nome} onChange={(e) => set('dirigente_nome', e.target.value)} maxLength={120} required />
        </label>
        <label className="plat-campo">
          WhatsApp do dirigente
          <input
            inputMode="tel"
            value={form.dirigente_telefone}
            onChange={(e) => set('dirigente_telefone', e.target.value)}
            placeholder="DDD + número"
            required
          />
        </label>
      </div>
      <label className="plat-campo">
        E-mail do dirigente
        <input type="email" value={form.dirigente_email} onChange={(e) => set('dirigente_email', e.target.value)} required />
        <small>O acesso à área restrita (com senha provisória) vai para este e-mail.</small>
      </label>
      {associacao ? (
        <>
          <label className="plat-campo">
            Situação inicial
            <select value={form.status} onChange={(e) => set('status', e.target.value as StatusCasa)}>
              {(['teste', 'ativa', 'aguardando'] as StatusCasa[]).map((s) => (
                <option key={s} value={s}>
                  {s === 'teste' ? 'Em teste (30 dias grátis)' : STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="plat-campo">
            Observações
            <textarea rows={3} value={form.obs} onChange={(e) => set('obs', e.target.value)} />
          </label>
        </>
      ) : null}
      {erro ? <p className="plat-aviso plat-aviso--erro">{erro}</p> : null}
      <div className="plat-hero__acoes" style={{ justifyContent: 'flex-start', marginTop: 0 }}>
        <button type="submit" className="plat-btn plat-btn--bordo" disabled={enviando}>
          {enviando ? 'Enviando…' : associacao ? 'Cadastrar casa' : 'Enviar cadastro'}
        </button>
        {onCancelar ? (
          <button type="button" className="plat-btn plat-btn--sec" onClick={onCancelar}>
            Cancelar
          </button>
        ) : null}
      </div>
    </form>
  );
}
