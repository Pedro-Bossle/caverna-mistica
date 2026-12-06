import { useMemo } from 'react';
import { formatarTelefoneMascara } from '../../../utils/telefone';
import { cpfValido, formatarCpf, somenteDigitosCpf } from '../../../utils/cpf';
import { signoFromDate, SIGNOS_LISTA } from '../../../utils/signo';
import { SearchableSelect, type SearchableSelectOption } from '../SearchableSelect';
import { CampoData } from '../../CampoData/CampoData';

type Props = {
  nome: string;
  dataEntrada: string;
  dataNascimento: string;
  contato: string;
  /** Só dígitos */
  cpf?: string;
  email: string;
  signo: string;
  obs: string;
  onChange: (
    field: 'nome' | 'cpf' | 'dataEntrada' | 'dataNascimento' | 'contato' | 'email' | 'signo' | 'obs',
    value: string,
  ) => void;
};

export function PessoaisSection({
  nome,
  dataEntrada,
  dataNascimento,
  contato,
  cpf = '',
  email,
  signo,
  obs,
  onChange,
}: Props) {
  const cpfDigitos = somenteDigitosCpf(cpf);
  const cpfErro = cpfDigitos.length === 11 && !cpfValido(cpfDigitos);
  const signoNormalizado = (signo ?? '').trim();
  const signoEhDaLista = SIGNOS_LISTA.includes(signoNormalizado);

  const signoOptions = useMemo((): SearchableSelectOption[] => {
    const opts: SearchableSelectOption[] = [{ value: '', label: '—' }];
    if (!signoEhDaLista && signoNormalizado) {
      opts.push({ value: signoNormalizado, label: `${signoNormalizado} (legado)` });
    }
    SIGNOS_LISTA.forEach((s) => opts.push({ value: s, label: s }));
    return opts;
  }, [signoEhDaLista, signoNormalizado]);

  const onNascimento = (iso: string) => {
    onChange('dataNascimento', iso);
    const auto = signoFromDate(iso);
    if (auto) onChange('signo', auto);
  };

  return (
    <section className="dash-form-section">
      <h2 className="dash-form-section__title">Dados pessoais</h2>
      <label className="dash-field dash-field--full">
        <span>Nome *</span>
        <input type="text" value={nome} onChange={(e) => onChange('nome', e.target.value)} required autoComplete="name" />
      </label>
      <div className="dash-form-grid dash-pessoais-row--2">
        <label className="dash-field">
          <span>CPF</span>
          <input
            type="text"
            value={formatarCpf(cpfDigitos)}
            onChange={(e) => onChange('cpf', somenteDigitosCpf(e.target.value))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000.000.000-00"
            aria-invalid={cpfErro || undefined}
          />
          {cpfErro && <small className="dash-field__erro">CPF inválido. Confira os números.</small>}
        </label>
        <label className="dash-field">
          <span>Data de entrada (iniciação)</span>
          <CampoData value={dataEntrada} onChange={(e) => onChange('dataEntrada', e.target.value)} />
        </label>
      </div>
      <div className="dash-form-grid dash-pessoais-row--2">
        <label className="dash-field">
          <span>Data de nascimento</span>
          <CampoData value={dataNascimento} onChange={(e) => onNascimento(e.target.value)} />
        </label>
        <label className="dash-field">
          <span>Signo</span>
          <SearchableSelect
            options={signoOptions}
            value={signoNormalizado}
            onChange={(v) => onChange('signo', v)}
            searchPlaceholder="Buscar signo…"
            aria-label="Signo"
          />
        </label>
      </div>
      <div className="dash-form-grid dash-pessoais-row--2">
        <label className="dash-field">
          <span>Email</span>
          <input type="email" value={email} onChange={(e) => onChange('email', e.target.value)} autoComplete="email" />
        </label>
        <label className="dash-field">
          <span>Contato / Telefone</span>
          <input
            type="text"
            value={formatarTelefoneMascara(contato)}
            onChange={(e) => onChange('contato', e.target.value)}
            autoComplete="tel"
            inputMode="numeric"
            placeholder="(00)0.0000-0000"
          />
        </label>
      </div>
      <label className="dash-field dash-field--full">
        <span>Observações</span>
        <textarea value={obs} onChange={(e) => onChange('obs', e.target.value)} rows={3} />
      </label>
    </section>
  );
}
