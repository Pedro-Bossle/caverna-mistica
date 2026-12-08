/**
 * Rolagem suave com Lenis no site público (fica desligada no painel e com "reduzir movimento").
 * `rolarPara` funciona com ou sem Lenis ligado.
 */
import Lenis from 'lenis';

let lenis: Lenis | null = null;

const calmo = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ligarRolagem(): void {
  if (lenis || calmo()) return;
  lenis = new Lenis({
    autoRaf: true,
    lerp: 0.11,
    wheelMultiplier: 1,
    allowNestedScroll: true,
    anchors: false,
  });
}

export function desligarRolagem(): void {
  lenis?.destroy();
  lenis = null;
}

type Alvo = number | Element | null | undefined;

/** O espaço do topo fixo vem do CSS (scroll-padding-top e scroll-margin-top), que o Lenis também respeita. */
export function rolarPara(alvo: Alvo, { imediato = false } = {}): void {
  if (alvo == null) return;
  if (lenis) {
    lenis.scrollTo(alvo as number | Element, { immediate: imediato, duration: imediato ? 0 : 1.1 });
    return;
  }
  const behavior = imediato || calmo() ? 'auto' : 'smooth';
  if (typeof alvo === 'number') window.scrollTo({ top: alvo, behavior });
  else alvo.scrollIntoView({ behavior, block: 'start' });
}
