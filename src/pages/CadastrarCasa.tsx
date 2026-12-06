import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageMeta } from '../components/Seo/PageMeta';
import { FormNovaCasa } from '../components/FormNovaCasa/FormNovaCasa';
import './Plataforma.css';

/** Pedido de cadastro de uma casa pelo site: entra como "aguardando liberação" da associação. */
export default function CadastrarCasa() {
  const [pronto, setPronto] = useState<{ email_enviado: boolean; senha_temporaria?: string | null } | null>(null);
  return (
    <div className="plat">
      <PageMeta title="Cadastrar minha casa" path="/cadastrar-casa" />
      <section className="plat-secao">
        <h2>Cadastrar minha casa</h2>
        {pronto ? (
          <div className="plat-form">
            <p className="plat-aviso plat-aviso--ok">
              Cadastro recebido! A associação vai conferir os dados e liberar a casa para o teste grátis de 30 dias.
            </p>
            <p>
              {pronto.email_enviado
                ? 'Enviamos para o e-mail do dirigente o acesso à área restrita, com uma senha provisória.'
                : pronto.senha_temporaria
                  ? `Modo de teste: o e-mail não é enviado. Entre com o e-mail do dirigente e a senha provisória ${pronto.senha_temporaria}.`
                  : 'O acesso do dirigente foi criado. Se o e-mail com a senha provisória não chegar, use "Esqueci minha senha" na tela de entrada.'}{' '}
              Enquanto a casa não for liberada, a área restrita mostra o aviso de aguardando liberação.
            </p>
            <Link className="plat-btn plat-btn--bordo" to="/login">
              Ir para a entrada
            </Link>
          </div>
        ) : (
          <>
            <p style={{ maxWidth: '64ch', margin: '0 auto 1.5rem', color: '#6b6b6b' }}>
              Preencha os dados da casa e do dirigente. Depois da liberação pela associação, a casa usa tudo grátis por 30
              dias.
            </p>
            <FormNovaCasa onCriada={(r) => setPronto(r)} />
          </>
        )}
      </section>
    </div>
  );
}
