/**
 * Data no formato AAAA-MM-DD pelo relógio local (fuso de quem usa o sistema).
 *
 * `new Date().toISOString().slice(0, 10)` usa UTC: no Brasil (UTC−3), a partir
 * das 21h já devolve o dia seguinte — lançamentos saíam com a data de amanhã e
 * a limpeza de eventos passados apagava os eventos do próprio dia.
 */
export function dataLocalIso(d: Date = new Date()): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function hojeLocalIso(): string {
  return dataLocalIso(new Date());
}
