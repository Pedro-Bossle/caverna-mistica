import { useCallback, useEffect, useState } from 'react';
import { MODO_TESTE } from '../../lib/supabaseClient';
import {
  ativarPush,
  desativarPush,
  permissaoNotificacao,
  statusPushAparelho,
  suportePush,
} from '../../utils/push';
import './AtivarNotificacoes.css';

type Props = {
  publico: 'equipe' | 'membro';
  /** Sessão do portal (obrigatória para membro) */
  sessaoPortal?: string;
  /** Texto do que chega no aparelho */
  descricao: string;
  variante?: 'dash' | 'portal';
  /** Esconde o cartão quando já está ativo (mostra só uma linha discreta) */
  compactoQuandoAtivo?: boolean;
};

type Estado = 'carregando' | 'ativo' | 'inativo' | 'bloqueado' | 'ios-instalar' | 'sem-suporte';

/** Cartão para ligar/desligar as notificações deste aparelho. */
/** No modo de teste (sem Supabase) não há servidor de push: o cartão fica oculto. */
export function AtivarNotificacoes(props: Props) {
  if (MODO_TESTE) return null;
  return <AtivarNotificacoesReal {...props} />;
}

function AtivarNotificacoesReal({ publico, sessaoPortal, descricao, variante = 'dash', compactoQuandoAtivo = true }: Props) {
  const [estado, setEstado] = useState<Estado>('carregando');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [fechado, setFechado] = useState(() => {
    try {
      return localStorage.getItem(`push_dispensado_${publico}`) === '1';
    } catch {
      return false;
    }
  });

  const verificar = useCallback(async () => {
    const s = suportePush();
    if (s !== 'ok') return setEstado(s);
    if (permissaoNotificacao() === 'denied') return setEstado('bloqueado');
    try {
      const st = await statusPushAparelho();
      setEstado(st === publico || (publico === 'membro' && st === 'equipe') ? 'ativo' : 'inativo');
    } catch {
      setEstado('inativo');
    }
  }, [publico]);

  useEffect(() => {
    void verificar();
  }, [verificar]);

  const ativar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      await ativarPush(publico, sessaoPortal);
      setEstado('ativo');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível ativar.');
      if (permissaoNotificacao() === 'denied') setEstado('bloqueado');
    } finally {
      setOcupado(false);
    }
  };

  const desativar = async () => {
    setOcupado(true);
    try {
      await desativarPush();
      setEstado('inativo');
    } finally {
      setOcupado(false);
    }
  };

  const dispensar = () => {
    setFechado(true);
    try {
      localStorage.setItem(`push_dispensado_${publico}`, '1');
    } catch {
      /* sem storage */
    }
  };

  if (estado === 'carregando' || estado === 'sem-suporte') return null;
  const cls = `ativar-notif ativar-notif--${variante}`;

  if (estado === 'ativo') {
    if (!compactoQuandoAtivo) return null;
    return (
      <p className={`${cls} ativar-notif--linha`}>
        <Sino /> Notificações ativas neste aparelho.{' '}
        <button type="button" className="ativar-notif__link" disabled={ocupado} onClick={() => void desativar()}>
          Desativar
        </button>
      </p>
    );
  }

  if (fechado) {
    return (
      <p className={`${cls} ativar-notif--linha`}>
        <Sino />
        <button type="button" className="ativar-notif__link" onClick={() => setFechado(false)}>
          Ativar notificações neste aparelho
        </button>
      </p>
    );
  }

  return (
    <div className={cls} role="region" aria-label="Notificações">
      <div className="ativar-notif__icone" aria-hidden>
        <Sino />
      </div>
      <div className="ativar-notif__texto">
        <strong>Receber avisos no celular</strong>
        <span>{descricao}</span>
        {estado === 'ios-instalar' && (
          <span className="ativar-notif__passos">
            No iPhone: toque em <b>Compartilhar</b> (quadrado com seta) → <b>Adicionar à Tela de Início</b>, abra a casa pelo
            ícone novo e toque em ativar aqui.
          </span>
        )}
        {estado === 'bloqueado' && (
          <span className="ativar-notif__passos">
            As notificações estão bloqueadas para este site. Libere em Configurações do navegador → Notificações e recarregue
            a página.
          </span>
        )}
        {erro && <span className="ativar-notif__erro">{erro}</span>}
      </div>
      <div className="ativar-notif__acoes">
        {estado === 'inativo' && (
          <button type="button" className="ativar-notif__botao" disabled={ocupado} onClick={() => void ativar()}>
            {ocupado ? 'Ativando…' : 'Ativar'}
          </button>
        )}
        <button type="button" className="ativar-notif__link" onClick={dispensar}>
          Agora não
        </button>
      </div>
    </div>
  );
}

function Sino() {
  return (
    <svg className="ativar-notif__sino" viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export default AtivarNotificacoes;
