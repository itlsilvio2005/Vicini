import { isSupabaseConfigured, supabase } from './supabase';
import { correzioneSicura, messaggioErroreMiglioramento as messaggioErrore } from './editorManifesto';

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
      // Con una risposta di errore (403, 429, 503…) supabase-js lascia data vuoto: il motivo vero è nel corpo della risposta.
      const corpo = await corpoErrore(error);
      return { ok: false, errore: messaggioErrore(corpo?.stato ?? null, corpo?.errore ?? data?.errore) };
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

/** Legge stato e messaggio dalla risposta di errore della funzione, se c'è. */
async function corpoErrore(error: unknown): Promise<{ stato: number; errore?: string } | null> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (!ctx || typeof (ctx as Response).status !== 'number') return null;
  const r = ctx as Response;
  try {
    const j = await r.clone().json();
    return { stato: r.status, errore: typeof j?.errore === 'string' ? j.errore : undefined };
  } catch {
    return { stato: r.status };
  }
}
