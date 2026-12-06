import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { PageMeta } from '../components/Seo/PageMeta';
import { isPasswordChangeRequired } from '../services/passwordChangeRequired.ts';
import {
  checkAuthRateLimit,
  clearAuthRateLimit,
  recordAuthAttempt,
} from '../utils/authRateLimit.ts';
import './Auth.css';
import AuthShell from '../components/AuthShell/AuthShell';
import IconeOlho from '../components/IconeOlho';
import { origemPublica } from '../lib/plataforma';
import { PreencherTeste } from '../components/ModoTeste/PreencherTeste';
import { LOGINS_TESTE, SENHA_TESTE } from '../lib/local/semente';

function getMensagemErroAuth(errorMessage) {
  const msg = (errorMessage || '').toLowerCase();

  if (msg.includes('invalid login credentials')) {
    return 'Email ou senha inválidos. Confira os dados e tente novamente.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Seu email ainda não foi confirmado.';
  }
  if (msg.includes('too many requests')) {
    return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  }
  if (msg.includes('email rate limit exceeded')) {
    return 'Você atingiu o limite de envios de email. Tente novamente em alguns minutos.';
  }
  if (msg.includes('network request failed')) {
    return 'Falha de conexão. Verifique sua internet e tente novamente.';
  }
  if (msg.includes('failed to fetch') || msg.includes('load failed') || msg.includes('networkerror')) {
    return (
      'Não foi possível contactar o servidor. Confira a internet, tente outro DNS (ex.: 8.8.8.8), ' +
      'desative VPN temporariamente e confirme a configuração do projeto no painel do Supabase.'
    );
  }
  if (msg.includes('redirect') || msg.includes('invalid request')) {
    return (
      'Não foi possível enviar o email de redefinição por configuração de redirecionamento. ' +
      'Verifique no Supabase se a URL de redefinição está autorizada em Authentication > URL Configuration.'
    );
  }

  return 'Não foi possível concluir a ação agora. Tente novamente em instantes.';
}

function getPasswordResetRedirectUrl() {
  const configured = process.env.REACT_APP_PASSWORD_RESET_REDIRECT_URL?.trim();
  if (configured) return configured;
  return `${origemPublica()}/redefinir-senha`;
}

const Login = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Já logado: vai direto para a área restrita.
  useEffect(() => {
    let ativo = true;
    supabase.auth.getSession().then(({ data }) => {
      if (ativo && data?.session) navigate('/dashboard', { replace: true });
    });
    return () => {
      ativo = false;
    };
  }, [navigate]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    const limit = checkAuthRateLimit('login');
    if (!limit.ok) {
      setError(limit.message);
      setLoading(false);
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    recordAuthAttempt('login');
    const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: senha,
    });

    if (loginError) {
      setError(getMensagemErroAuth(loginError.message));
      setLoading(false);
      return;
    }

    clearAuthRateLimit('login');

    try {
      const mustChange = await isPasswordChangeRequired(loginData.user?.id);
      if (mustChange) {
        setMessage('Login ok. É necessário trocar a senha antes de continuar.');
        setLoading(false);
        navigate('/trocar-senha', { replace: true });
        return;
      }
    } catch {
      /* segue para a dashboard */
    }

    setMessage('Login realizado com sucesso.');
    setLoading(false);
    navigate('/dashboard', { replace: true });
  };

  const handleForgotPassword = async () => {
    setError('');
    setMessage('');

    if (!email.trim()) {
      setError('Informe seu email para receber o link de redefinição.');
      return;
    }

    const limit = checkAuthRateLimit('reset');
    if (!limit.ok) {
      setError(limit.message);
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    recordAuthAttempt('reset');
    // E-mail próprio da casa (Edge Function). Se ela falhar, usa o envio padrão do Supabase.
    let resetError = null;
    const siteUrl = new URL(getPasswordResetRedirectUrl()).origin;
    const { data: fnData, error: fnError } = await supabase.functions.invoke('enviar-redefinicao-senha', {
      body: { email: normalizedEmail, site_url: siteUrl },
    });
    if (fnError || !fnData?.ok) {
      const status = fnError?.context?.status;
      if (status === 429) {
        setError('Muitos pedidos de redefinição. Aguarde alguns minutos e tente de novo.');
        return;
      }
      const fallback = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: getPasswordResetRedirectUrl(),
      });
      resetError = fallback.error;
    }

    const mensagemNeutra =
      'Se o email acima tiver acesso elegível, enviaremos um link de redefinição de senha.';

    if (resetError) {
      const msg = (resetError.message || '').toLowerCase();
      // Nao revelar se o email existe / tem conta.
      if (
        msg.includes('user not found') ||
        msg.includes('email not found') ||
        msg.includes('unable to validate email')
      ) {
        setMessage(mensagemNeutra);
        return;
      }
      setError(getMensagemErroAuth(resetError.message));
      return;
    }

    setMessage(mensagemNeutra);
  };

  return (
    <AuthShell>
      <PageMeta title="Área restrita" path="/login" description="Acesso reservado a membros autorizados da casa." />
      <form className="auth-card" onSubmit={handleLogin}>
        <h1 className="auth-card__title">Entrar</h1>
        <p>Use o email e a senha da sua conta na casa.</p>
        <PreencherTeste
          opcoes={LOGINS_TESTE.map((l) => ({
            rotulo: l.papel,
            detalhe: l.email,
            preencher: () => {
              setEmail(l.email);
              setSenha(SENHA_TESTE);
              setError('');
            },
          }))}
        />

        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="nome@email.com"
          required
          autoComplete="username"
        />

        <label htmlFor="senha">Senha</label>
        <div className="auth-password-row">
          <input
            id="senha"
            type={mostrarSenha ? 'text' : 'password'}
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            placeholder="Digite sua senha"
            required
            autoComplete="current-password"
          />
          <button
            className="auth-toggle-button"
            type="button"
            onClick={() => setMostrarSenha((prev) => !prev)}
            aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
            title={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
          >
            <IconeOlho aberto={mostrarSenha} />
          </button>
        </div>

        <button className="auth-button" type="submit" disabled={loading}>
          {loading ? 'Entrando…' : 'Entrar'}
        </button>

        <button className="auth-link-button" type="button" onClick={handleForgotPassword} disabled={loading}>
          Esqueci a senha
        </button>

        {message && <p className="auth-message">{message}</p>}
        {error && <p className="auth-error">{error}</p>}
      </form>
    </AuthShell>
  );
};

export default Login;
