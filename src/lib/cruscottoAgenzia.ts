// Blocco 18: logica pura della dashboard agenzia (elenco manifesti, agenda del giorno,
// confronto col periodo precedente, primi passi). Nessuna chiamata di rete: si prova con npm test.
import { aggiungiGiorni, oggiRoma } from './dataFunerale.ts';
import { oraInMinuti } from './funerali.ts';
import { prossimiAnniversari, type RigaAnniversario } from './anniversari.ts';

export type StatoElenco = 'tutti' | 'bozza' | 'pubblicato' | 'archiviato';
export type OrdineElenco = 'recenti' | 'funerale' | 'nome';

export interface RigaElenco {
  id: string;
  nome_defunto: string;
  comune?: string | null;
  pubblicato: boolean | null;
  archiviato_il?: string | null;
  funerale_data?: string | null;
  funerale_ora?: string | null;
  created_at: string;
  tipo_avviso?: string | null;
  data_morte?: string | null;
}

export function statoRiga(m: Pick<RigaElenco, 'pubblicato' | 'archiviato_il'>): Exclude<StatoElenco, 'tutti'> {
  if (m.pubblicato) return 'pubblicato';
  if (m.archiviato_il) return 'archiviato';
  return 'bozza';
}

/** Senza accenti né maiuscole, per cercare «Nicolo» e trovare «Nicolò». */
export function normalizzaRicerca(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function contaPerStato(righe: RigaElenco[]): Record<StatoElenco, number> {
  const c: Record<StatoElenco, number> = { tutti: righe.length, bozza: 0, pubblicato: 0, archiviato: 0 };
  for (const r of righe) c[statoRiga(r)]++;
  return c;
}

/** Filtra per stato e testo (nome o comune, tutte le parole), poi ordina. Non modifica l'array di partenza. */
export function filtraManifesti<R extends RigaElenco>(righe: R[], stato: StatoElenco, testo: string, ordine: OrdineElenco = 'recenti'): R[] {
  const parole = normalizzaRicerca(testo).split(' ').filter(Boolean);
  const fuori = righe.filter((r) => {
    if (stato !== 'tutti' && statoRiga(r) !== stato) return false;
    if (!parole.length) return true;
    const dove = normalizzaRicerca(`${r.nome_defunto} ${r.comune ?? ''}`);
    return parole.every((p) => dove.includes(p));
  });
  const perData = (a: R, b: R) => b.created_at.localeCompare(a.created_at);
  if (ordine === 'nome') return fuori.sort((a, b) => a.nome_defunto.localeCompare(b.nome_defunto, 'it'));
  if (ordine === 'funerale') {
    // Funerali più vicini prima; senza data in fondo.
    return fuori.sort((a, b) => {
      const da = a.funerale_data ?? '9999-12-31';
      const db = b.funerale_data ?? '9999-12-31';
      if (da !== db) return da.localeCompare(db);
      return (oraInMinuti(a.funerale_ora) ?? 1440) - (oraInMinuti(b.funerale_ora) ?? 1440) || perData(a, b);
    });
  }
  return fuori.sort(perData);
}

export interface Agenda<R extends RigaElenco> {
  funeraliOggi: R[];
  funeraliDomani: R[];
  /** Bozze da completare o pubblicare, dalla più vecchia. */
  bozze: R[];
  /** Ricorrenze del decesso nei prossimi 7 giorni. */
  anniversari: { riga: R; giorni: number; anni: number; giaCreato: boolean }[];
}

/**
 * Cosa c'è da fare oggi: cerimonie di oggi e domani (solo manifesti pubblicati o archiviati, cioè veri),
 * bozze ancora ferme e anniversari della settimana. Tutto calcolato dai manifesti dell'agenzia.
 */
export function agendaAgenzia<R extends RigaElenco>(righe: R[], oggi: string = oggiRoma()): Agenda<R> {
  const domani = aggiungiGiorni(oggi, 1);
  const perOra = (a: R, b: R) => (oraInMinuti(a.funerale_ora) ?? 1440) - (oraInMinuti(b.funerale_ora) ?? 1440);
  const vere = righe.filter((r) => statoRiga(r) !== 'bozza');
  return {
    funeraliOggi: vere.filter((r) => r.funerale_data === oggi).sort(perOra),
    funeraliDomani: vere.filter((r) => r.funerale_data === domani).sort(perOra),
    bozze: righe.filter((r) => statoRiga(r) === 'bozza').sort((a, b) => a.created_at.localeCompare(b.created_at)),
    anniversari: prossimiAnniversari(righe as unknown as (R & RigaAnniversario)[], oggi, 7)
      .filter((a) => !a.giaCreato)
      .map((a) => ({ riga: a.riga as unknown as R, giorni: a.giorni, anni: a.anni, giaCreato: a.giaCreato })),
  };
}

/** «domani», «oggi», «tra 3 giorni». */
export function traGiorni(n: number): string {
  if (n <= 0) return 'oggi';
  if (n === 1) return 'domani';
  return `tra ${n} giorni`;
}

export interface Variazione {
  testo: string;
  tono: 'su' | 'giu' | 'pari';
}

/**
 * Confronto col periodo precedente della stessa durata. `doppio` è il totale degli ultimi 2N giorni:
 * il periodo precedente è doppio − corrente. Null quando non c'è un confronto onesto (precedente a zero).
 */
export function variazione(corrente: number, doppio: number | null | undefined): Variazione | null {
  if (doppio === null || doppio === undefined || !Number.isFinite(doppio)) return null;
  const precedente = Math.max(0, doppio - corrente);
  if (precedente === 0) return corrente === 0 ? { testo: 'come il periodo precedente', tono: 'pari' } : null;
  const diff = corrente - precedente;
  if (diff === 0) return { testo: 'come il periodo precedente', tono: 'pari' };
  const perc = Math.round((Math.abs(diff) / precedente) * 100);
  return { testo: `${diff > 0 ? '+' : '−'}${perc}% sul periodo precedente`, tono: diff > 0 ? 'su' : 'giu' };
}

export interface PassoAvvio {
  id: string;
  testo: string;
  fatto: boolean;
  sezione: string;
}

/** Primi passi di un'agenzia nuova. La guida sparisce quando sono tutti fatti. */
export function passiAvvio(a: {
  logo_url?: string | null;
  telefono?: string | null;
  descrizione?: string | null;
  scheda_pubblica?: boolean | null;
  manifesti: number;
  pubblicati: number;
}): PassoAvvio[] {
  return [
    { id: 'logo', testo: 'Carica il logo', fatto: !!a.logo_url, sezione: 'dati-aziendali' },
    { id: 'telefono', testo: 'Inserisci il numero di reperibilità H24', fatto: (a.telefono ?? '').replace(/\D/g, '').length >= 6, sezione: 'dati-aziendali' },
    { id: 'descrizione', testo: 'Scrivi una breve descrizione dell’impresa', fatto: (a.descrizione ?? '').trim().length >= 40, sezione: 'dati-aziendali' },
    { id: 'scheda', testo: 'Rendi visibile la scheda pubblica', fatto: !!a.scheda_pubblica, sezione: 'dati-aziendali' },
    { id: 'manifesto', testo: 'Crea il primo manifesto', fatto: a.manifesti > 0, sezione: 'nuovo' },
    { id: 'pubblica', testo: 'Pubblica un manifesto e stampa il QR', fatto: a.pubblicati > 0, sezione: 'manifesti' },
  ];
}
