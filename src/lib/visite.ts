/**
 * Blocco 11: conteggio anonimo delle aperture di un manifesto.
 * Il sito manda solo l'id del manifesto e l'origine (link, QR del manifesto di carta,
 * notifica). Il server conta una volta per persona ogni 30 minuti, senza salvare
 * dati personali, e ignora le visite dell'agenzia stessa.
 */
import { supabase, isSupabaseConfigured } from './supabase';

export type OrigineVisita = 'link' | 'qr' | 'avviso';

export function origineDaUrl(search: string): OrigineVisita {
  const da = new URLSearchParams(search).get('da');
  return da === 'qr' || da === 'avviso' ? da : 'link';
}

const contati = new Set<string>();

/** Una sola chiamata per manifesto e per scheda del browser; gli errori non si vedono. */
export function registraVisita(manifestoId: string, origine: OrigineVisita): void {
  if (!isSupabaseConfigured() || contati.has(manifestoId)) return;
  contati.add(manifestoId);
  void Promise.resolve(supabase.rpc('registra_visita_manifesto', { p_manifesto: manifestoId, p_origine: origine })).catch(() => undefined);
}
