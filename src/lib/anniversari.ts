import { oggiRoma } from './dataFunerale.ts';
import { testoAIso } from './editorManifesto.ts';

/** Colonne di `manifesti` che servono per calcolare gli anniversari. */
export interface RigaAnniversario {
  id: string;
  nome_defunto: string;
  data_morte: string | null;
  tipo_avviso?: string | null;
  created_at?: string | null;
  [altro: string]: unknown;
}

export interface Anniversario<R extends RigaAnniversario = RigaAnniversario> {
  riga: R;
  /** Data del decesso, AAAA-MM-GG. */
  mortoIl: string;
  /** Prossima ricorrenza (da oggi compreso), AAAA-MM-GG. */
  prossima: string;
  /** Giorni da oggi alla ricorrenza (0 = oggi). */
  giorni: number;
  /** Anni compiuti dal decesso alla ricorrenza (1 = primo anniversario). */
  anni: number;
  /** Esiste già un avviso di anniversario recente per la stessa persona. */
  giaCreato: boolean;
}

const nomeChiave = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const giorniTra = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const bisestile = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;

/** Giorno della ricorrenza nell'anno dato: il 29 febbraio, negli anni non bisestili, cade il 28. */
function ricorrenza(anno: number, mese: number, giorno: number): string {
  const g = mese === 2 && giorno === 29 && !bisestile(anno) ? 28 : giorno;
  return `${anno}-${String(mese).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
}

/**
 * Persone la cui data di decesso ricorre entro `finestra` giorni (oggi compreso), dalla più vicina.
 * Parte solo dagli avvisi di decesso: ringraziamenti, trigesimi e anniversari non generano altri anniversari.
 * Le date non leggibili con certezza vengono ignorate (mai una data inventata).
 */
export function prossimiAnniversari<R extends RigaAnniversario>(righe: R[], oggi: string = oggiRoma(), finestra = 30): Anniversario<R>[] {
  const anno = Number(oggi.slice(0, 4));
  const viste = new Set<string>();
  const esistenti = righe.filter((r) => r.tipo_avviso === 'Anniversario');
  const fuori: Anniversario<R>[] = [];
  for (const r of righe) {
    if (r.tipo_avviso && r.tipo_avviso !== 'Annuncio') continue;
    const morto = testoAIso(r.data_morte);
    if (!morto) continue;
    const chiave = `${nomeChiave(r.nome_defunto)}|${morto}`;
    if (viste.has(chiave)) continue;
    viste.add(chiave);
    const [a, m, g] = morto.split('-').map(Number);
    let prossima = ricorrenza(anno, m, g);
    if (prossima < oggi) prossima = ricorrenza(anno + 1, m, g);
    const anni = Number(prossima.slice(0, 4)) - a;
    if (anni < 1) continue;
    const giorni = giorniTra(oggi, prossima);
    if (giorni < 0 || giorni > finestra) continue;
    const limite = Date.parse(`${prossima}T12:00:00Z`) - 45 * 86_400_000;
    const giaCreato = esistenti.some(
      (e) => nomeChiave(e.nome_defunto) === nomeChiave(r.nome_defunto) && !!e.created_at && Date.parse(e.created_at) >= limite,
    );
    fuori.push({ riga: r, mortoIl: morto, prossima, giorni, anni, giaCreato });
  }
  return fuori.sort((x, y) => x.giorni - y.giorni || x.riga.nome_defunto.localeCompare(y.riga.nome_defunto, 'it'));
}

export const etichettaAnniversario = (anni: number): string => (anni === 1 ? 'Primo anniversario' : `${anni}° anniversario`);

export function quandoAnniversario(giorni: number): string {
  if (giorni === 0) return 'Oggi';
  if (giorni === 1) return 'Domani';
  return `Tra ${giorni} giorni`;
}
