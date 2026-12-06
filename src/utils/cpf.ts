/** CPF: guarda só dígitos; exibe 000.000.000-00. */

export function somenteDigitosCpf(v: string | null | undefined): string {
  return String(v ?? '').replace(/\D/g, '').slice(0, 11);
}

export function formatarCpf(v: string | null | undefined): string {
  const d = somenteDigitosCpf(v);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Valida os dígitos verificadores. */
export function cpfValido(v: string | null | undefined): boolean {
  const d = somenteDigitosCpf(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i += 1) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

/** Mensagem amigável para erro de CPF duplicado vindo do banco. */
export function mensagemErroCpf(msg: string): string | null {
  if (/pessoas_cpf_uniq|duplicate key.*cpf/i.test(msg)) return 'Este CPF já está cadastrado em outro membro.';
  if (/pessoas_cpf_formato|CPF inválido/i.test(msg)) return 'CPF inválido. Confira os 11 números.';
  return null;
}
