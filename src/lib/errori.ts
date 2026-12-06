// Registro errori del sito: gli errori del browser vengono inviati alla RPC
// registra_errore_client (supabase/migrazioni_storiche/20261206160000_...). Nessun dato
// personale: messaggio tecnico, pagina, browser e versione del sito.
// La RPC applica un limite per mittente; qui si evitano doppioni e raffiche.
import { isSupabaseConfigured, supabase } from './supabase';

const MAX_PER_PAGINA = 10;
const inviati = new Set<string>();

export type OrigineErrore = 'onerror' | 'promessa' | 'react' | 'bacheca' | 'manifesto';

export function segnalaErrore(origine: OrigineErrore, errore: unknown, dettaglio?: string): void {
  if (!import.meta.env.PROD || !isSupabaseConfigured()) return;
  const messaggio = (errore instanceof Error ? errore.message : String(errore ?? '')).slice(0, 500);
  if (!messaggio) return;
  const chiave = `${origine}:${messaggio}`;
  if (inviati.has(chiave) || inviati.size >= MAX_PER_PAGINA) return;
  inviati.add(chiave);

  const stack = errore instanceof Error && errore.stack ? errore.stack : '';
  void supabase
    .rpc('registra_errore_client', {
      p_messaggio: messaggio,
      p_pagina: window.location.pathname,
      p_origine: origine,
      p_dettaglio: [dettaglio, stack].filter(Boolean).join('\n').slice(0, 2000) || null,
      p_browser: navigator.userAgent.slice(0, 300),
      p_versione: __VERSIONE_SITO__,
    })
    .then(
      () => undefined,
      () => undefined, // il registro non deve mai causare altri errori
    );
}

/** Da chiamare una volta all'avvio. */
export function avviaRegistroErrori(): void {
  window.addEventListener('error', (e) => {
    // Le risorse che non si caricano (immagini, script) arrivano senza e.error.
    if (e.error || e.message) segnalaErrore('onerror', e.error ?? e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined);
  });
  window.addEventListener('unhandledrejection', (e) => segnalaErrore('promessa', e.reason));
}
