/** Gestione cordogli (Fase 3): stati, filtri e ordinamento, tutti calcolati sull'elenco già caricato. */

export type StatoCordoglio = 'attesa' | 'approvato' | 'respinto';
export type FiltroStato = 'tutti' | StatoCordoglio;
export type Ordine = 'recenti' | 'vecchi';

export interface Cordoglio {
  pensiero_id: string;
  manifesto_id: string;
  nome_defunto: string;
  foto_url?: string | null;
  nome: string;
  relazione: string | null;
  testo: string;
  approvato: boolean;
  /** Assente se il database non ha ancora il blocco 17. */
  stato?: string | null;
  privato?: boolean | null;
  recapito?: string | null;
  creato_il: string;
  approvato_il?: string | null;
  modificato_il?: string | null;
}

export const ETICHETTA_STATO: Record<StatoCordoglio, string> = { attesa: 'In attesa', approvato: 'Approvato', respinto: 'Respinto' };

export function statoDi(c: Pick<Cordoglio, 'stato' | 'approvato'>): StatoCordoglio {
  if (c.stato === 'attesa' || c.stato === 'approvato' || c.stato === 'respinto') return c.stato;
  return c.approvato ? 'approvato' : 'attesa';
}

export function contaStati(items: Cordoglio[]): Record<FiltroStato, number> {
  const r: Record<FiltroStato, number> = { tutti: items.length, attesa: 0, approvato: 0, respinto: 0 };
  for (const c of items) r[statoDi(c)]++;
  return r;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export interface Filtri {
  stato: FiltroStato;
  defunto: string;
  /** Mittente o testo del messaggio. */
  testo: string;
  ordine: Ordine;
}

export const FILTRI_VUOTI: Filtri = { stato: 'tutti', defunto: '', testo: '', ordine: 'recenti' };

export function filtraCordogli(items: Cordoglio[], f: Filtri): Cordoglio[] {
  const d = norm(f.defunto);
  const t = norm(f.testo);
  const fuori = items.filter((c) => {
    if (f.stato !== 'tutti' && statoDi(c) !== f.stato) return false;
    if (d && !norm(c.nome_defunto).includes(d)) return false;
    if (t && !norm(`${c.nome} ${c.relazione ?? ''} ${c.testo}`).includes(t)) return false;
    return true;
  });
  return fuori.sort((a, b) => (f.ordine === 'recenti' ? b.creato_il.localeCompare(a.creato_il) : a.creato_il.localeCompare(b.creato_il)));
}

/** Cordogli approvati di un manifesto, pronti per il libro da consegnare alla famiglia (compresi quelli privati). */
export function perLibro(items: Cordoglio[], manifestoId: string) {
  return items
    .filter((c) => c.manifesto_id === manifestoId && statoDi(c) === 'approvato')
    .map((c) => ({ nome: c.nome, relazione: c.relazione, testo: c.testo, approvato: true, creato_il: c.creato_il }));
}
