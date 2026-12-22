import { useEffect, useSyncExternalStore } from 'react';
import type { Manifesto, Pensiero } from '../data';
import { isSupabaseConfigured, supabase } from './supabase';
import { creaAggiornamento } from './aggiornamento';

// Pensieri pubblici = SOLO quelli approvati dalla famiglia, dall'agenzia o
// dall'amministratore (funzione pensieri_pubblici nel database).

type PerManifesto = Record<string, Pensiero[]>;

let store: PerManifesto = {};
const ascoltatori = new Set<() => void>();

async function caricaPensieri(): Promise<boolean> {
  if (!isSupabaseConfigured()) return true;
  const { data, error } = await supabase.rpc('pensieri_pubblici');
  if (error || !Array.isArray(data)) return false;
  const nuovo: PerManifesto = {};
  for (const r of data as { manifesto_id: string; nome: string; relazione: string | null; testo: string; creato_il: string }[]) {
    (nuovo[r.manifesto_id] ??= []).push({
      nome: r.nome,
      relazione: r.relazione ?? undefined,
      testo: r.testo,
      quando: new Date(r.creato_il).toLocaleDateString('it-IT'),
    });
  }
  store = nuovo;
  ascoltatori.forEach((f) => f());
  return true;
}

// Ogni card lo chiede: dopo un errore si aspetta un po' prima di riprovare.
const aggiornamento = creaAggiornamento(caricaPensieri, { pausaErroreMs: 30_000 });

/** Pensieri approvati del manifesto, più quelli dei manifesti di esempio. */
export function usePensieriDi(m: Manifesto | undefined): Pensiero[] {
  const snapshot = useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb);
      return () => ascoltatori.delete(cb);
    },
    () => store,
  );
  useEffect(() => {
    aggiornamento.seServe();
  }, []);
  if (!m) return [];
  return [...(snapshot[m.id] ?? []), ...m.pensieri];
}
