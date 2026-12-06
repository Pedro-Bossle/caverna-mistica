/** Ícones de traço (SVG inline, sem dependência). */
import type { ReactElement } from 'react';
type P = { nome: string; className?: string };

const caminhos: Record<string, ReactElement> = {
  cristal: (
    <>
      <path d="M12 2.5 6 9l6 12.5L18 9z" />
      <path d="M6 9h12M9 9l3-6.5L15 9l-3 12.5z" />
    </>
  ),
  incenso: (
    <>
      <path d="M12 21V10" />
      <path d="M8 21h8" />
      <path d="M12 8c-1.6-1.4-1.6-2.8 0-4.2 1.6-1.4 1.6-2.8 0-4.2" transform="translate(0 2)" />
    </>
  ),
  incensario: (
    <>
      <path d="M4 15h16l-2 4H6z" />
      <path d="M9 15V12M15 15v-3" />
      <path d="M12 11c-1.4-1.2-1.4-2.4 0-3.6s1.4-2.4 0-3.6" />
    </>
  ),
  amuleto: (
    <>
      <path d="M7 3c0 4 2.2 6.5 5 6.5S17 7 17 3" />
      <circle cx="12" cy="15" r="5.5" />
      <circle cx="12" cy="15" r="1.8" />
    </>
  ),
  banho: (
    <>
      <path d="M12 3.5c3.2 4.2 5.5 7.4 5.5 10.2a5.5 5.5 0 0 1-11 0c0-2.8 2.3-6 5.5-10.2z" />
      <path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2.4" />
    </>
  ),
  spray: (
    <>
      <rect x="7" y="9" width="8" height="12" rx="2" />
      <path d="M9 9V6h4v3M13 6h3" />
      <path d="M19 4.5h.01M19 7.5h.01M21 6h.01" />
    </>
  ),
  kit: (
    <>
      <rect x="3.5" y="9" width="17" height="11" rx="2" />
      <path d="M3.5 13h17M12 9v11" />
      <path d="M12 9c-2.5 0-4.5-1-4.5-2.6S9.6 4 12 9c2.4-5 4.5-4.2 4.5-2.6S14.5 9 12 9z" />
    </>
  ),
  pendulo: (
    <>
      <path d="M12 2.5v9" />
      <path d="M12 11.5 8 15.5l4 6 4-6z" />
      <circle cx="12" cy="2.5" r=".8" />
    </>
  ),
  cartas: (
    <>
      <rect x="4" y="5" width="10" height="15" rx="1.6" transform="rotate(-8 9 12.5)" />
      <rect x="10" y="4" width="10" height="15" rx="1.6" transform="rotate(8 15 11.5)" />
      <path d="m15 9.5.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z" />
    </>
  ),
  consulta: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  mais: <path d="M12 5v14M5 12h14" />,
  whatsapp: (
    <>
      <path d="M4 20l1.2-3.6A8 8 0 1 1 8 19z" />
      <path d="M9.2 8.6c0 3.3 2.9 6.2 6.2 6.2l1-1.5-1.8-1-1 .8a4 4 0 0 1-2.7-2.7l.8-1-1-1.8z" />
    </>
  ),
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.2 6.8h.01" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  telefone: <path d="M5 4h3.5l1.6 4-2 1.3a10 10 0 0 0 6.6 6.6l1.3-2 4 1.6V19a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  email: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  relogio: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  envio: (
    <>
      <path d="M3.5 7.5h11v9h-11zM14.5 10.5h3.5l2.5 3v3h-6" />
      <circle cx="7.5" cy="17.5" r="1.6" />
      <circle cx="17" cy="17.5" r="1.6" />
    </>
  ),
  calendario: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </>
  ),
  pessoas: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3 19.5c.6-3.3 3-5 6-5s5.4 1.7 6 5" />
      <path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.8c1.8.6 3 2.2 3.5 4.7" />
    </>
  ),
  ajustes: (
    <>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  seta: <path d="M5 12h14M13 6l6 6-6 6" />,
  voltar: <path d="M19 12H5M11 6l-6 6 6 6" />,
  sair: (
    <>
      <path d="M14 4.5h4.5v15H14" />
      <path d="M10 8l-4 4 4 4M6 12h9" />
    </>
  ),
  lixo: (
    <>
      <path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
    </>
  ),
  lapis: <path d="M4 20l1-4.5L15.5 5 19 8.5 8.5 19zM13.5 7l3.5 3.5" />,
  busca: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="m15 15 5 5" />
    </>
  ),
  estrela: <path d="m12 3.5 2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 15.9l-5 2.8 1.2-5.6L4 9.3l5.6-.6z" />,
  lua: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />,
};

export function Icone({ nome, className }: P) {
  return (
    <svg
      className={`icone ${className ?? ''}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {caminhos[nome] ?? caminhos.estrela}
    </svg>
  );
}
