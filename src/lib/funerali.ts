/**
 * Blocco 9: funerali del giorno e link alla diretta della cerimonia.
 * Funzioni pure (senza React né Supabase) così si provano con `npm test`.
 */

/** Stessa regola del vincolo manifesti_diretta_url_check nel database. */
const LINK_DIRETTA = /^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{2,5})?(\/[^\s<>"]*)?$/;

/**
 * Link alla diretta scritto dall'agenzia: null se vuoto, il link pulito se valido,
 * 'errore' se non è un indirizzo https accettato dal database.
 */
export function normalizzaLinkDiretta(grezzo: string | null | undefined): string | null | 'errore' {
  const t = String(grezzo ?? '').trim();
  if (!t) return null;
  if (t.length > 500 || !LINK_DIRETTA.test(t)) return 'errore';
  return t;
}

/** Nome del servizio da mostrare sul pulsante ("YouTube", "Facebook"…), se riconosciuto. */
export function nomeServizioDiretta(link: string): string | null {
  let host = '';
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {
    return null;
  }
  const fine = (d: string) => host === d || host.endsWith(`.${d}`);
  if (fine('youtube.com') || fine('youtu.be')) return 'YouTube';
  if (fine('facebook.com') || fine('fb.me') || fine('fb.watch')) return 'Facebook';
  if (fine('zoom.us')) return 'Zoom';
  if (fine('vimeo.com')) return 'Vimeo';
  if (fine('instagram.com')) return 'Instagram';
  if (fine('meet.google.com')) return 'Google Meet';
  return null;
}

/**
 * Ora scritta sul manifesto in minuti dalla mezzanotte, per ordinare i funerali.
 * Accetta "10:30", "10.30", "ore 10", "h 9,15". null se non si capisce (va in fondo).
 */
export function oraInMinuti(ora: string | null | undefined): number | null {
  const m = String(ora ?? '').match(/(\d{1,2})(?:\s*[:.,]\s*(\d{2}))?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

interface ConDataEOra {
  funeraleData?: string;
  funerale: { ora: string };
}

/** I manifesti con la cerimonia nel giorno indicato (AAAA-MM-GG), ordinati per ora. */
export function funeraliDelGiorno<T extends ConDataEOra>(manifesti: T[], giorno: string): T[] {
  return manifesti
    .filter((m) => m.funeraleData === giorno)
    .sort((a, b) => (oraInMinuti(a.funerale.ora) ?? 24 * 60) - (oraInMinuti(b.funerale.ora) ?? 24 * 60));
}
