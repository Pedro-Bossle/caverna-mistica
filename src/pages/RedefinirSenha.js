import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import './Auth.css';
import AuthShell from '../components/AuthShell/AuthShell';
import IconeOlho from '../components/IconeOlho';

function getMensagemErroAuth(errorMessage) {
  const msg = (errorMessage || '').toLowerCase();

  if (msg.includes('same password')) {
    return 'A nova senha não pode ser igual a senha atual.';
  }
  if (msg.includes('password should be at least')) {
    return 'A senha deve ter no mínimo 6 caracteres.';
  }
  if (msg.includes('session not found') || msg.includes('jwt')) {
    return 'Sessão de recuperação invalida. Abra novamente o link recebido por email.';
  }
  if (msg.includes('network request failed')) {
    return 'Falha de conexão. Verifique sua internet e tente novamente.';
  }

  return 'Não foi possível atualizar a senha agora. Tente novamente em instantes.';
}

/** Evita validar o mesmo token duas vezes (o React StrictMode roda o efeito em dobro). */
const verificacoesToken = new Map();
function verificarTokenUmaVez(tokenHash, type) {
  if (!verificacoesToken.has(tokenHash)) {
    verificacoesToken.set(tokenHash, supabase.auth.verifyOtp({ token_hash: tokenHash, type }));
  }
  return verificacoesToken.get(tokenHash);
}

const RedefinirSenha = () => {
  const navigate = useNavigate();
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmaçãoSenha, setConfirmaçãoSenha] = useState('');
  const [mostrarNovaSenha, setMostrarNovaSenha] = useState(false);
  const [mostrarConfirmaçãoSenha, setMostrarConfirmaçãoSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [authFlowType, setAuthFlowType] = useState('recovery');

  useEffect(() => {
    let mounted = true;

    async function prepareRecoverySession() {
      setError('');
      const currentUrl = new URL(window.location.href);
      const code = currentUrl.searchParams.get('code');
      const tokenHash = currentUrl.searchParams.get('token_hash');
      const queryType = currentUrl.searchParams.get('type');
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const hashType = hashParams.get('type');
      const flowType = queryType || hashType || '';
      const isAllowedAuthFlow = flowType === 'recovery' || flowType === 'invite';
      const hasExplicitDisallowedType = Boolean(flowType) && !isAllowedAuthFlow;
      const hasRecoveryLikeSignal = Boolean(code) || Boolean(tokenHash) || isAllowedAuthFlow;

      if (hasExplicitDisallowedType || !hasRecoveryLikeSignal) {
        if (mounted) {
          setError('Link de redefinição inválido ou expirado. Solicite outro email.');
          setReady(false);
        }
        return;
      }

      if (tokenHash) {
        // Link do e-mail próprio da casa: valida o token e abre a sessão de recuperação.
        const { error: otpError } = await verificarTokenUmaVez(
          tokenHash,
          flowType === 'invite' ? 'invite' : 'recovery',
        );
        // Limpa o token da barra de endereço (não fica no histórico).
        window.history.replaceState(null, '', currentUrl.pathname);
        if (otpError) {
          if (mounted) {
            setError('Link de redefinição inválido ou expirado. Solicite outro email.');
            setReady(false);
          }
          return;
        }
      } else if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (mounted) {
            setError('Link de redefinição inválido ou expirado. Solicite outro email.');
            setReady(false);
          }
          return;
        }
      }

      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        if (mounted) {
          setError('Sessão de recuperação não encontrada. Abra o link recebido por email novamente.');
          setReady(false);
        }
        return;
      }

      if (mounted) {
        setAuthFlowType(flowType === 'invite' ? 'invite' : 'recovery');
        setReady(true);
      }
    }

    prepareRecoverySession();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUpdatePassword = async (event) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!ready) {
      setError('Link de redefinição inválido ou expirado.');
      return;
    }

    if (novaSenha.length < 6) {
      setError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (novaSenha !== confirmaçãoSenha) {
      setError('A confirmação de senha não confere.');
      return;
    }

    setLoading(true);

    const { error: updateError } = await supabase.auth.updateUser({
      password: novaSenha,
    });

    if (updateError) {
      setError(getMensagemErroAuth(updateError.message));
      setLoading(false);
      return;
    }

    setMessage(
      authFlowType === 'invite'
        ? 'Convite aceito com sucesso. Sua senha foi cadastrada e você já pode fazer login.'
        : 'Senha atualizada com sucesso. Voce ja pode fazer login.'
    );
    setLoading(false);
    setTimeout(() => navigate('/login'), 1200);
  };

  return (
    <AuthShell>
      <form className="auth-card" onSubmit={handleUpdatePassword}>
        <h2>{authFlowType === 'invite' ? 'Aceitar convite' : 'Redefinir senha'}</h2>
        <p>
          {authFlowType === 'invite'
            ? 'Defina sua senha para concluir o acesso ao sistema.'
            : 'Digite sua nova senha para concluir.'}
        </p>

        <label htmlFor="nova-senha">Nova senha</label>
        <div className="auth-password-row">
          <input
            id="nova-senha"
            type={mostrarNovaSenha ? 'text' : 'password'}
            value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value)}
            placeholder="Nova senha"
            required
          />
          <button
            className="auth-toggle-button"
            type="button"
            onClick={() => setMostrarNovaSenha((prev) => !prev)}
            aria-label={mostrarNovaSenha ? 'Ocultar nova senha' : 'Mostrar nova senha'}
            title={mostrarNovaSenha ? 'Ocultar nova senha' : 'Mostrar nova senha'}
          >
            <IconeOlho aberto={mostrarNovaSenha} />
          </button>
        </div>

        <label htmlFor="confirmacao-senha">Confirmar nova senha</label>
        <div className="auth-password-row">
          <input
            id="confirmacao-senha"
            type={mostrarConfirmaçãoSenha ? 'text' : 'password'}
            value={confirmaçãoSenha}
            onChange={(e) => setConfirmaçãoSenha(e.target.value)}
            placeholder="Confirmar nova senha"
            required
          />
          <button
            className="auth-toggle-button"
            type="button"
            onClick={() => setMostrarConfirmaçãoSenha((prev) => !prev)}
            aria-label={mostrarConfirmaçãoSenha ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
            title={mostrarConfirmaçãoSenha ? 'Ocultar confirmação de senha' : 'Mostrar confirmação de senha'}
          >
            <IconeOlho aberto={mostrarConfirmaçãoSenha} />
          </button>
        </div>

        <button className="auth-button" type="submit" disabled={loading}>
          {loading ? 'Salvando...' : authFlowType === 'invite' ? 'Cadastrar senha' : 'Atualizar senha'}
        </button>

        {message && <p className="auth-message">{message}</p>}
        {error && <p className="auth-error">{error}</p>}
      </form>
    </AuthShell>
  );
};

export default RedefinirSenha;
