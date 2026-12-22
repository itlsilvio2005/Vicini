import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AGENZIE, MANIFESTI, type Manifesto } from '../data';
import { isSupabaseConfigured, supabase } from './supabase';
import { segnalaErrore } from './errori';
import { inBacheca, oggiRoma } from './dataFunerale';
import { alRitorno, creaAggiornamento } from './aggiornamento';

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
const ascoltatori = new Set<() => void>();

function imposta(nuovo: Stato) {
  corrente = nuovo;
  ascoltatori.forEach((f) => f());
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const t = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Campi dell'editor a schede (Blocco 15) in formato sito. Solo ciò che c'è: i manifesti vecchi restano identici. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function campiEditor(m: any): Partial<Manifesto> {
  const parte = <T extends Record<string, string | undefined>>(o: T): T | undefined =>
    Object.values(o).some(Boolean) ? o : undefined;
  return {
    tipoAvviso: ['Annuncio', 'Ringraziamento', 'Trigesimo', 'Anniversario'].includes(m.tipo_avviso) ? m.tipo_avviso : undefined,
    titolo: t(m.titolo),
    secondaRiga: t(m.seconda_riga),
    terzaRiga: t(m.terza_riga),
    localita: t(m.localita),
    altriComuni: Array.isArray(m.altri_comuni) && m.altri_comuni.length ? m.altri_comuni : undefined,
    citazione: t(m.citazione),
    apertura: t(m.apertura),
    corpo: t(m.corpo_testo),
    firma: t(m.firma_impresa),
    foto: t(m.foto_url),
    epigrafe: m.mostra_epigrafe ? t(m.immagine_manifesto_url) : undefined,
    partenza: parte({ data: t(m.partenza_data), ora: t(m.partenza_ora), luogo: t(m.partenza_luogo), maps: t(m.partenza_maps_url), chiusuraOra: t(m.chiusura_feretro_ora) }),
    rosario: parte({ data: t(m.rosario_data), ora: t(m.rosario_ora), luogo: t(m.rosario_luogo), maps: t(m.rosario_maps_url) }),
    mapsFunerale: t(m.funerale_maps_url),
    mapsCameraArdente: t(m.camera_ardente_maps_url),
    sepoltura: parte({ data: t(m.commiato_data), ora: t(m.commiato_ora), maps: t(m.commiato_maps_url), posizione: t(m.commiato_posizione), accompagnamento: t(m.commiato_accompagnamento) }),
    cordogliNascosti: m.cordogli_nascosti === true ? true : undefined,
    omaggiNascosti: m.omaggi_nascosti === true ? true : undefined,
    scadenza: t(m.scadenza_visibilita),
  };
}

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
      // Mai un tipo inventato: senza indicazione dell'agenzia la tappa non si mostra.
      tipo: ['Tumulazione', 'Cremazione', 'Inumazione'].includes(m.commiato_tipo) ? m.commiato_tipo : '',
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
    ...campiEditor(m),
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
  // Campi dell'editor a schede (Blocco 15). I recapiti della famiglia e gli operatori NON sono qui:
  // stanno in tabelle riservate (manifesti_riservati) che anon non può leggere.
  'tipo_avviso', 'sede_nome', 'nome_visualizzato', 'titolo', 'seconda_riga', 'terza_riga', 'localita',
  'altri_comuni', 'scadenza_visibilita', 'citazione', 'apertura', 'corpo_testo', 'firma_impresa',
  'chiusura_feretro_ora', 'partenza_data', 'partenza_ora', 'partenza_luogo', 'partenza_maps_url',
  'funerale_maps_url', 'rosario_data', 'rosario_ora', 'rosario_luogo', 'rosario_maps_url',
  'commiato_data', 'commiato_ora', 'commiato_maps_url', 'commiato_posizione', 'commiato_accompagnamento',
  'camera_ardente_maps_url', 'mostra_epigrafe', 'cordogli_nascosti', 'omaggi_nascosti',
].join(',');

async function caricaElenco(): Promise<boolean> {
  if (USA_DEMO) return true;
  if (!isSupabaseConfigured()) {
    imposta({ manifesti: [], stato: 'errore' });
    return false;
  }
  // Nuovo tentativo dopo un errore: si vede il caricamento, non il vecchio avviso.
  if (corrente.stato === 'errore') imposta({ manifesti: [], stato: 'caricamento' });
  const { data, error } = await conRiprova(() =>
    supabase
      .from('manifesti')
      // Colonne esplicite: da anonimi il database concede solo queste (migrazione 20261206100100).
      .select(`${COLONNE_PUBBLICHE}, agenzie!inner(id, nome, indirizzo, telefono, email)`)
      .eq('pubblicato', true)
      .order('pubblicato_il', { ascending: false }),
  );

  if (error || !Array.isArray(data)) {
    console.error('Errore caricamento manifesti:', error);
    segnalaErrore('bacheca', error?.message ?? 'risposta non valida', error?.code);
    // Si tiene l'ultimo elenco buono, se c'è: meglio dati un po' vecchi di una bacheca vuota.
    imposta({ manifesti: corrente.manifesti, stato: corrente.manifesti.length ? 'ok' : 'errore' });
    return false;
  }
  imposta({ manifesti: data.map(daRiga), stato: 'ok' });
  return true;
}

const aggiornamento = creaAggiornamento(caricaElenco);
/** Richiede subito l'elenco (pulsante «Riprova»). */
export const ricaricaManifesti = aggiornamento.ricarica;
/** Dopo aver pubblicato, modificato o ritirato un manifesto: la bacheca si aggiorna alla prossima apertura. */
export const manifestiCambiati = aggiornamento.scaduti;

/**
 * Errori passeggeri della sessione (es. «JWT issued at future», PGRST303, registrato il 10/12 su /bacheca:
 * orologio del server di accesso qualche secondo avanti rispetto al database). Si riprova una volta
 * dopo 1,5 secondi invece di mostrare la bacheca in errore.
 */
export const CODICI_JWT_PASSEGGERI = ['PGRST301', 'PGRST303'];
async function conRiprova<T extends { error: { code?: string } | null }>(fai: () => PromiseLike<T>, attesaMs = 1500): Promise<T> {
  const primo = await fai();
  if (!primo.error || !CODICI_JWT_PASSEGGERI.includes(primo.error.code ?? '')) return primo;
  await new Promise((r) => setTimeout(r, attesaMs));
  return fai();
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
  const { data, error } = await conRiprova(() =>
    supabase
      .from('manifesti')
      .select(`${COLONNE_PUBBLICHE}, archiviato_il, agenzie!inner(id, nome, indirizzo, telefono, email, logo_url)`)
      .eq('id', id)
      .maybeSingle(),
  );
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
    aggiornamento.seServe();
    return alRitorno(aggiornamento.seServe);
  }, []);
  return useMemo(() => {
    const oggi = oggiRoma();
    return {
      stato: snapshot.stato,
      tutti: snapshot.manifesti,
      manifesti: snapshot.manifesti.filter((m) => inBacheca(m.funeraleData, oggi) && !(m.scadenza && m.scadenza < oggi)),
    };
  }, [snapshot]);
}
