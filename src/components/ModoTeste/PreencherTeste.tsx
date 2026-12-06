import { MODO_TESTE } from '../../lib/supabaseClient';
import './ModoTeste.css';

export type OpcaoTeste = { rotulo: string; detalhe?: string; preencher: () => void };

/** Só no modo de teste: atalhos para preencher a tela de entrada com os dados de exemplo. */
export function PreencherTeste({ opcoes, titulo = 'Modo de teste · preencher com:' }: { opcoes: OpcaoTeste[]; titulo?: string }) {
  if (!MODO_TESTE || !opcoes.length) return null;
  return (
    <div className="preencher-teste" role="group" aria-label="Preencher com dados de teste">
      <span className="preencher-teste__titulo">{titulo}</span>
      <div className="preencher-teste__opcoes">
        {opcoes.map((o) => (
          <button key={o.rotulo} type="button" className="preencher-teste__opcao" onClick={o.preencher} title={o.detalhe}>
            {o.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}
