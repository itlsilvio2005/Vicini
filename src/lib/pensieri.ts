import { useEffect, useSyncExternalStore } from 'react';
import type { Manifesto, Pensiero } from '../data';
import { isSupabaseConfigured, supabase } from './supabase';
import { creaAggiornamento, FRESCHEZZA_MS } from './aggiornamento';

// Pensieri pubblici = SOLO quelli approvati dalla famiglia, dall'agenzia o dall'amministratore.
// Si chiedono solo per i manifesti a schermo (funzione pensieri_dei_manifesti nel database):
// le card della bacheca vogliono l'ultimo e il totale, la pagina del manifesto li vuole tutti.

interface Riga {
  manifesto_id: string;
  nome: string;
  relazione: string | null;
  testo: string;
  creato_il: string;
  totale?: number;
}
interface Voce {
  pensieri: Pensiero[];
  totale: number;
}
type Vista = 'ultimo' | 'tutti';

const PER_CHIAMATA = 100; // limite della funzione nel database
const PAUSA_ERRORE_MS = 30_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const dati: Record<Vista, Map<string, Voce>> = { ultimo: new Map(), tutti: new Map() };
const prossimo: Record<Vista, Map<string, number>> = { ultimo: new Map(), tutti: new Map() };
const coda: Record<Vista, Set<string>> = { ultimo: new Set(), tutti: new Set() };
const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((f) => f());

function perManifesto(righe: Riga[]): Map<string, Voce> {
  const voci = new Map<string, Voce>();
  for (const r of righe) {
    let v = voci.get(r.manifesto_id);
    if (!v) voci.set(r.manifesto_id, (v = { pensieri: [], totale: 0 }));
    v.pensieri.push({
      nome: r.nome,
      relazione: r.relazione ?? undefined,
      testo: r.testo,
      quando: new Date(r.creato_il).toLocaleDateString('it-IT'),
    });
    v.totale = r.totale ?? v.pensieri.length;
  }
  return voci;
}

// Finché l'SQL di dicembre 2026 non è applicato la funzione nuova non esiste: si usa quella di prima, che li dà tutti.
let funzioneAssente = false;
const elencoCompleto = creaAggiornamento(async () => {
  const { data, error } = await supabase.rpc('pensieri_pubblici');
  if (error || !Array.isArray(data)) return false;
  dati.ultimo = dati.tutti = perManifesto(data as Riga[]);
  avvisa();
  return true;
}, { pausaErroreMs: PAUSA_ERRORE_MS });

async function carica(vista: Vista, ids: string[]) {
  const { data, error } = await supabase.rpc('pensieri_dei_manifesti', {
    p_manifesti: ids,
    p_massimo: vista === 'ultimo' ? 1 : 500,
  });
  if (error?.code === 'PGRST202') {
    funzioneAssente = true;
    elencoCompleto.seServe();
    return;
  }
  if (error || !Array.isArray(data)) {
    // Restano i pensieri già a schermo; si riprova alla prossima occasione.
    for (const id of ids) prossimo[vista].set(id, Date.now() + PAUSA_ERRORE_MS);
    return;
  }
  const voci = perManifesto(data as Riga[]);
  for (const id of ids) {
    const v = voci.get(id);
    if (v) dati[vista].set(id, v);
    else dati[vista].delete(id);
  }
  avvisa();
}

/** Le card a schermo chiedono tutte insieme: si raccolgono e parte una sola richiesta. */
function chiedi(vista: Vista, id: string) {
  if (!isSupabaseConfigured() || !UUID.test(id)) return;
  if (funzioneAssente) return elencoCompleto.seServe();
  const ora = Date.now();
  if (ora < (prossimo[vista].get(id) ?? 0)) return;
  prossimo[vista].set(id, ora + FRESCHEZZA_MS);
  if (coda[vista].size === 0) {
    setTimeout(() => {
      const ids = [...coda[vista]];
      coda[vista].clear();
      for (let i = 0; i < ids.length; i += PER_CHIAMATA) void carica(vista, ids.slice(i, i + PER_CHIAMATA));
    }, 0);
  }
  coda[vista].add(id);
}

const iscrivi = (cb: () => void) => {
  ascoltatori.add(cb);
  return () => ascoltatori.delete(cb);
};

function useVoce(vista: Vista, id: string | undefined): Voce | undefined {
  const voce = useSyncExternalStore(iscrivi, () => (id ? dati[vista].get(id) : undefined));
  useEffect(() => {
    if (id) chiedi(vista, id);
  }, [vista, id]);
  return voce;
}

/** Pensieri approvati del manifesto, più quelli dei manifesti di esempio. */
export function usePensieriDi(m: Manifesto | undefined): Pensiero[] {
  const voce = useVoce('tutti', m?.id);
  if (!m) return [];
  return [...(voce?.pensieri ?? []), ...m.pensieri];
}

/** Per le card della bacheca: il pensiero più recente e quanti sono in tutto. */
export function useUltimoPensiero(m: Manifesto): { ultimo: Pensiero | undefined; totale: number } {
  const voce = useVoce('ultimo', m.id);
  return { ultimo: voce?.pensieri[0] ?? m.pensieri[0], totale: (voce?.totale ?? 0) + m.pensieri.length };
}
