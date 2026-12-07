import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AGENZIE, MANIFESTI, type Manifesto } from '../data';
import { isSupabaseConfigured, supabase } from './supabase';
import { segnalaErrore } from './errori';
import { inBacheca, oggiRoma } from './dataFunerale';

// ============================================================================
// Fonte unica dei manifesti.
//  - In produzione i manifesti arrivano SOLO dal database: mai dati di esempio.
//  - I manifesti di esempio (src/data.ts) si vedono solo in sviluppo (npm run dev)
//    quando Supabase non è configurato.
// ============================================================================

export type StatoManifesti = 'caricamento' | 'ok' | 'errore';

interface Stato {
  manifesti: Manifesto[];
  stato: StatoManifesti;
}

const USA_DEMO = import.meta.env.DEV && !isSupabaseConfigured();

let corrente: Stato = USA_DEMO
  ? { manifesti: MANIFESTI, stato: 'ok' }
  : { manifesti: [], stato: 'caricamento' };
let avviato = false;
const ascoltatori = new Set<() => void>();

function imposta(nuovo: Stato) {
  corrente = nuovo;
  ascoltatori.forEach((f) => f());
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Converte una riga della tabella `manifesti` (con l'agenzia collegata) nel formato usato dal sito. */
export function daRiga(m: any): Manifesto {
  const ag = m.agenzie ?? null;
  return {
    id: m.id,
    nome: m.nome_defunto,
    anni: m.anni,
    nascita: m.data_nascita || '',
    morte: m.data_morte || '',
    comune: m.comune,
    rito: m.rito,
    cameraArdente: {
      luogo: m.camera_ardente_luogo || '',
      indirizzo: m.camera_ardente_indirizzo || '',
      orari: m.camera_ardente_orari || '',
      indicazioni: m.camera_ardente_indicazioni || '',
    },
    funeraleData: m.funerale_data || undefined,
    funerale: {
      giorno: m.funerale_giorno || '',
      ora: m.funerale_ora || '',
      luogo: m.funerale_luogo || '',
      indirizzo: m.funerale_indirizzo || '',
      dettagli: m.funerale_dettagli || '',
    },
    commiato: {
      tipo: m.commiato_tipo || 'Cremazione',
      luogo: m.commiato_luogo || '',
      cimitero: m.commiato_cimitero || '',
    },
    agenzia: m.agenzia_id ?? ag?.id ?? '',
    agenziaInfo: ag
      ? {
          nome: ag.nome ?? '',
          indirizzo: ag.indirizzo ?? '',
          telefono: ag.telefono ?? '',
          email: ag.email ?? '',
          logo: ag.logo_url ?? null,
        }
      : undefined,
    diretta: m.diretta_url || undefined,
    ringraziamento: m.ringraziamento || undefined,
    pubblicato: m.pubblicato_il ? new Date(m.pubblicato_il).toLocaleDateString('it-IT') : '',
    archiviato: m.pubblicato === false && m.archiviato_il ? m.archiviato_il : null,
    pensieri: [],
  } as Manifesto;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Colonne di `manifesti` leggibili da chiunque. Tenere allineato con il grant ad anon in supabase/migrations/20261206200000_schema_base.sql. */
const COLONNE_PUBBLICHE = [
  'id', 'agenzia_id', 'nome_defunto', 'anni', 'data_nascita', 'data_morte', 'comune', 'rito',
  'camera_ardente_luogo', 'camera_ardente_indirizzo', 'camera_ardente_orari', 'camera_ardente_indicazioni',
  'funerale_giorno', 'funerale_ora', 'funerale_luogo', 'funerale_indirizzo', 'funerale_dettagli',
  'commiato_tipo', 'commiato_luogo', 'commiato_cimitero',
  'pubblicato', 'pubblicato_il', 'created_at', 'foto_url', 'immagine_manifesto_url', 'funerale_data',
  'diretta_url', 'ringraziamento',
].join(',');

export async function ricaricaManifesti(): Promise<void> {
  if (USA_DEMO) return;
  if (!isSupabaseConfigured()) {
    imposta({ manifesti: [], stato: 'errore' });
    return;
  }
  const { data, error } = await supabase
    .from('manifesti')
    // Colonne esplicite: da anonimi il database concede solo queste (migrazione 20261206100100).
    .select(`${COLONNE_PUBBLICHE}, agenzie!inner(id, nome, indirizzo, telefono, email)`)
    .eq('pubblicato', true)
    .order('pubblicato_il', { ascending: false });

  if (error || !Array.isArray(data)) {
    console.error('Errore caricamento manifesti:', error);
    segnalaErrore('bacheca', error?.message ?? 'risposta non valida', error?.code);
    // Si tiene l'ultimo elenco buono, se c'è: meglio dati un po' vecchi di una bacheca vuota.
    imposta({ manifesti: corrente.manifesti, stato: corrente.manifesti.length ? 'ok' : 'errore' });
    return;
  }
  imposta({ manifesti: data.map(daRiga), stato: 'ok' });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const eUuid = (s: string | undefined | null): s is string => !!s && UUID.test(s);

/**
 * Un solo manifesto per id: serve per i link diretti a manifesti non più in elenco
 * (archiviati dal job notturno, leggibili per 12 mesi dal funerale: Blocco 7).
 * Restituisce null se non esiste o non è più consultabile; 'errore' se la rete fallisce.
 */
export async function caricaManifesto(id: string): Promise<Manifesto | null | 'errore'> {
  if (!isSupabaseConfigured() || !eUuid(id)) return null;
  const { data, error } = await supabase
    .from('manifesti')
    .select(`${COLONNE_PUBBLICHE}, archiviato_il, agenzie!inner(id, nome, indirizzo, telefono, email, logo_url)`)
    .eq('id', id)
    .maybeSingle();
  if (error) {
    segnalaErrore('manifesto', error.message, error.code);
    return 'errore';
  }
  return data ? daRiga(data) : null;
}

/** Dati dell'agenzia da mostrare: quelli del database, altrimenti l'elenco statico. Mai un'agenzia "a caso". */
export function infoAgenzia(m: Manifesto): { nome: string; indirizzo: string; telefono: string; email: string; logo?: string | null } {
  if (m.agenziaInfo && m.agenziaInfo.nome) return m.agenziaInfo;
  const trovata = AGENZIE.find((a) => a.id === m.agenzia);
  if (trovata) return trovata;
  return { nome: 'Agenzia funebre', indirizzo: '', telefono: '', email: '' };
}

/**
 * `manifesti`: quelli da mostrare in bacheca (funerale da ieri in poi, o senza data).
 * `tutti`: tutti i pubblicati, per aprire un link diretto anche dopo il funerale
 * (il database li ritira 30 giorni dopo).
 */
export function useManifesti(): Stato & { tutti: Manifesto[] } {
  const snapshot = useSyncExternalStore(
    (cb) => {
      ascoltatori.add(cb);
      return () => ascoltatori.delete(cb);
    },
    () => corrente,
  );
  useEffect(() => {
    if (!avviato) {
      avviato = true;
      void ricaricaManifesti();
    }
  }, []);
  return useMemo(() => {
    const oggi = oggiRoma();
    return {
      stato: snapshot.stato,
      tutti: snapshot.manifesti,
      manifesti: snapshot.manifesti.filter((m) => inBacheca(m.funeraleData, oggi)),
    };
  }, [snapshot]);
}
