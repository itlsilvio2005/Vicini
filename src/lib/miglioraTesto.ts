import { isSupabaseConfigured, supabase } from './supabase';
import { correzioneSicura } from './editorManifesto';

export type EsitoMiglioramento = { ok: true; testo: string } | { ok: false; errore: string };

/**
 * "Migliora forma con AI": corregge SOLO grammatica, maiuscole e punteggiatura di un testo già scritto.
 * Due difese: la funzione sul server lo chiede così, e qui si scarta ogni risposta che contenga numeri o
 * nomi propri assenti dall'originale (nessuna data, luogo o parente inventato).
 */
export async function miglioraTesto(testo: string): Promise<EsitoMiglioramento> {
  const t = testo.trim();
  if (t.length < 10) return { ok: false, errore: 'Scrivi prima il testo da correggere.' };
  if (t.length > 4000) return { ok: false, errore: 'Il testo è troppo lungo (massimo 4000 caratteri).' };
  if (!isSupabaseConfigured()) return { ok: false, errore: 'Servizio non disponibile in questa versione.' };
  try {
    const { data, error } = await supabase.functions.invoke('migliora-testo', { body: { testo: t } });
    if (error || !data || typeof data.testo !== 'string') {
      return { ok: false, errore: data?.errore || 'Il servizio di correzione non risponde. Riprova tra poco.' };
    }
    const proposto = data.testo.trim();
    if (proposto === t) return { ok: false, errore: 'Il testo è già a posto: nessuna correzione necessaria.' };
    if (!correzioneSicura(t, proposto)) {
      return { ok: false, errore: 'La proposta cambiava dei contenuti (date, nomi o luoghi) e non è stata mostrata. Il tuo testo è intatto.' };
    }
    return { ok: true, testo: proposto };
  } catch {
    return { ok: false, errore: 'Il servizio di correzione non risponde. Riprova tra poco.' };
  }
}
