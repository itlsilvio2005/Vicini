/**
 * Date della cerimonia (Blocco 6).
 *
 * Nel database la data vera è `manifesti.funerale_data` (date). Il testo
 * "Giovedì 12 febbraio 2026" (`funerale_giorno`) lo genera il database dalla
 * data, con la stessa formula di `dataInLettere` qui sotto.
 * Tutte le date "di oggi" sono quelle di Roma, non UTC.
 */

const GIORNI = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MESI = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** Giorni dopo il funerale in cui il manifesto resta raggiungibile dal link (poi il DB lo archivia). */
export const GIORNI_ARCHIVIAZIONE = 30;

/** Data di oggi a Roma, formato ISO (AAAA-MM-GG). */
export function oggiRoma(adesso: Date = new Date()): string {
  // en-CA formatta come AAAA-MM-GG.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(adesso);
}

/** Aggiunge (o toglie) giorni a una data ISO. */
export function aggiungiGiorni(iso: string, giorni: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + giorni);
  return d.toISOString().slice(0, 10);
}

/** "2026-02-12" → "Giovedì 12 febbraio 2026". Stringa vuota se la data non è valida. */
export function dataInLettere(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return `${GIORNI[d.getUTCDay()]} ${d.getUTCDate()} ${MESI[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Il manifesto sta in bacheca? Sì fino al giorno dopo il funerale compreso.
 * Senza data (manifesti vecchi): sì, finché il database non lo archivia.
 */
export function inBacheca(funeraleData: string | null | undefined, oggi: string = oggiRoma()): boolean {
  if (!funeraleData) return true;
  return funeraleData >= aggiungiGiorni(oggi, -1);
}

/** La cerimonia è già passata (data prima di oggi, a Roma)? Senza data: no. */
export function cerimoniaSvolta(funeraleData: string | null | undefined, oggi: string = oggiRoma()): boolean {
  return !!funeraleData && /^\d{4}-\d{2}-\d{2}$/.test(funeraleData) && funeraleData < oggi;
}

function dataValida(a: number, m: number, g: number): string | null {
  if (m < 1 || m > 12 || g < 1 || g > 31) return null;
  const iso = `${a}-${String(m).padStart(2, '0')}-${String(g).padStart(2, '0')}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return d.getUTCDate() === g && d.getUTCMonth() === m - 1 ? iso : null;
}

/**
 * Data della cerimonia letta dal testo del manifesto (OCR). Regola del sito:
 * si restituisce una data SOLO se non ci sono dubbi, altrimenti null e il campo
 * resta vuoto ed evidenziato.
 *  - con l'anno scritto: la data, se esiste ed è entro un anno da oggi;
 *  - senza anno: si prova l'anno vicino a oggi (±60 giorni); se c'è il giorno
 *    della settimana deve combaciare; se resta più di una possibilità → null.
 */
export function dataDaTestoOcr(testo: string | null | undefined, oggi: string = oggiRoma()): string | null {
  const t = String(testo ?? '').toLowerCase();
  if (!t.trim()) return null;
  const nomeGiorno = t.match(/(?:^|[^a-zà-ù])(luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica)(?![a-zà-ù])/);
  const indiceGiorno = nomeGiorno
    ? GIORNI.findIndex((g) => g.toLowerCase().slice(0, 5) === nomeGiorno[1].slice(0, 5))
    : -1;

  let g: number, m: number, a: number | null;
  const lett = t.match(new RegExp(`\\b(\\d{1,2})\\s*°?\\s*(${MESI.join('|')})(?:\\s+(\\d{4}))?\\b`));
  const num = t.match(/(?:^|[^\d])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?(?!\d)/);
  if (lett) {
    g = Number(lett[1]); m = MESI.indexOf(lett[2]) + 1; a = lett[3] ? Number(lett[3]) : null;
  } else if (num) {
    g = Number(num[1]); m = Number(num[2]); a = num[3] ? Number(num[3]) : null;
    if (a !== null && a < 100) a += 2000;
  } else {
    return null;
  }

  const giornoGiusto = (iso: string) =>
    indiceGiorno < 0 || new Date(`${iso}T12:00:00Z`).getUTCDay() === indiceGiorno;
  const distanza = (iso: string) =>
    Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${oggi}T12:00:00Z`)) / 86400000);

  if (a !== null) {
    const iso = dataValida(a, m, g);
    if (!iso || !giornoGiusto(iso) || Math.abs(distanza(iso)) > 366) return null;
    return iso;
  }
  const annoOggi = Number(oggi.slice(0, 4));
  const candidate = [annoOggi - 1, annoOggi, annoOggi + 1]
    .map((anno) => dataValida(anno, m, g))
    .filter((iso): iso is string => iso !== null && Math.abs(distanza(iso)) <= 60 && giornoGiusto(iso));
  return candidate.length === 1 ? candidate[0] : null;
}
