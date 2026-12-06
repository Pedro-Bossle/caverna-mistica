import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import './CampoData.css';

type EventoData = { target: { value: string } };

type Props = {
  /** AAAA-MM-DD ou '' */
  value: string | null | undefined;
  /** Recebe { target: { value } } com AAAA-MM-DD (ou '' quando vazio/incompleto), como um input nativo. */
  onChange: (e: EventoData) => void;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
  id?: string;
  name?: string;
  className?: string;
  style?: CSSProperties;
  autoFocus?: boolean;
  'aria-label'?: string;
};

function isoParaTexto(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

function mascarar(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** 'dd/mm/aaaa' válido → 'aaaa-mm-dd'; senão null. */
function textoParaIso(t: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (!m) return null;
  const [dd, mm, yyyy] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (yyyy < 1900 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1) return null;
  const dt = new Date(yyyy, mm - 1, dd);
  if (dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Campo de data: digita dd/mm/aaaa (só números, a máscara completa as barras)
 * ou toca no botão do calendário para escolher. Substitui <input type="date">.
 */
export function CampoData({
  value,
  onChange,
  required,
  disabled,
  min,
  max,
  id,
  name,
  className,
  style,
  autoFocus,
  'aria-label': ariaLabel,
}: Props) {
  const autoId = useId();
  const [texto, setTexto] = useState(() => isoParaTexto(value));
  const ultimoEmitido = useRef<string>(String(value ?? ''));
  const nativo = useRef<HTMLInputElement>(null);

  // Valor mudou de fora (ex.: carregou o cadastro, limpou o formulário)
  useEffect(() => {
    const v = String(value ?? '');
    if (v !== ultimoEmitido.current) {
      ultimoEmitido.current = v;
      setTexto(isoParaTexto(v));
    }
  }, [value]);

  const emitir = (iso: string) => {
    if (iso === ultimoEmitido.current) return;
    ultimoEmitido.current = iso;
    onChange({ target: { value: iso } });
  };

  const foraDoLimite = (iso: string) => Boolean((min && iso < min) || (max && iso > max));
  const isoAtual = textoParaIso(texto);
  const invalido = texto.length === 10 && (!isoAtual || foraDoLimite(isoAtual));

  const abrirCalendario = () => {
    const el = nativo.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el || disabled) return;
    try {
      el.showPicker?.();
    } catch {
      /* iOS abre pelo toque direto no input invisível */
    }
  };

  return (
    <span className={`campo-data${className ? ` ${className}` : ''}`} style={style}>
      <input
        id={id ?? autoId}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="dd/mm/aaaa"
        maxLength={10}
        value={texto}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        aria-invalid={invalido || undefined}
        pattern="\d{2}/\d{2}/\d{4}"
        title="Data no formato dd/mm/aaaa"
        className="campo-data__texto"
        onChange={(e) => {
          const t = mascarar(e.target.value);
          setTexto(t);
          const iso = textoParaIso(t);
          if (iso && !foraDoLimite(iso)) emitir(iso);
          else if (!t) emitir('');
          else if (ultimoEmitido.current) emitir('');
        }}
      />
      <span className="campo-data__botao" aria-hidden={disabled || undefined}>
        <svg viewBox="0 0 24 24" aria-hidden focusable="false">
          <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
        </svg>
        <input
          ref={nativo}
          type="date"
          tabIndex={-1}
          className="campo-data__nativo"
          aria-label={ariaLabel ? `${ariaLabel}: abrir calendário` : 'Abrir calendário'}
          value={isoAtual ?? (ultimoEmitido.current || '')}
          min={min}
          max={max}
          disabled={disabled}
          onClick={abrirCalendario}
          onChange={(e) => {
            const iso = e.target.value;
            setTexto(isoParaTexto(iso));
            emitir(iso);
          }}
        />
      </span>
    </span>
  );
}

export default CampoData;
