import { useCallback, useEffect, useRef } from 'react';

/** Da che lati c'è altro contenuto da scorrere. null: ci sta tutto, niente sfumatura. */
export function latiSfumati(scorso: number, visibile: number, totale: number): string | null {
  const massimo = totale - visibile;
  if (massimo <= 1) return null; // 1px di tolleranza: con lo zoom le misure non sono intere
  const lati: string[] = [];
  if (scorso > 1) lati.push('sx');
  if (scorso < massimo - 1) lati.push('dx');
  return lati.join(' ');
}

/**
 * Righe che scorrono in orizzontale: il bordo sfuma solo dal lato dove c'è altro da vedere.
 * Restituisce la ref da mettere sull'elemento che scorre, insieme alla classe «sfuma-bordi».
 */
export function useSfumaBordi() {
  const stacca = useRef<(() => void) | null>(null);
  useEffect(() => () => stacca.current?.(), []);

  return useCallback((el: HTMLElement | null) => {
    stacca.current?.();
    stacca.current = null;
    if (!el) return;

    const aggiorna = () => {
      const lati = latiSfumati(el.scrollLeft, el.clientWidth, el.scrollWidth);
      if (lati === null) delete el.dataset.sfuma;
      else if (el.dataset.sfuma !== lati) el.dataset.sfuma = lati;
    };
    aggiorna();
    el.addEventListener('scroll', aggiorna, { passive: true });
    // Il contenitore cambia con lo schermo, i figli quando arrivano i dati o i caratteri.
    const misura = new ResizeObserver(aggiorna);
    const osserva = () => {
      misura.disconnect();
      misura.observe(el);
      for (const figlio of el.children) misura.observe(figlio);
    };
    osserva();
    const figli = new MutationObserver(osserva);
    figli.observe(el, { childList: true });
    stacca.current = () => {
      el.removeEventListener('scroll', aggiorna);
      misura.disconnect();
      figli.disconnect();
    };
  }, []);
}
