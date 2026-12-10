/**
 * Mappe caricate solo su richiesta (privacy, dicembre 2026).
 * Le mappe vengono da OpenFreeMap, un servizio esterno che riceve l'indirizzo IP di chi guarda.
 * Finché l'utente non preme «Mostra la mappa» nessuna richiesta parte. La scelta vale solo per
 * la scheda del browser (sessionStorage): niente cookie, niente banner.
 */
export const CHIAVE_MAPPA = 'vicini_mappa_ok';
export const EVENTO_MAPPA = 'vicini:mappa-ok';

type ArchivioSessione = Pick<Storage, 'getItem' | 'setItem'>;

export function mappaConsentita(arch: ArchivioSessione | null | undefined): boolean {
  try {
    return arch?.getItem(CHIAVE_MAPPA) === '1';
  } catch {
    return false;
  }
}

export function consentiMappa(arch: ArchivioSessione | null | undefined): void {
  try {
    arch?.setItem(CHIAVE_MAPPA, '1');
  } catch {
    /* sessionStorage non disponibile: la mappa si mostra lo stesso, solo per questa pagina */
  }
}
